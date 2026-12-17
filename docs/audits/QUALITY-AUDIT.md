# JOBBRIDGE AI — UI, Performance & Functional Quality Audit

- **Viewports Audited (Static Layout / Responsive Architecture)**: `1440px`, `1366px`, `768px`, `390px`, `360px`
- **Live Browser Execution Status**: **NOT EXECUTED** (Chromium/Playwright binaries unavailable in container; structural CSS/DOM, bundle splitting, accessibility semantics, and state rendering verified directly in source and build artifacts).

---

## 1. Responsive Layout & Navigation Findings

- **Viewport & Typography (`index.html`, `src/index.css`)**:
  - Standard `<meta name="viewport" content="width=device-width, initial-scale=1.0" />` and Tailwind v4 theme configuration (`Public Sans`, `Plus Jakarta Sans`, `JetBrains Mono`, `.tabular-nums`).
- **Shell & Sidebar (`src/components/layout/DashboardShell.tsx`, `SidebarNav.tsx`, `TopHeader.tsx`)**:
  - Desktop (`lg` / `>=1024px`): Persistent `w-[260px] shrink-0 h-screen sticky top-0` sidebar paired with `flex-1 min-w-0` main column and `max-w-[1200px]` content container.
  - Mobile/Tablet (`<1024px` including `768px`, `390px`, `360px`): Collapses sidebar into accessible drawer (`id="mobile-workspace-drawer"`, `role="dialog"`, `aria-modal="true"`, `w-[260px] max-w-[85vw]`), supports `Escape` close, and restores focus to the menu toggle button (`mobileMenuButtonRef`) on close.
  - Header controls (`Sign In` / `Sign Out`) remain reachable with `shrink-0`; user email/role summary hides cleanly below `md` (`hidden md:inline`).
- **Tables, Forms, Cards & Overflow Protection**:
  - Every `<table>` and `<pre>` across all 10 pages and sub-components (`RecommendationsPage`, `ApplicationTrackingDashboard`, `OverviewDashboardPage`, `JobDiscoveryPage`, `QaEvaluatorPage`, `ProfileCredentialsPage`, `CvConfirmationReview`, `Admin*Panel`) is wrapped in `overflow-x-auto`.
  - Mobile breakpoints (`<768px` — `390px` & `360px`) switch dense tables to stacked card layouts (`md:hidden`) in both `RecommendationsPage.tsx` and `ApplicationTrackingDashboard.tsx`.
  - Registration wizard (`WizardStepper.tsx`) adapts cleanly (`grid-cols-2 sm:grid-cols-3 lg:grid-cols-6`), and wider inputs (`min-w-[220px]` in `ProfileCredentialsPage.tsx` and `ApplicationTrackingDashboard.tsx`) sit inside `flex-wrap` containers compatible down to `360px`.
  - Tablists (`ApplicationsTrackerPage.tsx`, `AdminDashboardPage.tsx`, `AuthPanel.tsx`) support `role="tablist"` / `role="tab"` / `aria-selected` and `ArrowLeft`/`ArrowRight` keyboard navigation.

---

## 2. State Handling & Accessibility

- **Loading, Empty & Error States (`src/components/common/StatePanels.tsx`)**:
  - `LoadingSkeletonPanel` uses `aria-busy="true"` during async workspace hydration.
  - `EmptyStatePanel` provides contextual call-to-action routing without fabricating placeholder jobs or matches.
  - Inline error banners use `role="alert"`; non-blocking status feedback uses `role="status"` and `aria-live="polite"`.
  - Top-level `ErrorBoundary` wraps the application in `src/App.tsx`.

---

## 3. Functional AI, Matching & Performance Quality

- **Bundle Splitting & Asset Hygiene (`vite.config.ts`, `dist/assets/`)**:
  - All 10 page routes in `src/App.tsx` load via `React.lazy` + `Suspense`.
  - Manual vendor chunking separates `vendor-react`, `vendor-firebase-core`, `vendor-firebase-firestore`, `vendor-zod`, and `vendor-icons`.
- **AI Call Efficiency & Quota Resilience (`server/ai/quotaManager.ts`, `server/ai/structuredOutput.ts`)**:
  - SHA-256 cached structured responses (`getOrComputeCached`) and in-flight request coalescing prevent duplicate Gemini calls for identical inputs.
  - Sliding-window rate limiting + exponential backoff retries protect upstream quotas.
  - **Phase C Improvement**: Fixed `invokeStructuredModelOnce` and `runGroundedSearch` so transient `503` high-demand errors fall back cleanly to `gemini25FlashCandidate` instead of failing immediately (`npm run pilot` passed **8/8** steps after fix).
- **Domain Quality Gates Verified (`npm test`)**:
  - Deterministic matching (`30/25/15/15/10/5` rubric, Top 10 cap, TVET/vocational fairness without requiring university degrees, hard rejection for Emiratisation/expired/unverified listings).
  - Factual tailoring guardrails block unconfirmed degrees/certifications (`PMP`, `NEBOSH`, `BSc`) and preserve verifiable CV facts across DOCX/PDF export round-trips.
  - 9-dimension QA evaluator refuses to self-approve failed outcomes (`TBD` refs or fabricated credentials).
