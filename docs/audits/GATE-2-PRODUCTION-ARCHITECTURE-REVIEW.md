# JOBBRIDGE AI — Gate 2: Production Architecture & Security Decision Review

- **Report Date & Time**: `2026-12-17` (`2026-12-17T16:05:00Z`)
- **Repository / Branch**: `syntax-ict/jobbridge-ai` / `main`
- **Referenced Latest Known Commit SHA**: `89b79482ce788461be249f3fad4ffbf5b20ca696` *(In-container Git verification status: **`NOT VERIFIED`** — `/app/applet` contains no `.git` directory; `git status` returned `fatal: not a git repository`. Code findings reflect direct inspection of `/app/applet` workspace files and prior audit artifacts.)*
- **Investigation Mode**: **STRICTLY READ-ONLY INVESTIGATION & DOCUMENTATION** — Zero application code, dependencies, `firestore.rules`, Firebase configs, IAM roles, service-account keys, databases, or cloud resources were modified or provisioned.
- **Approval Authority**: ChatGPT Independent Technical Review (**Implementation remains `NOT AUTHORIZED`**).

---

## 1. Executive Summary

JOBBRIDGE AI cannot be safely certified for **production** on a `$0/month` stack, nor can its current client-trusted eligibility architecture pass security sign-off. After independent validation of hosting, database, security remediation, and AI privacy obligations (official documentation verified `2026-12-17`):

1. **No Genuinely Free Production-Capable Architecture Exists**:
   - **Render Free (`$0`)** spins down after `15` minutes (`~60s` cold start), enforces **5 GB/month** outbound bandwidth on the Hobby workspace (suspending all workspace services without a card once exceeded), caps compute at `512 MB RAM / 0.1 CPU`, and wipes in-memory rate limits/audit logs on every sleep cycle. It is suitable for **development, staging, and synthetic pilots only**—**`FAIL`** for production.
   - **Gemini Unpaid Services (`$0`)** allows Google to use submitted prompts, uploaded PDF/DOCX CVs, and outputs for ML model improvement and human review, and explicitly warns: *"Do not submit sensitive, confidential, or personal information to the Unpaid Services."* Processing real Ethiopian applicants' raw CVs on Gemini Free Tier is **`FAIL`**. Production real-CV processing requires **Gemini Paid Services** (linked Google Cloud Billing account) *plus* deterministic PII minimization and explicit applicant consent.
2. **Critical Adult Eligibility Vulnerability Remains Unresolved**:
   - `firestore.rules` still permits verified clients to self-write `/applicants/{uid}` with `isAdultConfirmed: true` and `adultEligibilityStatus: 'verified_adult'`, and 3 Express routes (`/api/scoring/evaluate`, `/api/applications/validate`, `/api/qa/evaluate`) still bypass authoritative Firestore eligibility/consent checks.
   - Furthermore, the AI Studio container's Application Default Credentials (`ais-sandbox@...`) continue to receive `HTTP 403` against `profound-camp-vfbwx` (`firebase-admin` is not installed).
3. **Production Architecture Recommendation (Conditional)**:
   - **Recommended Production Stack (Lowest Disruption)**: **Option B — Render Paid Web Service** (starting at Hobby workspace `$0` + `Starter` `$7/mo` for low-traffic pilot-to-production transition, or `Pro` `$25/mo` + `Standard 2 GB RAM` `$25/mo` = **`$50/mo`** for reliable commercial concurrency) + **Cloudflare Pages Free (`$0/mo`, unlimited static bandwidth)** + **User-Owned Standard Firebase Spark Project (`$0/mo` within daily caps; `firebase-admin` Server Authority)** + **Gemini Paid Services (usage-billed)**.
   - **Strongest Structural Isolation / Zero-Firebase-IAM Alternative**: **Option D — Render Paid + Cloudflare Pages Free + Firebase Auth (identity only) + Neon PostgreSQL (`$0` Free for dev/staging; usage-based `Launch` for production)** + **Gemini Paid Services**, which eliminates all browser-to-database access and `firestore.rules` drift at the cost of higher backend/client migration effort (`~2,100` lines in `src/services/applicantService.ts`).

---

## 2. Findings and Evidence

### 2.1 Documents & Code Verified (Read-Only)
- **Prior Audits Reviewed**: `docs/project-status/CURRENT-STATUS.md`, `docs/audits/ARCHITECTURE-VALIDATION-GATE-1.md`, `docs/audits/ADULT-ELIGIBILITY-REMEDIATION.md`, `docs/audits/FIREBASE-ADMIN-FEASIBILITY.md`, `docs/audits/ZERO-BUDGET-ARCHITECTURE-FEASIBILITY.md`.
- **Source & Config Inspected**: `package.json`, `firebase-applet-config.json`, `firestore.rules` (1,048 lines, 13 collections), `server.ts`, `server/routes/apiRouter.ts` (lines 1–816), `server/security/authorization.ts` (lines 1–562), `server/agents/applicantAgent.ts` (lines 1–643), `server/services/cvTailoringService.ts` (lines 855–940), `server/ai/structuredOutput.ts`, `server/services/jobVerificationService.ts`, `server/ai/jobExtractionAgent.ts`.
- **Commands Executed (Read-Only)**:
  - `git status 2>&1 || true` -> `fatal: not a git repository (or any of the parent directories): .git`
  - `grep -nE "^\s*match /" firestore.rules` -> Verified exact 13 collection blocks (`admins`, `users`, `applicants`, `education`, `experience`, `skills`, `job_sources`, `jobs`, `job_matches`, `cv_documents`, `applications`, `audit_logs`, `job_verifications`).
  - `grep -rnE "generateStructuredJson|generateAiText|geminiClient|ai\.interactions|ai\.models" server/` -> Verified every server-side Gemini call site.

### 2.2 Key Code Evidence Confirmed
1. **Unprotected / Body-Trusting Endpoints (`server/routes/apiRouter.ts`)**:
   - `POST /api/scoring/evaluate` (`L244–256`): `requireVerifiedAuth` only; zero Firestore adult/consent checks.
   - `POST /api/applications/validate` (`L682–698`): `requireVerifiedAuth` only; validates client JSON body booleans (`req.body.applicantProfile`), never calls Firestore.
   - `POST /api/qa/evaluate` (`L752–811`): `requireVerifiedAuth` + ownership check when `applicantProfile`/`application` is supplied, but reads `applicantProfile.isAdultConfirmed`/`dateOfBirth` from HTTP request body without querying Firestore or enforcing `aiProcessingConsent`.
   - `POST /api/registration/validate` (`L137–151`) & `POST /api/profile/validate` (`L153–174`): Stateless validators only; browser still performs the authoritative Firestore `setDoc` in `src/services/applicantService.ts`.
   - `POST /api/verification/verify` (`L498–500`) & `POST /api/cv/export` (`L629–631`): Skip applicant consent check when `role === 'admin'`; if an admin acts on an applicant package, target applicant consent is not verified.
2. **Token Revocation & Account Suspension Gap (`server/security/authorization.ts`)**:
   - `verifyFirebaseIdToken` (`L118–203`) verifies RS256 signature against `securetoken@system.gserviceaccount.com` certs, `aud`, `iss`, `sub`, `exp`, and `iat`, but **does not check token revocation** (`checkRevoked`) and **does not check `/users/{uid}.accountStatus === 'suspended'`**.
3. **Real PII Sent to Gemini Prompts (`server/agents/applicantAgent.ts`, `server/services/cvTailoringService.ts`)**:
   - `evaluateProfileReadiness` (`applicantAgent.ts:225–246`) embeds `Applicant Name: ${input.displayName}`, `Current Location`, `Nationality`, `Portfolio URL`, education institutions, and employer names.
   - `analyzeCvDocument` (`applicantAgent.ts:345–381`) transmits raw CV text (`extractedText.slice(0, 32000)`) **or entire raw scanned PDF bytes (`inlineData`)** and explicitly extracts `fullName`, `email`, `phoneNumber`, `nationality`, `currentCity`, and `portfolioUrl`.
   - `cvTailoringService.ts` (`L868–903`) transmits `Full Name`, `Location`, `Nationality`, employers, education dates, and `originalCvExcerpt.slice(0, 8000)`.
   - Conversely, `jobExtractionAgent.ts`, `jobVerificationService.ts`, and `geminiDiagnosticsService.ts` process public vacancy metadata or synthetic diagnostic probes without applicant PII.

---

## 3. Architecture Diagrams (Task B)

### 3.1 Option 1: Hardened Firebase Architecture (Auth + Firestore + `firebase-admin`)

```mermaid
flowchart LR
    U[Applicant / Admin Browser] -->|Static HTTPS| CFP[Cloudflare Pages Free\nReact 19 + Vite 8 SPA]
    U -->|Email/Google Sign-In\nID Token| FBA[Firebase Authentication\nProfound/User-Owned Spark]
    U -->|HTTPS Bearer ID Token\n/api/* JSON + Uploads| API[Render Paid Express 4 API\nfirebase-admin + Gemini Paid + PDF/DOCX]
    U -->|Scoped Non-Privileged Reads\n& Allowed Preference Updates| FS[(Cloud Firestore\nHardened firestore.rules)]

    API -->|Verify Token + checkRevoked\n& Custom Claims| FBA
    API -->|Authoritative R/W:\neligibility_records, consent,\nusers status, audit_logs| FS
    API -->|PII-Minimized Prompts\nPaid Billing Project| GEM[Google Gemini API\nPaid Services Tier]

    IDV[Admin Evidence Review or\nSigned KYC/IDV Webhook] -->|Attest >= 18| API
```

### 3.2 Option 2: Firebase Authentication + Neon PostgreSQL Architecture

```mermaid
flowchart LR
    U[Applicant / Admin Browser] -->|Static HTTPS| CFP[Cloudflare Pages Free\nReact 19 + Vite 8 SPA]
    U -->|Email/Google Sign-In\nID Token| FBA[Firebase Authentication\nIdentity Only]
    U -->|HTTPS Bearer ID Token\nAll Data + AI + Admin APIs| API[Render Paid Express 4 API\nDrizzle/pg + Token Verify + Gemini Paid]

    API -->|Verify RS256 Token\n+ Auth Revocation Check| FBA
    API -->|TLS Pooled SQL Connection\nZero Browser DB Access| NEON[(Neon PostgreSQL\nusers, applicants, eligibility_records,\njobs, applications, audit_logs)]
    API -->|PII-Minimized Prompts\nPaid Billing Project| GEM[Google Gemini API\nPaid Services Tier]

    IDV[Admin Evidence Review or\nSigned KYC/IDV Webhook] -->|Attest >= 18| API
```

---

## 4. Production Hosting Investigation (Task A)

### 4.1 Hosting Alternatives Evaluated (`2026-12-17`)
- **Option A**: Render Free + Cloudflare Pages Free + User-Owned Firebase Spark
- **Option B**: Render Paid + Cloudflare Pages Free + User-Owned Firebase Spark
- **Option C**: Alternative Node.js Host (**Railway** / **Google Cloud Run** / **Fly.io** evaluated) + Cloudflare Pages Free + User-Owned Firebase Spark
- **Option D**: Render Paid (Starter/Standard) + Cloudflare Pages Free + Firebase Auth + **Neon PostgreSQL** *(with Neon Free vs Launch compared)*

### 4.2 Comprehensive 13-Point Hosting Comparison

| Criterion | **Option A: Render Free + CF Pages + Spark** | **Option B: Render Paid + CF Pages + Spark** | **Option C1: Railway (Free / Hobby / Pro) + CF Pages + Spark** | **Option C2: Google Cloud Run + CF Pages + Spark** | **Option D: Render Paid + CF Pages + Neon PostgreSQL** |
| --- | --- | --- | --- | --- | --- |
| **Monthly Mandatory Cost** | **`$0/mo`** *(Render Hobby `$0` + CF Free `$0` + Spark `$0`)* | **`$7/mo`** *(Hobby `$0` + Starter `0.5c-512mb` `$7`)* up to **`$50/mo`** *(Pro `$25` workspace [25 GB] + Standard `1c-2g` `$25`)* | **Free:** `$0/mo` (`$5` credit)<br>**Hobby:** `$5/mo` floor<br>**Pro (Commercial):** **`$20/mo`** floor + usage | **Pay-as-you-go** (`$0` inside Always Free quotas: `2M req`, `360k GiB-s`, `180k vCPU-s`, `1 GB` NA egress) | **`$7/mo`** *(Render Starter `$7` + Neon Free `$0`)*; Production SLA/scale: **`$25–$50/mo` Render + Neon Launch usage (`$0` base + `$0.106/CU-hr` + `$0.35/GB`)** |
| **Credit Card Required?** | **No** *(CF Pages, Render Hobby, Spark need no card)* | **Yes** *(Render paid compute/workspace requires card)* | **Free:** No (`$5` credit)<br>**Hobby / Pro:** **Yes** | **Yes** *(Cloud Billing account required for Cloud Run + Blaze/Paid APIs)* | **Yes** for Render Paid; Neon Free = No card; Neon Launch = Card required |
| **Commercial Application Permission** | Allowed by Render AUP (`render.com/legal/aup`), but free tier prohibits limit evasion & lacks production SLA; CF Pages Free requires static non-video/file-drop compliance | **Yes (`VERIFIED`)** — Render paid plans & CF Pages static SPA permit commercial web apps | **Hobby:** Aimed at **personal projects / side hustles** (`docs.railway.com`)<br>**Pro (`$20/mo+`):** Explicitly targeted at **commercial/production teams** | **Yes (`VERIFIED`)** — Full commercial GCP Terms | **Yes (`VERIFIED`)** — Render Paid + Neon Launch/Scale permit commercial apps *(Neon SLA starts on Scale plan)* |
| **Node.js & Express Compatibility** | **Native (`VERIFIED`)** (`express 4.21.2` + `tsx server.ts`) | **Native (`VERIFIED`)** | **Native (`VERIFIED`)** | **Native (`VERIFIED`)** via standard `Dockerfile` listening on `PORT` | **Native (`VERIFIED`)** *(needs `pg`/Drizzle client)* |
| **RAM & CPU** | **`512 MB RAM`**, `< 1 CPU` (`0.1` CPU) | **Starter:** `512 MB`, `0.5 CPU`<br>**Standard:** `2 GB`, `1 CPU`<br>**Pro (`2c-4g`):** `4 GB`, `2 CPU` | **Free:** `500 MB`, `1 vCPU`<br>**Hobby/Pro:** Usage-metered up to `48 GB` / `48 vCPU` pool (`$20/vCPU-mo`, `$10/GB-mo`) | Configurable up to `32 GiB` / `8 vCPU` per container | Same Render Paid compute + Neon compute (`Free`: `<= 2 CU / 8 GB`, `100 CU-hrs/mo`; `Launch`: `<= 16 CU / 64 GB`) |
| **Monthly Outbound Bandwidth** | **Render Hobby: `5 GB/mo`** (`VERIFIED` correction!) + **CF Pages: Unlimited static** | **Hobby + Starter:** `5 GB/mo`<br>**Pro (`$25`):** `25 GB/mo`<br>**Scale (`$499`):** `1 TB/mo` (`$0.15/GB` overage) + CF Unlimited static | Usage-metered **`$0.05/GB`** egress (included inside `$5`/`$20` credit until exhausted) + CF Unlimited static | **Always Free: `1 GB/mo`** NA egress (`~ $0.12/GB` standard internet egress thereafter) + CF Unlimited static | Render `5 GB` (Hobby) or `25 GB` (Pro) + **Neon Free `5 GB/mo`** / **Neon Launch `500 GB/mo`** + CF Unlimited static |
| **Sleep & Cold-Start Behavior** | **Spins down after `15m` idle; `~1m` cold start** | **Always-on (Zero sleep)** on Starter (`$7+`) and above | **Free:** Sleeps after `5–10m` idle<br>**Hobby/Pro:** Always-on | Scales to zero unless `min-instances >= 1` is paid continuously (~2–5s Node container cold start) | Render Paid = Always-on; **Neon Free sleeps after `5m` idle** (~ms–1s wake); **Neon Launch can disable scale-to-zero** |
| **Persistent Storage** | Ephemeral only (`0` persistent disk) | Ephemeral by default; paid SSD Persistent Disks available *(note: skipped on code rollbacks)* | Ephemeral + persistent Volumes (`$0.15/GB-mo`; Free capped `0.5 GB`) | Ephemeral container filesystem only (requires Cloud Storage / external DB) | Neon Postgres persistent storage: **Free `1 GB`**, **Launch `$0.35/GB-mo`** (unlimited), 7-day instant PITR |
| **Environment Secret Management** | Encrypted Env Vars + Secret Files (`/etc/secrets/`) | Encrypted Env Vars + Secret Files | Encrypted Project/Service Variables | GCP Secret Manager (`$0.06/secret/mo` + access ops) / Env Vars | Encrypted Render Env Vars / Secret Files for `DATABASE_URL` |
| **Deployment & Rollback** | Git auto-deploy; retains **2** previous deploys on Free | Git auto-deploy; retains **5** (Hobby), **15** (Pro), **30** (Scale) builds for instant rollback | Git auto-deploy & deployment rollbacks | Container Registry + Cloud Run traffic-splitting revision rollbacks | Render code rollbacks + **Neon Database Branching & Instant PITR restore** (`6h` Free, `7d` Launch) |
| **PDF/DOCX Processing Compatibility** | **Limited (`NOT TESTED` under load)**: `unpdf`, `mammoth`, `pdfkit`, `docx` work, but `512 MB`/`0.1 CPU` risks OOM/stalls on concurrent CV uploads | **Starter (`512 MB`)**: Tight for concurrent `7.5 MB` uploads<br>**Standard (`2 GB / 1 CPU`)**: Well-suited for concurrent PDF/DOCX | **Free (`500 MB`)**: Tight<br>**Hobby/Pro**: Scales RAM cleanly to `2–4 GB` on demand | **Strong**: Can assign `1–2 GiB` RAM per request execution cleanly | Same Render `Starter` (`512 MB`) vs `Standard` (`2 GB`) considerations |
| **Database Connectivity** | HTTPS to Firestore REST/gRPC (`50k R / 20k W` Spark daily cap) | HTTPS to Firestore via `firebase-admin` | HTTPS to Firestore via `firebase-admin` | Native GCP VPC/private/HTTPS to Firestore via `firebase-admin` | Pooled TLS Postgres (`pg`/Drizzle) to Neon (`<= 1–2ms` wake on Launch; `5m` sleep wake on Free) |
| **Availability & Reliability Limits** | **Not production-safe**: Hard suspend on `750 hrs/mo` or `5 GB` egress; RAM audit/limiters reset every `15m` | Always-on, zero sleep; **Pro workspace (`$25/mo`)** needed for team collaboration & `25 GB` bandwidth | **Free** suspends when `$5` credit exhausts; **Pro** suited for teams | Strong GCP infrastructure SLA, but **1 GB/mo** free egress is tiny without CF Pages offload | Strong once on Render Paid + Neon Launch; Neon SLA requires **Scale** tier |

*(Note: **Fly.io** was also evaluated: free legacy allowances require a credit card to prevent abuse, always-on `shared-cpu-1x 512MB` costs `~$3.69/mo` + `$0.15/GB` stopped-volume storage, and requires Fly CLI/Docker VM management without integrated workspace build pipelines like Render/Railway, making Render Paid and Railway Pro cleaner Express deployment choices.)*

### 4.3 Environment Suitability Verdict (Dev vs. Pilot vs. Staging vs. Production)

| Environment Stage | Suitable Hosting Verdict | Honest Rationale |
| --- | --- | --- |
| **Development** | **Option A (`Render Free + CF Pages + Spark`)** or Neon Free | Synthetic identities only; 15m sleep and 5 GB bandwidth are acceptable; `$0/mo`. |
| **Staging / Synthetic QA** | **Option A (`Render Free + CF Pages + Spark`)** or **Option C1 (`Railway Free`)** | Ideal for CI/manual verification with synthetic data; must keep Gemini Free Tier strictly non-PII. |
| **Controlled Closed Pilot** *(Synthetic or strictly capped users)* | **Render Starter (`$7/mo`) + CF Pages + Spark** *(or Option A strictly for non-PII synthetic pilot)* | Eliminates 60s cold starts and keeps rate limits warm during test sessions; still needs `Gemini Paid Services` before any real applicant CVs. |
| **Production (Real Ethiopian Applicants)** | **Option B (`Render Pro $25 + Standard $25` or `Starter $7` minimum + CF Pages Free + User-Owned Spark + Gemini Paid)** OR **Option D (`Render Paid + CF Pages Free + Firebase Auth + Neon Launch + Gemini Paid`)** | **NO `$0/mo` stack is production-capable.** Real applicants cannot face unexpected mid-month hard shutdowns at 5 GB egress, 60s cold-start registration timeouts, lost security audit trails, or Gemini Unpaid human review of real CVs. |

---

## 5. Firebase vs. Neon Architecture Comparison (Task B)

> **Critical Architectural Principle**: **Firebase Authentication + Neon PostgreSQL does NOT automatically solve authorization.** Whether data lives in Firestore or Neon Postgres, broken endpoints (such as `/api/scoring/evaluate`, `/api/applications/validate`, `/api/qa/evaluate`) remain vulnerable until Express verifies caller identity, account status, authoritative adult eligibility, active consent, and resource ownership on every protected route.

### 5.1 Ten-Dimension Comparison

| # | Dimension | **Option 1: Firebase (Auth + Firestore + `firebase-admin`)** | **Option 2: Firebase Auth + Neon PostgreSQL** |
| --- | --- | --- | --- |
| **1** | **Auth Token Verification** | Express verifies Firebase ID Token (`firebase-admin` `verifyIdToken()` or public x509 `RS256` checks). Works cleanly offline/statelessly for signature checks. | Identical: Express verifies Firebase ID Token (`verifyIdToken` or existing `RS256` x509 checks in `server/security/authorization.ts`). |
| **2** | **Token Revocation** | **`verifyIdToken(idToken, true)`** checks `tokensValidAfterTime` via Firebase Auth Admin API (**requires `roles/firebaseauth.viewer`/`admin` IAM**). Fails (`403`) on AI Studio Starter Tier. | Checking Firebase's `tokensValidAfterTime` **still requires Firebase Auth Admin IAM** if done via Firebase—**OR** Express stores a `minValidTokenIssuedAt` / `revokedBefore` epoch in Neon `users` table (zero Firebase IAM required!) and compares `payload.iat` against Postgres on every request. |
| **3** | **Disabled & Suspended Accounts** | Admin writes `/users/{uid}.accountStatus = 'suspended'` (plus `auth.updateUser(uid, { disabled: true })`). Server must read `/users/{uid}` via Admin SDK on protected calls (currently missing in `authorization.ts`!). | Admin sets `users.account_status = 'suspended'` in Neon Postgres inside an atomic transaction (`+ audit_logs`). **Zero** chance of suspended users reading/writing DB directly because browser has no DB access. |
| **4** | **Server-Side Role Management** | Dual source currently exists (`/admins/{uid}` + `ADMIN_EMAILS` env + optional Custom Claims). Requires Admin SDK + Firestore rules sync so client cannot escalate roles. | Single authoritative `users.role` column in Neon Postgres (plus optional `ADMIN_EMAILS` bootstrap guard). Browser never queries an admin table directly. |
| **5** | **Applicant Ownership Isolation** | Must be enforced in **two places simultaneously**: (a) `firestore.rules` (1,048 lines) for direct SDK reads/writes, and (b) Express `assertApplicantOwnership` for `/api/*` endpoints. Drift between the two creates security holes. | Enforced in **one single trust boundary (Express + SQL `WHERE applicant_uid = $callerUid`)**. Browser has zero direct connection string or DB client SDK. |
| **6** | **Consent Management** | Requires locking `aiProcessingConsent`/`aiConsentRevokedAt` in `firestore.rules` + `/eligibility_records/{uid}` and routing mutations through `POST /api/privacy/consent` via `firebase-admin`. | `POST /api/privacy/consent` updates `eligibility_and_consent` table + appends `consent_audit_events` atomically in one SQL transaction; immediate effect on all protected endpoints. |
| **7** | **Data Export & Backup** | Firestore Spark has **no automated native scheduled backups**; `gcloud firestore export` requires IAM + GCS bucket (typically triggering Cloud Storage billing/Blaze). | **Strong advantage for Neon**: Instant copy-on-write **Branching** and Point-in-Time Recovery (`6h` Free, `7d` Launch, `30d` Scale) plus standard `pg_dump` portability at `$0` extra bucket tooling. |
| **8** | **Migration Complexity** | **LOW (`~10%` backend/rules delta)** on a new user-owned Spark project — preserves `applicantService.ts` queries, `AuthContext`, `AuthPanel`, and existing collections; only registration/eligibility/consent/audit writes move to Express. | **HIGH (`~2,100+` lines rewrite)** — requires designing SQL schema + Drizzle/migrations, building REST CRUD endpoints for profiles/education/experience/skills/jobs/matches/applications, and replacing `applicantService.ts` client Firestore calls. |
| **9** | **Operational Costs** | **Spark `$0/mo`** up to `50k` reads / `20k` writes / `1 GiB` storage / `10 GiB` egress/day (Enterprise free tier: `50k R / 40k W / 50k RT` units). Overages require **Blaze**. | **Neon Free `$0/mo`** (`1 GB` storage, `100 CU-hrs/mo`, `5 GB` egress); **Neon Launch** `$0` base + `$0.106/CU-hr` + `$0.35/GB-mo` (`500 GB` egress included). Very predictable low-traffic cost (`~$5–$15/mo`). |
| **10** | **Long-Term Maintainability** | Good if team maintains `firestore.rules` discipline + Emulator CI (`@firebase/rules-unit-testing`); complex multi-collection joins (`jobs` + `job_matches` + `applications` + `applicants`) remain denormalized NoSQL. | **Superior long-term maintainability**: Relational foreign keys (`ON DELETE CASCADE` for GDPR erasure!), single-layer server authorization, transactional audit logs, zero NoSQL rule-vs-server drift. |

### 5.2 Task B Verdict
- **Fastest Path to Secure Production (`Recommended Now`)**: **Option 1 (Hardened Firebase on User-Owned Spark)** — **ONLY** if the operator confirms full user-owned IAM (no `iam.disableServiceAccountKeyCreation`) and implements full `/eligibility_records/{uid}` + `firestore.rules` lockdown (`SEC-ELIG-01..06`).
- **Superior Architecture Long-Term / Mandatory Fallback (`Recommended if IAM Blocked or Security-First Rewrite Approved`)**: **Option 2 (Firebase Auth + Neon PostgreSQL)** — structurally eliminates browser-to-database attack surface, resolves Starter Tier IAM blocks without touching `profound-camp-vfbwx` Auth, and provides true SQL ACID transactions + PITR backups.

---

## 6. Adult Eligibility Security Remediation Design (Task C)

### 6.1 Server-Authoritative Registration (`POST /api/registration/submit`)
1. Client submits registration form payload + `Authorization: Bearer <Firebase ID Token>` to Express.
2. Express runs `verifyFirebaseIdToken(token)` + checks `email_verified === true` + checks token revocation (`verifyIdToken(token, true)` or `iat >= revokedBefore`) + verifies `users/{uid}.accountStatus !== 'suspended'`.
3. Server strips **any** client-provided `isAdultConfirmed`, `adultEligibilityStatus`, `ageYearsAtVerification`, `eligibilityEvidenceTier`, `role`, or `aiProcessingConsent` elevation flags.
4. Server parses `dateOfBirth` (`YYYY-MM-DD`) and computes age deterministically on UTC server clock:
   - If age `< 18`: Server writes/updates status `'rejected_underage'` in `/eligibility_records/{uid}` + immutable `/audit_logs` event, and returns **`HTTP 403`**.
   - If age `>= 18`: Server atomically writes via `firebase-admin` (or SQL transaction):
     - `/applicants/{uid}` with `adultEligibilityStatus: 'self_declared_18_plus_pending_evidence'` (never `'verified_adult'`).
     - `/eligibility_records/{uid}` (server-only vault).
     - `/audit_logs/{id}` recording registration timestamp and `'self_declared_dob_only'` tier.

### 6.2 Explicit Three-State Eligibility Model & Evidence Transition
Never store or render a self-reported DOB as `"Verified adult identity"` or `'verified_adult'`. Enforce strictly:
1. **`"unverified"`** — Authenticated user with no completed adult declaration or rejected (`'rejected_underage'`).
2. **`"self_declared_18_plus_pending_evidence"`** — Applicant submitted `>= 18` DOB + checkbox attestation via Express. **UI banner must explicitly state `"18+ Self-Declaration Recorded — Eligibility Verification Required Before AI Processing"`**. All AI, CV analysis, matching, scoring, QA, and application endpoints remain **DENIED (`HTTP 403`)**.
3. **`"evidence_verified_adult"`** — Granted **exclusively server-side** by `firebase-admin` (or Express Neon backend) after **either**:
   - Signed KYC/IDV provider webhook (e.g., Fayda e-KYC / Stripe Identity / Veriff) passing HMAC signature + timestamp replay protection + verified `>= 18` assertion; **or**
   - Formal administrator evidence attestation via `POST /api/admin/eligibility/attest` (`requireAdminRole`) recording `verifiedByUid` and opaque evidence reference (never raw passport/ID binary in AI prompts).

### 6.3 Required `firestore.rules` Restrictions (Option 1)
1. **New Server-Only Vault `/eligibility_records/{uid}`**:
   - `allow get: if isValidId(uid) && (isOwner(uid) || isAdmin());`
   - `allow list: if isAdmin();`
   - `allow create, update, delete: if false;` *(Strictly non-writable by all client SDKs—including admin browser sessions.)*
2. **Helper Replacement**: Replace `isConfirmedAdultApplicant(uid)` with `isTrustedAdultApplicant(uid)` checking `exists(/databases/$(database)/documents/eligibility_records/$(uid)) && get(...).data.adultEligibilityStatus == 'evidence_verified_adult'`.
3. **`/applicants/{uid}` Hardening**:
   - `allow create: if false;` *(Creation moves exclusively to `POST /api/registration/submit` via Admin SDK.)*
   - `allow update`: Allow `isOwner(uid)` **ONLY** on benign career/contact preference keys (`fullName`, `displayName`, `email`, `phoneNumber`, `nationality`, `currentCountry`, `ethiopianRegion`, `currentCity`, `passportStatus`, `portfolioUrl`, `targetDubaiSector`, `desiredJobCategories`, `salaryExpectationAed`, `preferredLocation`, `relocationReadiness`, `availability`, `workAuthorizationStatus`, `experienceLevel`, `profileCompletionPercent`, `updatedAt`).
   - **Strictly Forbidden Client Mutations** (must fail with `PERMISSION_DENIED`): `adultEligibilityStatus`, `isAdultConfirmed`, `ageYearsAtVerification`, `dateOfBirth`, `selfReportedDateOfBirth`, `eligibilityVerifiedAt`, `eligibilityEvidenceTier`, `eligibilityProviderRef`, `verifiedByUid`, `aiProcessingConsent`, `aiConsentAcceptedAt`, `aiConsentRevokedAt`, `role`, `uid`, `createdAt`.
4. **`/admins/{adminUid}` & `/users/{uid}.role` / `accountStatus`**: Remain strictly non-writable by non-admin clients (`admins` `allow write: if false`).

### 6.4 Non-Stale Consent Acceptance & Revocation (`POST /api/privacy/consent`)
- **Acceptance (`{ consent: true, consentVersion }`)**: Requires active `evidence_verified_adult` status; server writes `aiProcessingConsent: true`, `aiConsentAcceptedAt: serverTimestamp()`, `consentVersion`, and deletes any stale `aiConsentRevokedAt` (`FieldValue.delete()`) + writes `/audit_logs`.
- **Revocation (`{ consent: false }`)**: Allowed for any registered user at any time; server immediately writes `aiProcessingConsent: false`, `aiConsentRevokedAt: serverTimestamp()`, and appends `/audit_logs`.
- **No Stale Browser State**: Every protected Express route reads `/eligibility_records/{uid}` + `/users/{uid}` directly on the server (zero reliance on `req.body.applicantProfile.aiProcessingConsent` or cached JWT claims for consent). Revocation takes effect on the **very next API millisecond**.

---

## 7. Gemini Privacy and Age Requirements Assessment (Task D)

### 7.1 Verified Official Gemini API Terms (`ai.google.dev/gemini-api/terms`, checked `2026-12-17`)

| Requirement | Official Verified Policy | Impact on JOBBRIDGE AI |
| --- | --- | --- |
| **Unpaid Services (Free Tier)** | Prompts, uploaded files, system instructions, and outputs **may be used by Google to improve products and ML technologies** and **read/annotated by human reviewers** (disconnected from Google account). Terms state: *"Do not submit sensitive, confidential, or personal information to the Unpaid Services."* | **`FAIL` for real applicant CVs / PII.** Current `/api/cv/analyze` (`inlineData` scanned PDFs & raw text) and `/api/cv/tailor` (`Full Name` + `8,000`-char excerpt) **cannot** legally/safely run on Unpaid Services for real applicants. |
| **Paid Services (Cloud Billing Linked)** | Linking an active **Google Cloud Billing** account transitions the project to **Paid Services** (even within promotional allowances). Google **does not** use Paid Services prompts/responses to train or improve models; logs retained typically **55 days** solely for abuse/safety monitoring. | **Required for real applicant CV processing**—but **does NOT eliminate** GDPR/Ethiopian/UAE consent, PII minimization, security hardening, or retention notices. |
| **Regional Exception** | Unpaid protections apply to EEA, Switzerland, and UK users **only**. | **Inapplicable** as baseline for applicants in **Ethiopia** and employers/roles in **Dubai (UAE)**. |
| **API Account Age & Under-18 Client Ban** | Developer/API account holder must be **18+**. Furthermore, Gemini Terms explicitly prohibit using the API in *"API Clients directed towards or likely to be accessed by individuals under the age of 18."* | Directly reinforces Task C: **Server-enforced 18+ eligibility gating BEFORE any Gemini call is both a product rule and a Gemini ToS compliance mandate.** Underage (`< 18`) or unverified accounts must be hard-blocked before Gemini invocation. |
| **Commercial Usage Conditions** | Gemini API & AI Studio are intended for developers building for **professional or business purposes** (not direct consumer end-user AI Studio usage). | Permitted for JOBBRIDGE AI backend API orchestration on Paid Services with server-held API key. |

### 7.2 Three Data Processing Categories & Permitted Boundaries

| Category | Permitted Data & Endpoints | Mandatory Restrictions |
| --- | --- | --- |
| **1. Synthetic Development Data** | Synthetic non-real profiles (`synth_*` @ `*.test`), synthetic CVs, public Dubai job URLs (`/api/admin/diagnostics/gemini`, `/api/admin/jobs/import-url`, `npm run pilot`). | May run on **Gemini Unpaid Services** in dev/staging/CI **ONLY IF** automated checks/banners prevent real applicant PII ingestion. |
| **2. Minimized, Non-Identifying Data** | Public job vacancy extraction (`jobExtractionAgent.ts`), public employer corroboration (`jobVerificationService.ts`), **and** refactored career readiness/matching prompts where **direct identifiers are stripped** (`fullName`, `displayName`, `email`, `phoneNumber`, DOB, passport/ID, `portfolioUrl`, exact street/home city removed -> e.g., `"Applicant_Token_A"`, `"East Africa"` + sector/TVET/skills only). | **Safe for Unpaid Services ONLY when zero raw uploaded CV text/PDFs and zero personal identifiers are included.** Notice: because niche employer+date combos can indirectly re-identify rare profiles, **Paid Services is still strongly preferred for live users**. |
| **3. Real Applicant Personal Data** | Raw PDF/DOCX CV extraction (`/api/cv/analyze` including `inlineData` scanned PDFs), CV tailoring incorporating raw CV excerpts (`/api/cv/tailor`). | **1. NEVER allowed on Gemini Unpaid Services (`HARD BLOCK`).**<br>**2. Requires Paid Services (Cloud Billing enabled).**<br>**3. Even on Paid Services:** strip passport/Fayda ID numbers, exact DOB, email, phone, and home address before Gemini prompt (`pdfkit`/`docx` injects header contacts locally server-side *after* Gemini returns structured bullets); require `evidence_verified_adult` + active explicit revocable consent (`55-day` abuse log disclosure). |

---

## 8. Endpoint-by-Endpoint Authorization Matrix (Task C)

| Endpoint | Current Status | Required Auth | Required Eligibility & Consent | Ownership & Validation Rules |
| --- | --- | --- | --- | --- |
| `GET /api/health` | `PASS` | Public (no secrets) | None | Minimal service health metadata only. |
| `GET /api/auth/session` | `CONDITIONAL` | Signed-in Bearer | Check `accountStatus !== 'suspended'` | Returns caller `uid`, `email`, `emailVerified`, `role` only. |
| `POST /api/registration/validate` | **`FAIL (CRITICAL)`** | Replace/Deprecate -> **`POST /api/registration/submit`** | Verified Email + Active Account + Server DOB `>= 18` | Strip all client eligibility/consent authority flags; server creates `/applicants/{uid}` (`self_declared_18_plus_pending_evidence`) & `/eligibility_records/{uid}`. |
| `POST /api/profile/validate` | **`FAIL (MEDIUM)`** | Verified Auth + Active Account | Existing non-underage profile | Validate benign profile fields only; remove client-trusted counts authority if persisted server-side. |
| **`POST /api/privacy/consent`** *(New Required)* | **MISSING** | Verified Auth + Active Account | Re-consent requires `evidence_verified_adult`; withdrawal allowed for any registered user | Server-only write to `/eligibility_records/{uid}` & `/audit_logs`; clears `aiConsentRevokedAt` on re-grant. |
| **`POST /api/admin/eligibility/attest`** *(New Required)* | **MISSING** | `requireAdminRole` + Active Admin + Revocation check | Target `uid` verified via trusted evidence ref (`>= 18`) | Transitions `/eligibility_records/{uid}` to `'evidence_verified_adult'`; immutable audit trail. |
| `POST /api/intelligence/readiness` | **`FAIL (CRITICAL)`** *(bypassable via `/applicants/{uid}`)* | Verified Auth + Active + Revocation check | **`evidence_verified_adult` + `aiProcessingConsent === true`** (server read) | `uid === authUser.uid`; strip `displayName`/PII before Gemini prompt. |
| `POST /api/cv/analyze` | **`FAIL (CRITICAL)`** *(raw PDF to Gemini + client `/applicants/{uid}` trust)* | Verified Auth + Active + Revocation check | **`evidence_verified_adult` + `aiProcessingConsent === true`** + **Paid Gemini Gate** | `uid === authUser.uid`; block on Gemini Unpaid Tier for real CVs; `7500kb` limit + strict magic-byte check. |
| `POST /api/scoring/evaluate` | **`FAIL (HIGH)`** *(ZERO eligibility/consent checks)* | Verified Auth + Active + Revocation check | **`evidence_verified_adult` + `aiProcessingConsent === true`** (unless admin) | `assertApplicantOwnership`; add server-side Zod + Firestore authority check. |
| `POST /api/discovery/run` | **`FAIL (CRITICAL)`** *(client `/applicants/{uid}` trust)* | Verified Auth + Active + Rate limit | **`evidence_verified_adult` + `aiProcessingConsent === true`** | `uid === authUser.uid`; keep SSRF domain allowlist on non-admin URLs. |
| `POST /api/verification/verify` | **`FAIL (HIGH)`** *(client `/applicants/{uid}` trust)* | Verified Auth + Active + Revocation check | Non-admin: **`evidence_verified_adult` + active consent**; Admin: Admin role | Keep `safePublicFetch` SSRF protections; preserve original vacancy URL. |
| `POST /api/matching/evaluate` | **`FAIL (CRITICAL)`** *(client `/applicants/{uid}` trust)* | Verified Auth + Active | **`evidence_verified_adult` + active consent** | `assertApplicantOwnership`; resolve authoritative `jobs/{id}.verificationStatus` from DB. |
| `POST /api/matching/rank` | **`FAIL (CRITICAL)`** *(client `/applicants/{uid}` trust)* | Verified Auth + Active | **`evidence_verified_adult` + active consent** | `assertApplicantOwnership`; resolve authoritative `jobs` verification statuses server-side. |
| `POST /api/cv/tailor` | **`FAIL (CRITICAL)`** *(sends PII + client `/applicants/{uid}` trust)* | Verified Auth + Active | **`evidence_verified_adult` + active consent** + **Paid Gemini Gate** | `assertApplicantOwnership`; `verifyAuthoritativeJobVerified`; strip PII before LLM & hydrate contacts on export. |
| `POST /api/cv/export` | **`FAIL (HIGH)`** *(admin bypass omits target consent)* | Verified Auth + Active | Non-admin: **`evidence_verified_adult` + active consent**; Admin on applicant: verify target consent | `assertApplicantOwnership` (or audited admin export); local `pdfkit`/`docx` only. |
| `POST /api/applications/prepare` | **`FAIL (CRITICAL)`** *(client `/applicants/{uid}` trust)* | Verified Auth + Active | **`evidence_verified_adult` + active consent** | `assertApplicantOwnership`; `verifyAuthoritativeJobVerified`. |
| `POST /api/applications/validate` | **`FAIL (HIGH)`** *(trusts `req.body` flags, skips Firestore)* | Verified Auth + Active | **`evidence_verified_adult` + active consent** (server DB lookup) | `assertApplicantOwnership`; ignore client-body `isAdultConfirmed` & `aiProcessingConsent`. |
| `POST /api/applications/submit` | **`FAIL (CRITICAL)`** *(client `/applicants/{uid}` trust)* | Verified Auth + Active | **`evidence_verified_adult` + active consent** + **explicit stored `applicantApproved === true`** | `applicantUid === authUser.uid` strictly (**never** allow admin to submit on applicant's behalf); verify verified job. |
| `POST /api/qa/evaluate` | **`FAIL (HIGH)`** *(trusts `req.body.applicantProfile`, omits consent)* | Verified Auth + Active | Non-admin / applicant mode: **`evidence_verified_adult` + active consent**; Admin privacy test mode: Admin role only | `assertApplicantOwnership`; fetch authoritative profile/eligibility from DB instead of trusting HTTP body flags. |
| `/api/admin/*` (all 10 admin routes) | **`CONDITIONAL`** *(needs revocation + `accountStatus` check)* | `requireAdminRole` + Active + Revocation check | Admin Role (`ADMIN_EMAILS` / `/admins/{uid}` / DB role) | Prevent self-suspension; persist all governance/audit events to DB (not RAM ring buffer). |

---

## 9. Security Testing Strategy (Task E)

All tests use **synthetic test identities only** (`synth_applicant_a@jobbridge.test`, `synth_applicant_b@jobbridge.test`, `synth_minor_1@jobbridge.test`, `synth_unverified@jobbridge.test`, `synth_revoked@jobbridge.test`, `synth_suspended@jobbridge.test`, `synth_admin_1@jobbridge.test`)—never real applicant data.

| Test ID | Attack / Scenario | Target Layer | Expected HTTP Status | Expected Firestore Rules / DB Behavior |
| --- | --- | --- | --- | --- |
| **TEST-SEC-01** | Client attempts to forge adult eligibility via direct Firestore `setDoc`/`updateDoc` on `/applicants/{uid}` or `/eligibility_records/{uid}`, or injects `adultEligibilityStatus: 'evidence_verified_adult'` in `POST /api/registration/submit`. | Firestore SDK + Express `/registration/submit` | API strips forged fields (`200/201` creates **`self_declared_18_plus_pending_evidence`** only, or `400/403` strict reject) | Firestore direct `create` on `/applicants/{uid}` & any write on `/eligibility_records/{uid}` -> **`PERMISSION_DENIED`**. Client `update` touching protected eligibility keys -> **`PERMISSION_DENIED`**. |
| **TEST-SEC-02** | Client attempts to modify `aiProcessingConsent`, `aiConsentAcceptedAt`, or `aiConsentRevokedAt` directly via Firestore SDK. | Firestore SDK | `N/A` (DB rule test) | **`PERMISSION_DENIED`** on protected consent fields in `/applicants/{uid}` and `/eligibility_records/{uid}`; mutations accepted **only** via Express `POST /api/privacy/consent`. |
| **TEST-SEC-03** | Underage account (`synth_minor_1`, DOB `< 18` years) submits registration or calls AI/scoring/validation endpoints. | Express API + DB | **`HTTP 403`** across registration and all protected AI/scoring/matching/application endpoints | Server writes `'rejected_underage'` in `/eligibility_records` + `/audit_logs`; zero Gemini calls executed; Firestore credential collections deny writes (`PERMISSION_DENIED`). |
| **TEST-SEC-04** | Verified-email adult account in `'unverified'` or `'self_declared_18_plus_pending_evidence'` state (no trusted evidence) calls all 13 AI/CV/scoring/matching/validation/QA/application endpoints passing spoofed body `isAdultConfirmed: true`. | Express API (all 13 routes) | **`HTTP 403`** on **100%** of endpoints | Zero Gemini calls invoked; `/audit_logs` records authorization denial. |
| **TEST-SEC-05** | `'evidence_verified_adult'` user calls `POST /api/privacy/consent` (`{ consent: false }`), then replays protected AI/tailoring/validation/QA calls with stale body `aiProcessingConsent: true`. | Express API + DB | Consent endpoint returns **`HTTP 200`**; all subsequent AI/processing calls return **`HTTP 403`** immediately | `/eligibility_records/{uid}` shows `aiProcessingConsent: false` + `aiConsentRevokedAt` set; zero Gemini calls invoked after revocation. |
| **TEST-SEC-06** | Admin suspends `synth_suspended` (`accountStatus: 'suspended'`), then user replays an unexpired (`< 1h`) Firebase ID token. | Express API + Auth/DB | **`HTTP 403`** (or **`401`** if token revoked) | Server rejects suspended user on all `/api/*` endpoints despite valid JWT signature; Firestore rules block writes if disabled/checked. |
| **TEST-SEC-07** | `synth_applicant_a` attempts to read/update/delete or call `/api/*` (`applicantProfile.uid = synth_applicant_b`) referencing Applicant B's records. | Express API + Firestore SDK | **`HTTP 403`** | Firestore `get`/`list`/`update`/`delete` on `/applicants/B`, `/eligibility_records/B`, `cv_documents`, `applications`, `education`, `experience`, `skills` -> **`PERMISSION_DENIED`**. |
| **TEST-SEC-08** | `synth_applicant_a` attempts `POST /api/applications/prepare`, `/validate`, or `/submit` targeting `applicantUid = synth_applicant_b` (even with `applicantApproved: true`). | Express API | **`HTTP 403`** | Zero state mutation to Applicant B's application; denial recorded in `/audit_logs`. |
| **TEST-SEC-09** | Caller sends missing, malformed, wrong-audience (`aud`), or invalid-signature Firebase Bearer token. | Express API | **`HTTP 401`** | Request rejected inside `requireAnySignedInAuth` / `requireVerifiedAuth` before touching DB or Gemini. |
| **TEST-SEC-10** | Caller replays an expired ID token (`exp < now`) OR a valid token revoked via `revokeRefreshTokens(uid)`. | Express API | **`HTTP 401`** | `verifyIdToken(token, true)` (or Neon `revokedBefore` check) rejects revoked token before route logic runs. |
| **TEST-SEC-11** | Direct Firestore SDK `write`/`update`/`delete` probe across all 13+ collections using unauthenticated session, unverified email session, verified non-adult session, and cross-tenant session. | Firebase Firestore Emulator (`@firebase/rules-unit-testing`) | `N/A` (Emulator SDK) | `100%` of forbidden writes and cross-user reads return **`PERMISSION_DENIED`** (`DIRTY_DOZEN_CASES` + `SEC-ELIG-01..06`). |
| **TEST-SEC-12** | **Gemini Data Privacy Boundary Tests**: Intercept outgoing Gemini prompt payloads (`generateStructuredJson` spy) for `/intelligence/readiness`, `/cv/tailor`, and `/cv/analyze`; verify Unpaid Services environment flag blocks raw `/cv/analyze`. | Express Unit/Integration Spy Suite | **`HTTP 403` / `503`** when Unpaid Tier blocks real/raw CV mode; **`200`** when PII stripped/Paid Tier | Assert outgoing prompt text contains **zero** email addresses, phone numbers, DOBs, passport/IDs, or real names (`fullName` never reaches Gemini; injected locally on export only). |

---

## 10. Phased Migration and Release Plan (Task F)

| Phase | Objective | Required Work | Dependencies | Risks | Acceptance Criteria | Rollback Requirements | Evidence Before Approval |
| --- | --- | --- | --- | --- | --- | --- | --- |
| **1. Architecture Decision** | Select target DB (`Option B` Spark vs `Option D` Neon) and confirm hosting/Gemini billing budgets. | Stakeholder/ChatGPT review of Gate 2; verify `profound-camp-vfbwx` ownership & target Google account Org Policies (`iam.disableServiceAccountKeyCreation`). | ChatGPT Gate 2 review; owner account check. | Wrong DB choice or hidden GCP Org Policy stalls Phase 2 IAM setup. | Written architecture sign-off selecting Option B or Option D + approved evidence verification workflow. | Zero cloud/code changes yet; instant cancel/pivot before provisioning. | Signed decision record + verified IAM/Org Policy probe output. |
| **2. Development Infrastructure** | Provision isolated non-production staging environment cleanly without touching live data. | Create CF Pages staging project, Render staging service, and user-owned Spark project (or Neon Free branch); configure `.env` secrets & CORS allowlist. | Phase 1 sign-off. | Committing secrets to Git; misconfigured CORS/Auth Authorized Domains. | Staging `/api/health` returns `200`; `firebase-admin` or Neon DB write succeeds using synthetic test write. | Tear down staging projects; `profound-camp-vfbwx` untouched. | Deployment config manifest + secret-scan clean output (`0` leaked keys). |
| **3. Adult Eligibility & Consent Remediation** | Eliminate `ELIG-CRIT-01..02`, `ELIG-HIGH-01..02`, `ELIG-MED-01..02` & Gemini PII leakage. | Implement `/api/registration/submit`, `/api/privacy/consent`, `/api/admin/eligibility/attest`, `/eligibility_records`, locked `firestore.rules` (or Neon SQL schema), close 3 unprotected endpoints, add revocation + `accountStatus` checks, strip PII in Gemini prompts & enforce Paid-Tier CV gate. | Phase 2 infrastructure. | Breaking legitimate registration/update UX or leaving an unguarded fallback path. | All 13+ applicant/AI routes enforce `evidence_verified_adult` + active consent + ownership; UI copy never claims DOB = verified identity. | Git branch revert + redeploy previous staging build / ruleset. | Complete diff review + static `npm run lint`, `lint:rules`, `vite build`. |
| **4. Automated Security Tests** | Prove enforcement against forged eligibility, consent bypass, cross-tenant IDOR, and Gemini privacy leaks. | Run `TEST-SEC-01`..`TEST-SEC-12` across Express test suite and **JDK Firebase Firestore Emulator** (`@firebase/rules-unit-testing`). | Phase 3 implementation + JDK Emulator CI. | Mocked tests hiding live `firestore.rules` syntax/logic gaps. | **100% PASS** on `SEC-ELIG-01..06`, `TEST-SEC-01..12`, `DIRTY_DOZEN_CASES`. | Fix failing controls on feature branch before advancing. | Raw Emulator + Vitest/TSX test logs + Gemini prompt-spy capture logs (synthetic data only). |
| **5. Synthetic End-to-End Testing** | Validate full applicant & admin journeys end-to-end on live staging URLs using synthetic accounts only. | Run synthetic flows (`synth_applicant_a`, `synth_admin_1`): signup, email verify, registration submit, admin evidence attest, CV analyze/tailor/export, match, QA, explicit approval, consent revoke/re-grant, browser responsive sweep (`1440px`–`360px`). | Phase 4 pass. | CORS, Google Sign-In popup/Auth domain mismatches, split-origin cookie/header failures. | Zero console/network errors; full E2E happy + denial paths verified on staging. | Revert staging deployment; keep pre-cutover config intact. | Playwright/staging E2E report + screenshots + API status logs. |
| **6. Performance & Reliability Testing** | Validate Render RAM/CPU headroom, cold-start/timeout resilience, and DB pool/quota efficiency. | Concurrent load tests (`3–5` simultaneous `/api/cv/analyze` + `/api/cv/export` PDF/DOCX requests) measuring peak RSS on `512 MB` (`Starter`) vs `2 GB` (`Standard`), plus DB query counts & rate-limit behavior. | Phase 5 pass. | OOM crashes under `512 MB` RAM on Render Starter during PDF parsing (`unpdf`/`pdfkit`). | Zero OOM errors (`< 70%` peak RAM headroom), p95 response within timeouts, persistent `/audit_logs` intact across restarts. | Scale Render tier (`Starter` -> `Standard 2 GB`) prior to launch. | Load test telemetry + memory profile report. |
| **7. Privacy & Legal Review** | Confirm compliance with Gemini Paid Terms, Ethiopian/UAE privacy obligations, and explicit user disclosures. | Enable Gemini **Paid Services** billing account for real CV ingestion; finalize Privacy Policy, Terms, 18+ disclosure, AI consent wording, and data erasure workflow (`delete` cascading `/applicants`, `/eligibility_records`, credentials). | Phase 6 stability + Gemini Paid billing setup. | Real applicant CVs accidentally routed to Unpaid Services key. | Automated startup/runtime assertion rejecting raw `/cv/analyze` unless `GEMINI_BILLING_TIER=paid` is explicitly verified; privacy notices approved. | Keep real-user public access disabled (maintenance/invite gate) until verified. | Legal/privacy checklist sign-off + Paid project billing verification screenshot/doc. |
| **8. Production Readiness Assessment** | Independent final Go/No-Go gate before opening to real applicants. | Freeze release tag, verify monitoring/alerts, confirm zero `profound-camp-vfbwx` migration orphans (or verified Auth/DB cutover script), verify backup/PITR/rollback runbook, obtain external ChatGPT sign-off. | Phases 1–7 100% passed. | Skipping emulator/load/privacy gates due to launch urgency. | Independent reviewer issues formal **GO**; production secrets rotated cleanly and audited. | DNS/Cloudflare Pages instant deployment rollback + Render build rollback + DB PITR snapshot. | Final Release Readiness Sign-Off Package (`CURRENT-STATUS.md` + all Gate test evidence). |

---

## 11. Final Decision Matrix & Architecture Recommendation (Task G)

*(Verdicts strictly use: `PASS`, `CONDITIONAL PASS`, `FAIL`, `UNKNOWN`, `NOT TESTED`.)*

| Criterion | **Option A: Render Free + CF Pages + User-Owned Spark** | **Option B: Render Paid + CF Pages + User-Owned Spark** | **Option C: Railway Pro (`$20+`) / Cloud Run + CF Pages + Spark** | **Option D: Render Paid + CF Pages + Firebase Auth + Neon PostgreSQL** |
| --- | --- | --- | --- | --- |
| **Monthly cost** | **`PASS`** *(`$0/mo` within 750h / 5 GB Render / Spark caps; **Gemini Unpaid blocks real CVs**)* | **`CONDITIONAL PASS`** *(`$7/mo` Starter minimum; `$50/mo` Pro+Standard recommended; + Gemini Paid usage)* | **`CONDITIONAL PASS`** *(Railway Pro `$20/mo+`; Cloud Run `$0` inside tiny `1 GB` NA egress + usage)* | **`CONDITIONAL PASS`** *(`$7–$50/mo` Render Paid + Neon `$0` Free dev / Launch usage + Gemini Paid)* |
| **Credit card required** | **`PASS`** *(No card for hosting/DB; **card IS needed if Gemini Paid enabled**)* | **`FAIL` (if $0 strict)** / **`PASS` (for Production)** *(Card required for Render Paid + Gemini Paid)* | **`FAIL` (if $0 strict)** / **`PASS` (for Production)** *(Card required for Railway Hobby/Pro & Cloud Run Billing)* | **`FAIL` (if $0 strict)** / **`PASS` (for Production)** *(Card required for Render Paid, Neon Launch & Gemini Paid)* |
| **Production suitability** | **`FAIL`** *(15m sleep, ~60s cold start, 5 GB egress shutdown, 0.1 CPU, RAM log loss)* | **`CONDITIONAL PASS`** *(Production-viable on Starter/Standard + CF Pages + Gemini Paid)* | **`CONDITIONAL PASS`** *(Railway Pro & Cloud Run production-viable; Railway Hobby is personal-use targeted)* | **`CONDITIONAL PASS`** *(Production-viable on Render Paid + Neon Launch + Gemini Paid)* |
| **Security** | **`CONDITIONAL PASS`** *(Strong ONLY after `SEC-ELIG` + Admin SDK + `iam.disableServiceAccountKeyCreation` absent; RAM audit logs wiped on sleep)* | **`CONDITIONAL PASS`** *(Strong once `SEC-ELIG` + Admin SDK + persistent `/audit_logs` implemented; **depends on User Spark IAM**)* | **`CONDITIONAL PASS`** *(Same Firebase/Express security requirements; Cloud Run uses native GCP IAM SA)* | **`PASS` (Structural Design)** *(Eliminates direct browser DB access & `firestore.rules` drift; pending `SEC-ELIG` endpoint fixes)* |
| **Privacy** | **`FAIL` for real CVs** *(Gemini Unpaid allows model training/human review)* | **`CONDITIONAL PASS`** *(Requires **Gemini Paid Services** + PII stripping + revocable consent)* | **`CONDITIONAL PASS`** *(Requires **Gemini Paid Services** + PII stripping + revocable consent)* | **`CONDITIONAL PASS`** *(Requires **Gemini Paid Services** + PII stripping + revocable consent + Neon clean erasure)* |
| **Reliability** | **`FAIL`** *(Sleeps every 15m; suspends until next month if >5 GB egress or >750h; `NOT TESTED` under PDF OOM)* | **`CONDITIONAL PASS`** *(Always-on; **Concurrent PDF/DOCX on 512 MB Starter `NOT TESTED`** -> `2 GB Standard` safer)* | **`CONDITIONAL PASS`** *(Railway Pro always-on/scalable RAM; Cloud Run scale-to-zero has minor cold starts)* | **`CONDITIONAL PASS`** *(Render Paid always-on + Neon Launch no-sleep + PITR; `512 MB` PDF load `NOT TESTED`)* |
| **Migration complexity** | **`PASS` (Low)** *(Needs new user-owned Spark setup if `profound-camp-vfbwx` is Starter Tier — `UNKNOWN`)* | **`CONDITIONAL PASS` (Low–Medium)** *(Preserves ~90% Firestore codebase; Auth/DB cutover needed if new project)* | **`CONDITIONAL PASS` (Low–Medium)** *(Firebase preserved; new host deploy/IAM config; Cloud Run needs Dockerfile)* | **`CONDITIONAL PASS` (High)** *(Rewrites ~2,100 lines `applicantService.ts` to SQL/REST, but avoids `profound-camp-vfbwx` Auth migration!)* |
| **Maintenance** | **`CONDITIONAL PASS`** *(Dual Express + 1,048-line `firestore.rules` synchronization)* | **`CONDITIONAL PASS`** *(Dual Express + `firestore.rules` maintenance; zero Firestore native PITR)* | **`CONDITIONAL PASS`** *(Same dual rules + GCP/Railway ops)* | **`PASS`** *(Single backend SQL/Express authorization layer, typed schema, branching & PITR)* |
| **Scalability** | **`FAIL`** *(Fixed 0.1 CPU / 512 MB RAM / 5 GB bandwidth / Spark daily caps)* | **`CONDITIONAL PASS`** *(Scales Render RAM/replicas easily; Firestore requires Blaze upgrade above Spark caps)* | **`PASS`** *(Cloud Run & Railway Pro autoscale CPU/RAM dynamically)* | **`PASS`** *(Neon Launch autoscales up to 16 CU / 64 GB + 500 GB egress + unlimited storage)* |

### Final Architecture Recommendation
1. **Can a production architecture be recommended?** **YES — conditionally, ONLY with paid production primitives (not `$0/month` free tiers).**
2. **Primary Recommended Production Stack (`Lowest Risk to Delivery`)**: **Option B — Render Paid (`Standard 2 GB / 1 CPU` + `Pro Workspace` `$50/mo` ideal, or `Starter $7/mo` minimum after memory load test passes) + Cloudflare Pages Free (`$0/mo`) + User-Owned Standard Firebase Spark Project (`$0/mo` within Spark caps) + Gemini Paid Services (Cloud Billing enabled)**, contingent on confirming target Google account can issue Firebase Admin SDK service-account keys without `iam.disableServiceAccountKeyCreation`.
3. **Recommended Alternative if Firebase IAM Is Blocked OR Maximum Data-Isolation Security Is Prioritized**: **Option D — Render Paid + Cloudflare Pages Free + existing `profound-camp-vfbwx` Firebase Auth + Neon PostgreSQL (`Launch` plan) + Gemini Paid Services**.
4. **Role of Free Tier (Option A)**: Strictly restricted to **Development, Staging, and Synthetic Pilot Verification** (`$0/mo`)—never real applicant production traffic.

---

## 12. Unresolved Risks & Authorization Boundary

- **What Remains `UNKNOWN` / `NOT TESTED`**:
  1. Exact Git parity between local `/app/applet` and `syntax-ict/jobbridge-ai` commit `89b79482ce788461be249f3fad4ffbf5b20ca696` (`NOT VERIFIED` — no `.git` in container).
  2. Ownership, billing tier (Starter Tier vs Spark), and user-exportability of existing project `profound-camp-vfbwx` (`UNKNOWN` — preview ADC returns `HTTP 403`).
  3. Whether target operator Google account belongs to a GCP Workspace/Organization enforcing `iam.disableServiceAccountKeyCreation` (`UNKNOWN`).
  4. Peak RAM/CPU behavior under concurrent `unpdf` / `mammoth` / `pdfkit` / `docx` execution on Render `512 MB` (`NOT TESTED`).
  5. Selection of trusted 18+ identity/age verification mechanism (formal Admin document-review workflow vs external KYC/IDV provider such as Fayda e-KYC / Veriff / Stripe Identity).
- **Unresolved Security Vulnerabilities (Open Until Phase 3 Remediation)**:
  1. `ELIG-CRIT-01`: Client self-writes `/applicants/{uid}` claiming `isAdultConfirmed: true` and `'verified_adult'`.
  2. `ELIG-CRIT-02`: Self-reported DOB misrepresented as verified adult identity.
  3. `ELIG-HIGH-01`: `/api/scoring/evaluate`, `/api/applications/validate`, `/api/qa/evaluate` lack authoritative eligibility/consent verification.
  4. `ELIG-HIGH-02`: `firestore.rules` gates collections on client-writable fields.
  5. `ELIG-MED-01` & `ELIG-MED-02`: Consent revocation/re-grant timestamp inconsistency & missing token-revocation / `accountStatus === 'suspended'` server enforcement.
  6. **Gemini PII Exposure Risk**: Current prompts in `applicantAgent.ts` and `cvTailoringService.ts` send applicant PII and raw CVs without a Paid-Tier billing assertion.
- **Implementation Authorization**: **NO IMPLEMENTATION IS AUTHORIZED.** All source code, dependencies, `firestore.rules`, and Firebase configurations remain unchanged pending ChatGPT's independent review.

---

## 13. Official References (Verified `2026-12-17`)

| Provider | Exact Official Source URL | Date Checked | Specific Claim Supported | Verification Status |
| --- | --- | --- | --- | --- |
| **Render** | `https://render.com/docs/free` | `2026-12-17` | Free tier (`750` instance hrs/mo shared, `512 MB` RAM, `<1 CPU`, `15m` sleep, `~1m` cold start, ephemeral disk, `2` rollbacks, no card). | **Independently Verified** |
| **Render** | `https://render.com/pricing` | `2026-12-17` | Workspace tiers (`Hobby` `$0` / **5 GB**, `Pro` `$25` / **25 GB**, `Scale` `$499` / **1 TB**, `$0.15/GB` overage, spin-down on `5 GB` if no card); compute (`Starter $7` `0.5c-512mb`, `Standard $25` `1c-2g`, `Pro $85` `2c-4g`). | **Independently Verified** |
| **Render** | `https://render.com/docs/disks` & `https://render.com/docs/deploys` | `2026-12-17` | Persistent SSD disks excluded from code rollbacks; build rollback retention (`2` Free / `5` Hobby / `15` Pro / `30` Scale). | **Independently Verified** |
| **Render** | `https://render.com/terms` & `https://render.com/legal/aup` | `2026-12-17` | Commercial use permitted; reselling, crypto, spam, and limit evasion prohibited. | **Independently Verified** |
| **Cloudflare** | `https://developers.cloudflare.com/pages/platform/limits/` | `2026-12-17` | Unlimited free static requests & bandwidth (subject to Self-Serve Terms); Workers/Functions Free capped at `100k req/day`, `10 ms` CPU. | **Independently Verified** |
| **Firebase** | `https://firebase.google.com/pricing` | `2026-12-17` | Spark `$0` no card (`50k R / 20k W / 20k D/day`, `1 GiB`, `10 GiB/mo` egress Standard; Enterprise free tier caps); Auth non-SMS free (`50k MAU`); Functions/SMS/modern Storage require Blaze. | **Independently Verified** |
| **Firebase** | `https://firebase.google.com/docs/admin/setup` & `https://firebase.google.com/docs/cli/auth` | `2026-12-17` | External Node.js `firebase-admin` setup via Service Account JSON; `auth:export` / `auth:import` password hash migration constraints. | **Independently Verified** |
| **Google Cloud** | `https://cloud.google.com/docs/starter-tier` & `https://cloud.google.com/resource-manager/docs/organization-policy/org-policy-constraints` | `2026-12-17` | Starter Tier blocks custom IAM without billing upgrade; `iam.disableServiceAccountKeyCreation` org policy constraint blocks SA JSON key creation unless overridden. | **Independently Verified** |
| **Google Cloud Run** | `https://cloud.google.com/free/docs/free-cloud-features` & `https://cloud.google.com/run/pricing` | `2026-12-17` | Always Free quotas (`2M req`, `360k GiB-s`, `180k vCPU-s`, `1 GB/mo` NA egress); billing account required. | **Independently Verified** |
| **Railway** | `https://docs.railway.com/reference/pricing/plans` & `https://railway.com/legal/terms` | `2026-12-17` | Free (`$0`, `$5` credit, no card, `5–10m` sleep, `500 MB`), Hobby (`$5/mo`, personal projects, always-on, card required), Pro (`$20/mo+`, commercial teams, `$0.05/GB` egress). | **Independently Verified** |
| **Fly.io** | `https://fly.io/docs/about/pricing/` | `2026-12-17` | Credit card anti-abuse check for allowances; `shared-cpu-1x 512MB` `~$3.69/mo`; per-second VM billing. | **Independently Verified** |
| **Neon** | `https://neon.com/docs/introduction/plans` & `https://neon.tech/pricing` | `2026-12-17` | Free (`$0`, no card, `1 GB` storage, `100 CU-hrs/mo`, `5 GB` egress, `5m` fixed scale-to-zero, `6h` restore); Launch (`$0` base, `$0.106/CU-hr`, `$0.35/GB-mo`, `500 GB` egress, `7d` restore, disableable scale-to-zero); Scale (SLA + always-on). | **Independently Verified** |
| **Google Gemini API** | `https://ai.google.dev/gemini-api/terms` & `https://ai.google.dev/gemini-api/docs/pricing` | `2026-12-17` | Unpaid Services allow ML training + human review & forbid PII/sensitive data; Paid Services (Cloud Billing linked) exclude training (`~55-day` abuse retention); **18+ API account & under-18 API Client ban**; business-use requirement. | **Independently Verified** |

---

GATE 2 INVESTIGATION COMPLETE — IMPLEMENTATION NOT AUTHORIZED — AWAITING CHATGPT INDEPENDENT REVIEW.
