import { assertSafePublicUrl } from '../services/safePublicFetch.ts';

export { assertSafePublicUrl };

export const FORBIDDEN_CREDENTIAL_KEYS = new Set([
  'password',
  'portalpassword',
  'loginpassword',
  'loginsecret',
  'portalsecret',
  'sessioncookie',
  'cookies',
  'captchabypass',
  'bypasscaptcha',
  'bypasslogin',
  'autologin',
]);

export function detectForbiddenCredentialKeys(input: unknown, depth = 0): string | null {
  if (depth > 5 || !input || typeof input !== 'object') {
    return null;
  }
  if (Array.isArray(input)) {
    for (const item of input) {
      const hit = detectForbiddenCredentialKeys(item, depth + 1);
      if (hit) return hit;
    }
    return null;
  }
  for (const [key, value] of Object.entries(input as Record<string, unknown>)) {
    if (FORBIDDEN_CREDENTIAL_KEYS.has(key.toLowerCase())) {
      return key;
    }
    const nested = detectForbiddenCredentialKeys(value, depth + 1);
    if (nested) return nested;
  }
  return null;
}

export function collectZodErrors(
  issues: Array<{ path: PropertyKey[]; message: string }>
): Record<string, string> {
  const errors: Record<string, string> = {};
  for (const issue of issues) {
    const key = issue.path.map((p) => String(p)).join('.') || 'form';
    if (!errors[key]) {
      errors[key] = issue.message;
    }
  }
  return errors;
}
