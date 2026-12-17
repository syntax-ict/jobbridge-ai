import { Type, type ContentListUnion, type FunctionDeclaration, type Schema } from '@google/genai';
import type { z } from 'zod';
import {
  buildInteractionsFunctionTools,
  executeRegisteredFunctionTool,
} from './functionTools.ts';
import {
  extractGeminiErrorDetails,
  getGeminiClient,
  getGeminiConfig,
  isGeminiConfigured,
} from './geminiClient.ts';
import {
  AI_RUNTIME_POLICY,
  resolveInteractionThinkingLevel,
  resolveModelForTask,
  type AiTaskTier,
} from './modelConfig.ts';
import {
  QuotaRateLimitError,
  executeWithRetry,
  getOrComputeCached,
  isQuotaCooldownActive,
  isTransientAiError,
} from './quotaManager.ts';

export { Type };

export type AiExecutionMode = 'interactions' | 'generate_content';

export interface AiCacheDirective {
  namespace: string;
  keyMaterial: unknown;
  ttlMs: number;
  bypassCache?: boolean;
}

export interface StructuredOutputRequest<T> {
  operation: string;
  taskTier?: AiTaskTier;
  executionMode?: AiExecutionMode;
  systemInstruction: string;
  contents: ContentListUnion;
  responseSchema: Schema;
  validator: z.ZodType<T>;
  callerUid?: string;
  seed?: number;
  maxRetries?: number;
  cache?: AiCacheDirective;
}

export interface GroundedSearchRequest {
  operation: string;
  prompt: string;
  callerUid?: string;
  maxRetries?: number;
  cache?: AiCacheDirective;
}

export interface GroundedSearchResult {
  text: string;
  groundingLinks: Array<{
    uri: string;
    title: string;
  }>;
}

function stripOptionalMarkdownJsonFence(raw: string): string {
  const trimmed = raw.trim();
  if (trimmed.startsWith('```')) {
    return trimmed
      .replace(/^```(?:json)?\s*/i, '')
      .replace(/\s*```$/i, '')
      .trim();
  }
  return trimmed;
}

export function parseAndValidateAiJson<T>(rawText: string, validator: z.ZodType<T>): T {
  const cleanJson = stripOptionalMarkdownJsonFence(rawText);
  if (!cleanJson) {
    throw new Error('AI response returned empty JSON payload.');
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(cleanJson) as unknown;
  } catch (err) {
    throw new Error(
      `AI returned malformed JSON (${err instanceof Error ? err.message : 'parse error'}).`
    );
  }

  const validated = validator.safeParse(parsed);
  if (!validated.success) {
    const firstIssue = validated.error.issues[0];
    const pathLabel = firstIssue?.path?.length ? `${firstIssue.path.join('.')}: ` : '';
    throw new Error(
      `Structured AI output failed schema validation (${pathLabel}${firstIssue?.message || 'invalid payload'}).`
    );
  }

  return validated.data;
}

function convertGenAiSchemaToJsonSchema(schema: Schema): Record<string, unknown> {
  const convertNode = (node: unknown): unknown => {
    if (!node || typeof node !== 'object') return node;
    if (Array.isArray(node)) return node.map(convertNode);

    const src = node as Record<string, unknown>;
    const out: Record<string, unknown> = {};
    const isNullable = src.nullable === true;

    for (const [k, v] of Object.entries(src)) {
      if (k === 'nullable') continue;
      if (k === 'type' && typeof v === 'string') {
        const lower = v.toLowerCase();
        out.type = isNullable ? [lower, 'null'] : lower;
      } else if (k === 'properties' && v && typeof v === 'object') {
        const props: Record<string, unknown> = {};
        for (const [pk, pv] of Object.entries(v as Record<string, unknown>)) {
          props[pk] = convertNode(pv);
        }
        out.properties = props;
      } else {
        out[k] = convertNode(v);
      }
    }
    return out;
  };

  return convertNode(schema) as Record<string, unknown>;
}

function extractTextFromInteraction(interaction: {
  output_text?: string;
  steps?: Array<{
    type?: string;
    content?: Array<{ type?: string; text?: string }>;
  }>;
}): string {
  const steps = interaction.steps ?? [];
  for (let i = steps.length - 1; i >= 0; i -= 1) {
    const step = steps[i];
    if (step?.type === 'model_output' && Array.isArray(step.content)) {
      const textParts = step.content
        .filter((c) => c?.type === 'text' && typeof c.text === 'string')
        .map((c) => c.text ?? '');
      if (textParts.length > 0) {
        return textParts.join('\n').trim();
      }
    }
  }
  return (interaction.output_text ?? '').trim();
}

function isUnsupportedInteractionsError(error: unknown): boolean {
  const details = extractGeminiErrorDetails(error);
  if (details.statusCode === 404) return true;
  return /interactions.*(not found|not supported|unimplemented)|unknown method/i.test(
    details.message
  );
}

function isQuotaExhaustedError(error: unknown): boolean {
  if (error instanceof QuotaRateLimitError) return true;
  const details = extractGeminiErrorDetails(error);
  return (
    details.statusCode === 429 ||
    /quota|rate limit|resource exhausted/i.test(details.message)
  );
}

export function shouldUseFallbackModel(error: unknown): boolean {
  return isQuotaExhaustedError(error) || isTransientAiError(error);
}

async function runStructuredForModel<T>(
  request: StructuredOutputRequest<T>,
  targetModel: string,
  taskTier: AiTaskTier,
  thinkingLevel: ReturnType<typeof resolveModelForTask>['thinkingLevel'],
  maxRetries?: number
): Promise<T> {
  const ai = getGeminiClient();
  const supportsThinkingLevel = /^(?:models\/)?gemini-(?:3|4)-/i.test(targetModel);
  const canUseInteractions =
    supportsThinkingLevel &&
    typeof request.contents === 'string' &&
    (request.executionMode ?? 'interactions') === 'interactions';

  const runGenerateContent = () =>
    ai.models.generateContent({
      model: targetModel,
      contents: request.contents,
      config: {
        systemInstruction: request.systemInstruction,
        responseMimeType: 'application/json',
        responseSchema: request.responseSchema,
        ...(supportsThinkingLevel && thinkingLevel
          ? { thinkingConfig: { thinkingLevel } }
          : {}),
        ...(typeof request.seed === 'number' ? { seed: request.seed } : {}),
      },
    });

  const rawText = await executeWithRetry({
    operation: request.operation,
    model: targetModel,
    callerUid: request.callerUid,
    maxRetries,
    fn: async () => {
      if (canUseInteractions) {
        try {
          const interaction = await ai.interactions.create({
            model: targetModel,
            input: request.contents as string,
            system_instruction: request.systemInstruction,
            response_format: {
              type: 'text',
              mime_type: 'application/json',
              schema: convertGenAiSchemaToJsonSchema(request.responseSchema),
            },
            generation_config: {
              thinking_level: resolveInteractionThinkingLevel(taskTier),
              ...(typeof request.seed === 'number' ? { seed: request.seed } : {}),
            },
            store: false,
          });
          return extractTextFromInteraction(
            interaction as {
              output_text?: string;
              steps?: Array<{
                type?: string;
                content?: Array<{ type?: string; text?: string }>;
              }>;
            }
          );
        } catch (err) {
          if (!isUnsupportedInteractionsError(err)) {
            throw err;
          }
          const fallbackRes = await runGenerateContent();
          return (fallbackRes.text ?? '').trim();
        }
      }

      const res = await runGenerateContent();
      return (res.text ?? '').trim();
    },
  });

  return parseAndValidateAiJson(rawText, request.validator);
}

async function invokeStructuredModelOnce<T>(
  request: StructuredOutputRequest<T>
): Promise<T> {
  const taskTier = request.taskTier ?? 'structured_extraction';
  const { model: primaryModel, thinkingLevel } = resolveModelForTask(taskTier);
  const fallbackModel = getGeminiConfig().gemini25FlashCandidate;
  const hasDistinctFallback =
    Boolean(fallbackModel) &&
    fallbackModel.toLowerCase() !== primaryModel.toLowerCase();

  if (
    hasDistinctFallback &&
    isQuotaCooldownActive(AI_RUNTIME_POLICY.quotaCooldownMs, primaryModel)
  ) {
    return runStructuredForModel(
      request,
      fallbackModel,
      taskTier,
      undefined,
      request.maxRetries
    );
  }

  try {
    return await runStructuredForModel(
      request,
      primaryModel,
      taskTier,
      thinkingLevel,
      hasDistinctFallback ? 0 : request.maxRetries
    );
  } catch (err) {
    if (hasDistinctFallback && shouldUseFallbackModel(err)) {
      return runStructuredForModel(
        request,
        fallbackModel,
        taskTier,
        undefined,
        request.maxRetries
      );
    }
    throw err;
  }
}

export async function generateStructuredJson<T>(
  request: StructuredOutputRequest<T>
): Promise<T> {
  if (!isGeminiConfigured()) {
    throw new Error(
      'AI reasoning service is awaiting a configured GEMINI_API_KEY in Settings > Secrets.'
    );
  }

  if (request.cache) {
    const { data } = await getOrComputeCached({
      namespace: request.cache.namespace,
      keyMaterial: request.cache.keyMaterial,
      ttlMs: request.cache.ttlMs,
      bypassCache: request.cache.bypassCache,
      compute: () => invokeStructuredModelOnce(request),
    });
    return data;
  }

  return invokeStructuredModelOnce(request);
}

export async function runGroundedSearch(
  request: GroundedSearchRequest
): Promise<GroundedSearchResult> {
  if (!isGeminiConfigured()) {
    throw new Error(
      'Google Search grounding service is awaiting a configured GEMINI_API_KEY in Settings > Secrets.'
    );
  }

  const executeSearch = async (): Promise<GroundedSearchResult> => {
    const ai = getGeminiClient();
    const { model: primarySearchModel } = resolveModelForTask('search_grounding');
    const fallbackModel = getGeminiConfig().gemini25FlashCandidate;
    const hasDistinctFallback =
      Boolean(fallbackModel) &&
      fallbackModel.toLowerCase() !== primarySearchModel.toLowerCase();

    const runSearchWithModel = (targetModel: string, maxRetries?: number) =>
      executeWithRetry({
        operation: request.operation,
        model: targetModel,
        callerUid: request.callerUid,
        maxRetries,
        fn: () =>
          ai.models.generateContent({
            model: targetModel,
            contents: request.prompt,
            config: {
              tools: [{ googleSearch: {} }],
            },
          }),
      });

    const res =
      hasDistinctFallback &&
      isQuotaCooldownActive(AI_RUNTIME_POLICY.quotaCooldownMs, primarySearchModel)
        ? await runSearchWithModel(fallbackModel, request.maxRetries)
        : await runSearchWithModel(
            primarySearchModel,
            hasDistinctFallback ? 0 : request.maxRetries
          ).catch((err) => {
            if (hasDistinctFallback && shouldUseFallbackModel(err)) {
              return runSearchWithModel(fallbackModel, request.maxRetries);
            }
            throw err;
          });

    const chunks = res.candidates?.[0]?.groundingMetadata?.groundingChunks ?? [];
    const groundingLinks: Array<{ uri: string; title: string }> = [];
    const seen = new Set<string>();
    for (const chunk of chunks) {
      const uri = chunk.web?.uri;
      if (!uri || !/^https:\/\/.+$/i.test(uri) || seen.has(uri)) continue;
      seen.add(uri);
      groundingLinks.push({
        uri,
        title: (chunk.web?.title || uri).slice(0, 160),
      });
    }

    return {
      text: (res.text ?? '').trim(),
      groundingLinks,
    };
  };

  if (request.cache) {
    const { data } = await getOrComputeCached({
      namespace: request.cache.namespace,
      keyMaterial: request.cache.keyMaterial,
      ttlMs: request.cache.ttlMs,
      bypassCache: request.cache.bypassCache,
      compute: executeSearch,
    });
    return data;
  }

  return executeSearch();
}

export async function runToolAssistedInteraction(params: {
  operation: string;
  prompt: string;
  systemInstruction: string;
  declarations?: FunctionDeclaration[];
  callerUid?: string;
  taskTier?: AiTaskTier;
  maxToolTurns?: number;
}): Promise<{ text: string; invokedTools: string[] }> {
  if (!isGeminiConfigured()) {
    throw new Error(
      'AI reasoning service is awaiting a configured GEMINI_API_KEY in Settings > Secrets.'
    );
  }

  const ai = getGeminiClient();
  const taskTier = params.taskTier ?? 'structured_extraction';
  const { model } = resolveModelForTask(taskTier);
  const tools = buildInteractionsFunctionTools(params.declarations);
  const maxTurns = params.maxToolTurns ?? 3;
  const invokedTools: string[] = [];

  let interaction = await executeWithRetry({
    operation: `${params.operation}.turn1`,
    model,
    callerUid: params.callerUid,
    fn: () =>
      ai.interactions.create({
        model,
        input: params.prompt,
        system_instruction: params.systemInstruction,
        tools,
        generation_config: {
          thinking_level: resolveInteractionThinkingLevel(taskTier),
        },
      }),
  });

  for (let turn = 0; turn < maxTurns; turn += 1) {
    const lastStep = interaction.steps?.at(-1) as
      | {
          type?: string;
          content?: Array<{
            type?: string;
            id?: string;
            name?: string;
            arguments?: Record<string, unknown>;
          }>;
        }
      | undefined;

    const functionCalls =
      lastStep?.type === 'model_output' && Array.isArray(lastStep.content)
        ? lastStep.content.filter((c) => c.type === 'function_call' && c.name)
        : [];

    if (functionCalls.length === 0) {
      break;
    }

    const toolResults = functionCalls.map((fc) => {
      const toolName = fc.name ?? 'unknown';
      invokedTools.push(toolName);
      const output = executeRegisteredFunctionTool(toolName, fc.arguments ?? {});
      return {
        type: 'function_result' as const,
        call_id: fc.id,
        name: toolName,
        result: JSON.stringify(output),
      };
    });

    interaction = await executeWithRetry({
      operation: `${params.operation}.turn${turn + 2}`,
      model,
      callerUid: params.callerUid,
      fn: () =>
        ai.interactions.create({
          model,
          previous_interaction_id: interaction.id,
          input: [{ role: 'user', parts: toolResults }] as unknown as string,
          system_instruction: params.systemInstruction,
          tools,
          generation_config: {
            thinking_level: resolveInteractionThinkingLevel(taskTier),
          },
        }),
    });
  }

  return {
    text: extractTextFromInteraction(
      interaction as {
        output_text?: string;
        steps?: Array<{
          type?: string;
          content?: Array<{ type?: string; text?: string }>;
        }>;
      }
    ),
    invokedTools,
  };
}
