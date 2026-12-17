# JOBBRIDGE AI — Narrow Technical Feasibility & Workspace Synchronization Report

- **Report Date & Time (UTC)**: `2026-12-17T14:55:27Z`
- **Firebase Project / Database**: `profound-camp-vfbwx` / `ai-studio-89b4f769-1303-44e8-8810-36b691ac1cf5`
- **Referenced GitHub Repo / Branch / SHA**: `syntax-ict/jobbridge-ai` / `main` / `b9474757d78da0736aa1d48650354ae9f6b0f735`
- **Scope**: Strictly read-only technical feasibility check for `firebase-admin` server-authoritative registration and workspace/Git parity verification. Zero application files, Firestore rules, or Firebase data were modified.

---

## 1. Can the Current Firebase Environment Support `firebase-admin` Server-Authoritative Registration?

### Current Live State: **NO (`403 PERMISSION_DENIED` + SDK Not Installed)**

1. **Package State (`VERIFIED`)**: `package.json` includes client `firebase: ^13.4.0` only; `firebase-admin` is not installed.
2. **Runtime Identity (`VERIFIED`)**: Querying the container metadata endpoint shows server-side Application Default Credentials (ADC) run as:
   - Service Account Email: `ais-sandbox@ais-europe-west2-3ee09ba2c9674.iam.gserviceaccount.com`
   - Host Quota Project (metadata context): `729940679626`
3. **Read-Only Firestore IAM Probe (`VERIFIED` → `403 PERMISSION_DENIED`)**:
   - Probed `GET https://firestore.googleapis.com/v1/projects/profound-camp-vfbwx/databases/ai-studio-89b4f769-1303-44e8-8810-36b691ac1cf5/documents/jobs?pageSize=1` with the container's ADC OAuth bearer token.
   - Response: **`HTTP 403`** (`"status": "PERMISSION_DENIED"`, `"message": "Missing or insufficient permissions."`).
4. **Read-Only Firebase Auth Management Probe (`VERIFIED` → `403`)**:
   - Probed `POST https://identitytoolkit.googleapis.com/v1/projects/profound-camp-vfbwx/accounts:lookup` with the container's ADC OAuth bearer token.
   - Response: **`HTTP 403`** (`Identity Toolkit API has not been used in project 729940679626 before or it is disabled`).
   - *(Note: Stateless `verifyIdToken` signature verification using Google public x509 certificates works without IAM and is already implemented in `server/security/authorization.ts`, whereas Admin SDK Firestore reads/writes, `setCustomUserClaims()`, and `verifyIdToken(token, true)` revocation checks all require IAM.)*

### Conditional Feasibility (Depends on Project Ownership)

No API/RPC in AI Studio exposes whether `profound-camp-vfbwx` is a Google-hosted **Starter Tier** project or a **User-Owned** Google Cloud project:

- **Case A — Google-Hosted Starter Tier Project**: **NOT SUPPORTED.** Starter Tier projects have no Cloud Billing account and the owner cannot manage IAM. Therefore, `ais-sandbox@ais-europe-west2-3ee09ba2c9674.iam.gserviceaccount.com` cannot be granted Firestore or Firebase Auth IAM permissions unless the project is first upgraded ("grown out") to a standard user-owned Cloud project (`https://docs.cloud.google.com/docs/starter-tier`).
- **Case B — User-Owned Cloud / Firebase Project**: **SUPPORTED ONCE IAM IS GRANTED.** The project owner must grant `ais-sandbox@ais-europe-west2-3ee09ba2c9674.iam.gserviceaccount.com` least-privilege roles on `profound-camp-vfbwx`:
  - `roles/datastore.user` (for `firebase-admin` reads/writes targeting database `ai-studio-89b4f769-1303-44e8-8810-36b691ac1cf5`)
  - `roles/firebaseauth.admin` (or `roles/firebaseauth.viewer` for revocation-checked `verifyIdToken(token, true)`)
  - **Operational Caveat**: The preview sandbox service account is shared across AI Studio previews, and a published Cloud Run service may run as a different service account requiring separate IAM grants.

---

## 2. Workspace Synchronization Uncertainty (`.git` Absence & SHA-256 Parity Manifest)

### Why `.git` Is Absent (`VERIFIED`)
- AI Studio containers mount exported project files into `/app/applet` without `.git` history, remote URLs, or GitHub credentials. Neither `git rev-parse HEAD` nor `git push` can execute inside this container.

### Deterministic Verification Against Commit `b9474757d78da0736aa1d48650354ae9f6b0f735`
To confirm 100% file parity between `/app/applet` and GitHub commit `b9474757d78da0736aa1d48650354ae9f6b0f735`, compare these exact workspace `sha256sum` values against a clean local checkout of `b9474757d78da0736aa1d48650354ae9f6b0f735`:

| File | SHA-256 (Live `/app/applet`) |
| --- | --- |
| `firebase-applet-config.json` | `27f0b7ec77de0265461f99dc254e33f36a42e5048304a60a839a2df2e3406448` |
| `firebase-blueprint.json` | `f35360ce6931ffdc5e2a19aca68fab86c64fba7731b60a94ff959c1fa7bf496e` |
| `firestore.rules` | `1e82efff0d1382f017c5b8770612d88f426721072eae93f1b776ae1f154109d5` |
| `firestore.rules.test.ts` | `d65e96b5abc7399caf3fdb331e87dc2e9272c13ec4adaab499db825ab0c76f30` |
| `package.json` | `3741046068a8b317339a336622183d2924257feb3c96c6140e93077eb7e83256` |
| `server.ts` | `3c35ac31d1cb0ef5bfeaa232f2fd1beb8304c6490e581c850bc1fbfe492c154d` |
| `server/routes/apiRouter.ts` | `e4073ba4ec03ab75c7585cbcbe56e839d6430715469ad42f98c6cddded089f4f` |
| `server/security/authorization.ts` | `22c5813eb33bd2a721180548325173dfc5841e2c699188032332993cae558b8a` |
| `server/security/consent.ts` | `0fa51739040134b1ea6ab7e9c3c4e603b0d3109a58a19e91e51326c6a7f3719f` |
| `server/services/eligibilityService.ts` | `ed66496c7a6fa8be38f22ed2e0e0d73405a263331ff3b1e77dfde72f8d2a0f84` |
| `server/services/profileService.ts` | `828eb780893a4ecf02457e77a726457387e8cdff81a2ff35992313e55f14c87b` |
| `server/services/qaEvaluatorService.ts` | `d3a99dce4328b25718c17d3af7f603f9ff0339083c9857f3c4844d04ea544047` |
| `server/ai/structuredOutput.ts` | `2cb03cb2b77328849b0de48102ba1f4a89fdb6d2efdb97f788f38bbbb07b4d9e` |
| `src/components/auth/AuthPanel.tsx` | `0fac29975ecd50185d8172d8af089b2687d62afba7936570cc1119adbb76e68d` |
| `src/context/AuthContext.tsx` | `c2d2b1f1ba00907531bb52b2a883cc1fb253ebbe54c14d09f6e0260e2de2eddc` |
| `src/pages/RegistrationPage.tsx` | `069a0414a7782dd1b738ec7c2f1674e5ad200b1468663c5c5caf4d2c26a00945` |
| `src/services/apiClient.ts` | `9af6a1dd1ea41f358d6b9ee56d5dd435a57166c109bb4a6791f8e61ed605056a` |
| `src/services/applicantService.ts` | `bb042bd754f0fdce619aff03832c5bdb217cb69a6b8584160e9e66d76e74f3e2` |
| `src/shared/schemas.ts` | `9ba9bbebce2ef6ac5bcbea79daadf5b2ade768a1a949d47107d8927229d360b1` |
| `src/shared/types.ts` | `443a053b438e426aaacad2e240c9f7e8e933d8d71691b1348713ea865245d41d` |
| `scripts/runHttpSecurityChecks.ts` | `61de4fdeb04fe1b25c6070146397e02ce323b23ea8e695fa1b63ad9197be54e1` |
| `scripts/runVerificationSuite.ts` | `3dc23ca259d1650218fae405b722bf062b4e6d0155980a81d6e9ca1e57f9a80c` |

Verification command on a local checkout of `b9474757d78da0736aa1d48650354ae9f6b0f735`:
```bash
git checkout b9474757d78da0736aa1d48650354ae9f6b0f735
sha256sum firestore.rules server/routes/apiRouter.ts server/security/authorization.ts \
  server/services/eligibilityService.ts src/services/applicantService.ts \
  src/pages/RegistrationPage.tsx src/shared/schemas.ts src/shared/types.ts
```

---

## 3. Required Confirmation Before Any Implementation Plan

Per Firebase Admin SDK requirements, please confirm:
**Is Firebase project `profound-camp-vfbwx` a standard user-owned Google Cloud / Firebase project (where you manage billing and IAM), or is it a Google-hosted Starter Tier project created for you by AI Studio?**
