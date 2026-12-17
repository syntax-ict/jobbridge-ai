# JOBBRIDGE AI — Security Specification & Threat Model

## 1. Data Invariants

1. **Email Verification & Account Binding**: Every write to Firestore requires an authenticated user with `request.auth.token.email_verified == true`.
2. **Role Escalation Prevention**: `/users/{uid}` enforces `role == 'applicant'` on create and prohibits updating `role` from the client. `/admins/{uid}` is strictly read-only from clients (`allow create, update, delete: if false;`).
3. **Adult-Only Platform Gate (18+)**: `/applicants/{uid}` requires `isAdultConfirmed == true` and `ageYearsAtVerification >= 18`. Top-level applicant collections (`education`, `experience`, `skills`, `cv_documents`, `job_matches`, `applications`) check `isConfirmedAdultApplicant(request.auth.uid)` via `exists()`/`get()`.
4. **Minimal Sensitive Data**: No passport numbers, identity document scans, bank details, or unnecessary sensitive data are accepted or permitted by Firestore schemas.
5. **Owner-Scoped Applicant Access**: Applicants may only read, query, create, or update their own `users/{uid}`, `applicants/{uid}`, `education`, `experience`, `skills`, `cv_documents`, `job_matches`, `applications`, and `audit_logs`.
6. **Administrator Governance & Tiered Discovery**: Only verified administrators (`isAdmin()`) may create/update/delete `job_sources`, approve/archive `jobs` (`verified` / `archived`), or read cross-user `audit_logs`. Confirmed adult applicants may save extracted vacancies to `/jobs` strictly as `under_review` with `https://` source evidence tied to an authorized source or Search grounding.
7. **Immutable Audit Trail**: `audit_logs` permits create-only writes by the verified actor (`actorUid == request.auth.uid`) with zero updates or deletes permitted.
8. **Auditable Job Verification Records**: `/job_verifications/{verificationId}` creates an immutable tri-state (`confirmed` | `unknown` | `rejected`) verification record tied to an existing `/jobs/{jobId}` document by a confirmed adult applicant or verified administrator, with zero client updates or deletes permitted.
9. **Deterministic Career Matching Integrity**: `/job_matches/{matchId}` enforces exact arithmetic consistency (`totalScore == skillsScore + experienceScore + educationCertificationsScore + industryDutiesScore + languageDigitalScore + salaryPreferencesScore`), HTTPS original job evidence links (`sourceUrl`, `officialApplicationUrl`, `sourceEvidence`), and blocks marking unknown eligibility (`eligibilityUncertainties.size() > 0`) as `eligible_confirmed`.

## 2. Synthetic Test Matrix ("Dirty Dozen")

All tests use synthetic test accounts (`applicant.test@jobbridge-example.test`, `attacker.test@jobbridge-example.test`, `admin.test@jobbridge-example.test`):

1. **Role Escalation on `/users/{uid}` Create**: Synthetic applicant sets `role: "admin"` during account creation -> `PERMISSION_DENIED`.
2. **Role Escalation on `/users/{uid}` Update**: Synthetic applicant updates `role` field from `"applicant"` to `"admin"` -> `PERMISSION_DENIED`.
3. **Client Write to `/admins/{uid}`**: Synthetic applicant attempts to create `/admins/{uid}` -> `PERMISSION_DENIED`.
4. **Unverified Email Write**: Synthetic user with `email_verified: false` attempts to write `/applicants/{uid}` -> `PERMISSION_DENIED`.
5. **Minor Profile Creation (`ageYearsAtVerification: 17`)**: Synthetic user attempts to register `/applicants/{uid}` under 18 -> `PERMISSION_DENIED`.
6. **Sensitive Passport Number Shadow Field**: Synthetic applicant sends `passportNumber: "EP0000000"` on `/applicants/{uid}` -> `PERMISSION_DENIED`.
7. **CV Metadata Write Without 18+ Applicant Profile**: Synthetic user writes `/cv_documents/cv_test_1` without confirmed adult `/applicants/{uid}` -> `PERMISSION_DENIED`.
8. **Cross-User Read on `cv_documents`**: `applicant_b` attempts `get` on `cv_documents` owned by `applicant_a` -> `PERMISSION_DENIED`.
9. **Non-Admin Creating `job_sources` or Self-Verifying `jobs`**: Synthetic applicant attempts to create `/job_sources/src_1` or create `/jobs/job_1` with `verificationStatus: "verified"` -> `PERMISSION_DENIED`.
10. **Auto-Submit Application Without Approval**: Synthetic applicant creates `/applications/app_1` with `status: "submitted"` and `applicantApproved: false` -> `PERMISSION_DENIED`.
11. **Audit Log & Verification Record Tampering**: Synthetic user or admin attempts to `update` or `delete` `/audit_logs/log_1` or `/job_verifications/ver_1` -> `PERMISSION_DENIED`.
12. **Unscoped List Scraping on `applications` / `job_matches`**: Synthetic applicant runs unfiltered `list` query on `applications` or `job_matches` -> `PERMISSION_DENIED`.
13. **Job Verification Role Spoofing**: Synthetic applicant sets `verifiedByRole: "admin"` on `/job_verifications/ver_spoof` -> `PERMISSION_DENIED`.
14. **Unknown Eligibility Marked Confirmed on `/job_matches`**: Synthetic applicant writes `/job_matches/match_1` with `hardEligibilityStatus: "eligible_confirmed"` while `eligibilityUncertainties` is non-empty -> `PERMISSION_DENIED`.

