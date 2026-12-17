# JOBBRIDGE AI — Automated & External Test Results

This report records only observed command outputs and inspection evidence. Tests blocked by missing container runtimes (Chromium/Playwright, Java JDK for Firestore Emulator, live synthetic Auth credentials) are explicitly marked **`NOT EXECUTED`**.

---

## 1. Automated Command Runs (Latest Verified State)

| Command | Script | Outcome | Verified Scope |
| --- | --- | --- | --- |
| `npm test` | `scripts/runVerificationSuite.ts` | **PASS (15/15)** | `REG-01`, `CV-01`, `CV-02`, `SEC-01`, `VER-01`, `MAT-01`, `DOC-01`, `APP-01`, `QA-01`, `RULES-01`, `MAT-02`, `DOC-02`, `APP-02`, `PRIV-01`, `AI-RESILIENCE-01` |
| `npm run test:http` | `scripts/runHttpSecurityChecks.ts` | **PASS (4/4)** | `[MOCKED-AUTHZ-HARNESS]` (8 authz scenarios using ephemeral RSA keys & mocked Firestore REST), `[JWT-UNIT]` (7/7 forged tokens), `[RATE-LIMIT]` (`429 + Retry-After`), `[HTTP-BOUNDARY]` (live `http://127.0.0.1:3000`: 26/26 protected endpoints `401`, `/api/health`, `400/404/413` guards) |
| `npm run pilot` | `scripts/runControlledPilot.ts` | **PASS (8/8)** | End-to-end synthetic TVET applicant pipeline with live Gemini API & live Careem/Aramex/Majid Al Futtaim vacancies, DOCX/PDF export, portal handoff, and 9-dim QA gate (passed immediately after Phase C `503` fallback fix) |
| `npx tsx scripts/testGoogleSignInFlow.ts` | `scripts/testGoogleSignInFlow.ts` | **PASS** | Controlled unit & SSR check of `formatAuthError`, `executeGoogleSignInFlow` busy guard, popup cancel/block messages, retry recovery, and signed-out / unverified `AuthPanel` markup |
| `npm run lint:rules` | `eslint firestore.rules` | **PASS** | `@firebase/eslint-plugin-security-rules` clean |
| `npm run lint` (`tsc --noEmit`) | TypeScript compiler | **PASS** | Zero type errors |
| `npm run build` (`vite build`) | Vite bundler | **PASS** | Rebuilt production `dist/` cleanly |
| Live Firestore REST unauth probe | `curl` against `ai-studio-89b4f769-1303-44e8-8810-36b691ac1cf5` | **PASS** | Returned `HTTP 403` across all 13 collections (`users`, `applicants`, `education`, `experience`, `skills`, `cv_documents`, `applications`, `job_matches`, `job_sources`, `jobs`, `job_verifications`, `audit_logs`, `admins`) + sampled doc paths after `fax.DeployRules` |

---

## 2. Step 2 / Phase B & C QA Execution Matrix

| Test ID | Status | Method | Evidence Summary | Remaining Action |
| --- | --- | --- | --- | --- |
| **AUTH-01** | **VERIFIED PASS** (Unit/SSR) | `testGoogleSignInFlow.ts` + code review | Single-flight busy lock, `try/catch/finally`, popup error mapping, `AuthContext` unverified gate | Live browser popup check (`AUTH-02`) |
| **AUTH-02** | **NOT EXECUTED** | Browser + Firebase Auth (`profound-camp-vfbwx`) | Unverified gating confirmed in code; live Google OAuth popup & verification email click not run without browser/accounts | Test live OAuth popup & inbox verification on Dev URL |
| **FS-01** | **VERIFIED PASS** (Static Spec & Query Audit) | `lint:rules`, `RULES-01`, `applicantService.ts` review | 17 Dirty Dozen rules invariants matched; client queries owner-scoped + `limit(...)` | Live/emulator rule execution (`FS-LIVE-01`) |
| **FS-LIVE-01** | **VERIFIED PARTIAL / AUTH TESTS NOT EXECUTED** | `fax.DeployRules` + REST probe (unauth) | Unauth REST `GET` confirmed `403` on all 13 collections; authenticated A vs B / minor / consent tests blocked (no JDK Emulator or test credentials in container) | Run `DIRTY_DOZEN_CASES` + Applicant A/B matrix against JDK Firestore Emulator or staging |
| **API-AUTHZ-01** | **VERIFIED PASS** (Live `:3000` + Mocked AuthZ) | `npm run test:http` | Live `:3000` returned `401` on 26/26 endpoints + `429` rate limit; mounted `apiRouter` passed all 8 scenarios via ephemeral RSA keys + mocked Firestore REST | Real Firebase ID token run (`API-LIVE-01`) |
| **API-LIVE-01** | **NOT EXECUTED** | Real Firebase ID tokens vs `/api/*` | Requires real Google-signed Firebase Auth ID tokens for synthetic Applicant A, Applicant B, and Admin | Run authenticated `/api/*` matrix with real staging tokens |
| **UI-RESP-01** | **VERIFIED PASS** (Static Layout, A11y & Build) | Source audit + `tsc` + `vite build` | `md:hidden` mobile cards, `overflow-x-auto` tables, `w-[260px] max-w-[85vw]` mobile drawer + focus restoration, `aria-*` tablists & alerts | Live browser sweep (`UI-BROWSER-01`) |
| **UI-BROWSER-01** | **NOT EXECUTED** | Headless Chromium / Playwright | Blocked in container (no Chromium/Playwright binary installed) | Run Playwright across `1440px`, `1366px`, `768px`, `390px`, `360px` on Dev URL |
