import { ThinkingLevel } from '@google/genai';

export const FALLBACK_GEMINI_MODEL = 'gemini-4-hydrogen';

export const DEPRECATED_GEMINI_MODELS = new Set([
  'gemini-1.5-flash',
  'gemini-1.5-pro',
  'gemini-pro',
  'gemini-2.0-flash',
  'gemini-2.0-pro',
  'gemini-2.0-flash-thinking',
]);

export type AiTaskTier =
  | 'basic_text'
  | 'structured_extraction'
  | 'search_grounding'
  | 'complex_reasoning';

export type InteractionThinkingLevel = 'minimal' | 'low' | 'medium' | 'high';

export const AI_RUNTIME_POLICY = {
  maxRetries: 2,
  retryBaseDelayMs: 450,
  retryMaxDelayMs: 4_000,
  quotaCooldownMs: 15_000,
  rateLimitWindowMs: 60_000,
  globalRequestsPerMinute: 45,
  perCallerRequestsPerMinute: 18,
  cacheMaxEntries: 250,
  cacheTtlMs: {
    profileReadiness: 15 * 60 * 1000, // 15 min
    cvExtraction: 30 * 60 * 1000, // 30 min
    vacancyExtraction: 30 * 60 * 1000, // 30 min
    vacancyVerification: 10 * 60 * 1000, // 10 min
    cvTailoring: 20 * 60 * 1000, // 20 min
    searchGrounding: 5 * 60 * 1000, // 5 min
  },
} as const;

export interface GeminiServerConfig {
  primaryModel: string;
  searchGroundingModel: string;
  gemini25FlashCandidate: string;
  source: 'env:GEMINI_MODEL' | 'default_fallback';
}

export function isValidGeminiModelId(candidate: string | undefined): candidate is string {
  if (!candidate) return false;
  const trimmed = candidate.trim();
  const bare = trimmed.replace(/^models\//i, '').toLowerCase();
  if (DEPRECATED_GEMINI_MODELS.has(bare)) {
    return false;
  }
  return /^(?:models\/)?gemini-[a-z0-9.-]{2,64}$/i.test(trimmed);
}

export function getGeminiConfig(): GeminiServerConfig {
  const rawEnvModel = process.env.GEMINI_MODEL?.trim();
  const rawEnvSearchModel = process.env.GEMINI_SEARCH_MODEL?.trim();
  const validEnvModel = isValidGeminiModelId(rawEnvModel) ? rawEnvModel : undefined;
  const validEnvSearchModel = isValidGeminiModelId(rawEnvSearchModel)
    ? rawEnvSearchModel
    : undefined;

  const primaryModel = validEnvModel ?? FALLBACK_GEMINI_MODEL;
  const searchGroundingModel = validEnvSearchModel ?? primaryModel;

  return {
    primaryModel,
    searchGroundingModel,
    gemini25FlashCandidate: 'gemini-2.5-flash',
    source: validEnvModel ? 'env:GEMINI_MODEL' : 'default_fallback',
  };
}

export function getConfiguredGeminiModel(): string {
  return getGeminiConfig().primaryModel;
}

export function resolveModelForTask(task: AiTaskTier): {
  model: string;
  thinkingLevel?: ThinkingLevel;
} {
  const config = getGeminiConfig();
  if (task === 'search_grounding') {
    return {
      model: config.searchGroundingModel,
      thinkingLevel: ThinkingLevel.LOW,
    };
  }
  if (task === 'complex_reasoning') {
    return {
      model: config.primaryModel,
      thinkingLevel: ThinkingLevel.HIGH,
    };
  }
  if (task === 'structured_extraction') {
    return {
      model: config.primaryModel,
      thinkingLevel: ThinkingLevel.MEDIUM,
    };
  }
  return {
    model: config.primaryModel,
    thinkingLevel: ThinkingLevel.LOW,
  };
}

export function resolveInteractionThinkingLevel(task: AiTaskTier): InteractionThinkingLevel {
  if (task === 'complex_reasoning') return 'high';
  if (task === 'structured_extraction') return 'medium';
  return 'low';
}
