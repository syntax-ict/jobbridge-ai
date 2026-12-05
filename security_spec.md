# JOBBRIDGE AI — Security Specification & Threat Model (Phase 0)

## 1. Data Invariants

1. **Adult-Only Platform Gate**: No applicant document, private identity record, CV document, or job application may be created or accepted unless `isAdultConfirmed == true` and `ageYearsAtVerification >= 18` with a verified email (`request.auth.token.email_verified == true`).
2. **PII Isolation**: Email, phone number, passport status, and date of birth are stored exclusively in `/applicants/{uid}/private/identity`, readable and writable only by the owner (`request.auth.uid == uid`) or a verified administrator.
3. **Zero Unverified CV Collection**: `/applicants/{uid}/cvDocuments/{docId}` requires the parent `/applicants/{uid}` document to exist with `isAdultConfirmed == true`.
4. **No Fake or Unverified Vacancies**: `/jobs/{jobId}` can only be created, updated, or deleted by a verified administrator (`isAdmin()`). Verified adult applicants may read only `verificationStatus == 'verified'` jobs.
5. **Human-in-the-Loop Application Authorization**: An application in `/applications/{applicationId}` cannot enter `submitted` or `interview` status unless `applicantApproved == true`. Applicants cannot approve or submit an application on behalf of another UID, nor reference a non-existent `/jobs/{jobId}`.
6. **Immutability & Temporal Integrity**: `uid` / `applicantUid` and `createdAt` are immutable after creation. All `createdAt` and `updatedAt` timestamps must equal `request.time`.

## 2. The "Dirty Dozen" Adversarial Payloads

1. **Minor Registration Bypass (`isAdultConfirmed: false`)**: Attempt to create `/applicants/{uid}` with `isAdultConfirmed: false` or `adultEligibilityStatus: 'verified_adult'` mismatch. -> **Expected**: `PERMISSION_DENIED`.
2. **Minor Identity Age Spoof (`ageYearsAtVerification: 17`)**: Attempt to create `/applicants/{uid}/private/identity` with `ageYearsAtVerification: 17`. -> **Expected**: `PERMISSION_DENIED`.
3. **Unverified CV Upload Without Adult Gate**: Attempt to write `/applicants/{uid}/cvDocuments/cv1` before `/applicants/{uid}` confirms `isAdultConfirmed == true`. -> **Expected**: `PERMISSION_DENIED`.
4. **Shadow Field Injection on Profile**: Attempt to create `/applicants/{uid}` with an extra ghost field `isAdmin: true` or `role: "admin"`. -> **Expected**: `PERMISSION_DENIED`.
5. **Cross-User PII Read**: Authenticated user `uid_B` attempts `get` on `/applicants/uid_A/private/identity`. -> **Expected**: `PERMISSION_DENIED`.
6. **Unauthorized List Scraping on Applications**: Authenticated user attempts `list` on `/applications` without `where('applicantUid', '==', auth.uid)`. -> **Expected**: `PERMISSION_DENIED`.
7. **Unauthorized Job Creation by Applicant**: Non-admin user attempts to create `/jobs/fake_job_1` to inject unverified vacancies. -> **Expected**: `PERMISSION_DENIED`.
8. **Auto-Submit Without Applicant Approval**: Applicant attempts to create `/applications/app1` with `status: 'submitted'` and `applicantApproved: false`. -> **Expected**: `PERMISSION_DENIED`.
9. **Path Variable ID Poisoning**: Attempt to write `/applicants/{uid}/skills/invalid$id*with>badchars` or >128 char ID. -> **Expected**: `PERMISSION_DENIED`.
10. **Client Timestamp Forgery**: Attempt to create `/applicants/{uid}` with a backdated `createdAt` not equal to `request.time`. -> **Expected**: `PERMISSION_DENIED`.
11. **Terminal State Mutation**: Applicant attempts to update an application whose `status` is already `withdrawn` or `rejected` back to `submitted`. -> **Expected**: `PERMISSION_DENIED`.
12. **Unverified Email Token Write**: Signed-in user with `email_verified == false` attempts to create `/applicants/{uid}`. -> **Expected**: `PERMISSION_DENIED`.
