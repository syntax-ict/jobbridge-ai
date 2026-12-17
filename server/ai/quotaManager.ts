import { createHash } from 'node:crypto';
import type {
  AdminMonitoringSnapshot,
  DiscoveryAdapterType,
  FailedExtractionEvent,
  GeminiTelemetryEvent,
} from '../../src/shared/types.ts';
import {
  extractGeminiErrorDetails,
  getGeminiConfig,
  isGeminiConfigured,
} from './geminiClient.ts';
import { AI_RUNTIME_POLICY } from './modelConfig.ts';

const MAX_EVENTS = 50;
const serverStartedAt = new Date().toISOString();

const recentGeminiRequests: GeminiTelemetryEvent[] = [];
const recentFailedExtractions: FailedExtractionEvent[] = [];

const cumulativeCounters = {
  totalGeminiRequests: 0,
  succeededGeminiRequests: 0,
  failedGeminiRequests: 0,
  quotaLimitedCount: 0,
  totalLatencyMs: 0,
  totalFailedExtractions: 0,
  http403: 0,
  http404: 0,
  http429: 0,
  http5xx: 0,
  otherErrors: 0,
  lastQuotaLimitedAtMs: 0,
  cacheHits: 0,
  cacheMisses: 0,
  inflightCoalescedHits: 0,
  retriesAttempted: 0,
  localRateLimitRejections: 0,
};

export class QuotaRateLimitError extends Error {
  statusCode: number;
  retryAfterMs: number;

  constructor(message: string, retryAfterMs = 10_000) {
    super(message);
    this.name = 'QuotaRateLimitError';
    this.statusCode = 429;
    this.retryAfterMs = retryAfterMs;
  }
}

function pushBounded<T>(list: T[], item: T): void {
  list.unshift(item);
  if (list.length > MAX_EVENTS) {
    list.length = MAX_EVENTS;
  }
}

const modelQuotaCooldowns = new Map<string, number>();

export function isQuotaCooldownActive(
  cooldownWindowMs: number = AI_RUNTIME_POLICY.quotaCooldownMs,
  model?: string
): boolean {
  if (model) {
    const untilMs = modelQuotaCooldowns.get(model) ?? 0;
    return untilMs > Date.now();
  }
  const lastAt = cumulativeCounters.lastQuotaLimitedAtMs;
  if (lastAt === 0) {
    return false;
  }
  return Date.now() - lastAt < cooldownWindowMs;
}

export function getQuotaCooldownRemainingMs(
  cooldownWindowMs: number = AI_RUNTIME_POLICY.quotaCooldownMs,
  model?: string
): number {
  if (model) {
    const untilMs = modelQuotaCooldowns.get(model) ?? 0;
    const remaining = untilMs - Date.now();
    return remaining > 0 ? remaining : 0;
  }
  const lastAt = cumulativeCounters.lastQuotaLimitedAtMs;
  if (lastAt === 0) return 0;
  const remaining = cooldownWindowMs - (Date.now() - lastAt);
  return remaining > 0 ? remaining : 0;
}

// --- Sliding-Window Rate Limiter ---
const MAX_TRACKED_CALLERS = 500;
const globalRequestTimestamps: number[] = [];
const callerRequestTimestamps = new Map<string, number[]>();

function pruneWindow(timestamps: number[], cutoffMs: number): number[] {
  let idx = 0;
  while (idx < timestamps.length && timestamps[idx] < cutoffMs) {
    idx += 1;
  }
  return idx > 0 ? timestamps.slice(idx) : timestamps;
}

function pruneStaleCallerBuckets(cutoffMs: number): void {
  for (const [uid, timestamps] of callerRequestTimestamps.entries()) {
    const fresh = pruneWindow(timestamps, cutoffMs);
    if (fresh.length === 0) {
      callerRequestTimestamps.delete(uid);
    } else if (fresh.length !== timestamps.length) {
      callerRequestTimestamps.set(uid, fresh);
    }
  }
}

export function consumeRateLimitSlot(
  callerUid?: string,
  limits?: {
    windowMs?: number;
    globalMax?: number;
    perCallerMax?: number;
    bypassCooldown?: boolean;
    model?: string;
  }
): void {
  const now = Date.now();
  const windowMs = limits?.windowMs ?? AI_RUNTIME_POLICY.rateLimitWindowMs;
  const globalMax = limits?.globalMax ?? AI_RUNTIME_POLICY.globalRequestsPerMinute;
  const perCallerMax = limits?.perCallerMax ?? AI_RUNTIME_POLICY.perCallerRequestsPerMinute;

  if (!limits?.bypassCooldown && isQuotaCooldownActive(AI_RUNTIME_POLICY.quotaCooldownMs, limits?.model)) {
    const waitMs = getQuotaCooldownRemainingMs(AI_RUNTIME_POLICY.quotaCooldownMs, limits?.model);
    cumulativeCounters.localRateLimitRejections += 1;
    throw new QuotaRateLimitError(
      `AI service is in a temporary quota protection cooldown (${Math.ceil(waitMs / 1000)}s remaining). Please retry shortly.`,
      waitMs
    );
  }

  const cutoff = now - windowMs;
  const freshGlobal = pruneWindow(globalRequestTimestamps, cutoff);
  globalRequestTimestamps.length = 0;
  globalRequestTimestamps.push(...freshGlobal);

  if (globalRequestTimestamps.length >= globalMax) {
    const oldest = globalRequestTimestamps[0] ?? now;
    const retryAfterMs = Math.max(1000, windowMs - (now - oldest));
    cumulativeCounters.localRateLimitRejections += 1;
    throw new QuotaRateLimitError(
      'Server-wide AI request rate limit reached. Please wait a moment and retry.',
      retryAfterMs
    );
  }

  if (callerRequestTimestamps.size > 100) {
    pruneStaleCallerBuckets(cutoff);
  }

  const normalizedCaller = callerUid?.trim();
  if (normalizedCaller) {
    const existing = callerRequestTimestamps.get(normalizedCaller) ?? [];
    const freshCaller = pruneWindow(existing, cutoff);
    if (freshCaller.length >= perCallerMax) {
      callerRequestTimestamps.delete(normalizedCaller);
      callerRequestTimestamps.set(normalizedCaller, freshCaller);
      const oldest = freshCaller[0] ?? now;
      const retryAfterMs = Math.max(1000, windowMs - (now - oldest));
      cumulativeCounters.localRateLimitRejections += 1;
      throw new QuotaRateLimitError(
        'Too many AI requests from your session in the last minute. Please wait briefly before retrying.',
        retryAfterMs
      );
    }
    freshCaller.push(now);
    if (!callerRequestTimestamps.has(normalizedCaller) && callerRequestTimestamps.size >= MAX_TRACKED_CALLERS) {
      pruneStaleCallerBuckets(cutoff);
      while (callerRequestTimestamps.size >= MAX_TRACKED_CALLERS) {
        const oldestUid = callerRequestTimestamps.keys().next().value;
        if (oldestUid === undefined) break;
        callerRequestTimestamps.delete(oldestUid);
      }
    }
    callerRequestTimestamps.delete(normalizedCaller);
    callerRequestTimestamps.set(normalizedCaller, freshCaller);
  }

  globalRequestTimestamps.push(now);
}

export function getTrackedCallerCountForTesting(): number {
  return callerRequestTimestamps.size;
}

export function resetRateLimiterForTesting(): void {
  globalRequestTimestamps.length = 0;
  callerRequestTimestamps.clear();
  modelQuotaCooldowns.clear();
  cumulativeCounters.lastQuotaLimitedAtMs = 0;
}

export function recordGeminiRequestTelemetry(params: {
  operation: string;
  model: string;
  latencyMs: number;
  statusCode: number | null;
  outcome: 'success' | 'quota_limited' | 'error';
  errorMessage?: string;
}): void {
  const safeLatency = Math.max(0, Math.round(params.latencyMs));
  cumulativeCounters.totalGeminiRequests += 1;
  cumulativeCounters.totalLatencyMs += safeLatency;

  if (params.outcome === 'success') {
    cumulativeCounters.succeededGeminiRequests += 1;
  } else {
    cumulativeCounters.failedGeminiRequests += 1;
    if (params.outcome === 'quota_limited' || params.statusCode === 429) {
      const nowMs = Date.now();
      const isDailyCap = /per day|PerDay|daily/i.test(params.errorMessage ?? '');
      const modelCooldownMs = isDailyCap
        ? Math.max(AI_RUNTIME_POLICY.quotaCooldownMs, 5 * 60 * 1000)
        : AI_RUNTIME_POLICY.quotaCooldownMs;
      cumulativeCounters.quotaLimitedCount += 1;
      cumulativeCounters.lastQuotaLimitedAtMs = nowMs;
      modelQuotaCooldowns.set(params.model, nowMs + modelCooldownMs);
    }

    if (params.statusCode === 403) {
      cumulativeCounters.http403 += 1;
    } else if (params.statusCode === 404) {
      cumulativeCounters.http404 += 1;
    } else if (params.statusCode === 429) {
      cumulativeCounters.http429 += 1;
    } else if (params.statusCode !== null && params.statusCode >= 500) {
      cumulativeCounters.http5xx += 1;
    } else {
      cumulativeCounters.otherErrors += 1;
    }
  }

  pushBounded(recentGeminiRequests, {
    id: `gem_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    timestamp: new Date().toISOString(),
    operation: params.operation.slice(0, 80),
    model: params.model.slice(0, 80),
    latencyMs: safeLatency,
    statusCode: params.statusCode,
    outcome: params.outcome,
    ...(params.errorMessage ? { errorMessage: params.errorMessage.slice(0, 220) } : {}),
  });
}

export async function trackedGeminiCall<T>(
  operation: string,
  model: string,
  fn: () => Promise<T>
): Promise<T> {
  const started = Date.now();
  try {
    const result = await fn();
    recordGeminiRequestTelemetry({
      operation,
      model,
      latencyMs: Date.now() - started,
      statusCode: 200,
      outcome: 'success',
    });
    return result;
  } catch (error) {
    const details = extractGeminiErrorDetails(error);
    const isQuota =
      details.statusCode === 429 ||
      /quota|rate limit|resource exhausted/i.test(details.message);
    recordGeminiRequestTelemetry({
      operation,
      model,
      latencyMs: Date.now() - started,
      statusCode: details.statusCode,
      outcome: isQuota ? 'quota_limited' : 'error',
      errorMessage: details.message,
    });
    throw error;
  }
}

export function isTransientAiError(error: unknown): boolean {
  if (error instanceof QuotaRateLimitError) return false;
  const details = extractGeminiErrorDetails(error);
  if (details.statusCode !== null) {
    if (details.statusCode === 429 || details.statusCode >= 500) {
      return true;
    }
    if (details.statusCode >= 400 && details.statusCode < 500) {
      return false;
    }
  }
  return /timeout|timed out|econnreset|etimedout|socket hang up|fetch failed|temporarily unavailable|overloaded|503/i.test(
    details.message
  );
}

export async function executeWithRetry<T>(params: {
  operation: string;
  model: string;
  callerUid?: string;
  maxRetries?: number;
  baseDelayMs?: number;
  maxDelayMs?: number;
  skipRateLimit?: boolean;
  fn: (attempt: number) => Promise<T>;
}): Promise<T> {
  const maxRetries = params.maxRetries ?? AI_RUNTIME_POLICY.maxRetries;
  const baseDelayMs = params.baseDelayMs ?? AI_RUNTIME_POLICY.retryBaseDelayMs;
  const maxDelayMs = params.maxDelayMs ?? AI_RUNTIME_POLICY.retryMaxDelayMs;

  let lastError: unknown;
  for (let attempt = 0; attempt <= maxRetries; attempt += 1) {
    if (!params.skipRateLimit) {
      consumeRateLimitSlot(params.callerUid, { model: params.model });
    }

    try {
      return await trackedGeminiCall(params.operation, params.model, () => params.fn(attempt));
    } catch (error) {
      lastError = error;
      const canRetry = attempt < maxRetries && isTransientAiError(error);
      if (!canRetry) {
        throw error;
      }

      cumulativeCounters.retriesAttempted += 1;
      const jitter = 0.75 + Math.random() * 0.5;
      const delayMs = Math.min(maxDelayMs, Math.round(baseDelayMs * Math.pow(2, attempt) * jitter));
      await new Promise((resolve) => setTimeout(resolve, delayMs));
    }
  }

  throw lastError;
}

// --- Deterministic SHA-256 AI Result Cache & In-Flight Deduplication ---
interface CachedEntry {
  value: unknown;
  expiresAtMs: number;
  createdAtMs: number;
}

const aiResultCache = new Map<string, CachedEntry>();
const inflightComputations = new Map<string, Promise<unknown>>();

function canonicalizeValue(value: unknown): unknown {
  if (value === null || value === undefined) return value;
  if (Array.isArray(value)) return value.map(canonicalizeValue);
  if (typeof value === 'object') {
    const sorted: Record<string, unknown> = {};
    for (const key of Object.keys(value as Record<string, unknown>).sort()) {
      const prop = (value as Record<string, unknown>)[key];
      if (prop !== undefined) {
        sorted[key] = canonicalizeValue(prop);
      }
    }
    return sorted;
  }
  return value;
}

export function computeStableCacheKey(namespace: string, keyMaterial: unknown): string {
  const serialized =
    typeof keyMaterial === 'string'
      ? keyMaterial
      : JSON.stringify(canonicalizeValue(keyMaterial));
  const digest = createHash('sha256').update(`${namespace}:${serialized}`).digest('hex');
  return `${namespace}:${digest}`;
}

export function getCachedAiResult<T>(cacheKey: string): T | null {
  const entry = aiResultCache.get(cacheKey);
  if (!entry) return null;
  if (Date.now() > entry.expiresAtMs) {
    aiResultCache.delete(cacheKey);
    return null;
  }
  // Refresh LRU order on read
  aiResultCache.delete(cacheKey);
  aiResultCache.set(cacheKey, entry);
  return entry.value as T;
}

export function setCachedAiResult<T>(cacheKey: string, value: T, ttlMs: number): void {
  if (ttlMs <= 0) return;
  if (aiResultCache.size >= AI_RUNTIME_POLICY.cacheMaxEntries) {
    const oldestKey = aiResultCache.keys().next().value;
    if (oldestKey !== undefined) {
      aiResultCache.delete(oldestKey);
    }
  }
  aiResultCache.set(cacheKey, {
    value,
    createdAtMs: Date.now(),
    expiresAtMs: Date.now() + ttlMs,
  });
}

export async function getOrComputeCached<T>(params: {
  namespace: string;
  keyMaterial: unknown;
  ttlMs: number;
  bypassCache?: boolean;
  compute: () => Promise<T>;
}): Promise<{ data: T; cacheHit: boolean }> {
  const cacheKey = computeStableCacheKey(params.namespace, params.keyMaterial);

  if (!params.bypassCache) {
    const cached = getCachedAiResult<T>(cacheKey);
    if (cached !== null) {
      cumulativeCounters.cacheHits += 1;
      return { data: cached, cacheHit: true };
    }

    const existingFlight = inflightComputations.get(cacheKey);
    if (existingFlight) {
      cumulativeCounters.inflightCoalescedHits += 1;
      const data = (await existingFlight) as T;
      return { data, cacheHit: true };
    }
  }

  cumulativeCounters.cacheMisses += 1;
  const promise = params
    .compute()
    .then((result) => {
      setCachedAiResult(cacheKey, result, params.ttlMs);
      return result;
    })
    .finally(() => {
      inflightComputations.delete(cacheKey);
    });

  inflightComputations.set(cacheKey, promise);
  const data = await promise;
  return { data, cacheHit: false };
}

export function clearAiCacheForTesting(): void {
  aiResultCache.clear();
  inflightComputations.clear();
}

export function getAiRuntimeCacheStats() {
  return {
    entriesCount: aiResultCache.size,
    inflightCount: inflightComputations.size,
    cacheHits: cumulativeCounters.cacheHits,
    cacheMisses: cumulativeCounters.cacheMisses,
    inflightCoalescedHits: cumulativeCounters.inflightCoalescedHits,
    retriesAttempted: cumulativeCounters.retriesAttempted,
    localRateLimitRejections: cumulativeCounters.localRateLimitRejections,
  };
}

export function recordFailedExtractionTelemetry(params: {
  adapter: DiscoveryAdapterType | 'job_verification' | 'feed_inspect';
  sourceName: string;
  sourceUrl: string;
  httpStatus: number | null;
  reason: string;
}): void {
  cumulativeCounters.totalFailedExtractions += 1;

  if (params.httpStatus === 403) {
    cumulativeCounters.http403 += 1;
  } else if (params.httpStatus === 404) {
    cumulativeCounters.http404 += 1;
  } else if (params.httpStatus === 429) {
    cumulativeCounters.http429 += 1;
  } else if (params.httpStatus !== null && params.httpStatus >= 500) {
    cumulativeCounters.http5xx += 1;
  } else if (params.httpStatus !== null && params.httpStatus >= 400) {
    cumulativeCounters.otherErrors += 1;
  }

  pushBounded(recentFailedExtractions, {
    id: `ext_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    timestamp: new Date().toISOString(),
    adapter: params.adapter,
    sourceName: params.sourceName.slice(0, 120),
    sourceUrl: params.sourceUrl.slice(0, 300),
    httpStatus: params.httpStatus,
    reason: params.reason.slice(0, 260),
  });
}

export function getAdminMonitoringSnapshot(): AdminMonitoringSnapshot {
  const { primaryModel } = getGeminiConfig();
  const avgLatency =
    cumulativeCounters.totalGeminiRequests > 0
      ? Math.round(cumulativeCounters.totalLatencyMs / cumulativeCounters.totalGeminiRequests)
      : 0;

  let quotaHealthStatus: AdminMonitoringSnapshot['quotaHealthStatus'] = 'idle';
  if (
    cumulativeCounters.quotaLimitedCount > 0 ||
    cumulativeCounters.http429 > 0 ||
    cumulativeCounters.localRateLimitRejections > 0
  ) {
    quotaHealthStatus = 'quota_warning';
  } else if (
    cumulativeCounters.totalGeminiRequests > 0 &&
    cumulativeCounters.failedGeminiRequests > cumulativeCounters.succeededGeminiRequests
  ) {
    quotaHealthStatus = 'degraded';
  } else if (cumulativeCounters.totalGeminiRequests > 0) {
    quotaHealthStatus = 'healthy';
  }

  return {
    generatedAt: new Date().toISOString(),
    serverStartedAt,
    geminiConfigured: isGeminiConfigured(),
    configuredModel: primaryModel,
    quotaHealthStatus,
    totals: {
      totalGeminiRequests: cumulativeCounters.totalGeminiRequests,
      succeededGeminiRequests: cumulativeCounters.succeededGeminiRequests,
      failedGeminiRequests: cumulativeCounters.failedGeminiRequests,
      quotaLimitedCount: cumulativeCounters.quotaLimitedCount,
      averageLatencyMs: avgLatency,
      totalFailedExtractions: cumulativeCounters.totalFailedExtractions,
    },
    httpErrorCounts: {
      http403: cumulativeCounters.http403,
      http404: cumulativeCounters.http404,
      http429: cumulativeCounters.http429,
      http5xx: cumulativeCounters.http5xx,
      other: cumulativeCounters.otherErrors,
    },
    recentGeminiRequests: [...recentGeminiRequests],
    recentFailedExtractions: [...recentFailedExtractions],
  };
}
