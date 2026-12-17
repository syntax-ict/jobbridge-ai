import { GoogleGenAI } from '@google/genai';
import {
  FALLBACK_GEMINI_MODEL,
  getConfiguredGeminiModel,
  getGeminiConfig,
  isValidGeminiModelId,
  type GeminiServerConfig,
} from './modelConfig.ts';

export {
  FALLBACK_GEMINI_MODEL,
  getConfiguredGeminiModel,
  getGeminiConfig,
  isValidGeminiModelId,
  type GeminiServerConfig,
};

export const DEFAULT_GEMINI_MODEL = getConfiguredGeminiModel();

let sharedClient: GoogleGenAI | null = null;

export function isGeminiConfigured(): boolean {
  return Boolean(process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY.trim().length > 0);
}

export function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || !apiKey.trim()) {
    throw new Error('GEMINI_API_KEY is not configured on the server.');
  }

  if (!sharedClient) {
    sharedClient = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
  }

  return sharedClient;
}

export function extractGeminiErrorDetails(error: unknown): {
  statusCode: number | null;
  message: string;
} {
  if (!error || typeof error !== 'object') {
    return { statusCode: null, message: String(error || 'Unknown Gemini API error') };
  }

  const errObj = error as {
    status?: number;
    statusCode?: number;
    code?: number | string;
    message?: string;
    cause?: { status?: number };
  };

  let statusCode: number | null =
    typeof errObj.status === 'number'
      ? errObj.status
      : typeof errObj.statusCode === 'number'
        ? errObj.statusCode
        : typeof errObj.code === 'number'
          ? errObj.code
          : typeof errObj.cause?.status === 'number'
            ? errObj.cause.status
            : null;

  const rawMessage = errObj.message ? String(errObj.message) : 'Unknown Gemini API error';

  if (statusCode === null) {
    const statusMatch =
      /\b(400|401|403|404|429|500|502|503|504)\b/.exec(rawMessage) ||
      /"code"\s*:\s*(\d{3})/.exec(rawMessage);
    if (statusMatch) {
      statusCode = Number(statusMatch[1]);
    }
  }

  // Strip any accidental key or token fragments from upstream error strings
  const sanitizedMessage = rawMessage
    .replace(/AIza[0-9A-Za-z_-]{10,}/g, '[REDACTED_KEY]')
    .replace(/\bAQ\.[0-9A-Za-z_-]{10,}/g, '[REDACTED_TOKEN]')
    .replace(/\bBearer\s+[A-Za-z0-9._~+/=-]{6,}/gi, 'Bearer [REDACTED_TOKEN]')
    .replace(/\bsk-[A-Za-z0-9_-]{8,}/g, '[REDACTED_KEY]')
    .slice(0, 600);

  return { statusCode, message: sanitizedMessage };
}
