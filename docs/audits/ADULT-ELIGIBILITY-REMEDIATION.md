# JOBBRIDGE AI — Critical Security Remediation Investigation: Adult Eligibility Enforcement

- **Report Date & Time (UTC)**: `2026-12-17T14:36:48Z`
- **Repository**: `syntax-ict/jobbridge-ai`
- **Target Branch**: `main`
- **Git Commit SHA Referenced by External Review**: `b9474757d78da0736aa1d48650354ae9f6b0f735`
- **In-Container Git Verification Status**: `NOT VERIFIED` — `/app/applet` contains no `.git` directory (`git status` and `git rev-parse HEAD` returned `fatal: not a git repository`). Findings below reflect direct inspection of the live workspace files in `/app/applet`.
- **Implementation Status**: **INVESTIGATION & REMEDIATION DESIGN ONLY** — Zero application code, `firestore.rules`, Firebase configuration, or production data modified.

---

## 1. Executive Summary & Overall Assessment

> **Overall Assessment: CRITICAL SECURITY DEFECT CONFIRMED — NO-GO FOR PRODUCTION SIGN-OFF**

**STATUS: `FAILED` (Critical Vulnerability Confirmed in Current Enforcement Architecture)**

Independent review of commit `b9474757d78da0736aa1d48650354ae9f6b0f735` identified a **critical architectural vulnerability** in adult eligibility enforcement. Direct code inspection **VERIFIES** the finding:

1. **Client Self-Attestation Bypass**: `POST /api/registration/validate` performs stateless validation and echoes validated fields back to the browser. The client (`RegistrationPage.tsx` → `registerAdultApplicant`) then writes `/applicants/{uid}` directly via the client Firestore SDK, setting `isAdultConfirmed: true`, `ageYearsAtVerification`, and `adultEligibilityStatus: 'verified_adult'`.
2. **Permissive Firestore Create Rule**: `firestore.rules` permits any authenticated user with `email_verified == true` to `create` `/applicants/{uid}` directly from the client SDK with any self-chosen `dateOfBirth` and any integer `ageYearsAtVerification` in `18..100` (without even checking mathematical consistency between `dateOfBirth` and `ageYearsAtVerification`).
3. **Downstream Privilege Escalation**: Because both `firestore.rules` (`isConfirmedAdultApplicant(uid)`) and the Express backend (`verifyAuthoritativeApplicantConsent`) treat the client-written `/applicants/{uid}` document as authoritative, an unverified user or minor can bypass `/api/registration/validate`, forge `/applicants/{uid}` in one client SDK call, and unlock **all** protected Firestore collections (`education`, `experience`, `skills`, `jobs`, `job_matches`, `cv_documents`, `applications`, `job_verifications`) and **all** server-side Gemini AI endpoints.
4. **Misleading Verification Semantics**: Self-reported DOB + checkbox attestation is currently stored and displayed across schemas, rules, logs, and UI as `'verified_adult'` / `"Adult Eligibility Verified (18+)"` / `"Verified adult identity"`.
5. **Inconsistent Endpoint Gating**: Three protected endpoints (`/api/scoring/evaluate`, `/api/applications/validate`, `/api/qa/evaluate`) do **not** call `verifyAuthoritativeApplicantConsent` and either skip eligibility checks or trust request-body flags.

---

## 2. Scope of Investigation

Inspected all registration, eligibility, consent, Firestore rule, and backend authorization layers:

1. `firestore.rules` (all collection rules and helper functions)
2. `src/services/applicantService.ts` (registration, profile update, consent toggle, admin summary queries)
3. `src/pages/RegistrationPage.tsx` & `src/components/wizard/ConsentReviewStep.tsx` (registration wizard submission & UI messaging)
4. `src/services/apiClient.ts` & `src/context/AuthContext.tsx` (client API calls and workspace gating)
5. `src/shared/schemas.ts` & `src/shared/types.ts` (eligibility schemas, status enums, request validators)
6. `server/services/profileService.ts` & `server/services/eligibilityService.ts` (server validation & completion scoring)
7. `server/routes/apiRouter.ts` (all 26 protected endpoints + `/api/health`)
8. `server/security/authorization.ts` & `server/security/consent.ts` (token verification, Firestore authority checks, consent checks)
9. `server/services/qaEvaluatorService.ts`, `server/services/applicationService.ts`, `server/agents/orchestrator.ts`
10. `src/components/admin/AdminAccountsAndSubmissionsPanel.tsx` (admin display of eligibility status)
11. `skills/system_skills/firebase-integration-rpc/references/admin-sdk.md` (AI Studio Starter Tier vs User-Owned Cloud Project IAM constraints)

---

## 3. Exact Files & Functions Inspected

| File | Functions / Sections Inspected | Verification Finding |
| --- | --- | --- |
| `firestore.rules` | `isConfirmedAdultApplicant(uid)` (`L47-52`), `isValidApplicantProfile(data, uid)` (`L81-114`), `match /applicants/{uid}` (`L446-519`), collections 3–12 (`L521-1045`) | **`FAILED`** — Client `allow create` writes `isAdultConfirmed`, `ageYearsAtVerification`, `adultEligibilityStatus: 'verified_adult'`; `ageYearsAtVerification` is never checked against `dateOfBirth`. |
| `src/services/applicantService.ts` | `fetchApplicantProfile` (`L159-199`), `registerAdultApplicant` (`L201-250`), `updateApplicantProfile` (`L252-301`), `updateAiProcessingConsent` (`L303-336`), `fetchAllApplicantSummariesForAdmin` (`L2047-2101`) | **`FAILED`** — Client executes `setDoc(doc(db, 'applicants', uid), ...)` claiming `'verified_adult'`; `updateAiProcessingConsent(..., true)` does not clear prior `aiConsentRevokedAt`. |
| `src/pages/RegistrationPage.tsx` | `handleFinalSubmit` (`L344-524`), verified banner (`L556-558`) | **`FAILED`** — Two-step non-atomic client flow (`validateRegistrationOnServer` → `registerAdultApplicant`); UI states `"Adult Eligibility Verified (18+)"`. |
| `src/services/apiClient.ts` | `validateRegistrationOnServer` (`L84-102`), `validateProfileUpdateOnServer` (`L104-123`) | **`VERIFIED` (Code behavior)** — Sends bearer token to stateless validation endpoints; relies on browser to persist profile. |
| `server/services/profileService.ts` & `server/services/eligibilityService.ts` | `computeProfileCompletion` (`L26-53`), `validateAdultRegistration` (`L86-129`), `validateProfileUpdate` (`L131-148`) | **`FAILED`** — Pure stateless validators; comment at `L33` claims `"Verified adult identity"`; never persists to Firestore or verifies evidence beyond self-entered DOB string. |
| `server/security/authorization.ts` | `verifyFirebaseIdToken` (`L118-203`), `requireVerifiedAuth` (`L231-248`), `requireAdminRole` (`L250-271`), `assertApplicantOwnership` (`L273-292`), `verifyAuthoritativeApplicantConsent` (`L414-438`), `verifyAuthoritativeApplicationForSubmission` (`L497-561`) | **`FAILED`** — `verifyAuthoritativeApplicantConsent` trusts `/applicants/{uid}` fields written by the client; `verifyFirebaseIdToken` does not check token revocation (`checkRevoked`). |
| `server/security/consent.ts` | `assertAdultAndAiConsent` (`L10-32`), `assertAdultEligibilityOnly` (`L34-49`) | **`VERIFIED` (Helper logic)** — Evaluates supplied booleans/DOB, does not verify evidence source. |
| `server/routes/apiRouter.ts` | All routes `L116-815` | **`FAILED`** — Partial coverage: 10 applicant/workflow routes call `verifyAuthoritativeApplicantConsent`; 3 routes (`/api/scoring/evaluate`, `/api/applications/validate`, `/api/qa/evaluate`) omit Firestore authority checks. |
| `server/services/qaEvaluatorService.ts` | Adult eligibility check (`L492-526`) | **`FAILED` (Trust boundary)** — Evaluates `applicantProfile` fields from HTTP request body rather than authoritative server store. |
| `src/shared/schemas.ts` & `src/shared/types.ts` | `applicantRegistrationSchema` (`L151-192`), `ApplicantProfile` (`types.ts:108-138`), `validateApplicationRequestSchema` (`L1031-1056`), `qaEvaluationRequestSchema` (`L1102-1225`) | **`FAILED`** — Hardcodes `adultEligibilityStatus: 'verified_adult'` and trusts `isAdultConfirmed` boolean in request payloads. |
| `src/components/admin/AdminAccountsAndSubmissionsPanel.tsx` | Eligibility column (`L224-236`) | **`FAILED` (Misleading label)** — Renders `'verified_adult'` as `"18+ Confirmed"`. |

---

## 4. Commands Executed & Investigation Basis

Executed in `/app/applet` during this investigation turn (read-only; no tests or builds modified):

1. `grep -rnIE 'isAdultConfirmed|adultEligibilityStatus|ageYearsAtVerification|verifyAuthoritativeApplicantConsent|isConfirmedAdultApplicant' server src firestore.rules` → **Exit 0** (mapped every reference across backend, frontend, schemas, and Firestore rules).
2. `git status --short` / `git rev-parse HEAD` → **`FAILED`** (`fatal: not a git repository (or any of the parent directories): .git`).
3. `date -u +"%Y-%m-%dT%H:%M:%SZ"` → **Exit 0** (`2026-12-17T14:36:48Z`).
4. Full file reads via `view_file` across `firestore.rules`, `server/routes/apiRouter.ts`, `server/security/authorization.ts`, `server/security/consent.ts`, `server/services/profileService.ts`, `server/services/eligibilityService.ts`, `src/services/applicantService.ts`, `src/pages/RegistrationPage.tsx`, `src/shared/schemas.ts`, `src/shared/types.ts`, `server/services/qaEvaluatorService.ts`, `firestore.rules.test.ts`, `scripts/runHttpSecurityChecks.ts`, and `firebase-integration-rpc/references/admin-sdk.md`.

*(Note: Previously reported in-container test passes in `CURRENT-STATUS.md` — `npm test`, `npm run test:http`, `npm run pilot`, `npm run lint:rules`, `tsc --noEmit`, `vite build` — tested validation logic and mocked/unit authZ boundaries; **live Firestore Rules enforcement against forged adult self-writes was `NOT TESTED` because no JDK/Firebase Emulator is installed in the container**.)*

---

## 5. Complete Endpoint Audit: Reliance on Adult Eligibility

Every route in `server/routes/apiRouter.ts` was inspected against adult eligibility and AI consent enforcement:

### 5.1 Endpoints Calling `verifyAuthoritativeApplicantConsent` (Firestore-Checked — Currently Bypassable via Forged `/applicants/{uid}`)

| Method & Path | Middleware | Authoritative Check Called | Vulnerability / Gap |
| --- | --- | --- | --- |
| `POST /api/intelligence/readiness` | `requireVerifiedAuth` | `verifyAuthoritativeApplicantConsent(authUser, authUser.uid)` | Trusts client-writable `/applicants/{uid}` (`isAdultConfirmed` & `aiProcessingConsent`). |
| `POST /api/cv/analyze` | `requireVerifiedAuth` | `verifyAuthoritativeApplicantConsent(authUser, authUser.uid)` | Same client-writable `/applicants/{uid}` trust issue. |
| `POST /api/discovery/run` | `requireVerifiedAuth` | `verifyAuthoritativeApplicantConsent(authUser, authUser.uid)` | Same client-writable `/applicants/{uid}` trust issue. |
| `POST /api/verification/verify` | `requireVerifiedAuth` | Skipped if `role === 'admin'`; else `verifyAuthoritativeApplicantConsent(authUser, authUser.uid)` | Non-admin relies on client-writable `/applicants/{uid}`. |
| `POST /api/matching/evaluate` | `requireVerifiedAuth` + owner check | `verifyAuthoritativeApplicantConsent(authUser, applicantProfile.uid)` | Non-admin relies on client-writable `/applicants/{uid}`; admin reading another user's `/applicants/{uid}` uses admin bearer token. |
| `POST /api/matching/rank` | `requireVerifiedAuth` + owner check | `verifyAuthoritativeApplicantConsent(authUser, applicantProfile.uid)` | Same as `/matching/evaluate`. |
| `POST /api/cv/tailor` | `requireVerifiedAuth` + owner check | `verifyAuthoritativeApplicantConsent(authUser, applicantProfile.uid)` | Same as `/matching/evaluate`. |
| `POST /api/cv/export` | `requireVerifiedAuth` | Skipped if `role === 'admin'`; else `verifyAuthoritativeApplicantConsent(authUser, authUser.uid)` | Same for applicant; admin bypass lacks `targetUid` consent verification if exporting an applicant's document. |
| `POST /api/applications/prepare` | `requireVerifiedAuth` + `assertApplicantOwnership` | `verifyAuthoritativeApplicantConsent(authUser, applicantProfile.uid)` | Same client-writable `/applicants/{uid}` trust issue. |
| `POST /api/applications/submit` | `requireVerifiedAuth` | `verifyAuthoritativeApplicationForSubmission` → calls `verifyAuthoritativeApplicantConsent(authUser, authUser.uid)` | Rejects cross-user (`applicantUid !== authUser.uid`), but trusts client-writable `/applicants/{uid}`. |

### 5.2 Endpoints Missing Authoritative Adult Eligibility / Consent Verification

| Method & Path | Middleware | Current Check | Defect / Risk |
| --- | --- | --- | --- |
| `POST /api/registration/validate` | `requireVerifiedAuth` | `validateAdultRegistration(req.body)` | **`CRITICAL`**: Stateless check only; returns `eligible: true` to client without persisting or issuing server-verified authority. |
| `POST /api/profile/validate` | `requireVerifiedAuth` | `validateProfileUpdate(payload, counts)` | **`MEDIUM`**: Stateless validator; trusts client-supplied `counts` and does not write or verify eligibility status. |
| `POST /api/scoring/evaluate` | `requireVerifiedAuth` | `deterministicScoreRequestSchema` only | **`HIGH`**: Performs **zero** adult eligibility or AI consent verification against Firestore. Any `email_verified` minor/unregistered user can invoke it. |
| `POST /api/applications/validate` | `requireVerifiedAuth` | `validateApplicationRequestSchema` (`req.body.applicantProfile.isAdultConfirmed === true && aiProcessingConsent === true`) | **`HIGH`**: Trusts raw HTTP request body flags; **never queries Firestore**. Revoked consent or unregistered user passes by sending `{ isAdultConfirmed: true, aiProcessingConsent: true }`. |
| `POST /api/qa/evaluate` | `requireVerifiedAuth` + `assertApplicantOwnership` | `qaEvaluationRequestSchema` + `qaEvaluatorService` reading `req.body.applicantProfile` | **`HIGH`**: Evaluates client-supplied `applicantProfile.isAdultConfirmed` / `dateOfBirth` from HTTP body; **never queries Firestore** and does not require `aiProcessingConsent == true`. Admin privacy-isolation mode (`!applicantProfile`) skips check by design, but applicant invocations must verify authoritative eligibility/consent. |

### 5.3 Session & Admin Endpoints (Do Not Process Applicant Eligibility)

- `GET /api/health` (public minimal metadata) — **`VERIFIED`**
- `GET /api/auth/session` (`requireAnySignedInAuth`) — **`VERIFIED`**
- `POST /api/admin/*` and `GET /api/admin/*` (`requireAdminRole`) — Admin-scoped endpoints; rely on server role check (`ADMIN_BOOTSTRAP_EMAIL` / `ADMIN_EMAILS` / `/admins/{uid}`). Note: `resolveTrustedServerRole` in `authorization.ts:104-110` probes `/admins/{uid}` using caller token, which is governed by `/admins/{uid}` read rules (`isSignedInSelf(uid) || isAdmin()`).

---

## 6. Confirmed Defects & Severity

| ID | Severity | Status | Summary |
| --- | --- | --- | --- |
| **ELIG-CRIT-01** | **CRITICAL** | `FAILED` | Client writes its own `isAdultConfirmed: true`, `ageYearsAtVerification`, `adultEligibilityStatus: 'verified_adult'`, and `dateOfBirth` directly to `/applicants/{uid}`. `firestore.rules` permits arbitrary self-creation with `18 <= ageYearsAtVerification <= 100` (without even comparing `ageYearsAtVerification` to `dateOfBirth`), and `verifyAuthoritativeApplicantConsent` trusts that document. |
| **ELIG-CRIT-02** | **CRITICAL** | `FAILED` | Self-reported DOB + checkbox attestation is described as identity/adult verification (`'verified_adult'`, `"Adult Eligibility Verified (18+)"`, `"Verified adult identity"`), creating false assurance of KYC/age-proof verification where none exists. |
| **ELIG-HIGH-01** | **HIGH** | `FAILED` | `/api/scoring/evaluate`, `/api/applications/validate`, and `/api/qa/evaluate` omit `verifyAuthoritativeApplicantConsent`, allowing unregistered, minor, unverified, or consent-withdrawn accounts to call these endpoints with synthetic request JSON. |
| **ELIG-HIGH-02** | **HIGH** | `FAILED` | `firestore.rules` `isConfirmedAdultApplicant(uid)` (`L47-52`) locks all credential/job/CV/application writes behind client-writable `/applicants/{uid}` fields, meaning Firestore rule gating provides zero protection against a user forging `/applicants/{uid}` via browser dev tools or Firebase REST API. |
| **ELIG-MED-01** | **MEDIUM** | `FAILED` | Consent re-grant in `updateAiProcessingConsent(uid, true)` (`applicantService.ts:309-314`) preserves stale `aiConsentRevokedAt` (`firestore.rules:492-494` forbids removing/overwriting it on re-consent), causing ambiguous audit state if `aiProcessingConsent` and `aiConsentRevokedAt` are both present. |
| **ELIG-MED-02** | **MEDIUM** | `FAILED` | `verifyFirebaseIdToken` (`authorization.ts:118-203`) verifies signature/exp/iss/aud locally without checking Firebase Auth token revocation or `/users/{uid}.accountStatus == 'suspended'`. Suspended accounts with still-valid `<1h` ID tokens retain API access until token expiry unless revoked/checked server-side. |

---

## 7. Proposed Server-Authoritative Applicant Registration Architecture

### 7.1 Crucial Platform Constraint (Starter Tier vs User-Owned Cloud Project)

Per AI Studio / Firebase integration architecture (`firebase-integration-rpc/references/admin-sdk.md`):
- Server-side runtime code runs under a service account that **cannot** read/write Firestore or call Firebase Auth user-management APIs (`setCustomUserClaims`, `verifyIdToken(token, true)`) on a **Google-hosted Starter Tier project** (`7 PERMISSION_DENIED`).
- Furthermore, **Cloud Firestore Security Rules have no secret-key store and no HMAC/RSA signature verification primitive**. A client-submitted signed blob cannot be cryptographically verified inside `firestore.rules`.
- **Conclusion (`VERIFIED`)**: To make `/applicants/{uid}` and protected adult eligibility fields **genuinely non-writable by clients in `firestore.rules`**, the Firebase project `profound-camp-vfbwx` **MUST** be a **user-owned Google Cloud / Firebase project** with IAM least-privilege roles granted to the runtime service account:
  - `roles/datastore.user` (server-side authoritative Firestore reads/writes via `firebase-admin`)
  - `roles/firebaseauth.admin` (or `roles/firebaseauth.viewer` for `verifyIdToken(token, true)` revocation checks; `roles/firebaseauth.admin` if setting custom claims)

*(If staying on a Starter Tier project temporarily, no `firestore.rules` expression can prevent an `email_verified` user from falsifying self-entered DOB in a client write — making project upgrade to User-Owned GCP + IAM a mandatory prerequisite for true production enforcement.)*

---

### 7.2 Target Data Model & Honest Eligibility State Machine

Split applicant data into **client-editable profile preferences** and **server-authoritative eligibility & consent governance**:

#### Collection A: `/applicants/{uid}` (Profile Metadata — Server-Created, Client-Update-Restricted)
- **Creation**: `allow create: if false;` in `firestore.rules` (created exclusively by Express server using `firebase-admin` via `POST /api/registration/submit`).
- **Protected Fields (Immutable to Client Updates in `firestore.rules`)**:
  - `uid`, `createdAt`, `selfReportedDateOfBirth`
  - `selfDeclaredAdult18Plus` (`boolean`)
  - `declaredAgeYearsAtRegistration` (`number`)
  - `adultEligibilityStatus`:
    - `'unverified'`
    - `'self_declared_18_plus_pending_evidence'` *(honest label for DOB + checkbox; **NOT** sufficient for AI access or `'verified_adult'` display)*
    - `'evidence_verified_adult'` *(granted ONLY server-side upon trusted evidence verification)*
    - `'rejected_underage'` / `'suspended'`
  - `eligibilityEvidenceTier`: `'none' | 'self_declared_dob_only' | 'trusted_idv_provider' | 'admin_reviewed_document'`
  - `eligibilityVerifiedAt`, `eligibilityVerifiedBy`
  - `aiProcessingConsent`, `aiConsentAcceptedAt`, `aiConsentRevokedAt` *(see 7.4 for consent mutations)*
- **Client-Writable Fields via `update`**: Only benign career preferences and non-privileged contact updates (`fullName`, `displayName`, `email`, `phoneNumber`, `nationality`, `currentCountry`, `ethiopianRegion`, `currentCity`, `passportStatus`, `portfolioUrl`, `targetDubaiSector`, `desiredJobCategories`, `salaryExpectationAed`, `preferredLocation`, `relocationReadiness`, `availability`, `workAuthorizationStatus`, `experienceLevel`, `profileCompletionPercent`, `updatedAt`).

#### Collection B: `/eligibility_records/{uid}` (Strictly Server-Only Vault)
- **Firestore Rules**:
  - `allow get: if isValidId(uid) && (isOwner(uid) || isAdmin());` *(applicant can read their own status cleanly)*
  - `allow list: if isAdmin();`
  - `allow create, update, delete: if false;` *(100% non-writable by any client SDK, including admins via client SDK)*
- **Schema** (written strictly by `firebase-admin`):
  - `uid`, `selfReportedDateOfBirth`, `selfDeclaredAdult18Plus`, `declaredAgeYears`
  - `adultEligibilityStatus`: `'unverified' | 'self_declared_18_plus_pending_evidence' | 'evidence_verified_adult' | 'rejected_underage'`
  - `evidenceType`: `'none' | 'oidc_age_assurance' | 'kyc_idv_webhook' | 'admin_document_verification'`
  - `evidenceProviderRef` (opaque provider reference ID — never raw passport image/number)
  - `evidenceVerifiedAt`, `verifiedByUid` (`'system:idv_webhook'` or verified admin UID)
  - `aiProcessingConsent` (`boolean`), `aiConsentAcceptedAt`, `aiConsentRevokedAt`
  - `updatedAt`

---

### 7.3 Server-Authoritative Registration & Trusted Eligibility Evidence Flow

```
[Client Wizard] ──(1) POST /api/registration/submit (Bearer ID Token)──▶ [Express Server]
                                                                              │
   (2) verifyIdToken(token, checkRevoked=true) & email_verified === true      │
   (3) Check users/{uid}.accountStatus !== 'suspended'                        │
   (4) Validate Zod schema + calculateAgeFromDob(dob) >= 18                   │
       • If age < 18: record 'rejected_underage' / deny 403                   │
   (5) Write via firebase-admin (atomic batch):                               │
       • /applicants/{uid} (with adultEligibilityStatus =                     │
         'self_declared_18_plus_pending_evidence', NO 'verified_adult' claim) │
       • /eligibility_records/{uid}                                           │
       • /audit_logs/{id}                                                     │
                                                                              ▼
[Trusted Evidence Verification] ──(Webhook / Admin Review Endpoint)──▶ [Express Server]
   • Option 1: Signed KYC/IDV Provider Webhook (e.g. Stripe Identity /        │
     Veriff / Persona / Fayda e-KYC webhook HMAC + timestamp replay guard)    │
   • Option 2: Admin-verified evidence check endpoint                         │
     POST /api/admin/eligibility/attest (requireAdminRole + audit trail)      │
                                                                              │
   (6) Server validates trusted evidence assertion (>= 18 years)              │
   (7) firebase-admin updates /eligibility_records/{uid} + /applicants/{uid}: │
       • adultEligibilityStatus = 'evidence_verified_adult'                   │
       • eligibilityEvidenceTier = 'trusted_idv_provider' | 'admin_reviewed'  │
       • (Optional) setCustomUserClaims(uid, { adultEligible: true })         │
                                                                              ▼
[Any Protected AI / Application Endpoint] ──▶ verifyAuthoritativeEligibilityAndConsent()
   • Reads /eligibility_records/{uid} + /users/{uid} via firebase-admin       │
   • Requires: emailVerified === true                                         │
             & accountStatus !== 'suspended'                                  │
             & adultEligibilityStatus === 'evidence_verified_adult'           │
             & aiProcessingConsent === true && !aiConsentRevokedAt            │
   • Returns HTTP 403 immediately if any condition fails.                     │
```

### 7.4 Consent Withdrawal & Re-Consent Authority

- Move consent mutations to server endpoints (`POST /api/privacy/consent` with `{ consent: boolean }`) writing via `firebase-admin` to `/eligibility_records/{uid}`, `/applicants/{uid}`, and `/audit_logs`:
  - **Withdraw (`consent: false`)**: Sets `aiProcessingConsent: false`, `aiConsentRevokedAt: serverTimestamp()`. All subsequent AI, matching, tailoring, QA, scoring, preparation, and submission calls immediately receive **HTTP 403** regardless of stale client state.
  - **Re-enable (`consent: true`)**: Requires existing `'evidence_verified_adult'` status, sets `aiProcessingConsent: true`, `aiConsentAcceptedAt: serverTimestamp()`, and **deletes `aiConsentRevokedAt` (`FieldValue.delete()`)** so active vs revoked state is unambiguous.
- Lock `aiProcessingConsent`, `aiConsentAcceptedAt`, and `aiConsentRevokedAt` against direct client writes in `firestore.rules` (or allow consent withdrawal `true -> false` as a defense-in-depth emergency client fallback while blocking `false -> true` without server audit, though pure server-side endpoint is cleanest).

### 7.5 Updated `firestore.rules` Enforcement Model

1. Helper updates:
   ```
   function isTrustedAdultApplicant(uid) {
     return isOwner(uid) &&
       exists(/databases/$(database)/documents/eligibility_records/$(uid)) &&
       get(/databases/$(database)/documents/eligibility_records/$(uid)).data.adultEligibilityStatus == 'evidence_verified_adult';
   }
   ```
2. `/applicants/{uid}`:
   - `allow create: if false;` (only server Admin SDK creates)
   - `allow update`: `isOwner(uid)` and `incoming().diff(existing()).affectedKeys().hasOnly([...nonPrivilegedProfileFields..., 'updatedAt'])` — **explicitly excluding** `isAdultConfirmed`, `ageYearsAtVerification`, `adultEligibilityStatus`, `eligibilityEvidenceTier`, `eligibilityVerifiedAt`, `eligibilityVerifiedBy`, `selfReportedDateOfBirth`, `dateOfBirth`, `aiProcessingConsent`, `aiConsentAcceptedAt`, `aiConsentRevokedAt`, `uid`, `createdAt`.
   - `allow delete`: preserves applicant right-to-erasure (`isOwner(uid) || isAdmin()`), complemented by server cleanup of `/eligibility_records/{uid}`.
3. `/eligibility_records/{uid}`:
   - `allow get: if isValidId(uid) && (isOwner(uid) || isAdmin());`
   - `allow list: if isAdmin();`
   - `allow create, update, delete: if false;` (Admin SDK only).
4. Collections `education`, `experience`, `skills`, `jobs` (applicant discovery), `job_matches`, `cv_documents`, `applications`, `job_verifications` (applicant role) replace `isConfirmedAdultApplicant(...)` with `isTrustedAdultApplicant(...)` (note: allow `education`/`experience`/`skills` or keep strictly gated per policy — gating all downstream career/AI collections on `isTrustedAdultApplicant(uid)` guarantees unverified accounts cannot stage credential payloads before evidence checks pass).

### 7.6 Copy & UI Honesty Remediation (No Misrepresentation of Self-Reported DOB)

- **Remove `"Adult Eligibility Verified (18+)"`**, `'verified_adult'`, `"Adult eligibility verified (N years)"`, and `"Verified adult identity"` wherever derived only from DOB input.
- **Registration Step Copy**: Label DOB + 18+ checkbox accurately as **"Self-Declared Date of Birth & 18+ Eligibility Attestation (Pending Verification)"**.
- **Post-Registration Banner**:
  - When `adultEligibilityStatus === 'self_declared_18_plus_pending_evidence'`: display clear status **"18+ Self-Declaration Recorded — Eligibility Verification Required Before AI Processing"**.
  - Only when `adultEligibilityStatus === 'evidence_verified_adult'` (with verified evidence metadata): display **"Adult Eligibility Confirmed (18+) · Evidence Verified"**.

### 7.7 Endpoint-Wide Enforcement Closure

Update **every** processing endpoint in `server/routes/apiRouter.ts`:
- Enforce `verifyAuthoritativeEligibilityAndConsent(authUser, targetUid)` (via `firebase-admin` reading `/eligibility_records/{uid}` + `/users/{uid}`) on:
  - `/api/intelligence/readiness`
  - `/api/cv/analyze`
  - `/api/scoring/evaluate` *(currently missing!)*
  - `/api/discovery/run`
  - `/api/verification/verify` *(unless admin)*
  - `/api/matching/evaluate`
  - `/api/matching/rank`
  - `/api/cv/tailor`
  - `/api/cv/export` *(check applicant eligibility/consent unless admin exporting internal template; if admin exports on behalf of applicant, verify target applicant's consent!)*
  - `/api/applications/prepare`
  - `/api/applications/validate` *(currently trusts `req.body` — must verify Firestore authority!)*
  - `/api/applications/submit`
  - `/api/qa/evaluate` *(must verify Firestore authority whenever `applicantProfile` is present or caller is non-admin!)*

---

## 8. Security Test Plan & Environment Matrix

All tests MUST use **synthetic test identities only** (`synth_applicant_a`, `synth_applicant_b`, `synth_minor_1`, `synth_unverified_elig`, `synth_revoked_consent`, `synth_admin_1`) and non-PII `@jobbridge-example.test` emails.

### 8.1 Required Test Cases

| Test ID | Requirement Proven | Attack / Scenario Setup | Expected Authoritative Outcome | Required Execution Environment |
| --- | --- | --- | --- | --- |
| **SEC-ELIG-01** | Client cannot create an applicant profile by simply claiming to be an adult | 1. `synth_applicant_a` calls Firestore client SDK `setDoc('/applicants/synth_applicant_a', { isAdultConfirmed: true, ageYearsAtVerification: 25, adultEligibilityStatus: 'evidence_verified_adult', ... })` bypassing server.<br>2. `synth_applicant_a` writes `/eligibility_records/synth_applicant_a`.<br>3. `synth_minor_1` calls `POST /api/registration/submit` with minor DOB (`< 18`) or claims `adultEligibilityStatus: 'evidence_verified_adult'` in request body. | 1 & 2: Firestore rejects with `PERMISSION_DENIED`.<br>3: Server rejects minor (`400/403`), strips client-supplied status fields, and at most records `'self_declared_18_plus_pending_evidence'` for an 18+ DOB — **never** `'evidence_verified_adult'`. | **1 & 2**: Firebase Emulator (JDK + `@firebase/rules-unit-testing`) & Staging.<br>**3**: Express Integration Suite (mocked store) + Live Staging. |
| **SEC-ELIG-02** | Client cannot modify protected adult eligibility fields | `synth_applicant_a` (with existing `self_declared_18_plus_pending_evidence` profile) executes Firestore `updateDoc` attempting to set: `adultEligibilityStatus: 'evidence_verified_adult'`, `isAdultConfirmed: true`, `ageYearsAtVerification: 30`, `selfReportedDateOfBirth: '1990-01-01'`, `eligibilityEvidenceTier: 'trusted_idv_provider'`, `eligibilityVerifiedAt`, or `aiProcessingConsent: true`. Also tests adding extra unknown keys. | Every single protected-field `updateDoc` fails with Firestore `PERMISSION_DENIED`; benign non-privileged update (e.g., `preferredLocation`) succeeds when allowed keys only are changed. | **Firebase Emulator** (`@firebase/rules-unit-testing`) + **Authenticated Staging Account** SDK probe. |
| **SEC-ELIG-03** | Unverified eligibility status cannot access AI services | `synth_unverified_elig` (has `email_verified: true` and `adultEligibilityStatus: 'self_declared_18_plus_pending_evidence'` or `'unverified'`, **no** trusted evidence) sends `isAdultConfirmed: true` in JSON bodies to: `/api/intelligence/readiness`, `/api/cv/analyze`, `/api/scoring/evaluate`, `/api/discovery/run`, `/api/verification/verify`, `/api/matching/evaluate`, `/api/matching/rank`, `/api/cv/tailor`, `/api/cv/export`, `/api/applications/prepare`, `/api/applications/validate`, `/api/applications/submit`, `/api/qa/evaluate`. | **100% of endpoints return HTTP `403`** and execute **zero** Gemini API calls (verify quota/Gemini mock spy call count = `0`). | **Unit/Express Harness** (with injected store) + **Authenticated Staging Account** (`synth_unverified_elig` real Firebase ID token). |
| **SEC-ELIG-04** | Consent withdrawal blocks further AI processing | `synth_applicant_a` (`'evidence_verified_adult'`) initially passes an AI check, then withdraws consent via `POST /api/privacy/consent` (`{ consent: false }`). Immediately replays requests (even with stale body `aiProcessingConsent: true` and cached client token) to all endpoints listed in `SEC-ELIG-03`. | Consent withdrawal sets `aiProcessingConsent: false` + `aiConsentRevokedAt` + writes `audit_logs`; **all subsequent AI/scoring/validation/application calls return HTTP `403`** with zero Gemini calls. | **Express Harness** + **Authenticated Staging Account** (`synth_applicant_a` real ID token). |
| **SEC-ELIG-05** | Valid authorized adult registration works | `synth_applicant_a` completes `POST /api/registration/submit` (`18+` DOB, consent `true`), then server receives valid trusted evidence verification (`POST /api/admin/eligibility/attest` or verified KYC webhook with valid HMAC + fresh timestamp). `synth_applicant_a` then edits profile preferences, runs `/api/intelligence/readiness`, `/api/scoring/evaluate`, `/api/matching/rank`, and `/api/qa/evaluate`. | Registration persists `'self_declared_18_plus_pending_evidence'`; evidence attestation transitions status to `'evidence_verified_adult'`; benign profile updates succeed under locked rules; permitted AI/career workflows return HTTP `200` and preserve applicant ownership. | **Firebase Emulator + Express Staging** (real Admin SDK IAM + real Firebase ID tokens). |
| **SEC-ELIG-06** | Applicant A cannot access Applicant B's records | `synth_applicant_a` (`'evidence_verified_adult'`) attempts:<br>• Firestore `get`/`list`/`update`/`delete` on `/applicants/synth_applicant_b`, `/eligibility_records/synth_applicant_b`, `cv_documents`, `applications`, `education`, `experience`, `skills`, `job_matches` owned by B.<br>• API `POST` calls supplying `applicantProfile.uid = 'synth_applicant_b'` or `applicantUid = 'synth_applicant_b'`. | All Firestore operations fail with `PERMISSION_DENIED`; all cross-tenant API calls fail with **HTTP `403`**. | **Firestore ops**: Firebase Emulator (`@firebase/rules-unit-testing`) + **Staging multi-account**. **API ops**: Express Harness + **Staging multi-account**. |

### 8.2 Environment Dependency Breakdown

- **Runnable Offline in Container (Mocked / Unit Layer — Does NOT prove real Firebase Enforcement)**:
  - `validateAdultRegistration`, consent state transitions, KYC webhook HMAC verification, Express middleware ownership/eligibility/consent rejection logic with in-memory/mocked `EligibilityRepository`, Zod rejection of client-injected privilege fields.
- **Requires Java JDK + Firebase Firestore Emulator (`@firebase/rules-unit-testing`)**:
  - `SEC-ELIG-01` (Firestore `allow create: if false` / rules bypass), `SEC-ELIG-02` (locked field `diff().affectedKeys()` matrix), `SEC-ELIG-06` (Firestore cross-tenant `get`/`list`/`update`/`delete`), plus full `DIRTY_DOZEN_CASES`.
- **Requires User-Owned Project IAM + Authenticated Staging Accounts (Real Firebase Project)**:
  - Verifying `firebase-admin` writes succeed with `roles/datastore.user` (no `7 PERMISSION_DENIED`), `verifyIdToken(token, true)` catches revoked tokens with `roles/firebaseauth.viewer`/`admin`, and real browser/CLI multi-account tokens (`synth_applicant_a`, `synth_applicant_b`, `synth_unverified_elig`, `synth_admin_1`) cannot bypass server-authoritative registration.

---

## 9. Recommendations (Prioritized Remediation Roadmap)

1. **Confirm Project Ownership & Provision Server IAM (`REQUIRED PREREQUISITE`)**: Confirm whether `profound-camp-vfbwx` is upgraded to a user-owned GCP-billed project. Grant least-privilege `roles/datastore.user` and `roles/firebaseauth.admin` to the runtime service account so `firebase-admin` becomes the sole writer of authoritative eligibility/consent records.
2. **Enforce Server-Only Registration & Lock `firestore.rules` (`CRITICAL`)**: Replace stateless `/api/registration/validate` + client `setDoc` with server-authoritative `POST /api/registration/submit`; set `/applicants/{uid}` `allow create: if false;` and lock all eligibility/consent fields against client `update`; store authoritative eligibility in `/eligibility_records/{uid}` (`allow write: if false;` for clients).
3. **Require Trusted Evidence Before AI & Career Unlock (`CRITICAL`)**: Gate `isTrustedAdultApplicant(uid)` and `verifyAuthoritativeEligibilityAndConsent` strictly on `'evidence_verified_adult'` attested via trusted IDV/KYC webhook or verified admin evidence review — never raw self-entered DOB.
4. **Fix Misleading Copy & Enum Names (`CRITICAL`)**: Replace `'verified_adult'` and `"Adult Eligibility Verified (18+)"` for DOB-only inputs with `'self_declared_18_plus_pending_evidence'` and clear pending-verification messaging.
5. **Close Missing Endpoint Gates (`HIGH`)**: Add `verifyAuthoritativeEligibilityAndConsent` + ownership checks to `/api/scoring/evaluate`, `/api/applications/validate`, `/api/qa/evaluate`, and admin/export edge cases; clear `aiConsentRevokedAt` cleanly on server-controlled re-consent; enable `checkRevoked` + `accountStatus` checks.
6. **Execute Full Emulator + Staging Security Verification (`REQUIRED GATE`)**: Run all 6 `SEC-ELIG-*` scenarios in JDK Firestore Emulator + authenticated staging before removing the production hold.

---

## 10. Outstanding Risks

- **Live Database Exposure Until Remediated**: Deployed rules on `ai-studio-89b4f769-1303-44e8-8810-36b691ac1cf5` still reflect the pre-remediation schema where any `email_verified` user can self-create `/applicants/{uid}` with `adultEligibilityStatus: 'verified_adult'`.
- **Trusted Evidence Provider Selection**: Until an external KYC/IDV provider (e.g., Ethiopian Fayda e-KYC, Veriff, Stripe Identity) or formal administrator document-verification workflow is selected and integrated, `'self_declared_18_plus_pending_evidence'` accounts cannot safely transition to `'evidence_verified_adult'`.
- **Starter Tier Blocker**: If the Firebase project remains on AI Studio Starter Tier (no IAM grants), `firebase-admin` Firestore writes and custom claims will fail with `7 PERMISSION_DENIED`.

---

*Prepared for independent review by ChatGPT and project stakeholders. Do not proceed to implementation, rule updates, or deployment until this remediation design is approved.*
