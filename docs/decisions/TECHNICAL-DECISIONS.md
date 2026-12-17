# JOBBRIDGE AI — Technical & Security Decisions

This log records core architectural and remediation decisions verified in the repository.

---

## TD-01: Caller-Token Firestore Verification Instead of Privileged Admin SDK Bypass
- **Context**: Using `firebase-admin` service-account credentials on backend API routes can unintentionally bypass Firestore Security Rules (`firestore.rules`) and widen blast radius if an endpoint misses an ownership check.
- **Decision**: Verify incoming Firebase ID tokens server-side (`server/security/authorization.ts` via Google x509 RS256 certificates) and perform authoritative Firestore REST lookups using the **caller's own Bearer token** (`fetchFirestoreDocumentAsCaller`) alongside explicit server checks (`assertApplicantOwnership`, `requireAdminRole`, `verifyAuthoritativeApplicantConsent`, `verifyAuthoritativeApplicationForSubmission`).
- **Trade-off**: Requires caller to supply a valid verified Firebase ID token on every protected request; eliminates privilege-escalation risk from server-side admin DB shortcuts.

## TD-02: Deterministic Matching & Factual Guardrails Separated from Generative AI
- **Context**: Pure LLM scoring and CV rewriting risk hallucinated degrees/certifications, opaque rejections, or unfair disqualification of Ethiopian TVET/diploma candidates.
- **Decision**: Keep compatibility scoring (`30/25/15/15/10/5` weights, hard eligibility screening, TVET vocational exemption, Top-10 cap) strictly deterministic in TypeScript (`server/services/careerMatchingService.ts`), and enforce post-generation factual verification (`enforceFactualCvGuardrails`, `detectUngroundedCvProseClaims`, 9-dimension QA gate) before DOCX/PDF export.

## TD-03: Zero Unapproved Auto-Submission & Metadata-Only CV Storage
- **Context**: Storing third-party employer passwords, auto-submitting applications, or storing raw identity/passport scans creates severe privacy, compliance, and liability risks.
- **Decision**: Both `firestore.rules` and server routes block `portalPassword` fields, forbid unapproved `submitted` states (requiring explicit `applicantApproved == true` + `applicantApprovedAt`), prohibit CAPTCHA/login bypass, omit passport/ID scan collection, and store metadata excerpts only in `/cv_documents` (parsing PDF/DOCX buffers transiently in memory).

## TD-04: Google Sign-In Single-Flight Guard & Actionable Inline Alerts (Phase A)
- **Context**: Baseline audit identified that clicking "Continue with Google" in `src/components/auth/AuthPanel.tsx` lacked `try/catch/finally` error handling and duplicate-click protection.
- **Decision**: Extracted testable `executeGoogleSignInFlow` and expanded `formatAuthError` inside `AuthPanel.tsx`, reusing existing `signInWithGoogle` and inline `role="alert"` UI without introducing a duplicate authentication mechanism.

## TD-05: Mocked Authorization Harness Clearly Distinguished from Real Firebase Auth (Phase A)
- **Context**: Container environment lacks live synthetic Firebase Auth user credentials (`Applicant A`, `Applicant B`, `Admin`) for minting genuine Google-signed JWTs.
- **Decision**: Added `[MOCKED-AUTHZ-HARNESS]` in `scripts/runHttpSecurityChecks.ts` testing mounted `apiRouter` with ephemeral RSA-2048 keys and mocked x509/Firestore REST endpoints across all 8 authorization scenarios (`401`/`403`/`200`), while explicitly reporting live Firebase token tests (`API-LIVE-01`) as `NOT EXECUTED` rather than claiming mocked tests prove Google token minting.

## TD-06: Gemini `503` / Transient Unavailability Fallback (Phase C)
- **Context**: Controlled live pilot (`npm run pilot`) failed with `HTTP 503` (`gemini-4-hydrogen is currently experiencing high demand`) because `server/ai/structuredOutput.ts` ran primary requests with `maxRetries: 0` when a fallback existed, yet `isQuotaExhaustedError` checked only `429`/quota errors.
- **Decision**: Introduced exported `shouldUseFallbackModel(error)` (`isQuotaExhaustedError(error) || isTransientAiError(error)`) for both `invokeStructuredModelOnce` and `runGroundedSearch`, enabling automatic fallback to `gemini25FlashCandidate` on transient `503`/`5xx`/network spikes and verified via `AI-RESILIENCE-01` plus `npm run pilot` (`8/8` pass).

## TD-07: Strict Evidence Honesty & Conditional Hold Gate
- **Context**: Container lacks Chromium/Playwright, Java JRE/JDK (required by Firebase Firestore Emulator), and signed-in staging test accounts.
- **Decision**: Mark container-verified suites as `VERIFIED PASS`, mark live browser (`UI-BROWSER-01`, `AUTH-02`) and authenticated multi-account staging checks (`FS-LIVE-01`, `API-LIVE-01`) as `NOT EXECUTED`, and hold production sign-off until those external checks complete.
