# JOBBRIDGE AI — Zero-Budget Backend Architecture Feasibility Investigation

- **Report Date & Time (UTC)**: `2026-12-17T15:15:00Z`
- **Repository / Branch**: `syntax-ict/jobbridge-ai` / `main`
- **Workspace Status**: **INVESTIGATION ONLY** — Zero application code, dependencies, `firestore.rules`, IAM settings, Firebase configuration, or cloud resources were modified.
- **Git / Synchronization Basis**: Local `/app/applet` contains **no `.git` directory** and cannot run `git` or push to GitHub. Findings on source code reflect direct inspection of `/app/applet` (SHA-256 parity manifest recorded in `docs/audits/FIREBASE-ADMIN-FEASIBILITY.md` against review commit `b9474757d78da0736aa1d48650354ae9f6b0f735`). GitHub-side state outside `/app/applet` is `NOT VERIFIED` locally.

---

## 1. Executive Summary

JOBBRIDGE AI can operate securely on **$0/month mandatory infrastructure cost** without entering a credit card or upgrading Google Cloud / Firebase to a paid Blaze plan, provided the backend is hosted on a genuinely free Node.js runtime and protected eligibility/consent state is written exclusively server-side.

- **Why the Current Environment Fails**: In the AI Studio preview environment, `firebase-admin` is not installed, `ais-sandbox@ais-europe-west2-3ee09ba2c9674.iam.gserviceaccount.com` receives `HTTP 403 PERMISSION_DENIED` on Firestore and Firebase Auth management APIs, and `firestore.rules` permits `email_verified` clients to self-write `/applicants/{uid}` claiming `adultEligibilityStatus: 'verified_adult'`.
- **Recommended Zero-Budget Architecture**: **Architecture A — External Node.js/Express 4 Backend on Render Free ($0/mo, no credit card) + Standard Firebase Spark Plan ($0/mo, no credit card) keeping Firebase Authentication & Cloud Firestore** *(with **Cloudflare Pages Free** optional for static SPA bandwidth offloading)*.
  - If existing project `profound-camp-vfbwx` is an AI Studio-hosted Starter Tier project where service-account IAM/keys cannot be configured without billing, create a **standard free Firebase Spark project** under your own Google account (`$0/mo`, no credit card) to generate an Admin SDK credential for Render — OR, if you must keep `profound-camp-vfbwx` Authentication untouched without creating a new Firebase project, use **Architecture B (Render Free Express 4 + existing `profound-camp-vfbwx` Firebase Auth + Neon Serverless Postgres Free)**.
- **Key Free-Tier Trade-Offs**: Render Free spins down after **15 minutes** of inactivity (**~50–60s cold start**), caps workspace runtime at **750 hours/month**, and Gemini API Free Tier allows Google to use free-tier prompts/responses for product improvement (a major privacy consideration for applicant CV data unless mitigated or upgraded later).

---

## 2. Existing Architecture Audit (Workspace Inspection)

### 2.1 Current Backend Architecture (`server.ts`, `server/routes/apiRouter.ts`)
- Single-process **Express 4** (`express: ^4.21.2`) + TypeScript (`tsx`) server binding `0.0.0.0:3000` (`process.env.PORT` in production).
- In dev, attaches `vite.middlewares`; in production (`NODE_ENV=production`), serves static `dist/` SPA assets alongside `/api/*`.
- Applies security headers (`X-Content-Type-Options: nosniff`, `Referrer-Policy`, `Permissions-Policy`), `Cache-Control: no-store`, `1 MB` JSON body limit (`7500kb` for `/api/cv/analyze`), and in-memory sliding-window HTTP rate limiters (`120 req/min` general, `25 req/min` heavy routes).
- Runs heavy Node.js document libraries in-memory: `unpdf` (PDF parsing), `mammoth` (DOCX parsing), `pdfkit` (PDF generation), `docx` (DOCX export), plus SSRF-hardened `fetch` (`server/services/safePublicFetch.ts`).

### 2.2 Firebase Authentication Implementation (`src/lib/firebase.ts`, `src/context/AuthContext.tsx`, `server/security/authorization.ts`)
- Client uses Firebase Web SDK (`firebase: ^13.4.0`) with Email/Password + Google Sign-In (`signInWithPopup`). Email verification (`emailVerified`) is enforced on workspace loading and server middleware (`requireVerifiedAuth`, `requireAdminRole`).
- Server verifies Bearer Firebase ID tokens statelessly (`verifyFirebaseIdToken`) using Node `crypto.createVerify('RSA-SHA256')` against Google public x509 certs (`securetoken@system.gserviceaccount.com`) — validating `alg: RS256`, `kid`, `aud`, `iss`, `sub`, `exp`, and `iat`.
- **Gap**: `verifyFirebaseIdToken` does not check Firebase Auth token revocation (`checkRevoked`) or `/users/{uid}.accountStatus == 'suspended'`.

### 2.3 Firestore Database Access Patterns (`src/services/applicantService.ts`, `firestore.rules`, `firebase-blueprint.json`)
- Target DB: `ai-studio-89b4f769-1303-44e8-8810-36b691ac1cf5` (Project `profound-camp-vfbwx`) using `experimentalForceLongPolling: true`.
- **Browser client writes directly** to all 12+ collections (`/users`, `/applicants`, `/education`, `/experience`, `/skills`, `/cv_documents`, `/jobs`, `/job_verifications`, `/job_matches`, `/applications`, `/audit_logs`), gated by `firestore.rules` (1,048 lines).
- Backend (`server/security/authorization.ts`) performs **read-only** Firestore REST API calls **forwarding the caller's own Firebase ID token** (`fetchFirestoreDocumentAsCaller`) — meaning the server has no elevated service privilege and only sees what Firestore rules let the caller read/write.

### 2.4 Current Express API Endpoints (`server/routes/apiRouter.ts`)
- **Public (`1`)**: `GET /api/health`.
- **Auth Session (`1`)**: `GET /api/auth/session` (`requireAnySignedInAuth`).
- **Stateless Profile Validators (`2`)**: `POST /api/registration/validate`, `POST /api/profile/validate` (`requireVerifiedAuth`).
- **Firestore Consent/Eligibility-Checked Routes (`10`)**: `/api/intelligence/readiness`, `/api/cv/analyze`, `/api/discovery/run`, `/api/verification/verify` (non-admin), `/api/matching/evaluate`, `/api/matching/rank`, `/api/cv/tailor`, `/api/cv/export` (non-admin), `/api/applications/prepare`, `/api/applications/submit`.
- **Routes Missing Authoritative Firestore Eligibility/Consent Checks (`3`)**:
  - `POST /api/scoring/evaluate` (`requireVerifiedAuth` only)
  - `POST /api/applications/validate` (trusts `req.body.applicantProfile.isAdultConfirmed` & `aiProcessingConsent`)
  - `POST /api/qa/evaluate` (evaluates `req.body.applicantProfile` flags without checking Firestore)
- **Admin Governance Routes (`10`)**: `/api/admin/*` (`requireAdminRole`).

### 2.5 Gemini Integration (`server/ai/geminiClient.ts`, `quotaManager.ts`, `structuredOutput.ts`, `modelConfig.ts`)
- Server-isolated `@google/genai` SDK (`^3.7.0`) using `process.env.GEMINI_API_KEY`.
- Uses a primary + fallback model strategy (falling back on `429`/`503`/transient failures), exponential backoff retries, in-memory SHA-256 LRU response caching, in-flight request deduplication, and per-caller/global rate limiters (`QuotaRateLimitError`).

### 2.6 Current Hosting & Deployment Assumptions
- Assumes an **always-on Node.js process** (`npm start` -> `tsx server.ts`) keeping in-memory `quotaManager` rate limits, LRU AI cache, audit ring buffer, and `certCache` warm across requests.
- `vite.config.ts` copies `src/assets` into `dist/src/assets` during `vite build`.
- **Important**: The AI Studio preview service account (`ais-sandbox@...`) applies only to AI Studio preview containers and must **not** be assumed to exist in external/production hosting.

### 2.7 Dependencies on Firebase Admin SDK
- **Currently zero (`firebase-admin` not in `package.json`)**. Server role resolution (`/admins/{uid}`) and authority checks (`/applicants/{uid}`, `/jobs/{jobId}`, `/applications/{applicationId}`) rely on caller-token Firestore REST calls.
- Because `firestore.rules` has no HMAC/private-key verification mechanism, enforcing non-bypassable server-authoritative eligibility inside Firestore **requires** a trusted server identity (`firebase-admin` or Google Service Account OAuth2 REST writes) whose project IAM you control.

### 2.8 Security Vulnerabilities Caused by Client-Side Trust
1. **Critical Self-Attestation Bypass**: `POST /api/registration/validate` returns `{ eligible: true }` to the browser, and `registerAdultApplicant()` (`src/services/applicantService.ts`) writes `/applicants/{uid}` directly from the client SDK with `isAdultConfirmed: true`, `ageYearsAtVerification >= 18`, and `adultEligibilityStatus: 'verified_adult'`. Any `email_verified` client can bypass `/api/registration/validate` and forge `/applicants/{uid}` directly (Firestore rules don't even check `ageYearsAtVerification` vs `dateOfBirth`).
2. **Downstream Escalation**: Forging `/applicants/{uid}` satisfies `isConfirmedAdultApplicant(uid)` in `firestore.rules` and `verifyAuthoritativeApplicantConsent` on the server, unlocking credentials, CVs, job matching, applications, and Gemini endpoints.
3. **False Identity Verification Copy**: Self-reported DOB + checkbox is stored and rendered as `'verified_adult'` / `"Adult Eligibility Verified (18+)"`.
4. **Inconsistent Route Enforcement**: `/api/scoring/evaluate`, `/api/applications/validate`, and `/api/qa/evaluate` omit Firestore authority checks.

---

## 3. Zero-Budget Backend Hosting Investigation (Task 2 & Task 5)

| Metric / Capability | **Render Free Web Services** | **Cloudflare Workers (Free)** | **Cloudflare Pages + Functions (Free)** | **Vercel Hobby (Free)** | **Koyeb Free Tier** |
| --- | --- | --- | --- | --- | --- |
| **Hosting Model** | Containerized Node.js PaaS | Serverless V8 Edge Isolates | Static CDN + V8 Isolate Functions | Serverless Node.js Functions + CDN | Containerized Node.js PaaS |
| **Express 4 Direct Run** | **Yes (Native `server.ts`)** | **No** (Requires fetch-adapter rewrite / Hono) | **No** (Requires Pages Function file routing / adapter) | Partial (Stateless export adapter; no persistent RAM cache/limiter) | **Yes (Native Docker/Node)** |
| **Free-Tier Limits** | **750 hrs/mo** shared/workspace, **512 MB RAM**, **0.1 vCPU**, **100 GB/mo** egress | **100,000 req/day**, **10 ms CPU/req**, **128 MB RAM**, **50 subrequests/req** | Static: **Unlimited req/bandwidth**; Functions: **100k req/day**, **10 ms CPU**, **128 MB RAM**; **500 builds/mo** | Execution up to **300s** (Hobby); strict invocation/bandwidth monthly caps | **1 Free Web Service**, **512 MB RAM**, **0.1 vCPU**, always-free hour pool |
| **Sleep / Cold Start** | Sleeps after **15 min** inactivity; **~50–60s** cold start | No sleep; ~ms isolate start | No sleep; ~ms isolate start | Serverless cold starts (~0.5–2s) | Sleeps after **1 hr** inactivity; **~1–5s** cold start |
| **Execution Timeout** | Up to **100 min** HTTP response window | **10 ms CPU time** (excludes network I/O wait, but kills PDF/DOCX CPU work!) | **10 ms CPU time** | **300s** max duration (proxied gateway limits often ~120s) | Standard HTTP container timeout |
| **Secrets & HTTPS** | Encrypted Env Vars + Secret Files; **Free TLS + Custom Domains** | Encrypted Worker Secrets (`wrangler secret`); **Free TLS** | Encrypted Dashboard Env Secrets; **Free TLS + Custom Domains** | Encrypted Env Vars; **Free TLS** | Encrypted Env Vars; **No custom domains on Free** (`*.koyeb.app`) |
| **`firebase-admin` & Firestore** | **100% Native Node.js** (`firebase-admin` works out of the box) | **Incompatible / Unstable** (`gaxios`/`http2`/`fs` fail on `workerd`; requires REST + WebCrypto `jose` rewrite) | **Incompatible / Unstable** (Same `workerd` V8 limits) | **Compatible** (Stateless Node runtime) | **100% Native Node.js** |
| **Firebase ID Token Verification** | **Native** (Existing Node `crypto` & Admin SDK) | Requires WebCrypto/`jose` refactor | Requires WebCrypto/`jose` refactor | **Native** | **Native** |
| **Gemini (`@google/genai`) + PDF/DOCX** | **Native** (`pdfkit`, `mammoth`, `unpdf`, `docx` all work in 512 MB RAM) | **High Failure Risk** (`10 ms CPU` & `128 MB RAM` choke on PDF parsing/DOCX export) | **High Failure Risk** (Same `10 ms CPU` / `128 MB` limit) | Compatible (within bundle/RAM limits) | **Native** |
| **GitHub Auto-Deploy** | **Yes** (`main` branch + `render.yaml`) | **Yes** (Git integration / GitHub Actions) | **Yes** (Native GitHub integration) | **Yes** | **Yes** |
| **Payment Method Required?** | **NO credit card required** | **NO credit card required** | **NO credit card required** | **NO credit card required** | **YES (Credit card required for verification)** |
| **Policy / Suitability Verdict** | **BEST ZERO-BUDGET BACKEND** | **Unsuitable** for Express/PDF/Admin SDK | **BEST FOR STATIC FRONTEND ONLY** (`dist/`) | **DISQUALIFIED** (**Non-commercial ToS only** on Hobby!) | **DISQUALIFIED** (**Requires credit card**; no free custom domain) |
| **Mandatory Monthly Cost** | **$0/mo** | **$0/mo** | **$0/mo** | **$0/mo** (Non-commercial only) | **$0/mo** (Card required) |

### Note on Free-Tier Availability vs. Guaranteed Long-Term Free Operation
- **Free-tier availability is NOT an SLA**: Providers can change free-tier quotas, sleep thresholds, or terms without notice. On **$0 plans**, exceeding quotas causes **hard throttling, request failures (`429`/`503`), or monthly service suspension** rather than overage billing (so long as no card is attached).
- **Render 750h Math**: A 31-day month has `744` hours, so **1 Render Free Web Service** fits inside the 750-hour workspace pool **only if you run a single Web Service** (running a second free Web Service splits the 750 hours and suspends both before month-end!).

---

## 4. Database Architecture Comparison (Task 4)

| Dimension | **Option A: Keep Firebase Auth + Cloud Firestore + External Backend (Render Free)** | **Option B: Keep Existing Firebase Auth (`profound-camp-vfbwx`) + Neon Free Postgres** | **Option C: Migrate Both Auth & DB (e.g., Supabase Free)** |
| --- | --- | --- | --- |
| **Monthly Cost & Card** | **$0/mo, No Card** (Standard Firebase Spark: `50k` reads/day, `20k` writes/day, `20k` deletes/day, `1 GiB` DB, `10 GiB/mo` egress, `50k` Auth MAUs) | **$0/mo, No Card** (Keep Spark/Starter Auth `50k` MAUs + Neon Free: `1 GB` storage, `100` projects, auto-scales to zero in 5m, auto-wakes in ms) | **$0/mo, No Card** (Supabase Free: `50k` MAUs, `500 MB` DB) |
| **AI Studio Starter Tier Impact** | **Key Nuance**: Service account private keys *can* be generated at **$0 on a standard Firebase Spark project** without a card. However, if `profound-camp-vfbwx` is an AI Studio Starter Tier project restricting IAM/key export, you must either point to a **newly created user-owned $0 Firebase Spark project** (export/import config & rules) OR choose Option B. **No paid Blaze upgrade is needed.** | **Zero impact on `profound-camp-vfbwx`**: Existing Express `RS256` token verification uses public x509 certs (zero IAM, zero Admin key, zero Firebase billing changes!). | Requires deleting/replacing existing Firebase Auth integration completely. |
| **Security Enforcement** | Strong once server writes `/eligibility_records/{uid}` via `firebase-admin` & `firestore.rules` sets `allow write: if false` for client eligibility writes. | **Strongest structural isolation**: Browser has **zero** direct DB access; all reads/writes pass through Express + Neon `DATABASE_URL`. | Strong with Supabase RLS, **except** 7-day auto-pause breaks availability. |
| **Migration Complexity** | **LOW (Least Disruptive)** — Preserves `applicantService.ts` queries, `AuthContext.tsx`, `AuthPanel.tsx`, and `firestore.rules` structure; only registration/eligibility/consent writes move to Express. | **HIGH** — Requires rewriting ~2,200 lines of client Firestore calls (`applicantService.ts`) into Express REST routes + Drizzle/SQL tables + Postgres migrations. | **VERY HIGH** — Rewrites Auth (`AuthPanel`, `AuthContext`), security model, and all Firestore services. |
| **Reliability & Limits** | Firestore Spark never sleeps or pauses after inactivity; hard daily cap blocks excess requests until midnight PT. | Neon auto-wakes cleanly on query without manual intervention; free compute-hour caps apply under heavy load. | **CRITICAL RELIABILITY FLAW**: Supabase Free **pauses projects after 7 days of inactivity**, requiring manual dashboard un-pause. |

---

## 5. Server-Authoritative Applicant Registration & Eligibility Design (Task 3)

### 5.1 Honest Eligibility States (No Misrepresentation of Self-Reported DOB)
Never store or display self-reported DOB as identity verification. Enforce a strict 3-state model:
1. **`"unverified"`**: Authenticated (`email_verified == true`), no registration/DOB submitted or prior submission rejected (`< 18`).
2. **`"self_declared_18_plus_pending_evidence"`**: Applicant submitted an `18+` DOB and explicit self-attestation via `POST /api/registration/submit`. **Explicitly labeled in DB/UI as unverified self-declaration.** AI processing & job matching remain **DENIED (`HTTP 403`)**.
3. **`"evidence_verified_adult"`**: Granted **ONLY** server-side after trusted eligibility evidence succeeds (signed KYC/IDV provider webhook — e.g., Fayda e-KYC / Veriff / Stripe Identity — OR formal administrator document verification via `POST /api/admin/eligibility/attest` writing an immutable audit record).

### 5.2 Authoritative Server Registration Flow (Synthetic Test Identities Only)
1. **Token Verification**: Client calls `POST /api/registration/submit` with `Authorization: Bearer <Firebase ID Token>`. Express verifies signature, issuer, audience, `exp`, `email_verified === true`, and checks revocation / `accountStatus !== 'suspended'`.
2. **Input Sanitization & Rejection of Client Privilege Claims**: Server runs Zod validation, strips any client-injected `adultEligibilityStatus`, `isAdultConfirmed`, `eligibilityEvidenceTier`, or `role`. If `calculateAgeFromDob(dateOfBirth) < 18`, server rejects (`HTTP 403`) and logs underage rejection without unlocking a profile.
3. **Server-Only Write (`firebase-admin` / DB Transaction)**:
   - Server writes `/applicants/{uid}` (with `adultEligibilityStatus: 'self_declared_18_plus_pending_evidence'`) and `/eligibility_records/{uid}` (`allow create, update, delete: if false;` in `firestore.rules` so clients **cannot** create or mutate it).
   - `firestore.rules` sets `/applicants/{uid}` `allow create: if false;` and restricts client `update` strictly to benign preference fields (`fullName`, `phoneNumber`, `targetDubaiSector`, etc.), forbidding writes to `dateOfBirth`, `adultEligibilityStatus`, `isAdultConfirmed`, `ageYearsAtVerification`, `eligibilityEvidenceTier`, `eligibilityVerifiedAt`, `aiProcessingConsent`, `aiConsentAcceptedAt`, `aiConsentRevokedAt`.
4. **Trusted Evidence Transition**: Only verified webhook HMAC/signature verification or `requireAdminRole` evidence attestation transitions `/eligibility_records/{uid}` to `'evidence_verified_adult'` and logs to `/audit_logs`.
5. **Universal Endpoint Gate (`verifyAuthoritativeEligibilityAndConsent`)**:
   - Reads `/eligibility_records/{uid}` + `/users/{uid}` server-side via `firebase-admin`.
   - Denies (`HTTP 403`) unless `accountStatus === 'active'`, `adultEligibilityStatus === 'evidence_verified_adult'`, `aiProcessingConsent === true`, AND `!aiConsentRevokedAt`.
   - Enforced on **every** protected AI, matching, scoring (`/api/scoring/evaluate`), validation (`/api/applications/validate`), QA (`/api/qa/evaluate`), tailoring, export, preparation, and submission route.
6. **Consent Withdrawal**: Client toggles consent exclusively via `POST /api/privacy/consent` (`{ consent: boolean }`). Setting `false` updates `aiProcessingConsent: false` + `aiConsentRevokedAt` immediately and blocks all subsequent AI calls; re-enabling clears `aiConsentRevokedAt` cleanly.
7. **Ownership & Synthetic Testing**: Cross-tenant reads/writes (`synth_applicant_a` vs `synth_applicant_b`) blocked by both `firestore.rules` and `assertApplicantOwnership` (`HTTP 403`).

---

## 6. Recommended Architecture (Task 6)

### Selected Architecture: **Render Free (Express 4 Backend) + Standard Firebase Spark Plan (Auth + Firestore via `firebase-admin`) + Optional Cloudflare Pages Free (Static SPA)**

- **Why Best Choice**:
  - **$0/month mandatory cost**, **no credit card required** across every service.
  - **Minimal code disruption**: Keeps React 19, Vite 8, Express 4 (`server.ts`, `apiRouter.ts`), `@google/genai`, `pdfkit`/`mammoth`/`unpdf`/`docx`, Firebase Auth, Firestore collections, and `firestore.rules` security boundaries.
  - Solves the critical adult-eligibility flaw completely by disabling client creation/modification of protected eligibility fields in `firestore.rules` and executing authoritative writes exclusively from Express using `firebase-admin`.
- **Components Unchanged**:
  - React 19 UI components, Tailwind styling, deterministic scoring/matching/QA domain logic, `pdfkit`/`docx`/`mammoth`/`unpdf` document pipelines, SSRF public fetch guards, `server/ai/geminiClient.ts` & `quotaManager.ts`.
- **Components Requiring Targeted Modification (When Approved)**:
  - Install `firebase-admin` in `package.json`; add `server/lib/firebaseAdmin.ts` reading service account credentials from Render environment secret (`FIREBASE_SERVICE_ACCOUNT_JSON`).
  - Add `POST /api/registration/submit`, `POST /api/privacy/consent`, `POST /api/admin/eligibility/attest` (or IDV webhook), and apply `verifyAuthoritativeEligibilityAndConsent` to `/api/scoring/evaluate`, `/api/applications/validate`, `/api/qa/evaluate`, and all AI routes.
  - Update `firestore.rules`, `src/services/applicantService.ts`, `src/pages/RegistrationPage.tsx`, `src/shared/schemas.ts`, and `src/shared/types.ts` to enforce the 3 honest eligibility states and lock client writes.
  - Add explicit CORS allowlist in `server.ts` if SPA (`Cloudflare Pages` / `Firebase Hosting`) runs on a separate origin from Render API (`https://<app>.onrender.com`), OR serve static `dist/` directly from Render for same-origin simplicity.
- **Prerequisites**:
  1. Confirm ownership of `profound-camp-vfbwx` (or provision a user-owned free Firebase Spark project at `console.firebase.google.com` if AI Studio Starter Tier blocks service-account key export).
  2. Select trusted 18+ evidence workflow (external KYC/IDV provider vs administrator document-review attestation).
  3. Enable `GEMINI_API_KEY` + `FIREBASE_SERVICE_ACCOUNT_JSON` as encrypted secrets in Render Dashboard.
- **Remaining Security & Privacy Risks**:
  - **Gemini Free Tier Data Policy**: On the free Gemini API tier, prompts/responses may be used by Google to improve models — meaning free-tier Gemini should only receive minimized/non-identifying CV excerpts (never passport numbers/raw ID scans) until a billed Gemini tier (`Tier 1`) is enabled.
  - **In-Memory Rate Limiter Reset**: Render Free spin-down resets in-memory `quotaManager` counters and LRU cache; acceptable for low-traffic launch, upgradeable later via free Upstash Redis if needed.
  - **50–60s Cold Start UX**: First request after 15 minutes idle waits ~1 minute on Render Free; frontend needs friendly loading/retry handling on `/api/*`.
- **What Happens When Free Limits Are Exceeded**:
  - **Render (`750 hrs/mo` or egress)**: Service pauses until next calendar month (no surprise bill).
  - **Firestore Spark (`50k reads / 20k writes / 1 GiB`)**: Requests fail with quota errors until midnight Pacific Time (no charges).
  - **Gemini Free Tier (`RPM/RPD`)**: Returns `HTTP 429`; existing `quotaManager` cooldown + fallback model logic absorbs transient spikes gracefully.

---

## 7. Migration Risks & Mitigations

| Risk | Impact | Mitigation |
| --- | --- | --- |
| `profound-camp-vfbwx` is Starter Tier and blocks service-account key download | Cannot run `firebase-admin` against current project at $0 | Create a user-owned free **Firebase Spark** project (or pivot to **Option B: Neon Free Postgres + keep `profound-camp-vfbwx` Auth**). |
| Render Free 15-min spin-down breaks 50s cold-start API calls | Initial `/api/registration/submit` or AI request times out | Set `apiClient.ts` timeout >= 75s, show waking indicator, and optionally offload static `dist/` to **Cloudflare Pages Free** so UI loads instantaneously while backend wakes. |
| Exposing service account JSON in Git or client bundle | Full Firestore/Auth compromise | Store exclusively in Render secret env var (`FIREBASE_SERVICE_ACCOUNT_JSON`), never commit to Git, verify `.gitignore` excludes `*.json` keys. |
| Split-origin CORS if frontend is on Cloudflare Pages and API on Render | Preflight failures or overly broad `*` CORS | Configure strict `ALLOWED_ORIGINS` allowlist in Express `server.ts`. |

---

## 8. Phased Implementation Roadmap (Pending Approval)

1. **Phase 0 — Ownership & Git Sync Resolution**: Confirm `profound-camp-vfbwx` ownership (or stand up user-owned Spark project) and sync local GitHub `syntax-ict/jobbridge-ai` `main` SHA with `/app/applet`.
2. **Phase 1 — Server Authority & Schema Hardening**: Add `firebase-admin`, `/eligibility_records/{uid}`, server endpoints (`registration/submit`, `privacy/consent`, `admin/eligibility/attest`), and enforce honest 3-state enums across all API routes.
3. **Phase 2 — Firestore Rules & Frontend Refactor**: Lock `/applicants/{uid}` creation/protected fields in `firestore.rules`, route registration/consent through Express, remove misleading `"verified_adult"` copy, and configure Render (`render.yaml`) + CORS.
4. **Phase 3 — Verification Gates**: Execute `SEC-ELIG-01`..`06` in JDK Firebase Emulator + staging accounts, plus `npm test`, `npm run test:http`, `npm run lint:rules`, `tsc --noEmit`, and `vite build`.

---

## 9. Official Documentation References

- Render Free Web Services & Limits: `https://render.com/docs/free` and `https://render.com/docs/web-services`
- Cloudflare Workers Limits & `nodejs_compat`: `https://developers.cloudflare.com/workers/platform/limits/` and `https://developers.cloudflare.com/workers/runtime-apis/nodejs/`
- Cloudflare Pages Limits & Functions: `https://developers.cloudflare.com/pages/platform/limits/` and `https://developers.cloudflare.com/pages/functions/`
- Vercel Functions Limitations & Fair Use (Hobby): `https://vercel.com/docs/functions/limitations` and `https://vercel.com/docs/limits/fair-use-guidelines`
- Koyeb Plans & Free Tier: `https://www.koyeb.com/docs/quickstart/pricing-and-billing`
- Firebase Pricing (Spark vs Blaze) & Admin SDK Setup: `https://firebase.google.com/pricing` and `https://firebase.google.com/docs/admin/setup`
- Neon Postgres Plans & Free Tier: `https://neon.com/docs/introduction/plans`
- Supabase Plans & Inactivity Pausing: `https://supabase.com/docs/guides/platform/going-into-prod`
- Google Gemini API Pricing & Rate Limits: `https://ai.google.dev/gemini-api/docs/pricing` and `https://ai.google.dev/gemini-api/docs/rate-limits`

---

## 10. Outstanding Questions

1. **Firebase Project Ownership**: Is `profound-camp-vfbwx` an AI Studio Starter Tier project (no GCP IAM/key access) or a user-owned Firebase project? If Starter Tier, do you approve creating a user-owned `$0` Firebase Spark project (Architecture A) vs keeping `profound-camp-vfbwx` Auth and moving DB to Neon Postgres Free (Architecture B)?
2. **Trusted 18+ Verification Mechanism**: Will initial production launch verify trusted 18+ eligibility via an administrator document-review workflow (`POST /api/admin/eligibility/attest`), or integrate a third-party KYC/IDV provider (e.g., Ethiopian Fayda e-KYC / Veriff / Stripe Identity)?
3. **Gemini Privacy Acceptance on Free Tier**: Given that Gemini API Free Tier terms permit Google product-improvement use of prompts, is minimized non-PII CV text acceptable at launch, or will billing Tier 1 be required before processing real applicant CVs?
