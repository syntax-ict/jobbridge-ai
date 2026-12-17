# JOBBRIDGE AI — Security Audit

- **Target System**: JOBBRIDGE AI (`profound-camp-vfbwx` / Firestore DB `ai-studio-89b4f769-1303-44e8-8810-36b691ac1cf5`)
- **Audit Scope**: Firebase Auth & Firestore Security Rules, Express API Token & Role Enforcement, Gemini Secret & Prompt-Injection Controls, Document Handling, and Applicant Privacy.
- **Test Identity Policy**: Synthetic adult test identities only (`synth_*`, `@jobbridge-example.test`); zero production applicant data exposed.

---

## 1. Firebase Authentication & Client Isolation

- **Verification Gate (`src/context/AuthContext.tsx`)**:
  - `onAuthStateChanged` syncs `/users/{uid}` and calls `/api/auth/session`, returning early without loading protected collections (`applicants`, `education`, `experience`, `skills`, `cv_documents`, `job_matches`, `applications`, `audit_logs`) whenever `!activeUser.emailVerified`.
- **Google Sign-In Flow (`src/components/auth/AuthPanel.tsx`)**:
  - Fixed in Phase A via `executeGoogleSignInFlow` and `formatAuthError`: enforces single-flight `busy` state lock, disables Sign In / Create Account mode switching while processing, resets busy state in `finally`, and displays actionable inline `role="alert"` messages for `auth/popup-closed-by-user`, `auth/cancelled-popup-request`, `auth/popup-blocked`, `auth/unauthorized-domain`, and `auth/account-exists-with-different-credential`.
  - **Verified by**: `npx tsx scripts/testGoogleSignInFlow.ts` (**PASS**). Live Google OAuth popup remains `NOT EXECUTED` (requires interactive browser).
- **Client Firestore Query Scoping (`src/services/applicantService.ts`)**:
  - Non-admin queries explicitly filter by owner UID (`where('applicantUid', '==', uid)`, `where('actorUid', '==', uid)`, `where('verifiedByUid', '==', uid)`) and bound reads with `limit(...)`, matching `firestore.rules` list rules.

---

## 2. Firestore Security Rules (`firestore.rules` & `firestore.rules.test.ts`)

- **Rule Invariants Verified (`npm run lint:rules` + `npm test` `[RULES-01]`, 17 Dirty Dozen cases)**:
  - Global default deny `match /{document=**} { allow read, write: if false; }`.
  - `/users/{uid}` enforces `incoming().role == 'applicant'` on create, `incoming().role == existing().role` on update, and blocks client self-unsuspension.
  - `/admins/{adminUid}` blocks all client `create, update, delete` (`if false`).
  - `/applicants/{uid}` enforces `isVerifiedUser()`, `ageYearsAtVerification >= 18`, `isAdultConfirmed == true`, immutable DOB/age fields, explicit consent tracking & revocation (`aiConsentRevokedAt`), and prohibits shadow PII fields (`passportNumber`, `idScanUrl`, `bankAccount`).
  - Owner sub-records (`education`, `experience`, `skills`, `job_matches`, `cv_documents`, `applications`) require `isConfirmedAdultApplicant(uid)` for writes and `resource.data.applicantUid == request.auth.uid` for reads/lists; `cv_documents` denies admin reads too.
  - `/applications/{applicationId}` prohibits `portalPassword` and enforces `applicantApproved == true` + `applicantApprovedAt == request.time` before `approved`/`submitted` status transitions on verified `/jobs/{jobId}`.
  - `/audit_logs` and `/job_verifications` are immutable (`update, delete` denied).
- **Live DB Verification (`ai-studio-89b4f769-1303-44e8-8810-36b691ac1cf5`)**:
  - Rules deployed via `fax.DeployRules`.
  - Unauthenticated REST `GET` probe returned **`HTTP 403`** across all 13 collections and sampled document paths.
  - Authenticated live/emulator execution of `DIRTY_DOZEN_CASES` with Applicant A / Applicant B / Admin remains `NOT EXECUTED` (requires JDK for Firestore Emulator or live test Auth sessions).

---

## 3. Server API Authorization, Ownership & Rate Limiting

- **Token & Role Architecture (`server/security/authorization.ts`, `server/routes/apiRouter.ts`)**:
  - Does **not** use Firebase Admin SDK `bypass-rules` writes; fetches authoritative Firestore records (`/admins/{uid}`, `/applicants/{uid}`, `/jobs/{jobId}`, `/applications/{applicationId}`) as the caller (`Bearer <rawIdToken>`) so Firestore rules and server ownership checks reinforce each other.
  - JWT verification validates `RS256`, `kid` against Google x509 public certs, `aud`, `iss`, `sub`, `exp`, and `iat`.
  - Ownership & approval helpers (`assertApplicantOwnership`, `verifyExplicitApplicantApproval`, `verifyAuthoritativeApplicantConsent`, `verifyAuthoritativeApplicationForSubmission`) reject cross-account UID mismatches with `403`.
  - Sliding-window rate limiters (`generalApiRateLimiter`: 120 req/min; `heavyRouteRateLimiter`: 25 req/min) + per-caller Gemini quota manager return `429` + `Retry-After`.
  - `server.ts` sets `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy`, `Cache-Control: no-store` on `/api/*`, `1 MB` JSON limit (`5 MB` for `/api/cv/analyze`), and hides stack traces on `5xx`.
- **Verified by (`npm run test:http`)**:
  - Live `http://127.0.0.1:3000`: **26/26** protected endpoints return `401` on missing/forged Bearer tokens; `400`/`404`/`413`/`429` guards verified.
  - `[MOCKED-AUTHZ-HARNESS]` on mounted `apiRouter`: verified all 8 authorization scenarios (unauthenticated `401`, forged `401`, unverified `403`, cross-applicant A->B `403`, applicant->admin `403`, authorized applicant `200`, authorized admin `200`, expired/revoked `401`/`403`) using ephemeral runtime RSA-2048 keys and mocked x509/Firestore REST endpoints. *(Real Google-signed ID token integration remains `NOT EXECUTED`.)*

---

## 4. Gemini, Documents & Privacy

- **Gemini Security**: `GEMINI_API_KEY` exists solely in server `process.env`; error sanitizer redacts key/token patterns; `runVerificationSuite.ts` (`[SEC-01]`, `[VER-01]`, `[PRIV-01]`) verifies SSRF blocking (HTTP, localhost, cloud metadata `169.254.169.254`, RFC1918, IPv4-mapped IPv6) and prompt-injection resistance against untrusted HTML (`<script>` / HTML comments cannot override visa or Emiratisation verdicts).
- **Documents (`[CV-01]`, `[DOC-01]`, `[DOC-02]`)**: Enforces `5 MB` cap, PDF/DOCX signature validation, macro/executable rejection, zero ungrounded credential fabrication, and valid binary DOCX (`PK`) / PDF (`%PDF-`) buffer export in memory without temporary disk exposure.
- **Privacy (`[PRIV-01]`)**: Enforces 18+ DOB validation, data minimization, consent withdrawal blocking new AI runs, immutable audit trail, and full client-triggered self-erasure across user-owned collections.
