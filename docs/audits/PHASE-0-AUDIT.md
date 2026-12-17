# JOBBRIDGE AI — Phase 0 Baseline Audit

- **Scope**: Initial comprehensive security, Firebase isolation, API authorization, Gemini integration, document handling, privacy, and responsive UI/performance baseline audit.
- **Methodology**: Static codebase inspection, Firestore rules & schema review (`security_spec.md`, `firestore.rules`, `firebase-blueprint.json`), server route & middleware audit, and automated test evaluation. Zero code was altered during baseline discovery; gaps identified here drove Phases A, B, and C.

---

## 1. Security Audit Baseline Domains Reviewed

| Domain | Baseline Findings |
| --- | --- |
| **Firebase Auth & Rules** | Email verification enforced in `AuthContext.tsx` and `firestore.rules` (`request.auth.token.email_verified == true`); default deny `/{document=**}`; `/admins/{uid}` write-locked (`false`); `/users/{uid}` role locked on create/update; owner-scoped `applicantUid` reads/lists; `cv_documents` excludes even admins. **Gap found**: `AuthPanel.tsx` Google Sign-In handler lacked dedicated `try/catch/finally`, busy lock, and popup cancellation/blocking error feedback. |
| **Server Authorization & Validation** | Server verifies Firebase ID tokens via RSA-256 against Google x509 certs (`server/security/authorization.ts`), enforces verified email (`403`) and server-resolved admin role (`ADMIN_EMAILS` / `/admins/{uid}`), validates payloads via Zod, checks `applicantUid` ownership and Firestore authoritative state (`verifyAuthoritativeApplicantConsent`, `verifyAuthoritativeApplicationForSubmission`), enforces sliding-window rate limiting (`429 + Retry-After`), and sanitizes error responses. **Gap found**: Automated HTTP tests only checked unauthenticated/forged `401` on live `:3000` and needed full 8-scenario boundary coverage (`401`/`403`/`200`) across `apiRouter`. |
| **Gemini Integration & Secrets** | `GEMINI_API_KEY` stays strictly server-side (`process.env.GEMINI_API_KEY`), redacted in `extractGeminiErrorDetails` (`AIza*`, `AQ.*`, `Bearer *`, `sk-*`), excluded from Vite `dist/` bundles. SSRF protection (`safePublicFetch.ts`) blocks HTTP, localhost, metadata IPs, RFC1918, and IPv4-mapped IPv6 addresses. **Runtime gap discovered later in live pilot**: `structuredOutput.ts` fell back to `gemini25FlashCandidate` on `429`/quota errors but failed fast on transient `503` high-demand errors. |
| **Document Upload & Privacy** | Upload cap `5 MB` (`MAX_CV_UPLOAD_BYTES`), magic-byte + MIME + extension checks in `cvExtractionService.ts`, macro/executable/spoof blocking, metadata-only `/cv_documents` (no binary blobs or public storage URLs), no `portalPassword` storage, `18+` adult age gate, explicit AI consent + revocation (`aiConsentRevokedAt`), and self-service cascade deletion (`deleteAllMyApplicantData`). |

---

## 2. UI & Performance Baseline Domains Reviewed

- **Target Viewports**: `1440px`, `1366px`, `768px`, `390px`, `360px`.
- **Structural Review**:
  - Route-level code splitting in `src/App.tsx` (`React.lazy`) keeps page chunks (`9.3K`–`124K`) separate from vendor chunks (`vendor-firebase-core`, `vendor-react`, `vendor-zod`, `vendor-icons`).
  - Mobile drawer (`SidebarNav.tsx`) constrained to `w-[260px] max-w-[85vw]` with `role="dialog"`, `aria-modal="true"`, `Escape` handler, and focus restoration.
  - Data-dense views (`RecommendationsPage.tsx`, `ApplicationTrackingDashboard.tsx`) swap desktop `overflow-x-auto` tables for `md:hidden` stacked mobile cards under `768px`.
  - Loading skeletons (`LoadingSkeletonPanel`), empty states (`EmptyStatePanel`), adult gate notices (`AdultEligibilityGateNotice`), and inline `role="alert"` / `role="status"` alerts present across modules.
- **Baseline Gap**: Live browser rendering at all 5 viewport sizes could not execute inside the container due to missing Chromium/Playwright binaries.

---

## 3. Remediation Routing

- **Phase A**: Google Sign-In error/busy handling in `src/components/auth/AuthPanel.tsx` + expanded 8-scenario server authz suite in `scripts/runHttpSecurityChecks.ts` + `scripts/testGoogleSignInFlow.ts`. -> **Completed**.
- **Phase B**: Step 2 Partial QA verification tracker classifying verified container proof vs external environment gates. -> **Completed**.
- **Phase C**: Transient `503` fallback resilience in `server/ai/structuredOutput.ts` + `AI-RESILIENCE-01` + live `firestore.rules` deployment (`fax.DeployRules`) and unauthenticated REST probe. -> **Completed**.
