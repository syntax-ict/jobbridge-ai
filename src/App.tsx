import { useState } from 'react';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';
import { DashboardShell } from './components/layout/DashboardShell.tsx';
import { AuthProvider } from './context/AuthContext.tsx';
import { AdminDashboardPage } from './pages/AdminDashboardPage.tsx';
import { ApplicationsTrackerPage } from './pages/ApplicationsTrackerPage.tsx';
import { CvStudioPage } from './pages/CvStudioPage.tsx';
import { IntelligencePage } from './pages/IntelligencePage.tsx';
import { JobDiscoveryPage } from './pages/JobDiscoveryPage.tsx';
import { OverviewDashboardPage } from './pages/OverviewDashboardPage.tsx';
import { ProfileCredentialsPage } from './pages/ProfileCredentialsPage.tsx';
import { RecommendationsPage } from './pages/RecommendationsPage.tsx';
import { RegistrationPage } from './pages/RegistrationPage.tsx';
import type { NavModuleId } from './shared/types.ts';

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
      case 'admin':
        return <AdminDashboardPage />;
      default:
        return <OverviewDashboardPage onNavigate={setActiveModule} />;
    }
  };

  return (
    <DashboardShell activeModule={activeModule} onSelectModule={setActiveModule}>
      {renderModule()}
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
