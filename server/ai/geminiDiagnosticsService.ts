import fs from 'node:fs/promises';
import path from 'node:path';
import { ThinkingLevel, Type, type FunctionDeclaration } from '@google/genai';
import { z } from 'zod';
import type {
  CapabilityProbeResult,
  GeminiCapabilityReport,
  GeminiModelInfo,
  GroundedSourceLink,
  JobDiscoverySourceMode,
} from '../../src/shared/types.ts';
import {
  extractHtmlTitleAndPublishedDate,
  safePublicFetchText,
} from '../services/safePublicFetch.ts';
import { recordGeminiRequestTelemetry } from '../services/adminTelemetryService.ts';
import {
  extractGeminiErrorDetails,
  getGeminiClient,
  getGeminiConfig,
  isGeminiConfigured,
} from './geminiClient.ts';

const DEV_SNAPSHOT_PATH = path.resolve('/tmp', 'jobbridge-gemini-capability-report.json');

const structuredJsonCheckSchema = z.object({
  portalName: z.string().min(1),
  authority: z.string().min(1),
  jurisdiction: z.string().min(1),
  verificationChecks: z.array(z.string().min(1)).min(1),
  schemaVersion: z.number().int(),
});

const verifyAuthorityPortalDeclaration: FunctionDeclaration = {
  name: 'lookupOfficialDubaiEmploymentAuthority',
  description:
    'Look up official UAE or Dubai government recruitment and labor verification authority metadata.',
  parameters: {
    type: Type.OBJECT,
    properties: {
      authorityCode: {
        type: Type.STRING,
        description: 'Official authority identifier such as MOHRE or DUBAI_CAREERS.',
      },
      sector: {
        type: Type.STRING,
        description: 'Dubai industry sector being checked.',
      },
    },
    required: ['authorityCode', 'sector'],
  },
};

async function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<T>((_, reject) => {
        timer = setTimeout(() => reject(new Error(`${label} timed out after ${ms}ms`)), ms);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

function recordErrorBucket(
  buckets: GeminiCapabilityReport['errorsByStatusCode'],
  label: string,
  statusCode: number | null,
  message: string
) {
  const formatted = `${label}: [${statusCode ?? 'UNKNOWN'}] ${message}`;
  if (statusCode === 403) {
    buckets.http403.push(formatted);
  } else if (statusCode === 404) {
    buckets.http404.push(formatted);
  } else if (statusCode === 429) {
    buckets.http429.push(formatted);
  } else {
    buckets.other.push(formatted);
  }
}

async function resolveGroundedSourceMetadata(
  rawUri: string,
  rawTitle: string
): Promise<GroundedSourceLink> {
  const fallbackDomain = (() => {
    try {
      return new URL(rawUri).hostname;
    } catch {
      return 'unknown';
    }
  })();

  if (!/^https:\/\/.+$/i.test(rawUri)) {
    return {
      title: rawTitle || rawUri,
      url: rawUri,
      resolvedUrl: rawUri,
      domain: fallbackDomain,
      sourceDate: null,
      dateSource: 'not_provided',
    };
  }

  try {
    const fetched = await safePublicFetchText(rawUri, {
      method: 'GET',
      maxBytes: 64 * 1024,
      timeoutMs: 3500,
      maxRedirects: 4,
    });

    const resolvedUrl = fetched.finalUrl || rawUri;
    const domain = new URL(resolvedUrl).hostname;
    const htmlMeta = extractHtmlTitleAndPublishedDate(fetched.text);

    if (htmlMeta.publishedDate) {
      return {
        title: rawTitle || htmlMeta.title || domain,
        url: rawUri,
        resolvedUrl,
        domain,
        sourceDate: htmlMeta.publishedDate,
        dateSource: 'html_meta',
      };
    }

    const lastModified = fetched.headers.get('last-modified');
    if (lastModified) {
      const parsed = new Date(lastModified);
      if (!Number.isNaN(parsed.getTime())) {
        return {
          title: rawTitle || htmlMeta.title || domain,
          url: rawUri,
          resolvedUrl,
          domain,
          sourceDate: parsed.toISOString(),
          dateSource: 'http_last_modified',
        };
      }
    }

    const dateHeader = fetched.headers.get('date');
    if (dateHeader) {
      const parsed = new Date(dateHeader);
      if (!Number.isNaN(parsed.getTime())) {
        return {
          title: rawTitle || htmlMeta.title || domain,
          url: rawUri,
          resolvedUrl,
          domain,
          sourceDate: parsed.toISOString(),
          dateSource: 'http_date_header',
        };
      }
    }

    return {
      title: rawTitle || htmlMeta.title || domain,
      url: rawUri,
      resolvedUrl,
      domain,
      sourceDate: null,
      dateSource: 'not_provided',
    };
  } catch {
    return {
      title: rawTitle || fallbackDomain,
      url: rawUri,
      resolvedUrl: rawUri,
      domain: fallbackDomain,
      sourceDate: null,
      dateSource: 'not_provided',
    };
  }
}

export async function runGeminiCapabilityDiagnostics(): Promise<GeminiCapabilityReport> {
  const config = getGeminiConfig();
  const generatedAt = new Date().toISOString();
  const errorsByStatusCode: GeminiCapabilityReport['errorsByStatusCode'] = {
    http403: [],
    http404: [],
    http429: [],
    other: [],
  };

  if (!isGeminiConfigured()) {
    const missingMsg = 'GEMINI_API_KEY is not configured in server environment secrets.';
    errorsByStatusCode.other.push(`configuration: ${missingMsg}`);
    return {
      generatedAt,
      configuredModel: config.primaryModel,
      modelConfigSource: config.source,
      geminiConfigured: false,
      availableModelsCount: 0,
      availableModels: [],
      probes: {
        modelList: {
          capability: 'model_list',
          modelTested: 'models.list',
          supported: false,
          statusCode: null,
          latencyMs: 0,
          summary: missingMsg,
          errorMessage: missingMsg,
        },
        gemini25Flash: {
          capability: 'gemini_2_5_flash',
          modelTested: config.gemini25FlashCandidate,
          supported: false,
          statusCode: null,
          latencyMs: 0,
          summary: missingMsg,
          errorMessage: missingMsg,
        },
        structuredJson: {
          capability: 'structured_json',
          modelTested: config.primaryModel,
          supported: false,
          statusCode: null,
          latencyMs: 0,
          summary: missingMsg,
          errorMessage: missingMsg,
        },
        functionCalling: {
          capability: 'function_calling',
          modelTested: config.primaryModel,
          supported: false,
          statusCode: null,
          latencyMs: 0,
          summary: missingMsg,
          errorMessage: missingMsg,
        },
        googleSearchGrounding: {
          capability: 'google_search_grounding',
          modelTested: config.searchGroundingModel,
          supported: false,
          statusCode: null,
          latencyMs: 0,
          summary: missingMsg,
          errorMessage: missingMsg,
        },
      },
      errorsByStatusCode,
      recommendedDiscoveryArchitecture: {
        primaryLiveSearchAvailable: false,
        activeAdapters: ['permitted_public_feed', 'admin_curated_urls'],
        fallbackReason: missingMsg,
        notes: [
          'Configure GEMINI_API_KEY to enable server-side model probes.',
          'Permitted public feeds and administrator-curated URLs remain available without live AI search.',
        ],
      },
    };
  }

  const ai = getGeminiClient();

  // 1. Identify available Gemini models accessible to this project
  const availableModels: GeminiModelInfo[] = [];
  let modelListProbe: CapabilityProbeResult<{ modelNames: string[] }>;
  {
    const started = Date.now();
    try {
      const pager = await ai.models.list({ config: { pageSize: 100 } });
      for await (const model of pager) {
        if (availableModels.length >= 100) break;
        availableModels.push({
          name: model.name ?? 'unknown',
          displayName: model.displayName,
          description: model.description ? model.description.slice(0, 180) : undefined,
          supportedActions: Array.isArray(model.supportedActions) ? model.supportedActions : [],
        });
      }
      modelListProbe = {
        capability: 'model_list',
        modelTested: 'models.list',
        supported: availableModels.length > 0,
        statusCode: 200,
        latencyMs: Date.now() - started,
        summary: `Discovered ${availableModels.length} accessible models for this project.`,
        data: { modelNames: availableModels.map((m) => m.name) },
      };
    } catch (error) {
      const { statusCode, message } = extractGeminiErrorDetails(error);
      recordErrorBucket(errorsByStatusCode, 'models.list', statusCode, message);
      modelListProbe = {
        capability: 'model_list',
        modelTested: 'models.list',
        supported: false,
        statusCode,
        latencyMs: Date.now() - started,
        summary: `Failed to list accessible models (${statusCode ?? 'error'}).`,
        errorMessage: message,
      };
    }
  }

  // 2. Test Gemini 2.5 Flash explicitly
  let gemini25FlashProbe: CapabilityProbeResult<{ responseText?: string }>;
  {
    const started = Date.now();
    try {
      const res = await withTimeout(
        ai.models.generateContent({
          model: config.gemini25FlashCandidate,
          contents: 'Reply with exact confirmation token: GEMINI_2_5_FLASH_READY',
        }),
        12000,
        `${config.gemini25FlashCandidate}:textProbe`
      );
      const text = (res.text ?? '').trim();
      gemini25FlashProbe = {
        capability: 'gemini_2_5_flash',
        modelTested: config.gemini25FlashCandidate,
        supported: text.length > 0,
        statusCode: 200,
        latencyMs: Date.now() - started,
        summary: `Model ${config.gemini25FlashCandidate} responded successfully.`,
        data: { responseText: text.slice(0, 160) },
      };
    } catch (error) {
      const { statusCode, message } = extractGeminiErrorDetails(error);
      recordErrorBucket(errorsByStatusCode, config.gemini25FlashCandidate, statusCode, message);
      gemini25FlashProbe = {
        capability: 'gemini_2_5_flash',
        modelTested: config.gemini25FlashCandidate,
        supported: false,
        statusCode,
        latencyMs: Date.now() - started,
        summary: `Model ${config.gemini25FlashCandidate} returned status ${statusCode ?? 'error'}.`,
        errorMessage: message,
      };
    }
  }

  // 3. Test Structured JSON Output (on configured model + gemini-2.5-flash)
  let structuredJsonProbe: CapabilityProbeResult<{
    parsedPayload?: Record<string, unknown>;
    gemini25FlashJsonStatusCode?: number | null;
  }>;
  {
    const started = Date.now();
    let flash25JsonStatus: number | null = gemini25FlashProbe.supported
      ? null
      : gemini25FlashProbe.statusCode;
    let flash25Parsed: Record<string, unknown> | undefined;

    if (gemini25FlashProbe.supported) {
      try {
        const flashJsonRes = await withTimeout(
          ai.models.generateContent({
            model: config.gemini25FlashCandidate,
            contents:
              'Return JSON describing UAE MOHRE employer verification with portalName="MOHRE", authority="Ministry of Human Resources and Emiratisation", jurisdiction="UAE", verificationChecks=["Trade license check"], schemaVersion=1.',
            config: {
              responseMimeType: 'application/json',
              responseSchema: {
                type: Type.OBJECT,
                properties: {
                  portalName: { type: Type.STRING },
                  authority: { type: Type.STRING },
                  jurisdiction: { type: Type.STRING },
                  verificationChecks: { type: Type.ARRAY, items: { type: Type.STRING } },
                  schemaVersion: { type: Type.INTEGER },
                },
                required: ['portalName', 'authority', 'jurisdiction', 'verificationChecks', 'schemaVersion'],
              },
            },
          }),
          12000,
          `${config.gemini25FlashCandidate}:structuredJson`
        );
        flash25Parsed = structuredJsonCheckSchema.parse(
          JSON.parse((flashJsonRes.text ?? '{}').trim())
        );
        flash25JsonStatus = 200;
      } catch (err) {
        const details = extractGeminiErrorDetails(err);
        flash25JsonStatus = details.statusCode;
        recordErrorBucket(
          errorsByStatusCode,
          `${config.gemini25FlashCandidate}:structuredJson`,
          details.statusCode,
          details.message
        );
      }
    }

    const runPrimaryJson = async () =>
      withTimeout(
        ai.models.generateContent({
          model: config.primaryModel,
          contents:
            'Return JSON summarizing the official UAE Ministry of Human Resources and Emiratisation (MOHRE) verification gate with schemaVersion=1.',
          config: {
            ...(config.primaryModel.startsWith('gemini-4-')
              ? { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } }
              : {}),
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                portalName: { type: Type.STRING },
                authority: { type: Type.STRING },
                jurisdiction: { type: Type.STRING },
                verificationChecks: { type: Type.ARRAY, items: { type: Type.STRING } },
                schemaVersion: { type: Type.INTEGER },
              },
              required: ['portalName', 'authority', 'jurisdiction', 'verificationChecks', 'schemaVersion'],
            },
          },
        }),
        12000,
        `${config.primaryModel}:structuredJson`
      );

    try {
      let res;
      try {
        res = await runPrimaryJson();
      } catch (firstErr) {
        const firstDetails = extractGeminiErrorDetails(firstErr);
        if (firstDetails.statusCode === 503) {
          await new Promise((r) => setTimeout(r, 700));
          res = await runPrimaryJson();
        } else {
          throw firstErr;
        }
      }
      const rawJson = (res.text ?? '{}').trim();
      const validated = structuredJsonCheckSchema.parse(JSON.parse(rawJson));
      structuredJsonProbe = {
        capability: 'structured_json',
        modelTested: config.primaryModel,
        supported: true,
        statusCode: 200,
        latencyMs: Date.now() - started,
        summary: `Structured JSON output with responseSchema validated cleanly on ${config.primaryModel} (and ${config.gemini25FlashCandidate}: ${flash25JsonStatus ?? 'N/A'}).`,
        data: {
          parsedPayload: validated,
          gemini25FlashJsonStatusCode: flash25JsonStatus,
        },
      };
    } catch (error) {
      const { statusCode, message } = extractGeminiErrorDetails(error);
      recordErrorBucket(
        errorsByStatusCode,
        `${config.primaryModel}:structuredJson`,
        statusCode,
        message
      );
      structuredJsonProbe = {
        capability: 'structured_json',
        modelTested: config.primaryModel,
        supported: flash25JsonStatus === 200,
        statusCode,
        latencyMs: Date.now() - started,
        summary:
          flash25JsonStatus === 200
            ? `Structured JSON failed on ${config.primaryModel} (${statusCode ?? 'error'}), succeeded on ${config.gemini25FlashCandidate} (200).`
            : `Structured JSON output failed on ${config.primaryModel}.`,
        errorMessage: message,
        data: {
          ...(flash25Parsed ? { parsedPayload: flash25Parsed } : {}),
          gemini25FlashJsonStatusCode: flash25JsonStatus,
        },
      };
    }
  }

  // 4. Test Function Calling (end-to-end 2-turn invocation + functionResponse)
  let functionCallingProbe: CapabilityProbeResult<{
    invokedFunctionName?: string;
    invokedArgs?: Record<string, unknown>;
    roundTripReply?: string;
  }>;
  {
    const started = Date.now();
    const userPrompt =
      'Call lookupOfficialDubaiEmploymentAuthority for authorityCode="MOHRE" and sector="hospitality_tourism", then summarize what it handles.';
    try {
      const res1 = await withTimeout(
        ai.models.generateContent({
          model: config.primaryModel,
          contents: [{ role: 'user', parts: [{ text: userPrompt }] }],
          config: {
            tools: [{ functionDeclarations: [verifyAuthorityPortalDeclaration] }],
          },
        }),
        12000,
        `${config.primaryModel}:functionCallingTurn1`
      );

      const firstCall = res1.functionCalls?.[0];
      const previousContent = res1.candidates?.[0]?.content;

      if (!firstCall || !previousContent) {
        functionCallingProbe = {
          capability: 'function_calling',
          modelTested: config.primaryModel,
          supported: false,
          statusCode: 200,
          latencyMs: Date.now() - started,
          summary: `Model ${config.primaryModel} did not emit a structured FunctionCall.`,
          errorMessage: 'No functionCalls returned in Turn 1 response.',
        };
      } else {
        const res2 = await withTimeout(
          ai.models.generateContent({
            model: config.primaryModel,
            contents: [
              { role: 'user', parts: [{ text: userPrompt }] },
              previousContent,
              {
                role: 'user',
                parts: [
                  {
                    functionResponse: {
                      id: firstCall.id,
                      name: firstCall.name,
                      response: {
                        authorityCode: 'MOHRE',
                        officialDomain: 'mohre.gov.ae',
                        mandate: 'UAE federal labor contract & employment permit verification',
                      },
                    },
                  },
                ],
              },
            ],
            config: {
              tools: [{ functionDeclarations: [verifyAuthorityPortalDeclaration] }],
            },
          }),
          12000,
          `${config.primaryModel}:functionCallingTurn2`
        );

        functionCallingProbe = {
          capability: 'function_calling',
          modelTested: config.primaryModel,
          supported: true,
          statusCode: 200,
          latencyMs: Date.now() - started,
          summary: `Function calling succeeded end-to-end (${firstCall.name}) on ${config.primaryModel}.`,
          data: {
            invokedFunctionName: firstCall.name,
            invokedArgs: (firstCall.args ?? {}) as Record<string, unknown>,
            roundTripReply: (res2.text ?? '').trim().slice(0, 220),
          },
        };
      }
    } catch (error) {
      const { statusCode, message } = extractGeminiErrorDetails(error);
      recordErrorBucket(
        errorsByStatusCode,
        `${config.primaryModel}:functionCalling`,
        statusCode,
        message
      );
      functionCallingProbe = {
        capability: 'function_calling',
        modelTested: config.primaryModel,
        supported: false,
        statusCode,
        latencyMs: Date.now() - started,
        summary: `Function calling failed on ${config.primaryModel} (${statusCode ?? 'error'}).`,
        errorMessage: message,
      };
    }
  }

  // 5. Test Google Search Grounding (real URLs & dates; NEVER fabricate on failure)
  let googleSearchProbe: CapabilityProbeResult<{
    webSearchQueries: string[];
    groundedSources: GroundedSourceLink[];
    groundingSupportsCount: number;
    answerExcerpt?: string;
  }>;
  {
    const started = Date.now();
    const runSearchWithModel = async (modelId: string) => {
      const res = await withTimeout(
        ai.models.generateContent({
          model: modelId,
          contents:
            'Find official UAE Ministry of Human Resources and Emiratisation (MOHRE) and official Dubai government recruitment or work permit portals.',
          config: {
            tools: [{ googleSearch: {} }],
          },
        }),
        12000,
        `${modelId}:googleSearch`
      );
      const groundingMeta = res.candidates?.[0]?.groundingMetadata;
      const chunks = groundingMeta?.groundingChunks ?? [];
      const webSearchQueries = groundingMeta?.webSearchQueries ?? [];
      const groundingSupportsCount = groundingMeta?.groundingSupports?.length ?? 0;

      const rawWebItems: Array<{ uri: string; title: string }> = [];
      const seenUris = new Set<string>();
      for (const chunk of chunks) {
        const uri = chunk.web?.uri;
        if (uri && /^https?:\/\//i.test(uri) && !seenUris.has(uri)) {
          seenUris.add(uri);
          rawWebItems.push({ uri, title: chunk.web?.title || uri });
        }
      }

      const groundedSources = await Promise.all(
        rawWebItems.slice(0, 5).map((item) => resolveGroundedSourceMetadata(item.uri, item.title))
      );

      return {
        modelId,
        webSearchQueries,
        groundedSources,
        groundingSupportsCount,
        answerExcerpt: (res.text ?? '').trim().slice(0, 320),
      };
    };

    try {
      const primarySearch = await runSearchWithModel(config.searchGroundingModel);
      const supported = primarySearch.groundedSources.length > 0;
      googleSearchProbe = {
        capability: 'google_search_grounding',
        modelTested: primarySearch.modelId,
        supported,
        statusCode: 200,
        latencyMs: Date.now() - started,
        summary: supported
          ? `Google Search grounding returned ${primarySearch.groundedSources.length} real grounded source URLs.`
          : 'Google Search grounding returned no grounded source URLs; fallback sources must be used.',
        ...(supported
          ? {}
          : { errorMessage: 'groundingMetadata.groundingChunks contained zero verified URLs.' }),
        data: {
          webSearchQueries: primarySearch.webSearchQueries,
          groundedSources: primarySearch.groundedSources,
          groundingSupportsCount: primarySearch.groundingSupportsCount,
          answerExcerpt: primarySearch.answerExcerpt,
        },
      };
    } catch (primaryErr) {
      const primaryDetails = extractGeminiErrorDetails(primaryErr);
      recordErrorBucket(
        errorsByStatusCode,
        `${config.searchGroundingModel}:googleSearch`,
        primaryDetails.statusCode,
        primaryDetails.message
      );

      // Also check gemini-2.5-flash for Google Search grounding when primary model fails
      if (config.gemini25FlashCandidate !== config.searchGroundingModel) {
        try {
          const fallbackSearch = await runSearchWithModel(config.gemini25FlashCandidate);
          const supported = fallbackSearch.groundedSources.length > 0;
          googleSearchProbe = {
            capability: 'google_search_grounding',
            modelTested: `${config.searchGroundingModel} (${primaryDetails.statusCode ?? 'err'}) -> ${fallbackSearch.modelId}`,
            supported,
            statusCode: 200,
            latencyMs: Date.now() - started,
            summary: supported
              ? `${config.searchGroundingModel} returned ${primaryDetails.statusCode ?? 'error'}, while ${fallbackSearch.modelId} returned ${fallbackSearch.groundedSources.length} real grounded URLs.`
              : `${config.searchGroundingModel} returned ${primaryDetails.statusCode ?? 'error'} and ${fallbackSearch.modelId} returned zero grounded URLs.`,
            data: {
              webSearchQueries: fallbackSearch.webSearchQueries,
              groundedSources: fallbackSearch.groundedSources,
              groundingSupportsCount: fallbackSearch.groundingSupportsCount,
              answerExcerpt: fallbackSearch.answerExcerpt,
            },
          };
        } catch (flashErr) {
          const flashDetails = extractGeminiErrorDetails(flashErr);
          recordErrorBucket(
            errorsByStatusCode,
            `${config.gemini25FlashCandidate}:googleSearch`,
            flashDetails.statusCode,
            flashDetails.message
          );
          googleSearchProbe = {
            capability: 'google_search_grounding',
            modelTested: `${config.searchGroundingModel} & ${config.gemini25FlashCandidate}`,
            supported: false,
            statusCode: flashDetails.statusCode ?? primaryDetails.statusCode,
            latencyMs: Date.now() - started,
            summary: `Google Search grounding unavailable (${config.searchGroundingModel}: ${primaryDetails.statusCode ?? 'err'}, ${config.gemini25FlashCandidate}: ${flashDetails.statusCode ?? 'err'}). Live search was NOT replaced with fabricated results.`,
            errorMessage: flashDetails.message,
            data: {
              webSearchQueries: [],
              groundedSources: [],
              groundingSupportsCount: 0,
            },
          };
        }
      } else {
        googleSearchProbe = {
          capability: 'google_search_grounding',
          modelTested: config.searchGroundingModel,
          supported: false,
          statusCode: primaryDetails.statusCode,
          latencyMs: Date.now() - started,
          summary: `Google Search grounding unavailable (${primaryDetails.statusCode ?? 'error'}). Live search was NOT replaced with fabricated results.`,
          errorMessage: primaryDetails.message,
          data: {
            webSearchQueries: [],
            groundedSources: [],
            groundingSupportsCount: 0,
          },
        };
      }
    }
  }

  const primaryLiveSearchAvailable = googleSearchProbe.supported;
  const activeAdapters: JobDiscoverySourceMode[] = primaryLiveSearchAvailable
    ? ['google_search_grounding', 'permitted_public_feed', 'admin_curated_urls']
    : ['permitted_public_feed', 'admin_curated_urls'];

  const report: GeminiCapabilityReport = {
    generatedAt,
    configuredModel: config.primaryModel,
    modelConfigSource: config.source,
    geminiConfigured: true,
    availableModelsCount: availableModels.length,
    availableModels,
    probes: {
      modelList: modelListProbe,
      gemini25Flash: gemini25FlashProbe,
      structuredJson: structuredJsonProbe,
      functionCalling: functionCallingProbe,
      googleSearchGrounding: googleSearchProbe,
    },
    errorsByStatusCode,
    recommendedDiscoveryArchitecture: {
      primaryLiveSearchAvailable,
      activeAdapters,
      ...(primaryLiveSearchAvailable
        ? {}
        : {
            fallbackReason:
              googleSearchProbe.errorMessage ||
              'Google Search grounding is disabled or returned no verifiable URLs.',
          }),
      notes: [
        `Central configured model: ${config.primaryModel} (source: ${config.source}).`,
        primaryLiveSearchAvailable
          ? 'Google Search grounding is operational and returns real source URLs; combine with admin domain allowlists before listing vacancies.'
          : 'Google Search grounding is unavailable for this account/model; modular job discovery routes strictly through permitted public feeds and administrator-curated URLs with zero AI-generated fallback listings.',
      ],
    },
  };

  const allProbes = [
    modelListProbe,
    gemini25FlashProbe,
    structuredJsonProbe,
    functionCallingProbe,
    googleSearchProbe,
  ];
  for (const probe of allProbes) {
    const isQuota =
      probe.statusCode === 429 ||
      Boolean(probe.errorMessage && /quota|rate limit|resource exhausted/i.test(probe.errorMessage));
    recordGeminiRequestTelemetry({
      operation: `diagnostics.${probe.capability}`,
      model: probe.modelTested,
      latencyMs: probe.latencyMs,
      statusCode: probe.statusCode,
      outcome: probe.supported ? 'success' : isQuota ? 'quota_limited' : 'error',
      ...(probe.errorMessage ? { errorMessage: probe.errorMessage } : {}),
    });
  }

  await writeDevCapabilityReportSnapshot(report).catch(() => undefined);
  return report;
}

export async function writeDevCapabilityReportSnapshot(
  report: GeminiCapabilityReport
): Promise<void> {
  await fs.writeFile(DEV_SNAPSHOT_PATH, JSON.stringify(report, null, 2), 'utf-8');
}

export async function readLatestCapabilityReportSnapshot(
  maxAgeMs?: number
): Promise<GeminiCapabilityReport | null> {
  try {
    const stat = await fs.stat(DEV_SNAPSHOT_PATH);
    if (typeof maxAgeMs === 'number' && Date.now() - stat.mtimeMs > maxAgeMs) {
      return null;
    }
    const raw = await fs.readFile(DEV_SNAPSHOT_PATH, 'utf-8');
    return JSON.parse(raw) as GeminiCapabilityReport;
  } catch {
    return null;
  }
}
