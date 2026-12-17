import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { NextFunction, Request, Response } from 'express';
import { ADMIN_BOOTSTRAP_EMAIL } from '../../src/shared/constants.ts';
import type { UserRole } from '../../src/shared/types.ts';

export interface VerifiedAuthUser {
  uid: string;
  email: string | null;
  emailVerified: boolean;
  role: UserRole;
  rawIdToken: string;
}

export interface AuthenticatedRequest extends Request {
  authUser?: VerifiedAuthUser;
}

export interface ApplicationSubmissionCheck {
  applicantUid: string;
  requestingUid: string;
  applicantApproved: boolean;
  applicantApprovedAt?: string;
}

interface CertCache {
  certs: Record<string, string>;
  expiresAt: number;
}

let certCache: CertCache | null = null;

function readFirebaseConfig(): { projectId: string; firestoreDatabaseId: string } {
  const configPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
  const raw = fs.readFileSync(configPath, 'utf-8');
  const parsed = JSON.parse(raw) as { projectId?: string; firestoreDatabaseId?: string };
  if (!parsed.projectId) {
    throw new Error('Firebase projectId is missing in firebase-applet-config.json');
  }
  return {
    projectId: parsed.projectId,
    firestoreDatabaseId: parsed.firestoreDatabaseId || '(default)',
  };
}

async function getFirebasePublicCerts(): Promise<Record<string, string>> {
  const now = Date.now();
  if (certCache && certCache.expiresAt > now) {
    return certCache.certs;
  }

  const response = await fetch(
    'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com'
  );
  if (!response.ok) {
    throw new Error(`Failed to retrieve Firebase public certificates (${response.status})`);
  }

  const cacheControl = response.headers.get('cache-control') || '';
  const maxAgeMatch = /max-age=(\d+)/.exec(cacheControl);
  const maxAgeSeconds = maxAgeMatch ? Number(maxAgeMatch[1]) : 3600;

  const certs = (await response.json()) as Record<string, string>;
  certCache = {
    certs,
    expiresAt: now + maxAgeSeconds * 1000,
  };
  return certs;
}

function decodeBase64UrlJson<T>(segment: string): T {
  const normalized = segment.replace(/-/g, '+').replace(/_/g, '/');
  const padded = normalized.padEnd(normalized.length + ((4 - (normalized.length % 4)) % 4), '=');
  return JSON.parse(Buffer.from(padded, 'base64').toString('utf-8')) as T;
}

function getConfiguredAdminEmails(): Set<string> {
  const envList = (process.env.ADMIN_EMAILS || '')
    .split(',')
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
  return new Set([ADMIN_BOOTSTRAP_EMAIL.toLowerCase(), ...envList]);
}

async function resolveTrustedServerRole(
  uid: string,
  email: string | null,
  emailVerified: boolean,
  rawIdToken: string
): Promise<UserRole> {
  if (!emailVerified) {
    return 'applicant';
  }

  const adminEmails = getConfiguredAdminEmails();
  if (email && adminEmails.has(email.toLowerCase())) {
    return 'admin';
  }

  // Verify immutable /admins/{uid} registry via Firestore REST API using verified caller token
  try {
    const { projectId, firestoreDatabaseId } = readFirebaseConfig();
    const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/databases/${encodeURIComponent(firestoreDatabaseId)}/documents/admins/${encodeURIComponent(uid)}`;
    const res = await fetch(url, {
      headers: { Authorization: `Bearer ${rawIdToken}` },
    });
    if (res.ok) {
      return 'admin';
    }
  } catch {
    // Default safely to applicant when admin record is absent or unreachable
  }

  return 'applicant';
}

export async function verifyFirebaseIdToken(idToken: string): Promise<VerifiedAuthUser> {
  const parts = idToken.split('.');
  if (parts.length !== 3 || !parts[0] || !parts[1] || !parts[2]) {
    throw new Error('Malformed bearer token');
  }

  const [headerSeg, payloadSeg, signatureSeg] = parts;
  const header = decodeBase64UrlJson<{ alg?: string; kid?: string }>(headerSeg);
  const payload = decodeBase64UrlJson<{
    aud?: string;
    iss?: string;
    sub?: string;
    exp?: number;
    iat?: number;
    email?: string;
    email_verified?: boolean;
  }>(payloadSeg);

  if (
    !header ||
    typeof header !== 'object' ||
    Array.isArray(header) ||
    !payload ||
    typeof payload !== 'object' ||
    Array.isArray(payload)
  ) {
    throw new Error('Malformed bearer token payload');
  }

  if (header.alg !== 'RS256' || !header.kid) {
    throw new Error('Invalid token signature algorithm or key ID');
  }

  const certs = await getFirebasePublicCerts();
  const pem = certs[header.kid];
  if (!pem) {
    throw new Error('Unknown signing certificate key ID');
  }

  const verifier = crypto.createVerify('RSA-SHA256');
  verifier.update(`${headerSeg}.${payloadSeg}`);
  verifier.end();

  const normalizedSig = signatureSeg.replace(/-/g, '+').replace(/_/g, '/');
  const paddedSig = normalizedSig.padEnd(
    normalizedSig.length + ((4 - (normalizedSig.length % 4)) % 4),
    '='
  );
  const signatureBuffer = Buffer.from(paddedSig, 'base64');

  const isSignatureValid = verifier.verify(pem, signatureBuffer);
  if (!isSignatureValid) {
    throw new Error('Token signature verification failed');
  }

  const { projectId } = readFirebaseConfig();
  const nowSeconds = Math.floor(Date.now() / 1000);

  if (payload.aud !== projectId) {
    throw new Error('Token audience mismatch');
  }
  if (payload.iss !== `https://securetoken.google.com/${projectId}`) {
    throw new Error('Token issuer mismatch');
  }
  if (!payload.sub || typeof payload.sub !== 'string' || payload.sub.length > 128) {
    throw new Error('Invalid token subject');
  }
  if (!payload.exp || payload.exp <= nowSeconds) {
    throw new Error('Token has expired');
  }
  if (!payload.iat || payload.iat > nowSeconds + 300) {
    throw new Error('Token issued-at timestamp invalid');
  }

  const email = payload.email ?? null;
  const emailVerified = payload.email_verified === true;
  const role = await resolveTrustedServerRole(payload.sub, email, emailVerified, idToken);

  return {
    uid: payload.sub,
    email,
    emailVerified,
    role,
    rawIdToken: idToken,
  };
}

async function authenticateBearer(req: AuthenticatedRequest): Promise<VerifiedAuthUser> {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    throw new Error('Authentication required. Missing Bearer token.');
  }
  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) {
    throw new Error('Authentication required. Empty Bearer token.');
  }
  return verifyFirebaseIdToken(token);
}

export async function requireAnySignedInAuth(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    req.authUser = await authenticateBearer(req);
    next();
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Invalid authentication token';
    res.status(401).json({ error: message });
  }
}

export async function requireVerifiedAuth(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const user = await authenticateBearer(req);
    if (!user.emailVerified) {
      res.status(403).json({ error: 'A verified email account is required.' });
      return;
    }
    req.authUser = user;
    next();
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Invalid authentication token';
    res.status(401).json({ error: message });
  }
}

export async function requireAdminRole(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const user = await authenticateBearer(req);
    if (!user.emailVerified) {
      res.status(403).json({ error: 'Email verification is required for administrator access.' });
      return;
    }
    if (user.role !== 'admin') {
      res.status(403).json({ error: 'Administrator role authorization required.' });
      return;
    }
    req.authUser = user;
    next();
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Invalid authentication token';
    res.status(401).json({ error: message });
  }
}

export function assertApplicantOwnership(
  authUser: VerifiedAuthUser | undefined,
  targetUid: string | undefined,
  options: { allowAdmin?: boolean } = {}
): { allowed: true } | { allowed: false; statusCode: number; reason: string } {
  if (!authUser) {
    return { allowed: false, statusCode: 401, reason: 'Authentication required.' };
  }
  if (options.allowAdmin && authUser.role === 'admin') {
    return { allowed: true };
  }
  if (!targetUid || targetUid !== authUser.uid) {
    return {
      allowed: false,
      statusCode: 403,
      reason: 'Cross-user resource access is prohibited.',
    };
  }
  return { allowed: true };
}

/**
 * Enforces explicit human-in-the-loop applicant approval before any job application submission.
 */
export function verifyExplicitApplicantApproval(
  check: ApplicationSubmissionCheck
): { authorized: true } | { authorized: false; reason: string } {
  if (check.applicantUid !== check.requestingUid) {
    return {
      authorized: false,
      reason: 'Only the verified applicant may authorize their own job application.',
    };
  }
  if (!check.applicantApproved || !check.applicantApprovedAt) {
    return {
      authorized: false,
      reason:
        'Application cannot be submitted without explicit applicant review and approval.',
    };
  }
  return { authorized: true };
}

export class FirestoreAuthorityError extends Error {
  statusCode: number;
  constructor(message: string, statusCode = 403) {
    super(message);
    this.name = 'FirestoreAuthorityError';
    this.statusCode = statusCode;
  }
}

type FetchLike = (input: string, init?: RequestInit) => Promise<globalThis.Response>;

interface FirestoreValueNode {
  nullValue?: null;
  booleanValue?: boolean;
  integerValue?: string;
  doubleValue?: number;
  timestampValue?: string;
  stringValue?: string;
  arrayValue?: { values?: FirestoreValueNode[] };
  mapValue?: { fields?: Record<string, FirestoreValueNode> };
}

function decodeFirestoreValue(node: FirestoreValueNode | undefined): unknown {
  if (!node || typeof node !== 'object') return undefined;
  if ('nullValue' in node) return null;
  if ('booleanValue' in node) return Boolean(node.booleanValue);
  if ('integerValue' in node) return Number(node.integerValue);
  if ('doubleValue' in node) return Number(node.doubleValue);
  if ('timestampValue' in node) return String(node.timestampValue);
  if ('stringValue' in node) return String(node.stringValue);
  if ('arrayValue' in node) {
    const values = node.arrayValue?.values ?? [];
    return values.map((v) => decodeFirestoreValue(v));
  }
  if ('mapValue' in node) {
    return decodeFirestoreFields(node.mapValue?.fields);
  }
  return undefined;
}

export function decodeFirestoreFields(
  fields: Record<string, FirestoreValueNode> | undefined
): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  if (!fields) return out;
  for (const [key, value] of Object.entries(fields)) {
    out[key] = decodeFirestoreValue(value);
  }
  return out;
}

const VALID_DOC_ID_RE = /^[a-zA-Z0-9_-]{1,128}$/;

export async function fetchFirestoreDocumentAsCaller(
  collectionName: string,
  docId: string,
  rawIdToken: string,
  fetcher: FetchLike = fetch
): Promise<{ exists: true; data: Record<string, unknown> } | { exists: false }> {
  if (!VALID_DOC_ID_RE.test(docId)) {
    throw new FirestoreAuthorityError('Invalid document identifier.', 400);
  }
  if (!rawIdToken) {
    throw new FirestoreAuthorityError('Missing caller authentication token.', 401);
  }

  const { projectId, firestoreDatabaseId } = readFirebaseConfig();
  const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/databases/${encodeURIComponent(firestoreDatabaseId)}/documents/${encodeURIComponent(collectionName)}/${encodeURIComponent(docId)}`;

  let res: globalThis.Response;
  try {
    res = await fetcher(url, {
      headers: { Authorization: `Bearer ${rawIdToken}` },
    });
  } catch {
    throw new FirestoreAuthorityError(
      `Unable to verify authoritative ${collectionName} record in Firestore.`,
      503
    );
  }

  if (res.status === 404) {
    return { exists: false };
  }
  if (!res.ok) {
    throw new FirestoreAuthorityError(
      `Access to authoritative ${collectionName} record denied or unavailable (HTTP ${res.status}).`,
      res.status === 401 ? 401 : 403
    );
  }

  const json = (await res.json()) as { fields?: Record<string, FirestoreValueNode> };
  return {
    exists: true,
    data: decodeFirestoreFields(json.fields),
  };
}

export async function verifyAuthoritativeApplicantConsent(
  authUser: VerifiedAuthUser,
  targetUid: string,
  options?: { fetcher?: FetchLike }
): Promise<Record<string, unknown>> {
  const doc = await fetchFirestoreDocumentAsCaller(
    'applicants',
    targetUid,
    authUser.rawIdToken,
    options?.fetcher
  );
  if (!doc.exists) {
    throw new FirestoreAuthorityError(
      'Confirmed adult applicant profile was not found in Firestore. Complete Applicant Registration before using this feature.',
      403
    );
  }
  if (doc.data.isAdultConfirmed !== true || doc.data.aiProcessingConsent !== true) {
    throw new FirestoreAuthorityError(
      'Confirmed 18+ adult status and explicit AI processing consent must be active in your stored Firestore profile.',
      403
    );
  }
  return doc.data;
}

export async function resolveAuthoritativeJobStatuses(
  authUser: VerifiedAuthUser,
  jobIds: string[],
  options?: { fetcher?: FetchLike }
): Promise<Map<string, 'verified' | 'under_review' | 'archived'>> {
  const uniqueIds = Array.from(new Set(jobIds.filter((id) => VALID_DOC_ID_RE.test(id)))).slice(0, 60);
  const entries = await Promise.all(
    uniqueIds.map(async (jobId) => {
      try {
        const doc = await fetchFirestoreDocumentAsCaller(
          'jobs',
          jobId,
          authUser.rawIdToken,
          options?.fetcher
        );
        if (!doc.exists) {
          return [jobId, 'under_review'] as const;
        }
        const status = doc.data.verificationStatus;
        if (status === 'verified' || status === 'under_review' || status === 'archived') {
          return [jobId, status] as const;
        }
        return [jobId, 'under_review'] as const;
      } catch {
        return [jobId, 'under_review'] as const;
      }
    })
  );
  return new Map(entries);
}

export async function verifyAuthoritativeJobVerified(
  authUser: VerifiedAuthUser,
  jobId: string,
  options?: { fetcher?: FetchLike }
): Promise<Record<string, unknown>> {
  const doc = await fetchFirestoreDocumentAsCaller(
    'jobs',
    jobId,
    authUser.rawIdToken,
    options?.fetcher
  );
  if (!doc.exists) {
    throw new FirestoreAuthorityError(
      'Selected vacancy record does not exist in Firestore. Only verified Firestore vacancies may be used.',
      403
    );
  }
  if (doc.data.verificationStatus !== 'verified') {
    throw new FirestoreAuthorityError(
      `Selected vacancy is currently "${String(doc.data.verificationStatus ?? 'unverified')}". Only administrator-verified vacancies may be used.`,
      403
    );
  }
  return doc.data;
}

export async function verifyAuthoritativeApplicationForSubmission(
  authUser: VerifiedAuthUser,
  params: { applicationId: string; jobId: string; applicantUid: string },
  options?: { fetcher?: FetchLike }
): Promise<void> {
  if (params.applicantUid !== authUser.uid) {
    throw new FirestoreAuthorityError(
      'Only the verified applicant may authorize and submit their own job application.',
      403
    );
  }

  const [, appDoc, jobDoc] = await Promise.all([
    verifyAuthoritativeApplicantConsent(authUser, authUser.uid, options),
    fetchFirestoreDocumentAsCaller(
      'applications',
      params.applicationId,
      authUser.rawIdToken,
      options?.fetcher
    ),
    fetchFirestoreDocumentAsCaller(
      'jobs',
      params.jobId,
      authUser.rawIdToken,
      options?.fetcher
    ),
  ]);

  if (!appDoc.exists) {
    throw new FirestoreAuthorityError(
      'Application record does not exist in Firestore. Prepare and approve your application before submitting.',
      403
    );
  }
  if (appDoc.data.applicantUid !== authUser.uid || appDoc.data.jobId !== params.jobId) {
    throw new FirestoreAuthorityError(
      'Application record ownership or job linkage mismatch in Firestore.',
      403
    );
  }
  if (
    appDoc.data.applicantApproved !== true ||
    typeof appDoc.data.applicantApprovedAt !== 'string' ||
    !appDoc.data.applicantApprovedAt
  ) {
    throw new FirestoreAuthorityError(
      'Application cannot be submitted without stored explicit applicant review and approval in Firestore.',
      403
    );
  }
  const storedStatus = appDoc.data.status;
  if (storedStatus !== 'approved' && storedStatus !== 'submission_failed') {
    throw new FirestoreAuthorityError(
      `Application status in Firestore is "${String(storedStatus ?? 'unknown')}". Only approved applications can be submitted.`,
      403
    );
  }

  if (!jobDoc.exists || jobDoc.data.verificationStatus !== 'verified') {
    throw new FirestoreAuthorityError(
      'Vacancy is not verified in Firestore. Submissions are restricted to administrator-verified jobs.',
      403
    );
  }
}
