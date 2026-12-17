import { lazy, Suspense, useState } from 'react';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';
import { LoadingSkeletonPanel } from './components/common/StatePanels.tsx';
import { DashboardShell } from './components/layout/DashboardShell.tsx';
import { AuthProvider } from './context/AuthContext.tsx';
import type { NavModuleId } from './shared/types.ts';

const OverviewDashboardPage = lazy(() =>
  import('./pages/OverviewDashboardPage.tsx').then((m) => ({ default: m.OverviewDashboardPage }))
);
const RegistrationPage = lazy(() =>
  import('./pages/RegistrationPage.tsx').then((m) => ({ default: m.RegistrationPage }))
);
const ProfileCredentialsPage = lazy(() =>
  import('./pages/ProfileCredentialsPage.tsx').then((m) => ({ default: m.ProfileCredentialsPage }))
);
const IntelligencePage = lazy(() =>
  import('./pages/IntelligencePage.tsx').then((m) => ({ default: m.IntelligencePage }))
);
const JobDiscoveryPage = lazy(() =>
  import('./pages/JobDiscoveryPage.tsx').then((m) => ({ default: m.JobDiscoveryPage }))
);
const RecommendationsPage = lazy(() =>
  import('./pages/RecommendationsPage.tsx').then((m) => ({ default: m.RecommendationsPage }))
);
const CvStudioPage = lazy(() =>
  import('./pages/CvStudioPage.tsx').then((m) => ({ default: m.CvStudioPage }))
);
const ApplicationsTrackerPage = lazy(() =>
  import('./pages/ApplicationsTrackerPage.tsx').then((m) => ({
    default: m.ApplicationsTrackerPage,
  }))
);
const QaEvaluatorPage = lazy(() =>
  import('./pages/QaEvaluatorPage.tsx').then((m) => ({ default: m.QaEvaluatorPage }))
);
const AdminDashboardPage = lazy(() =>
  import('./pages/AdminDashboardPage.tsx').then((m) => ({ default: m.AdminDashboardPage }))
);

function WorkspaceRouter() {
  const [activeModule, setActiveModule] = useState<NavModuleId>('overview');

  const renderModule = () => {
    switch (activeModule) {
      case 'overview':
        return <OverviewDashboardPage onNavigate={setActiveModule} />;
      case 'registration':
        return <RegistrationPage onNavigate={setActiveModule} />;
      case 'profile':
        return <ProfileCredentialsPage onNavigate={setActiveModule} />;
      case 'intelligence':
        return <IntelligencePage onNavigate={setActiveModule} />;
      case 'discovery':
        return <JobDiscoveryPage onNavigate={setActiveModule} />;
      case 'recommendations':
        return <RecommendationsPage onNavigate={setActiveModule} />;
      case 'cv_studio':
        return <CvStudioPage onNavigate={setActiveModule} />;
      case 'applications':
        return <ApplicationsTrackerPage onNavigate={setActiveModule} />;
      case 'qa_evaluator':
        return <QaEvaluatorPage onNavigate={setActiveModule} />;
      case 'admin':
        return <AdminDashboardPage />;
      default:
        return <OverviewDashboardPage onNavigate={setActiveModule} />;
    }
  };

  return (
    <DashboardShell activeModule={activeModule} onSelectModule={setActiveModule}>
      <Suspense fallback={<LoadingSkeletonPanel rows={4} />}>{renderModule()}</Suspense>
    </DashboardShell>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <AuthProvider>
        <WorkspaceRouter />
      </AuthProvider>
    </ErrorBoundary>
  );
}
