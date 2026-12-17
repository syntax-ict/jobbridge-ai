# JOBBRIDGE AI — Architecture Validation Gate 1

- **Report Date & Time**: `2026-12-17` (`2026-12-17T15:42:00Z`)
- **Repository / Branch**: `syntax-ict/jobbridge-ai` / `main`
- **Referenced External Review Commit SHA**: `b8a6d66c4116e4ff3482f65ae8a0119ac4dc23df` *(Note: Local `/app/applet` has **no `.git` directory**, so Git commit `b8a6d66c4116e4ff3482f65ae8a0119ac4dc23df` is **`NOT VERIFIED`** against local Git history; code observations reflect direct inspection of `/app/applet` alongside prior audit documents.)*
- **Investigation Mode**: **STRICTLY READ-ONLY VALIDATION GATE** — Zero application code, dependencies, `firestore.rules`, Firebase configs, IAM roles, service accounts, or cloud resources were modified or created.
- **Official Documentation Verification Date**: `2026-12-17`

---

## Gate 1 Conclusion: **CONDITIONAL PASS**

**Summary Verdict**: **Option B — Render Free Web Service (Express 4 backend) + Cloudflare Pages Free (static Vite React frontend) + a Standard User-Owned Firebase Spark Project (Auth + Firestore + Admin SDK)** is technically feasible, secure, and maintainable at **$0/month mandatory infrastructure cost (no credit card required)**, **subject to mandatory prerequisites**:

1. **Ownership & IAM Prerequisite**: `profound-camp-vfbwx` ownership/Starter Tier IAM restrictions remain **`UNKNOWN`** from this workspace. Option B assumes the operator provisions a **standard user-owned Firebase Spark project** (using a Google account not blocked by `iam.disableServiceAccountKeyCreation`) capable of exporting a Firebase Admin SDK Service Account credential at `$0`. If organization policies or Starter Tier lockouts prevent key creation, pivot to **Option C** (Render Free + existing Auth + Neon Free Postgres).
2. **Gemini Free-Tier Privacy Prerequisite (CRITICAL)**: Official Google Gemini API Terms (**Unpaid Services**) allow Google to use prompts, uploaded files, and outputs for product/ML improvement and **human review**, and explicitly instruct: *"Do not submit sensitive, confidential, or personal information to the Unpaid Services."* Current routes (`/api/cv/analyze`, `server/services/cvTailoringService.ts`) transmit `fullName`, locations, employer/education histories, and raw `8,000`-char CV excerpts. Real applicant raw CVs **MUST NOT** be sent over Gemini Free Tier; production real-applicant CV processing requires either strict non-identifying stripping + blocking raw CV uploads on Free Tier, or enabling a Paid Services (`Tier 1`) Gemini billing tier.
3. **Render Bandwidth Reality Correction**: Prior audit `ZERO-BUDGET-ARCHITECTURE-FEASIBILITY.md` assumed `100 GB/month` outbound bandwidth on Render Free. Official Render Hobby plan documentation (`2026-12-17`) specifies **5 GB/month** included outbound bandwidth, and **services spin down until next billing period if 5 GB is exceeded without a card on file**. Therefore **Cloudflare Pages Free** (unlimited static asset bandwidth) is **effectively required**—not optional—for hosting `dist/` so Render's 5 GB quota serves JSON APIs and document exports only.
4. **Authorization Boundary**: A `CONDITIONAL PASS` validates architectural feasibility only. **Implementation remains `NOT AUTHORIZED`** pending independent ChatGPT technical review.

---

## Scope & Files/Commands Inspected

### Prior Audits & Status Reviewed
- `docs/audits/ZERO-BUDGET-ARCHITECTURE-FEASIBILITY.md`
- `docs/audits/FIREBASE-ADMIN-FEASIBILITY.md`
- `docs/audits/ADULT-ELIGIBILITY-REMEDIATION.md`
- `docs/project-status/CURRENT-STATUS.md`

### Workspace Source & Config Inspected (Read-Only)
- `package.json`, `firebase-applet-config.json`, `server.ts`, `vite.config.ts`
- `server/routes/apiRouter.ts` (endpoint auth/consent coverage, `/api/cv/analyze` `7500kb` JSON limit, `/api/scoring/evaluate`, `/api/applications/validate`, `/api/qa/evaluate`)
- `server/services/cvTailoringService.ts` (lines 855–940: confirmed Gemini prompt transmits `Full Name`, `Location`, `Nationality`, education/work history, and `originalCvExcerpt` up to `8000` chars)
- `server/services/cvExtractionService.ts`, `server/services/qaEvaluatorService.ts`
- `server/security/authorization.ts`, `server/ai/geminiClient.ts`, `server/ai/quotaManager.ts`

### Commands Executed (Read-Only)
- `git status 2>&1 || true; ls -la docs/audits/ docs/project-status/` -> `fatal: not a git repository (or any of the parent directories): .git`
- `grep -rnE ...` across `server.ts`, `server/`, `src/services/applicantService.ts` to verify Express endpoints and Gemini prompt fields.

---

## Task 1 — Firebase Spark Feasibility Verification

### 1.1 Direct Verification Answers (as of `2026-12-17`)

| Question | Verified Finding | Evidence / Status |
| --- | --- | --- |
| **1. Can a standard user-owned Firebase Spark project use `firebase-admin` from an external Node.js server?** | **YES (`VERIFIED`)** | Official Firebase Admin SDK docs confirm any Node.js server running outside Google Cloud initializes `firebase-admin` using a Service Account JSON credential (`cert(serviceAccount)` or `GOOGLE_APPLICATION_CREDENTIALS`). |
| **2. Can a service account be created and authorized without enabling paid billing?** | **YES (`VERIFIED`, subject to Org Policy)** | On a standard user-owned Spark project (`$0/mo`, no credit card), project Owners can create/download Service Account JSON keys in Firebase Console (`Project Settings -> Service accounts -> Generate new private key`) or GCP IAM Console with zero billing account attached. |
| **3. Can the required service-account credentials be securely used by Render?** | **YES (`VERIFIED`)** | Render supports Encrypted Environment Variables and Secret Files (`/etc/secrets/<filename>`), accessible to Express via `process.env` or `GOOGLE_APPLICATION_CREDENTIALS` without storing keys in Git. |
| **4. Are there organization policies or project restrictions that may prevent service-account key creation?** | **YES (`VERIFIED — CRITICAL RISK`)** | Managed Google Cloud Organizations commonly enforce secure-by-default constraint **`iam.disableServiceAccountKeyCreation`**, blocking key downloads unless an Organization Policy Administrator disables/overrides it at project or folder level (note: overriding requires Org Policy Admin IAM rights, not billing; personal `@gmail.com` projects outside a GCP Organization do not have org policies). Separately, Google-managed **Starter Tier** projects enforce strict org policies blocking custom IAM management unless upgraded via Cloud Billing. |
| **5. What happens to Firestore server-side access under Spark quotas?** | **Shares Spark daily quotas (`VERIFIED`)** | Admin SDK reads/writes count against the project's Spark quota: **Standard Firestore**: `50,000` reads/day, `20,000` writes/day, `20,000` deletes/day, `1 GiB` storage, `10 GiB/mo` egress (**Enterprise Edition** free tier: `50k` read units, `40k` write units, `50k` realtime update units/day). When exceeded, requests fail (`RESOURCE_EXHAUSTED`) until midnight Pacific Time reset—never auto-billed on Spark. |
| **6. Can Firebase Authentication continue working without a Blaze upgrade?** | **YES (`VERIFIED` for Email/OAuth)** | Email/Password, Google Sign-In (`OAuth`), Apple, Anonymous, and Admin SDK token verification/user management (`verifyIdToken`, `getUser`, `setCustomUserClaims`, `revokeRefreshTokens`) operate on Spark at `$0` (`50,000` MAUs documented). **Exception**: SMS Phone Auth requires Blaze. |
| **7. Which operations require Blaze billing vs Spark?** | **Clear split (`VERIFIED`)** | **Spark (`$0`, no card)**: Auth (non-SMS), Cloud Firestore (within daily caps), Security Rules, external `firebase-admin` calls from Render.<br>**Blaze (billing required)**: Cloud Functions (`2nd gen`/Cloud Build/Artifact Registry), Firebase Storage (modern bucket provisioning), SMS Phone Auth, BigQuery export, Firestore/egress beyond Spark caps. |

### 1.2 Mandatory Four-Way Firebase Identity & Environment Distinction

| Environment / Identity | Ownership & Billing Model | IAM & Admin SDK Capability | Role in JOBBRIDGE AI |
| --- | --- | --- | --- |
| **1. Standard User-Owned Firebase Spark Project** | Created directly under user's own Google account (`$0/mo`, **no credit card**). | Full Project Owner IAM (unless inside a restrictive Workspace/Org with `iam.disableServiceAccountKeyCreation`). Can create SA keys for external backends. | **RECOMMENDED Target (Option B)** for Render Free + `firebase-admin` server-authoritative writes. |
| **2. Google AI Studio Starter Tier Project** | Google-managed no-cost tier with **no Cloud Billing account** and strict Google-enforced policies. | **Restricted**: Blocks custom IAM changes and granting admin roles to external/preview accounts until upgraded by linking a Cloud Billing account. | Cannot host `firebase-admin` external server keys unless upgraded with billing (`profound-camp-vfbwx` status here is **`UNKNOWN`**). |
| **3. AI Studio Preview Service Account** | Platform sandbox SA (`ais-sandbox@ais-europe-west2-3ee09ba2c9674.iam.gserviceaccount.com` on host quota project `729940679626`). | Observed **`HTTP 403 PERMISSION_DENIED`** against Firestore and Identity Toolkit for `profound-camp-vfbwx`. | **Preview runtime only**; non-existent on Render/production and unusable for server-authoritative Firestore writes. |
| **4. Separately Hosted Production Backend Service Account** | User-owned Service Account created inside target Option B Spark project (e.g., `firebase-adminsdk-...@<project>.iam.gserviceaccount.com`). | Authoritative backend credential injected into Render Secrets; authenticates directly via Google OAuth2 to Firestore & Auth Admin APIs. | **Required production identity** executing server-only `/eligibility_records/{uid}`, consent writes, revocation checks, and persistent `/audit_logs`. |

---

## Task 2 — Render Free Web Services Feasibility Verification

### 2.1 Verified Platform Specifications (`2026-12-17`)

| Requirement | Verified Finding | Implications for JOBBRIDGE AI |
| --- | --- | --- |
| **1. Express 4 (`server.ts`) direct execution** | **YES (`VERIFIED`)** | `express ^4.21.2` + `tsx server.ts` runs unmodified on Render Node.js runtime (`PORT` injected automatically; configure `app.set('trust proxy', 1)` so rate limiting reads client `X-Forwarded-For`, and configure strict CORS if frontend runs on Cloudflare Pages). |
| **2. Free Web Service without credit card** | **YES (`VERIFIED`)** | Render Hobby workspace tier (`$0/mo`) supports Free Web Services **without linking a credit card**. |
| **3. Actual monthly limits** | **750 instance hrs/mo, 512 MB RAM, 0.1 CPU, 5 GB outbound bandwidth/mo (`VERIFIED`)** | **CORRECTION**: Earlier `ZERO-BUDGET-ARCHITECTURE-FEASIBILITY.md` stated `100 GB/mo`. Official Render docs (`2026-12-17`) cap the free **Hobby** workspace at **5 GB/month outbound bandwidth** (Pro = 25 GB, Scale = 1 TB). The 750 hours pool is shared across **all** free services in the workspace (max 1 service for full 744h month). |
| **4. Sleep & cold-start behavior** | **15 min inactivity sleep; ~1 min cold start (`VERIFIED`)** | After 15 minutes with no inbound traffic, container stops. Next request takes ~50–60s. **Critical consequence**: in-memory rate limiters, AI LRU cache (`quotaManager.ts`), and the in-memory security audit log (`server/security/audit.ts`) **are wiped on every sleep cycle**. |
| **5. Persistent filesystem?** | **NO (`VERIFIED` — Ephemeral)** | Local disk resets on every sleep/deploy. Existing CV analyzer/exporter works in-memory (`rawBuffer = null` cleanup), so zero local disk reliance exists for user files—**good compatibility**, except temporary `/api` audit logs cannot stay in RAM/disk. |
| **6. Environment secrets supported?** | **YES (`VERIFIED`)** | Encrypted Env Vars and Secret Files (`/etc/secrets/`) protect `GEMINI_API_KEY` and `FIREBASE_SERVICE_ACCOUNT_JSON`. |
| **7. Workload compatibility (`firebase-admin`, `@google/genai`, `unpdf`, `mammoth`, `pdfkit`, `docx`) in 512 MB RAM / 0.1 CPU** | **TECHNICALLY COMPATIBLE (`CONDITIONAL / NOT LOAD-TESTED`)** | All listed Node packages run natively on Render Linux containers. However, `/api/cv/analyze` accepts up to `7500kb` JSON payloads (~5.5 MB binary), and PDF parsing (`unpdf`) + DOCX/PDF export (`docx`, `pdfkit`, `jszip`) under **512 MB RAM / 0.1 CPU** can OOM or stall under concurrent uploads. Requires strict concurrency queue/limit (`1–2` simultaneous CV parses), smaller max PDF size guardrails, and load testing before production. |
| **8. Over-limit behavior without a credit card** | **Service suspension / spin-down (`VERIFIED`)** | Exceeding **750 instance hours** suspends free web services until next month. Exceeding **5 GB outbound bandwidth** **without a payment method on file causes Render to spin down workspace services until the next billing period**. (If a card is attached, overages bill `$0.15/GB`). |
| **9. Terms of Service & AUP for commercial employment platform** | **PERMITTED WITH RESTRICTIONS (`VERIFIED`)** | Render Terms (`render.com/terms`) & AUP (`render.com/legal/aup`) allow commercial/business web applications. They **prohibit** reselling Render services, crypto mining, illegal/spam activity, or **evading payment structures / abusing free capacity** (e.g., multi-account free-tier farming or synthetic cron keep-alive pings to defeat 15m spin-down). |

---

## Task 3 — Gemini API Privacy & Free-Tier Compliance Analysis

### 3.1 Official Terms Comparison (`ai.google.dev/gemini-api/terms`, checked `2026-12-17`)

| Policy Dimension | **Gemini Free Tier ("Unpaid Services")** | **Gemini Paid Tier ("Paid Services" — Billing Enabled)** |
| --- | --- | --- |
| **Model Training / Product Improvement** | **YES** — Google uses prompts, uploaded files, inputs, and responses to improve Google products and train ML technologies. | **NO** — Google does not use Paid Services inputs/outputs to train or improve Google models (short-term retention limited to abuse/safety monitoring). |
| **Human Review** | **YES** — Google human reviewers may read, annotate, and process Unpaid Services inputs/outputs. | **NO** (beyond automated/restricted abuse investigations per Google Cloud/Gemini Paid Terms). |
| **Regional Protection Note** | EEA, Switzerland, and UK receive stricter unpaid data protections—**NOT applicable** as baseline for Ethiopia/UAE applicants. | Applies globally upon billing account linkage. |
| **Explicit Official Restriction** | **"Do not submit sensitive, confidential, or personal information to the Unpaid Services."** | Suitable for commercial/user workloads subject to privacy policy, minimization, and explicit user consent. |
| **Mandatory Cost** | **$0/mo** (no billing account). | Pay-as-you-go token pricing (**not `$0` mandatory billing setup**; violates no-billing rule unless specifically approved later). |

### 3.2 Actual Data Currently Sent by JOBBRIDGE AI (Verified in Code)
- `server/services/cvTailoringService.ts` (lines 868–903) embeds:
  - `Full Name: ${applicantProfile.fullName}`
  - `Location: ${applicantProfile.currentCity}, ${applicantProfile.currentCountry}`
  - `Nationality: ${applicantProfile.nationality}`
  - All confirmed institutions, graduation dates, employer names, job titles, employment dates, plus `input.originalCvExcerpt.slice(0, 8000)` (raw uploaded CV text).
- `/api/cv/analyze` extracts raw text from uploaded applicant PDF/DOCX files and submits it to Gemini, which commonly includes applicant full name, email, phone number, home address, DOB, passport/ID numbers, and referee contact details.

### 3.3 Privacy Verdict & Required Controls
1. **Can real applicant CVs or personal details be sent on Gemini Free Tier?**
   - **NO (`FAILED` FOR UNPAID SERVICES).** Sending real Ethiopian applicants' CVs or personally identifiable records to Gemini **Unpaid Services** directly conflicts with Google's explicit Terms instruction and exposes sensitive employment/identity data to human reviewers and training pipelines—**even if the user clicks a generic checkbox**.
2. **Is PII minimization / anonymization sufficient?**
   - **YES for structured matching/readiness; INSUFFICIENT for arbitrary raw uploaded CVs.**
   - Deterministic stripping of `fullName`, `email`, `phoneNumber`, DOB, passport/national IDs, street address, and social links before calling Gemini **is effective** for `/api/intelligence/readiness`, `/api/matching/*`, and `/api/cv/tailor` (if the backend strips PII before prompting and injects `fullName`/`email`/`phoneNumber` purely locally during `pdfkit`/`docx` rendering).
   - **However**, arbitrary uploaded PDF/DOCX text (`/api/cv/analyze`) **cannot** be guaranteed 100% free of indirect identifiers (unique employer + niche title + exact dates + university + referees still uniquely identify individuals).
3. **Mandatory Controls Before Processing Any Real Applicant Data**:
   - **Never** send passports, Fayda/national IDs, eligibility evidence documents, full DOB, email, phone, or street address to Gemini on **any** tier (keep adult eligibility evidence completely isolated from LLM prompts).
   - **Under `$0` Unpaid Services**: Restrict Gemini Free Tier strictly to **synthetic test identities** during staging/QA, OR disable raw CV text LLM ingestion (`/api/cv/analyze` raw text) and enforce deterministic PII scrubbing + local template re-hydration **plus** conspicuous notice if Unpaid Services remain enabled.
   - **Before Real-User CV Production Launch**: Upgrade the Gemini API project to **Paid Services (`Tier 1`)** *in addition to* keeping prompt PII minimization and explicit revocable applicant AI consent.

---

## Task 4 — Migration Risks (`profound-camp-vfbwx` -> New User-Owned Spark Project)

| Migration Vector | Concrete Risk Assessment | Severity & Mitigation |
| --- | --- | --- |
| **1. Existing Auth Users & UIDs** | Moving to a new Firebase project creates a separate Auth tenant. Without CLI/Owner export rights on `profound-camp-vfbwx`, `firebase auth:export` (with Scrypt password hash parameters from Firebase Console) **cannot execute**; password hashes won't transfer and Google Sign-In generates **brand-new UIDs**, orphaning `/users/{uid}` and `/applicants/{uid}` records. | **HIGH (for real users); LOW (if current accounts are synthetic dev accounts)**. Export/import preserves UIDs *only* if `profound-camp-vfbwx` Owner access exists; otherwise require clean re-registration in pre-launch cutover. |
| **2. Firestore Data** | Current named DB `ai-studio-89b4f769-1303-44e8-8810-36b691ac1cf5` resides inside `profound-camp-vfbwx`. Native `gcloud firestore export` requires Owner IAM + a GCS bucket (which can trigger Cloud Storage billing/Blaze requirements). | **MEDIUM**. If existing records are synthetic seed/test docs only, recreate `/jobs` and reference seeds cleanly via new Admin SDK seed script (`0` export cost). |
| **3. `firestore.rules` & DB Target** | New project must deploy hardened `firestore.rules` locking `/eligibility_records/{uid}` (`allow write: if false`) and client privilege fields, and must verify whether target DB is `(default)` or a named ID (`src/lib/firebase.ts` reads `firestoreDatabaseId`). | **HIGH if misconfigured**. Run `npm run lint:rules` + Firebase Emulator Rules tests targeting exact project/DB before cutover. |
| **4. OAuth / Google Sign-In Settings** | Existing `oAuthClientId` (`456594954779-...`) and `authDomain` (`profound-camp-vfbwx.firebaseapp.com`) belong to the old project. | **MEDIUM**. Enable Google & Email/Password providers in new Firebase project; register Cloudflare Pages (`*.pages.dev`) + custom domain under Firebase Authorized Domains and GCP OAuth Consent Screen. |
| **5. API Keys & Secrets** | Client `firebase-applet-config.json` (or `VITE_FIREBASE_*` env vars) and backend `FIREBASE_PROJECT_ID`, `FIREBASE_SERVICE_ACCOUNT_JSON`, and `GEMINI_API_KEY` must match the new project. Cross-project ID token mismatch (`aud`/`iss`) causes `HTTP 401` across all `/api/*` routes. | **HIGH if split**. Parameterize frontend config via `VITE_FIREBASE_*` build env vars and inject backend `FIREBASE_PROJECT_ID` + SA JSON strictly via Render Encrypted Secrets. Never commit SA JSON. |
| **6. App URLs & CORS** | Separating frontend (`Cloudflare Pages`) and backend (`Render Free`) introduces cross-origin `fetch` calls to `/api/*`, requiring explicit CORS allowlisting (`Access-Control-Allow-Origin`) and `VITE_API_BASE_URL`, plus updated email-verification action URLs. | **MEDIUM**. Lock CORS strictly to production Cloudflare Pages origin + localhost dev; configure `authDomain` cleanly. |
| **7. Rollback Plan** | Must avoid destructive edits to `profound-camp-vfbwx` before new stack verification passes. | **REQUIRED**. Parameterize configs via environment variables, keep `profound-camp-vfbwx` read-only during staging cutover, and maintain clean `git`/env rollback to prior environment vars (note pre-launch only: post-cutover writes are non-bidirectional). |

---

## Task 5 — Mandatory Security Acceptance Requirements (Gate for Next Phase)

No implementation may be marked complete or approved without verified proof across all **9** controls:

1. **Server-Authoritative Applicant Registration**: `POST /api/registration/submit` validates bearer token, `email_verified`, revocation/suspension state, and DOB (`>= 18`), strips all client eligibility/role claims, and performs authoritative profile creation via Admin SDK.
2. **Server-Only Adult Eligibility Records**: New `/eligibility_records/{uid}` collection writable **only** by backend Admin SDK (`allow create, update, delete: if false;` in `firestore.rules`). Explicitly distinguish `unverified`, `self_declared_18_plus_pending_evidence`, and `evidence_verified_adult` (never label self-reported DOB as verified identity).
3. **Protected Consent Management**: Dedicated server-enforced consent acceptance/revocation routes writing immutable timestamps; `firestore.rules` blocks direct client tampering with `aiProcessingConsent` or `aiConsentRevokedAt`.
4. **Strict Authorization Across ALL AI/Scoring/Validation/Application Endpoints**: Add authoritative server eligibility + consent checks (`verifyAuthoritativeApplicantConsent` / Admin SDK read) to the **3 currently exposed endpoints** (`/api/scoring/evaluate`, `/api/applications/validate`, `/api/qa/evaluate`), eliminating trust in `req.body.applicantProfile` flags, and add Firebase ID token revocation checks (`verifyIdToken(token, true)`).
5. **Tenant / Applicant Ownership Isolation**: Strict `uid === req.authUser.uid` enforcement on all reads/writes/API routes and Firestore rules; automated cross-UID tests proving Applicant A cannot read, mutate, export, or submit for Applicant B (`HTTP 403`).
6. **Secure Secrets Management**: `FIREBASE_SERVICE_ACCOUNT_JSON` and `GEMINI_API_KEY` reside exclusively in Render Encrypted Env Vars / Secret Files—zero secrets in repo, client `dist/`, `firebase-applet-config.json`, or error responses.
7. **Rate Limiting & Persistent Audit Logging**: Enable `app.set('trust proxy', 1)` for accurate Render IP throttling, move security audit events (`registration`, `eligibility`, `consent`, `submit`, `denied`) from ephemeral RAM ring buffer (`server/security/audit.ts`) to persistent Firestore `/audit_logs` via Admin SDK so 15-minute Render sleeps do not erase forensic trails.
8. **Explicit Approval Before Job Application Submission**: Two-stage submission workflow (`verified_ready_for_approval` -> explicit applicant review/confirmation -> `submitted_by_applicant` / manual external submission tracking) preventing silent automated submissions.
9. **Synthetic Test Identities & Zero Client Eligibility/Consent Bypasses**: Automated & Emulator/staging suites must use synthetic non-real identities exclusively and prove a compromised client calling Firebase SDK directly **cannot** forge adult eligibility or AI consent.

---

## Task 6 — Final Decision Matrix (`Option A` vs `Option B` vs `Option C`)

*(Alternative rejected providers verified in prior audit: **Vercel Hobby** = disqualified by non-commercial ToS; **Koyeb Free** = disqualified by credit card requirement + no free custom domain; **Cloudflare Workers / Pages Functions** = disqualified by 10 ms CPU / `firebase-admin` incompatibility for PDF/DOCX; **Supabase Free** = disqualified by 7-day manual project pause.)*

| Evaluation Criterion | **Option A: Render Free + Existing Firebase (`profound-camp-vfbwx`)** | **Option B: Render Free + Cloudflare Pages + New User-Owned Firebase Spark** | **Option C: Render Free + Cloudflare Pages + Existing Auth (`profound-camp-vfbwx`) + Neon Free Postgres** |
| --- | --- | --- | --- |
| **Mandatory Monthly Cost** | **`$0/mo`** *(conditional on 5 GB Render bandwidth + Spark caps)* | **`$0/mo`** *(Render Free + CF Pages unlimited static + Spark)* | **`$0/mo`** *(Render Free + CF Pages + Spark Auth + Neon Free `1 GB`)* |
| **Credit Card Required?** | **No** *(though Starter upgrade to Blaze/IAM if `profound-camp-vfbwx` is Starter Tier would force billing!)* | **No** *(if personal Google account lacks blocking Org Policy)* | **No** *(Neon Free requires no credit card; existing Auth uses public x509 certs)* |
| **Firebase Admin SDK Feasibility** | **`UNKNOWN / CURRENTLY BLOCKED`** *(Preview ADC = `403`; owner/Starter Tier status unverified)* | **`VERIFIED FEASIBLE`** *(Subject to absence of GCP Org `iam.disableServiceAccountKeyCreation`)* | **Not Required** *(Express `RS256` token verify + Neon `DATABASE_URL` via SQL/Drizzle)* |
| **Security Enforcement** | **`FAIL` unless Admin SDK works** *(cannot lock `/eligibility_records` without trusted backend key)* | **Strong (`CONDITIONAL PASS`)** *(Admin SDK + locked `firestore.rules` + zero client privilege writes)* | **Strongest Isolation** *(Browser has zero direct DB access; all queries mediated by Express)* |
| **Privacy Compliance (Gemini Free)** | **`FAIL` for real CVs on Unpaid Tier** *(requires minimization or Gemini Paid Tier)* | **`CONDITIONAL`** *(Must strip PII / restrict Free Tier to synthetic or scrubbed data, or use Gemini Paid Tier for real CVs)* | **`CONDITIONAL`** *(Same Gemini Unpaid Tier rule applies regardless of DB)* |
| **Migration Complexity** | **Lowest** *(0 migration if owner unlocks IAM — currently `UNKNOWN`)* | **Low–Medium** *(Preserves `~90%` of Firestore rules/queries; requires new Firebase config/Auth cutover & re-seeding)* | **High** *(Requires rewriting `src/services/applicantService.ts` + SQL schema + Express CRUD routes)* |
| **Operational Reliability** | **`UNKNOWN` Starter quotas** + Render 15m sleep / 5 GB bandwidth | **Strong Free Stack** *(CF Pages handles unlimited static bandwidth; Render 15m sleep / ~60s cold start; Firestore Spark never pauses)* | **Strong Free Stack** *(CF Pages + Render 15m sleep; Neon auto-wakes in ms; zero 7-day pause)* |
| **Current Gate 1 Status** | **`UNKNOWN / BLOCKED`** | **`CONDITIONAL PASS` (Recommended)** | **`CONDITIONAL PASS` (Zero-Firebase-IAM Fallback)** |

---

## Final Gate 1 Decision & Remaining Unverified Items

- **Decision**: **`CONDITIONAL PASS`** for **Option B** (`Render Free` + `Cloudflare Pages Free` + `New User-Owned Standard Firebase Spark Project`), with **Option C** (`Neon Free Postgres`) retained as the immediate fallback if user Google Workspace Org Policies enforce `iam.disableServiceAccountKeyCreation` or if `profound-camp-vfbwx` Auth UIDs must stay intact without owner export access.
- **Explicitly Unverified (`UNKNOWN` / `NOT TESTED`)**:
  1. Ownership, billing tier (Starter Tier vs Spark), and Auth/Firestore exportability of `profound-camp-vfbwx` (`UNKNOWN` — `403` from preview ADC).
  2. Whether the operator's target Google account belongs to a GCP Organization enforcing `iam.disableServiceAccountKeyCreation` (`UNKNOWN`).
  3. Concurrent PDF/DOCX extraction + export memory headroom inside Render Free's `512 MB RAM / 0.1 CPU` (`NOT TESTED`).
  4. Git commit synchronization (`b8a6d66c4116e4ff3482f65ae8a0119ac4dc23df`) against remote GitHub repo (`NOT VERIFIED` locally due to absent `.git`).

### Cited Official Sources (Checked `2026-12-17`)
- Firebase Pricing & Spark Quotas: `https://firebase.google.com/pricing`
- Google Cloud IAM Org Policy (`iam.disableServiceAccountKeyCreation`): `https://cloud.google.com/resource-manager/docs/organization-policy/org-policy-constraints`
- Google Cloud Starter Tier Overview: `https://cloud.google.com/docs/starter-tier`
- Firebase Auth User Export/Import CLI: `https://firebase.google.com/docs/cli/auth`
- Render Free Web Services & Workspace Bandwidth Plans (`Hobby` 5 GB / 750h / 15m sleep): `https://render.com/docs/free`, `https://render.com/pricing`
- Render Terms of Service & Acceptable Use Policy: `https://render.com/terms`, `https://render.com/legal/aup`
- Cloudflare Pages Free Static Limits: `https://developers.cloudflare.com/pages/platform/limits/`
- Gemini API Additional Terms of Service & Pricing (`Unpaid Services` vs `Paid Services`): `https://ai.google.dev/gemini-api/terms`, `https://ai.google.dev/gemini-api/docs/pricing`

> **IMPLEMENTATION NOT AUTHORIZED — AWAITING CHATGPT TECHNICAL REVIEW.**
