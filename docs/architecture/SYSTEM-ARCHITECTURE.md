# JOBBRIDGE AI — System Architecture

## 1. High-Level Topology

```text
Browser SPA (React 19 + Vite + Tailwind CSS v4)
  ├── Firebase Auth SDK (Email/Password + Google Sign-In, verified-email gated)
  ├── Cloud Firestore Client SDK (database: ai-studio-89b4f769-1303-44e8-8810-36b691ac1cf5)
  │     └── Enforced by /firestore.rules (default-deny, 18+ gate, owner isolation, immutable logs)
  └── Authenticated HTTPS Fetch (/api/* with Bearer Firebase ID Token)
        │
        ▼
Node.js / Express Server (server.ts -> server/routes/apiRouter.ts)
  ├── Security Middleware (security headers, 1 MB/5 MB limits, sliding-window rate limiter, no-store)
  ├── JWT & Role Verification (server/security/authorization.ts)
  │     ├── Google x509 RS256 signature verification
  │     └── Authoritative Firestore REST checks as caller token (/admins, /applicants, /jobs, /applications)
  ├── Agent Orchestrator & Domain Services (server/agents/, server/services/)
  │     ├── Registration, Profile, Consent & CV Extraction (PDF/DOCX in-memory via unpdf/mammoth)
  │     ├── SSRF-Guarded Public Fetch (safePublicFetch.ts) + 12-Point Vacancy Verification
  │     ├── Deterministic 100-Point Career Matching & Ranking (non-AI TypeScript scoring)
  │     ├── Grounded CV/Cover Letter Tailoring + In-Memory DOCX/PDF Export (docx, pdfkit)
  │     └── Application Approval & 9-Dimension QA Gate (zero auto-submission)
  └── Server-Side Gemini Client (server/ai/geminiClient.ts, structuredOutput.ts, quotaManager.ts)
        └── GEMINI_API_KEY isolated on server; primary + fallback model with SHA-256 cache & retry
```

---

## 2. Frontend Architecture (`src/`)

- **Entry & Shell**: `src/main.tsx` -> `src/App.tsx` (`ErrorBoundary`, `AuthProvider`, `React.lazy` 10-route navigation inside `DashboardShell.tsx`, `SidebarNav.tsx`, `TopHeader.tsx`).
- **Pages (`src/pages/`)**:
  - `OverviewDashboardPage.tsx`, `RegistrationPage.tsx`, `ProfileCredentialsPage.tsx`, `IntelligencePage.tsx`, `CvStudioPage.tsx`, `JobDiscoveryPage.tsx`, `RecommendationsPage.tsx`, `ApplicationsTrackerPage.tsx`, `QaEvaluatorPage.tsx`, `AdminDashboardPage.tsx`.
- **Auth & Data Layer**:
  - `src/context/AuthContext.tsx` manages Firebase Auth listeners, verified-email gating, `/api/auth/session` role sync, and workspace Firestore subscriptions.
  - `src/services/applicantService.ts` executes owner-scoped Firestore reads/writes (`getDocs`, `limit`, cascade self-erasure).
  - `src/services/apiClient.ts` attaches `Authorization: Bearer <idToken>` on all protected `/api/*` requests.

---

## 3. Backend & API Surface (`server.ts`, `server/routes/apiRouter.ts`)

- **Public**: `GET /api/health`
- **Session & Validation**: `GET /api/auth/session`, `POST /api/registration/validate`, `POST /api/profile/validate`, `POST /api/scoring/evaluate`, `POST /api/qa/evaluate`
- **AI, Discovery, Verification & Matching**: `POST /api/intelligence/readiness`, `POST /api/cv/analyze` (up to `5 MB`), `POST /api/discovery/run` (heavy rate-limited), `POST /api/verification/verify`, `POST /api/matching/evaluate`, `POST /api/matching/rank`, `POST /api/cv/tailor`, `POST /api/cv/export`
- **Application Lifecycle (Explicit Approval Required)**: `POST /api/applications/prepare`, `POST /api/applications/validate`, `POST /api/applications/submit`
- **Administrator Governance (`requireAdminRole`)**: `POST /api/admin/sources/validate`, `POST /api/admin/jobs/validate`, `GET /api/admin/monitoring/summary`, `GET /api/admin/security/audit`, `POST /api/admin/jobs/moderation-validate`, `POST /api/admin/accounts/governance-validate`, `GET /api/admin/diagnostics/gemini/latest`, `POST /api/admin/diagnostics/gemini`, `POST /api/admin/discovery/inspect`, `POST /api/admin/jobs/import-url`

---

## 4. Firestore Collections (`firebase-blueprint.json` & `firestore.rules`)

| Collection | Access Pattern | Key Governance Rule |
| --- | --- | --- |
| `/users/{uid}` | Owner + Admin read; owner create/update | `role` locked to `'applicant'` on create and immutable on update |
| `/admins/{uid}` | Owner/Admin read only | Client `create, update, delete` strictly `false` |
| `/applicants/{uid}` | Owner read/write/delete; Admin read | Requires verified email, `ageYearsAtVerification >= 18`, consent tracking, zero sensitive ID/passport numbers |
| `/education`, `/experience`, `/skills` | Owner CRUD; Admin read | Gated by `isConfirmedAdultApplicant(uid)` + owner `applicantUid` |
| `/cv_documents/{docId}` | Owner CRUD only (Admin denied) | Metadata-only (no binary files or public storage URLs) |
| `/job_sources/{sourceId}` | Verified users read; Admin write | Managed exclusively by verified administrators |
| `/jobs/{jobId}` | Verified users read; Admin moderate | Applicants may submit only `under_review` candidates with HTTPS evidence |
| `/job_verifications/{verificationId}` | Creator + Admin read; immutable create | Tri-state (`confirmed` \| `unknown` \| `rejected`); zero update/delete |
| `/job_matches/{matchId}` | Owner CRUD; Admin read | Arithmetic score consistency + forbids marking uncertain eligibility `eligible_confirmed` |
| `/applications/{applicationId}` | Owner CRUD; Admin read | No `portalPassword`; requires explicit `applicantApproved == true` + `applicantApprovedAt` before `approved`/`submitted` |
| `/audit_logs/{logId}` | Actor + Admin read; immutable create | Create-only by `actorUid == request.auth.uid`; zero update/delete |
