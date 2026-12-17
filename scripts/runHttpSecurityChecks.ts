import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import express from 'express';
import { apiRouter } from '../server/routes/apiRouter.ts';
import { verifyFirebaseIdToken } from '../server/security/authorization.ts';
import { createHttpRateLimiter } from '../server/security/rateLimit.ts';

const BASE_URL = process.env.JOBBRIDGE_BASE_URL || 'http://127.0.0.1:3000';

function toBase64Url(value: string | Buffer): string {
  return Buffer.from(value)
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '');
}

function signSyntheticJwt(
  payload: Record<string, unknown>,
  privateKey: crypto.KeyObject,
  kid = 'synthetic-rsa-kid-1',
  alg = 'RS256'
): string {
  const headerSeg = toBase64Url(JSON.stringify({ alg, kid, typ: 'JWT' }));
  const payloadSeg = toBase64Url(JSON.stringify(payload));
  const signingInput = `${headerSeg}.${payloadSeg}`;
  const signer = crypto.createSign('RSA-SHA256');
  signer.update(signingInput);
  signer.end();
  const sigSeg = toBase64Url(signer.sign(privateKey));
  return `${signingInput}.${sigSeg}`;
}

const PROTECTED_ENDPOINTS: Array<{ method: 'GET' | 'POST'; path: string }> = [
  // Applicant & session routes (16)
  { method: 'GET', path: '/api/auth/session' },
  { method: 'POST', path: '/api/registration/validate' },
  { method: 'POST', path: '/api/profile/validate' },
  { method: 'POST', path: '/api/intelligence/readiness' },
  { method: 'POST', path: '/api/cv/analyze' },
  { method: 'POST', path: '/api/scoring/evaluate' },
  { method: 'POST', path: '/api/discovery/run' },
  { method: 'POST', path: '/api/verification/verify' },
  { method: 'POST', path: '/api/matching/evaluate' },
  { method: 'POST', path: '/api/matching/rank' },
  { method: 'POST', path: '/api/cv/tailor' },
  { method: 'POST', path: '/api/cv/export' },
  { method: 'POST', path: '/api/applications/prepare' },
  { method: 'POST', path: '/api/applications/validate' },
  { method: 'POST', path: '/api/applications/submit' },
  { method: 'POST', path: '/api/qa/evaluate' },
  // Admin routes (10)
  { method: 'POST', path: '/api/admin/sources/validate' },
  { method: 'POST', path: '/api/admin/jobs/validate' },
  { method: 'GET', path: '/api/admin/monitoring/summary' },
  { method: 'GET', path: '/api/admin/security/audit' },
  { method: 'POST', path: '/api/admin/jobs/moderation-validate' },
  { method: 'POST', path: '/api/admin/accounts/governance-validate' },
  { method: 'GET', path: '/api/admin/diagnostics/gemini/latest' },
  { method: 'POST', path: '/api/admin/diagnostics/gemini' },
  { method: 'POST', path: '/api/admin/discovery/inspect' },
  { method: 'POST', path: '/api/admin/jobs/import-url' },
];

async function runJwtBoundaryUnitChecks(): Promise<void> {
  const vectors: Array<{ label: string; token: string; expectedErrorPart: string }> = [
    {
      label: 'non-3-part token',
      token: 'not-a-jwt',
      expectedErrorPart: 'Malformed bearer token',
    },
    {
      label: 'empty header segment',
      token: `.${toBase64Url('{}')}.sig`,
      expectedErrorPart: 'Malformed bearer token',
    },
    {
      label: 'null JSON header',
      token: `${toBase64Url('null')}.${toBase64Url('{}')}.sig`,
      expectedErrorPart: 'Malformed bearer token payload',
    },
    {
      label: 'array JSON payload',
      token: `${toBase64Url('{"alg":"RS256","kid":"fake"}')}.${toBase64Url('[]')}.sig`,
      expectedErrorPart: 'Malformed bearer token payload',
    },
    {
      label: 'unsigned alg=none token',
      token: `${toBase64Url('{"alg":"none","kid":"fake"}')}.${toBase64Url('{"sub":"u1"}')}.sig`,
      expectedErrorPart: 'Invalid token signature algorithm or key ID',
    },
    {
      label: 'missing kid header',
      token: `${toBase64Url('{"alg":"RS256"}')}.${toBase64Url('{"sub":"u1"}')}.sig`,
      expectedErrorPart: 'Invalid token signature algorithm or key ID',
    },
    {
      label: 'unknown signing certificate kid',
      token: `${toBase64Url('{"alg":"RS256","kid":"unknown-kid-0000"}')}.${toBase64Url('{"sub":"u1"}')}.sig`,
      expectedErrorPart: 'Unknown signing certificate key ID',
    },
  ];

  for (const vector of vectors) {
    await assert.rejects(
      () => verifyFirebaseIdToken(vector.token),
      (err: unknown) => {
        assert.ok(err instanceof Error);
        assert.ok(
          err.message.includes(vector.expectedErrorPart),
          `Expected "${vector.label}" error to include "${vector.expectedErrorPart}", got "${err.message}"`
        );
        return true;
      }
    );
  }
  console.log(`PASS [JWT-UNIT] ${vectors.length}/${vectors.length} forged/malformed token vectors rejected.`);
}

async function runLiveHttpBoundaryChecks(): Promise<void> {
  // 1. HTML entry shell & security headers
  const rootRes = await fetch(`${BASE_URL}/`);
  assert.equal(rootRes.status, 200, `Expected GET / HTTP 200, got ${rootRes.status}`);
  assert.equal(rootRes.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(rootRes.headers.get('referrer-policy'), 'strict-origin-when-cross-origin');
  assert.equal(
    rootRes.headers.get('permissions-policy'),
    'camera=(), microphone=(), geolocation=()'
  );
  assert.equal(rootRes.headers.get('x-powered-by'), null);
  assert.notEqual(
    (rootRes.headers.get('x-frame-options') || '').toUpperCase(),
    'DENY',
    'X-Frame-Options must not be DENY in AI Studio iframe environment'
  );
  const rootHtml = await rootRes.text();
  assert.ok(rootHtml.includes('<title>JOBBRIDGE AI'), 'HTML entry missing JOBBRIDGE AI title');
  assert.ok(rootHtml.includes('<div id="root"></div>'), 'HTML entry missing React mount root');

  // 2. Public health check & unknown API 404
  const healthRes = await fetch(`${BASE_URL}/api/health`);
  assert.equal(healthRes.status, 200);
  assert.equal(healthRes.headers.get('cache-control'), 'no-store');
  const healthJson = (await healthRes.json()) as {
    status: string;
    service: string;
    minimumApplicantAge: number;
    autoSubmissionAllowed: boolean;
  };
  assert.equal(healthJson.status, 'ok');
  assert.equal(healthJson.service, 'jobbridge-ai-server');
  assert.equal(healthJson.minimumApplicantAge, 18);
  assert.equal(healthJson.autoSubmissionAllowed, false);

  const notFoundRes = await fetch(`${BASE_URL}/api/nonexistent-route`);
  assert.equal(notFoundRes.status, 404);
  assert.equal(notFoundRes.headers.get('cache-control'), 'no-store');
  assert.ok(notFoundRes.headers.get('x-ratelimit-limit'));
  const notFoundJson = (await notFoundRes.json()) as { error?: string };
  assert.equal(notFoundJson.error, 'API endpoint not found.');

  // 3. Global malformed JSON (400) & >1 MB payload rejection (413)
  const malformedRes = await fetch(`${BASE_URL}/api/nonexistent-route`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: '{"broken":',
  });
  assert.equal(malformedRes.status, 400);
  const malformedJson = (await malformedRes.json()) as { error?: string };
  assert.equal(malformedJson.error, 'Malformed JSON request payload.');

  const oversizedBody = JSON.stringify({ padding: 'x'.repeat(1_200_000) });
  const oversizedRes = await fetch(`${BASE_URL}/api/nonexistent-route`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: oversizedBody,
  });
  assert.equal(oversizedRes.status, 413);
  const oversizedJson = (await oversizedRes.json()) as { error?: string };
  assert.ok(oversizedJson.error?.includes('1 MB size limit'));

  // 4. All 26 protected endpoints reject unauthenticated and forged-token requests with 401
  const forgedToken = `${toBase64Url('{"alg":"none","kid":"forged"}')}.${toBase64Url('{"sub":"attacker","email":"admin@evil.test","email_verified":true}')}.forged`;

  for (const endpoint of PROTECTED_ENDPOINTS) {
    const unauthRes = await fetch(`${BASE_URL}${endpoint.path}`, {
      method: endpoint.method,
      headers: endpoint.method === 'POST' ? { 'Content-Type': 'application/json' } : undefined,
      body: endpoint.method === 'POST' ? '{}' : undefined,
    });
    assert.equal(
      unauthRes.status,
      401,
      `Unauthenticated ${endpoint.method} ${endpoint.path} returned ${unauthRes.status} instead of 401`
    );
    const unauthJson = (await unauthRes.json()) as { error?: string };
    assert.ok(unauthJson.error, `Missing error message on unauthenticated ${endpoint.path}`);

    const forgedRes = await fetch(`${BASE_URL}${endpoint.path}`, {
      method: endpoint.method,
      headers: {
        Authorization: `Bearer ${forgedToken}`,
        ...(endpoint.method === 'POST' ? { 'Content-Type': 'application/json' } : {}),
      },
      body: endpoint.method === 'POST' ? '{}' : undefined,
    });
    assert.equal(
      forgedRes.status,
      401,
      `Forged-token ${endpoint.method} ${endpoint.path} returned ${forgedRes.status} instead of 401`
    );
  }

  // 5. Verify /api/cv/analyze authenticates BEFORE invoking the 7.5 MB body parser
  const largeCvUnauthRes = await fetch(`${BASE_URL}/api/cv/analyze`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ fileBase64: 'A'.repeat(2_000_000) }),
  });
  assert.equal(largeCvUnauthRes.status, 401);

  console.log(
    `PASS [HTTP-BOUNDARY] Live ${BASE_URL} verified: HTML headers, /api/health, 400/404/413 guards, and ${PROTECTED_ENDPOINTS.length}/26 protected endpoints (unauthenticated + forged Bearer -> 401).`
  );
}

async function runHttpRateLimitChecks(): Promise<void> {
  const testApp = express();
  testApp.use(
    '/api',
    createHttpRateLimiter({
      windowMs: 30_000,
      maxRequests: 3,
      keyPrefix: 'rate_test',
      skipPaths: ['/health'],
    })
  );
  testApp.get('/api/health', (_req, res) => res.json({ ok: true }));
  testApp.get('/api/test-resource', (_req, res) => res.json({ ok: true }));

  const server = http.createServer(testApp);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  const address = server.address();
  const port = typeof address === 'object' && address ? address.port : 0;
  const localBase = `http://127.0.0.1:${port}`;

  try {
    // Health endpoint skips rate limiter
    for (let i = 0; i < 4; i += 1) {
      const h = await fetch(`${localBase}/api/health`);
      assert.equal(h.status, 200);
    }

    // 3 allowed calls, 4th call blocked with HTTP 429 + Retry-After
    for (let i = 0; i < 3; i += 1) {
      const r = await fetch(`${localBase}/api/test-resource`);
      assert.equal(r.status, 200);
      assert.equal(r.headers.get('x-ratelimit-limit'), '3');
    }
    const blocked = await fetch(`${localBase}/api/test-resource`);
    assert.equal(blocked.status, 429);
    assert.ok(Number(blocked.headers.get('retry-after')) >= 1);
    const blockedJson = (await blocked.json()) as { error?: string };
    assert.ok(blockedJson.error?.includes('Too many requests'));
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }

  console.log('PASS [RATE-LIMIT] HTTP sliding-window middleware returns 429 + Retry-After on burst.');
}

async function runMockedAuthzBoundarySuite(): Promise<void> {
  const configRaw = await fs.readFile(path.resolve(process.cwd(), 'firebase-applet-config.json'), 'utf8');
  const firebaseCfg = JSON.parse(configRaw) as { projectId: string };
  const projectId = firebaseCfg.projectId;
  const issuer = `https://securetoken.google.com/${projectId}`;

  // Ephemeral RSA keys generated purely at test runtime (no static secrets committed)
  const trustedKeyPair = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
  const rogueKeyPair = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
  const trustedPublicPem = trustedKeyPair.publicKey.export({ type: 'spki', format: 'pem' }) as string;

  const nowSec = Math.floor(Date.now() / 1000);
  const nowIso = new Date().toISOString();

  const buildToken = (
    overrides: Record<string, unknown>,
    signingKey: crypto.KeyObject = trustedKeyPair.privateKey,
    kid = 'synthetic-rsa-kid-1',
    alg = 'RS256'
  ) =>
    signSyntheticJwt(
      {
        aud: projectId,
        iss: issuer,
        iat: nowSec - 30,
        exp: nowSec + 300,
        sub: 'synth_applicant_a',
        email: 'applicant.a.test@jobbridge-example.test',
        email_verified: true,
        ...overrides,
      },
      signingKey,
      kid,
      alg
    );

  const tokens = {
    applicantA: buildToken({
      sub: 'synth_applicant_a',
      email: 'applicant.a.test@jobbridge-example.test',
      email_verified: true,
    }),
    applicantB: buildToken({
      sub: 'synth_applicant_b',
      email: 'applicant.b.test@jobbridge-example.test',
      email_verified: true,
    }),
    unverified: buildToken({
      sub: 'synth_unverified_1',
      email: 'unverified.test@jobbridge-example.test',
      email_verified: false,
    }),
    admin: buildToken({
      sub: 'synth_admin_1',
      email: 'admin.qa.test@jobbridge-example.test',
      email_verified: true,
    }),
    formerAdminRevoked: buildToken({
      sub: 'synth_former_admin',
      email: 'former.admin.test@jobbridge-example.test',
      email_verified: true,
    }),
    expired: buildToken({
      sub: 'synth_applicant_a',
      iat: nowSec - 3600,
      exp: nowSec - 120,
    }),
    wrongAud: buildToken({
      sub: 'synth_applicant_a',
      aud: 'wrong-project-id',
    }),
    wrongIss: buildToken({
      sub: 'synth_applicant_a',
      iss: 'https://securetoken.google.com/wrong-project-id',
    }),
    wrongKeySignature: buildToken(
      { sub: 'synth_applicant_a' },
      rogueKeyPair.privateKey,
      'synthetic-rsa-kid-1',
      'RS256'
    ),
    algNone: buildToken(
      { sub: 'synth_admin_1', email: 'admin.qa.test@jobbridge-example.test' },
      trustedKeyPair.privateKey,
      'synthetic-rsa-kid-1',
      'none'
    ),
  };

  // Synthetic Firestore REST document fixtures (no real user data)
  const mockFirestoreDocs: Record<string, Record<string, unknown>> = {
    'admins/synth_admin_1': {
      role: { stringValue: 'admin' },
      status: { stringValue: 'active' },
    },
    'applicants/synth_applicant_a': {
      uid: { stringValue: 'synth_applicant_a' },
      isAdultConfirmed: { booleanValue: true },
      aiProcessingConsent: { booleanValue: true },
    },
    // Applicant B revoked AI consent to test authoritative Firestore consent checks
    'applicants/synth_applicant_b': {
      uid: { stringValue: 'synth_applicant_b' },
      isAdultConfirmed: { booleanValue: true },
      aiProcessingConsent: { booleanValue: false },
    },
    'jobs/job_dubai_hosp_verified_1': {
      id: { stringValue: 'job_dubai_hosp_verified_1' },
      verificationStatus: { stringValue: 'verified' },
    },
    'jobs/job_dubai_under_review_1': {
      id: { stringValue: 'job_dubai_under_review_1' },
      verificationStatus: { stringValue: 'under_review' },
    },
    'applications/app_a_1': {
      id: { stringValue: 'app_a_1' },
      applicantUid: { stringValue: 'synth_applicant_a' },
      jobId: { stringValue: 'job_dubai_hosp_verified_1' },
      applicantApproved: { booleanValue: true },
      applicantApprovedAt: { stringValue: nowIso },
      status: { stringValue: 'approved' },
    },
    'applications/app_a_revoked': {
      id: { stringValue: 'app_a_revoked' },
      applicantUid: { stringValue: 'synth_applicant_a' },
      jobId: { stringValue: 'job_dubai_hosp_verified_1' },
      applicantApproved: { booleanValue: false },
      status: { stringValue: 'awaiting_approval' },
    },
    'applications/app_b_1': {
      id: { stringValue: 'app_b_1' },
      applicantUid: { stringValue: 'synth_applicant_b' },
      jobId: { stringValue: 'job_dubai_hosp_verified_1' },
      applicantApproved: { booleanValue: true },
      applicantApprovedAt: { stringValue: nowIso },
      status: { stringValue: 'approved' },
    },
  };

  const makeMatchingProfile = (uid: string) => ({
    uid,
    displayName: 'Synthetic Applicant',
    nationality: 'Ethiopian',
    currentCountry: 'Ethiopia',
    currentCity: 'Addis Ababa',
    targetDubaiSector: 'hospitality_tourism',
    desiredJobCategories: ['Guest Relations Coordinator'],
    salaryExpectationAed: '4000 - 5000 AED',
    preferredLocation: 'Downtown Dubai',
    relocationReadiness: 'immediate',
    availability: 'one_month',
    workAuthorizationStatus: 'requires_uae_employer_visa',
    experienceLevel: 'mid',
    passportStatus: 'valid_passport',
    isAdultConfirmed: true,
    educations: [
      {
        educationCategory: 'tvet_level_4',
        institution: 'Entoto Polytechnic College',
        qualification: 'TVET Level IV National Certificate',
        fieldOfStudy: 'Hospitality Operations',
        startDate: '2018-09',
        graduationDate: '2020-07',
        completionStatus: 'completed',
      },
    ],
    experiences: [
      {
        employer: 'Skylight Hospitality Addis',
        jobTitle: 'Guest Relations Coordinator',
        industry: 'Hospitality',
        location: 'Addis Ababa',
        startDate: '2021-02',
        endDate: '2024-08',
        isCurrent: false,
        responsibilitiesSummary: 'Front desk check-in and Opera PMS billing operations.',
        toolsAndSystems: ['Opera PMS'],
      },
    ],
    skills: [
      { name: 'Opera PMS', category: 'software', proficiency: 'advanced' },
      { name: 'English', category: 'language', proficiency: 'fluent' },
    ],
  });

  const sampleVacancy = {
    id: 'job_dubai_hosp_verified_1',
    title: 'Guest Relations Coordinator',
    employerName: 'Horizon Hotels',
    location: 'Downtown Dubai, Dubai, UAE',
    sector: 'hospitality_tourism',
    sourceName: 'Horizon Hotels Careers',
    verificationStatus: 'verified' as const,
    sourceUrl: 'https://careers.horizonhotels.ae/jobs/guest-relations-dubai',
    officialApplicationUrl: 'https://93.184.216.34/apply/guest-relations-dubai',
    description:
      'Guest Relations Coordinator in Downtown Dubai supporting Opera PMS check-in and concierge.',
    mandatoryRequirements: ['2 years hospitality experience', 'Diploma or TVET certificate'],
    preferredQualifications: ['Opera PMS'],
    experienceRequirements: 'Minimum 2 years hospitality experience',
    salaryAedRange: '4000 - 5200 AED',
    closingDate: '2027-06-30',
    requiredSkills: ['Opera PMS', 'English'],
    sourceEvidence: 'Official employer careers portal listing in Downtown Dubai.',
    lastCheckedAt: nowIso,
  };

  const sampleCv = {
    header: {
      fullName: 'Synthetic Applicant A',
      targetTitle: 'Guest Relations Coordinator',
      email: 'applicant.a.test@jobbridge-example.test',
      phoneNumber: '+251911234567',
      location: 'Addis Ababa, Ethiopia',
      nationality: 'Ethiopian',
      workAuthorizationLabel: 'Requires UAE Employer Visa Sponsorship',
    },
    professionalSummary:
      'Guest Relations Coordinator with TVET Level IV hospitality certificate and Opera PMS experience.',
    coreCompetencies: ['Opera PMS', 'Guest Relations'],
    workExperience: [
      {
        employer: 'Skylight Hospitality Addis',
        jobTitle: 'Guest Relations Coordinator',
        location: 'Addis Ababa, Ethiopia',
        startDate: '2021-02',
        endDate: '2024-08',
        isCurrent: false,
        bulletPoints: ['Managed Opera PMS front desk check-in and VIP concierge coordination.'],
      },
    ],
    professionalAchievements: ['Achieved 97% VIP guest satisfaction rating.'],
    education: [
      {
        educationCategory: 'tvet_level_4' as const,
        institution: 'Entoto Polytechnic College',
        qualification: 'TVET Level IV National Certificate',
        fieldOfStudy: 'Hospitality Operations',
        startDate: '2018-09',
        graduationDate: '2020-07',
        completionStatus: 'completed' as const,
      },
    ],
    technicalSkills: ['Opera PMS'],
    certifications: [],
    languages: [{ language: 'English', proficiency: 'fluent' }],
    projects: [],
  };

  const sampleCoverLetter = {
    recipientLine: 'Hiring Team, Horizon Hotels',
    subjectLine: 'Application for Guest Relations Coordinator',
    salutation: 'Dear Hiring Manager,',
    openingParagraph:
      'I am writing to express my interest in the Guest Relations Coordinator position at Horizon Hotels in Downtown Dubai, UAE.',
    bodyParagraphs: [
      'My TVET Level IV hospitality qualification from Entoto Polytechnic College and hands-on Opera PMS front desk check-in, POS billing coordination, and multilingual VIP concierge experience align directly with your guest relations team requirements.',
    ],
    closingParagraph:
      'Holding a valid passport and immediate relocation readiness to Dubai, I would welcome an interview to discuss supporting Horizon Hotels.',
    signOff: 'Sincerely,',
    signatureName: 'Synthetic Applicant A',
  };

  const testApp = express();
  testApp.use(express.json({ limit: '1mb' }));
  testApp.use('/api', apiRouter);

  const server = http.createServer(testApp);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  const address = server.address();
  const port = typeof address === 'object' && address ? address.port : 0;
  const mockBase = `http://127.0.0.1:${port}`;

  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (input: string | URL | Request, init?: RequestInit): Promise<Response> => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;

    if (url.startsWith(mockBase)) {
      return originalFetch(input, init);
    }

    if (url === 'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com') {
      return new Response(JSON.stringify({ 'synthetic-rsa-kid-1': trustedPublicPem }), {
        status: 200,
        headers: {
          'Content-Type': 'application/json',
          'Cache-Control': 'max-age=0',
        },
      });
    }

    if (url.startsWith('https://firestore.googleapis.com/v1/')) {
      const headers = new Headers(init?.headers);
      assert.ok(headers.get('authorization')?.startsWith('Bearer '), 'Missing Bearer token on Firestore REST check');
      const docMatch = /\/documents\/([^/]+)\/([^/?]+)$/.exec(url);
      if (!docMatch) {
        return new Response('Not Found', { status: 404 });
      }
      const key = `${decodeURIComponent(docMatch[1])}/${decodeURIComponent(docMatch[2])}`;
      const docFields = mockFirestoreDocs[key];
      if (!docFields) {
        return new Response(JSON.stringify({ error: { code: 404, status: 'NOT_FOUND' } }), {
          status: 404,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      return new Response(JSON.stringify({ name: key, fields: docFields }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    throw new Error(`Unexpected external fetch intercepted in mocked authz harness: ${url}`);
  };

  const callApi = async (
    method: 'GET' | 'POST',
    endpointPath: string,
    token?: string,
    body?: unknown
  ): Promise<{ status: number; json: Record<string, unknown> }> => {
    const headers: Record<string, string> = {};
    if (token !== undefined) {
      headers.Authorization = `Bearer ${token}`;
    }
    if (method === 'POST') {
      headers['Content-Type'] = 'application/json';
    }
    const res = await originalFetch(`${mockBase}${endpointPath}`, {
      method,
      headers,
      body: method === 'POST' ? JSON.stringify(body ?? {}) : undefined,
    });
    const json = (await res.json()) as Record<string, unknown>;
    return { status: res.status, json };
  };

  try {
    // 1. Unauthenticated request -> 401
    for (const ep of [
      { method: 'GET' as const, path: '/api/auth/session' },
      { method: 'POST' as const, path: '/api/registration/validate' },
      { method: 'GET' as const, path: '/api/admin/monitoring/summary' },
    ]) {
      const res = await callApi(ep.method, ep.path);
      assert.equal(res.status, 401, `Expected 401 unauthenticated for ${ep.path}, got ${res.status}`);
    }

    // 2. Forged token (wrong RSA key signature, alg=none, tampered payload) -> 401
    const parts = tokens.applicantA.split('.');
    const tamperedPayloadToken = `${parts[0]}.${toBase64Url(
      JSON.stringify({
        aud: projectId,
        iss: issuer,
        iat: nowSec - 30,
        exp: nowSec + 300,
        sub: 'synth_admin_1',
        email: 'admin.qa.test@jobbridge-example.test',
        email_verified: true,
      })
    )}.${parts[2]}`;

    for (const forged of [tokens.wrongKeySignature, tokens.algNone, tamperedPayloadToken]) {
      const res = await callApi('GET', '/api/auth/session', forged);
      assert.equal(res.status, 401, `Expected 401 on forged token, got ${res.status}`);
    }

    // 3. Unverified applicant -> 200 on session check, 403 where verification is required
    const unverifiedSession = await callApi('GET', '/api/auth/session', tokens.unverified);
    assert.equal(unverifiedSession.status, 200);
    assert.equal(unverifiedSession.json.emailVerified, false);
    assert.equal(unverifiedSession.json.role, 'applicant');

    for (const ep of [
      { method: 'POST' as const, path: '/api/registration/validate', body: {} },
      { method: 'POST' as const, path: '/api/scoring/evaluate', body: {} },
      { method: 'POST' as const, path: '/api/matching/evaluate', body: {} },
      { method: 'GET' as const, path: '/api/admin/monitoring/summary' },
    ]) {
      const res = await callApi(ep.method, ep.path, tokens.unverified, ep.body);
      assert.equal(
        res.status,
        403,
        `Expected 403 for unverified user on ${ep.path}, got ${res.status}`
      );
    }

    // 4. Applicant A accessing Applicant B's resources -> 403
    const crossMatchEval = await callApi('POST', '/api/matching/evaluate', tokens.applicantA, {
      applicantProfile: makeMatchingProfile('synth_applicant_b'),
      vacancy: sampleVacancy,
    });
    assert.equal(crossMatchEval.status, 403);

    const crossMatchRank = await callApi('POST', '/api/matching/rank', tokens.applicantA, {
      applicantProfile: makeMatchingProfile('synth_applicant_b'),
      vacancies: [sampleVacancy],
      verifications: [],
    });
    assert.equal(crossMatchRank.status, 403);

    const crossTailor = await callApi('POST', '/api/cv/tailor', tokens.applicantA, {
      applicantProfile: {
        ...makeMatchingProfile('synth_applicant_b'),
        fullName: 'Synthetic Applicant B',
        email: 'applicant.b.test@jobbridge-example.test',
        phoneNumber: '+251922000111',
        aiProcessingConsent: true,
        projects: [],
      },
      originalCvExcerpt: '',
      selectedJob: sampleVacancy,
    });
    assert.equal(crossTailor.status, 403);

    const crossPrepare = await callApi('POST', '/api/applications/prepare', tokens.applicantA, {
      applicantProfile: {
        ...makeMatchingProfile('synth_applicant_b'),
        fullName: 'Synthetic Applicant B',
        email: 'applicant.b.test@jobbridge-example.test',
        phoneNumber: '+251922000111',
        aiProcessingConsent: true,
        projects: [],
      },
      originalCvExcerpt: '',
      selectedJob: sampleVacancy,
      compatibilityScore: 80,
    });
    assert.equal(crossPrepare.status, 403);

    const crossSubmitUid = await callApi('POST', '/api/applications/submit', tokens.applicantA, {
      applicationId: 'app_b_1',
      applicantUid: 'synth_applicant_b',
      jobId: sampleVacancy.id,
      sourceId: 'src_horizon',
      employerName: sampleVacancy.employerName,
      jobTitle: sampleVacancy.title,
      officialApplicationUrl: sampleVacancy.officialApplicationUrl,
      applicantApproved: true,
      applicantApprovedAt: nowIso,
      applicantSummary: {
        fullName: 'Synthetic Applicant B',
        email: 'applicant.b.test@jobbridge-example.test',
        phoneNumber: '+251922000111',
        nationality: 'Ethiopian',
        workAuthorizationStatus: 'requires_uae_employer_visa',
      },
      cv: sampleCv,
      coverLetter: sampleCoverLetter,
      sharedAnswers: [],
    });
    assert.equal(crossSubmitUid.status, 403);

    // Ownership bypass check: Applicant A supplies own applicantUid in body but references Applicant B's Firestore application doc
    const crossSubmitDoc = await callApi('POST', '/api/applications/submit', tokens.applicantA, {
      applicationId: 'app_b_1',
      applicantUid: 'synth_applicant_a',
      jobId: sampleVacancy.id,
      sourceId: 'src_horizon',
      employerName: sampleVacancy.employerName,
      jobTitle: sampleVacancy.title,
      officialApplicationUrl: sampleVacancy.officialApplicationUrl,
      applicantApproved: true,
      applicantApprovedAt: nowIso,
      applicantSummary: {
        fullName: 'Synthetic Applicant A',
        email: 'applicant.a.test@jobbridge-example.test',
        phoneNumber: '+251911234567',
        nationality: 'Ethiopian',
        workAuthorizationStatus: 'requires_uae_employer_visa',
      },
      cv: sampleCv,
      coverLetter: sampleCoverLetter,
      sharedAnswers: [],
    });
    assert.equal(crossSubmitDoc.status, 403);

    const crossQaProfile = await callApi('POST', '/api/qa/evaluate', tokens.applicantA, {
      job: {
        ...sampleVacancy,
        emirate: 'Dubai',
        sourceId: 'src_horizon',
        discoveryAdapter: 'official_employer_career_page',
      },
      applicantProfile: {
        ...makeMatchingProfile('synth_applicant_b'),
        fullName: 'Synthetic Applicant B',
        email: 'applicant.b.test@jobbridge-example.test',
        phoneNumber: '+251922000111',
        aiProcessingConsent: true,
        projects: [],
      },
    });
    assert.equal(crossQaProfile.status, 403);

    // 5. Applicant attempting admin-only access -> 403
    for (const adminEp of [
      { method: 'GET' as const, path: '/api/admin/monitoring/summary' },
      { method: 'GET' as const, path: '/api/admin/security/audit' },
      { method: 'POST' as const, path: '/api/admin/sources/validate', body: {} },
      { method: 'POST' as const, path: '/api/admin/jobs/validate', body: {} },
      { method: 'POST' as const, path: '/api/admin/jobs/moderation-validate', body: {} },
      { method: 'POST' as const, path: '/api/admin/accounts/governance-validate', body: {} },
      { method: 'GET' as const, path: '/api/admin/diagnostics/gemini/latest' },
      { method: 'POST' as const, path: '/api/admin/discovery/inspect', body: {} },
      { method: 'POST' as const, path: '/api/admin/jobs/import-url', body: {} },
    ]) {
      const res = await callApi(adminEp.method, adminEp.path, tokens.applicantA, adminEp.body);
      assert.equal(
        res.status,
        403,
        `Expected 403 for non-admin applicant on ${adminEp.path}, got ${res.status}`
      );
    }

    // 6. Authorized applicant accessing their own permitted resource -> 200
    const appSession = await callApi('GET', '/api/auth/session', tokens.applicantA);
    assert.equal(appSession.status, 200);
    assert.equal(appSession.json.uid, 'synth_applicant_a');
    assert.equal(appSession.json.role, 'applicant');

    const regValid = await callApi('POST', '/api/registration/validate', tokens.applicantA, {
      fullName: 'Synthetic Applicant A',
      displayName: 'Synthetic A',
      email: 'applicant.a.test@jobbridge-example.test',
      phoneNumber: '+251911234567',
      dateOfBirth: '1997-05-14',
      nationality: 'Ethiopian',
      currentCountry: 'Ethiopia',
      ethiopianRegion: 'Addis Ababa',
      currentCity: 'Addis Ababa',
      passportStatus: 'valid_passport',
      portfolioUrl: '',
      targetDubaiSector: 'hospitality_tourism',
      desiredJobCategories: ['Guest Relations Coordinator'],
      salaryExpectationAed: '4000 - 5000 AED',
      preferredLocation: 'Downtown Dubai',
      relocationReadiness: 'immediate',
      availability: 'one_month',
      workAuthorizationStatus: 'requires_uae_employer_visa',
      experienceLevel: 'mid',
      isAdultConfirmed: true,
      aiProcessingConsent: true,
    });
    assert.equal(regValid.status, 200);
    assert.equal(regValid.json.eligible, true);

    const scoreValid = await callApi('POST', '/api/scoring/evaluate', tokens.applicantA, {
      applicantSector: 'hospitality_tourism',
      applicantExperienceLevel: 'mid',
      applicantSkills: ['Opera PMS', 'English'],
      hasFormalEducation: true,
      hasValidPassport: true,
      jobSector: 'hospitality_tourism',
      jobRequiredSkills: ['Opera PMS', 'English'],
      jobExperienceLevel: 'mid',
    });
    assert.equal(scoreValid.status, 200);
    assert.ok(typeof scoreValid.json.totalScore === 'number');

    const matchOwnValid = await callApi('POST', '/api/matching/evaluate', tokens.applicantA, {
      applicantProfile: makeMatchingProfile('synth_applicant_a'),
      vacancy: sampleVacancy,
    });
    assert.equal(matchOwnValid.status, 200);
    assert.equal(matchOwnValid.json.jobId, 'job_dubai_hosp_verified_1');

    const appValidateOwn = await callApi('POST', '/api/applications/validate', tokens.applicantA, {
      applicantProfile: {
        fullName: 'Synthetic Applicant A',
        email: 'applicant.a.test@jobbridge-example.test',
        phoneNumber: '+251911234567',
        nationality: 'Ethiopian',
        passportStatus: 'valid_passport',
        workAuthorizationStatus: 'requires_uae_employer_visa',
        isAdultConfirmed: true,
        aiProcessingConsent: true,
      },
      jobId: sampleVacancy.id,
      employerName: sampleVacancy.employerName,
      jobTitle: sampleVacancy.title,
      officialApplicationUrl: sampleVacancy.officialApplicationUrl,
      cvDocumentTitle: 'Synthetic_A_CV.docx',
      cv: sampleCv,
      coverLetter: sampleCoverLetter,
      sharedAnswers: [],
    });
    assert.equal(appValidateOwn.status, 200);
    assert.equal(appValidateOwn.json.readyForApplicantApproval, true);

    const submitOwnValid = await callApi('POST', '/api/applications/submit', tokens.applicantA, {
      applicationId: 'app_a_1',
      applicantUid: 'synth_applicant_a',
      jobId: sampleVacancy.id,
      sourceId: 'src_horizon',
      employerName: sampleVacancy.employerName,
      jobTitle: sampleVacancy.title,
      officialApplicationUrl: sampleVacancy.officialApplicationUrl,
      applicantApproved: true,
      applicantApprovedAt: nowIso,
      applicantSummary: {
        fullName: 'Synthetic Applicant A',
        email: 'applicant.a.test@jobbridge-example.test',
        phoneNumber: '+251911234567',
        nationality: 'Ethiopian',
        workAuthorizationStatus: 'requires_uae_employer_visa',
      },
      cv: sampleCv,
      coverLetter: sampleCoverLetter,
      sharedAnswers: [],
    });
    assert.equal(submitOwnValid.status, 200);
    assert.equal(submitOwnValid.json.outcome, 'portal_handoff_required');

    // 7. Authorized admin accessing permitted admin resources -> 200
    const adminSession = await callApi('GET', '/api/auth/session', tokens.admin);
    assert.equal(adminSession.status, 200);
    assert.equal(adminSession.json.uid, 'synth_admin_1');
    assert.equal(adminSession.json.role, 'admin');

    const adminMonitoring = await callApi('GET', '/api/admin/monitoring/summary', tokens.admin);
    assert.equal(adminMonitoring.status, 200);

    const adminAudit = await callApi('GET', '/api/admin/security/audit', tokens.admin);
    assert.equal(adminAudit.status, 200);
    assert.ok(Array.isArray(adminAudit.json.events) && adminAudit.json.events.length >= 2);

    const adminSourceVal = await callApi('POST', '/api/admin/sources/validate', tokens.admin, {
      name: 'Horizon Hotels Careers',
      domain: 'careers.horizonhotels.ae',
      licensingAuthority: 'MOHRE',
      status: 'active',
    });
    assert.equal(adminSourceVal.status, 200);
    assert.equal(adminSourceVal.json.authorizedByUid, 'synth_admin_1');

    const adminGovVal = await callApi(
      'POST',
      '/api/admin/accounts/governance-validate',
      tokens.admin,
      {
        targetUid: 'synth_applicant_a',
        accountStatus: 'suspended',
      }
    );
    assert.equal(adminGovVal.status, 200);
    assert.equal(adminGovVal.json.authorizedByUid, 'synth_admin_1');

    // 8. Revoked or invalid authorization -> rejected (401 / 403)
    for (const invalidToken of [tokens.expired, tokens.wrongAud, tokens.wrongIss, '']) {
      const res = await callApi('GET', '/api/auth/session', invalidToken);
      assert.equal(res.status, 401, `Expected 401 on expired/invalid token, got ${res.status}`);
    }

    // Revoked admin registry record (/admins/synth_former_admin does not exist)
    const revokedAdminRes = await callApi(
      'GET',
      '/api/admin/monitoring/summary',
      tokens.formerAdminRevoked
    );
    assert.equal(revokedAdminRes.status, 403);

    // Revoked AI consent in Firestore (Applicant B has aiProcessingConsent=false)
    const revokedConsentRes = await callApi('POST', '/api/matching/evaluate', tokens.applicantB, {
      applicantProfile: makeMatchingProfile('synth_applicant_b'),
      vacancy: sampleVacancy,
    });
    assert.equal(revokedConsentRes.status, 403);

    // Revoked / unapproved application record in Firestore (app_a_revoked has applicantApproved=false)
    const revokedApprovalRes = await callApi('POST', '/api/applications/submit', tokens.applicantA, {
      applicationId: 'app_a_revoked',
      applicantUid: 'synth_applicant_a',
      jobId: sampleVacancy.id,
      sourceId: 'src_horizon',
      employerName: sampleVacancy.employerName,
      jobTitle: sampleVacancy.title,
      officialApplicationUrl: sampleVacancy.officialApplicationUrl,
      applicantApproved: true,
      applicantApprovedAt: nowIso,
      applicantSummary: {
        fullName: 'Synthetic Applicant A',
        email: 'applicant.a.test@jobbridge-example.test',
        phoneNumber: '+251911234567',
        nationality: 'Ethiopian',
        workAuthorizationStatus: 'requires_uae_employer_visa',
      },
      cv: sampleCv,
      coverLetter: sampleCoverLetter,
      sharedAnswers: [],
    });
    assert.equal(revokedApprovalRes.status, 403);
  } finally {
    globalThis.fetch = originalFetch;
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }

  console.log(
    'PASS [MOCKED-AUTHZ-HARNESS] Mounted apiRouter verified all 8 authorization scenarios (unauthenticated 401, forged 401, unverified 403, cross-applicant 403, non-admin 403, authorized applicant 200, authorized admin 200, expired/revoked auth 401/403) using ephemeral RSA keys and mocked Firestore REST authority (NOT real Firebase Auth).'
  );
}

async function main(): Promise<void> {
  console.log('=== JOBBRIDGE AI HTTP & Token Security Boundary Suite ===');
  await runMockedAuthzBoundarySuite();
  await runJwtBoundaryUnitChecks();
  await runHttpRateLimitChecks();
  await runLiveHttpBoundaryChecks();
  console.log('ALL HTTP & TOKEN BOUNDARY CHECKS PASSED.');
}

main().catch((err) => {
  console.error('HTTP security boundary suite failed:', err);
  process.exit(1);
});

