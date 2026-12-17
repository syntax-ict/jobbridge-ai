import { useState } from 'react';
import { BarChart3, ShieldCheck } from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import type { NavModuleId } from '../shared/types.ts';
import { ApplicationAuthorizationWorkspace } from '../components/applications/ApplicationAuthorizationWorkspace.tsx';
import { ApplicationTrackingDashboard } from '../components/applications/ApplicationTrackingDashboard.tsx';
import {
  AdultEligibilityGateNotice,
  LoadingSkeletonPanel,
} from '../components/common/StatePanels.tsx';

interface ApplicationsTrackerPageProps {
  onNavigate: (module: NavModuleId) => void;
}

type TrackerTab = 'dashboard' | 'authorize';

export function ApplicationsTrackerPage({ onNavigate }: ApplicationsTrackerPageProps) {
  const {
    user,
    loadingData,
    profile,
    educations,
    experiences,
    skills,
    cvDocuments,
    verifiedJobs,
    underReviewJobs,
    adminAllJobs,
    jobMatches,
    applications,
    signInWithGoogle,
    refreshWorkspaceData,
  } = useAuth();

  const [activeTab, setActiveTab] = useState<TrackerTab>('dashboard');
  const [focusedJobId, setFocusedJobId] = useState<string | null>(null);

  if (user && loadingData && !profile) {
    return <LoadingSkeletonPanel rows={4} />;
  }

  if (!user || !profile?.isAdultConfirmed) {
    return (
      <AdultEligibilityGateNotice
        isSignedIn={Boolean(user)}
        onSignIn={signInWithGoogle}
        onGoToRegistration={() => onNavigate('registration')}
        moduleName="Application Tracking Dashboard"
      />
    );
  }

  const handleOpenAuthorizationForJob = (jobId: string) => {
    setFocusedJobId(jobId);
    setActiveTab('authorize');
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-3">
        <div
          role="tablist"
          aria-label="Application tracker sections"
          onKeyDown={(e) => {
            if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
              e.preventDefault();
              setActiveTab((prev) => (prev === 'dashboard' ? 'authorize' : 'dashboard'));
            }
          }}
          className="inline-flex flex-wrap rounded-md border border-slate-200 bg-white p-1 gap-1 max-w-full"
        >
          <button
            id="tracker-tab-dashboard"
            type="button"
            role="tab"
            aria-selected={activeTab === 'dashboard'}
            aria-controls="tracker-panel-dashboard"
            onClick={() => setActiveTab('dashboard')}
            className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded transition-colors cursor-pointer ${
              activeTab === 'dashboard'
                ? 'bg-slate-900 text-white'
                : 'text-slate-700 hover:bg-slate-100'
            }`}
          >
            <BarChart3 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>Application Tracking Dashboard</span>
          </button>
          <button
            id="tracker-tab-authorize"
            type="button"
            role="tab"
            aria-selected={activeTab === 'authorize'}
            aria-controls="tracker-panel-authorize"
            onClick={() => setActiveTab('authorize')}
            className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded transition-colors cursor-pointer ${
              activeTab === 'authorize'
                ? 'bg-slate-900 text-white'
                : 'text-slate-700 hover:bg-slate-100'
            }`}
          >
            <ShieldCheck className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>Prepare &amp; Authorize Application</span>
          </button>
        </div>

        <span className="text-xs text-slate-500 tabular-nums">
          Live Firestore records · {applications.length} tracked application
          {applications.length === 1 ? '' : 's'}
        </span>
      </div>

      <div
        id={`tracker-panel-${activeTab}`}
        role="tabpanel"
        aria-labelledby={`tracker-tab-${activeTab}`}
      >
        {activeTab === 'dashboard' ? (
          <ApplicationTrackingDashboard
            uid={user.uid}
            loadingData={loadingData}
            verifiedJobs={verifiedJobs}
            underReviewJobs={underReviewJobs}
            adminAllJobs={adminAllJobs}
            jobMatches={jobMatches}
            applications={applications}
            onNavigate={onNavigate}
            onRefreshWorkspace={() => refreshWorkspaceData('applications')}
            onOpenAuthorizationTab={handleOpenAuthorizationForJob}
          />
        ) : (
          <ApplicationAuthorizationWorkspace
            uid={user.uid}
            profile={profile}
            educations={educations}
            experiences={experiences}
            skills={skills}
            cvDocuments={cvDocuments}
            jobs={verifiedJobs}
            jobMatches={jobMatches}
            applications={applications}
            onNavigate={onNavigate}
            onRefreshWorkspace={() => refreshWorkspaceData('applications')}
            initialJobId={focusedJobId}
          />
        )}
      </div>
    </div>
  );
}
