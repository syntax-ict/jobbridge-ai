import { createHash } from 'node:crypto';
import type express from 'express';
import type { AuthenticatedRequest } from './authorization.ts';

export interface HttpRateLimiterOptions {
  windowMs: number;
  maxRequests: number;
  keyPrefix?: string;
  skipPaths?: string[];
  message?: string;
}

const MAX_TRACKED_KEYS = 1000;

function extractClientKey(req: AuthenticatedRequest, keyPrefix: string): string {
  if (req.authUser?.uid) {
    return `${keyPrefix}:uid:${req.authUser.uid}`;
  }
  const authHeader = req.headers.authorization;
  if (typeof authHeader === 'string' && authHeader.startsWith('Bearer ') && authHeader.length > 16) {
    const tokenDigest = createHash('sha256').update(authHeader.slice(7)).digest('hex').slice(0, 16);
    const ip = req.ip || req.socket?.remoteAddress || 'unknown';
    return `${keyPrefix}:tok:${ip}:${tokenDigest}`;
  }
  const ip = req.ip || req.socket?.remoteAddress || 'unknown';
  return `${keyPrefix}:ip:${ip}`;
}

export function createHttpRateLimiter(options: HttpRateLimiterOptions): express.RequestHandler {
  const buckets = new Map<string, number[]>();
  const skipSet = new Set(options.skipPaths ?? []);
  const keyPrefix = options.keyPrefix ?? 'api';

  return (req: AuthenticatedRequest, res, next) => {
    if (skipSet.has(req.path)) {
      next();
      return;
    }

    const now = Date.now();
    const cutoff = now - options.windowMs;
    const key = extractClientKey(req, keyPrefix);

    const existing = buckets.get(key) ?? [];
    let firstValid = 0;
    while (firstValid < existing.length && existing[firstValid] < cutoff) {
      firstValid += 1;
    }
    const fresh = firstValid > 0 ? existing.slice(firstValid) : [...existing];

    if (fresh.length >= options.maxRequests) {
      const oldest = fresh[0] ?? now;
      const retryAfterSec = Math.max(1, Math.ceil((options.windowMs - (now - oldest)) / 1000));
      res.setHeader('Retry-After', String(retryAfterSec));
      res.setHeader('X-RateLimit-Limit', String(options.maxRequests));
      res.setHeader('X-RateLimit-Remaining', '0');
      res.status(429).json({
        error:
          options.message ||
          'Too many requests in a short period. Please pause briefly and try again.',
      });
      return;
    }

    fresh.push(now);
    if (!buckets.has(key) && buckets.size >= MAX_TRACKED_KEYS) {
      for (const [k, list] of buckets.entries()) {
        if (list.length === 0 || list[list.length - 1] < cutoff) {
          buckets.delete(k);
        }
        if (buckets.size < MAX_TRACKED_KEYS) break;
      }
      if (buckets.size >= MAX_TRACKED_KEYS) {
        const oldestKey = buckets.keys().next().value;
        if (oldestKey !== undefined) {
          buckets.delete(oldestKey);
        }
      }
    }
    buckets.delete(key);
    buckets.set(key, fresh);

    res.setHeader('X-RateLimit-Limit', String(options.maxRequests));
    res.setHeader('X-RateLimit-Remaining', String(Math.max(0, options.maxRequests - fresh.length)));
    next();
  };
}
