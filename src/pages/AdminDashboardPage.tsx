import { useCallback, useEffect, useState } from 'react';
import { RefreshCw, ShieldCheck } from 'lucide-react';
import { AdminAccountsAndSubmissionsPanel } from '../components/admin/AdminAccountsAndSubmissionsPanel.tsx';
import { AdminAuditLogsPanel } from '../components/admin/AdminAuditLogsPanel.tsx';
import { AdminSourcesAndVerificationPanel } from '../components/admin/AdminSourcesAndVerificationPanel.tsx';
import { AdminTelemetryPanel } from '../components/admin/AdminTelemetryPanel.tsx';
import { EmptyStatePanel } from '../components/common/StatePanels.tsx';
import { useAuth } from '../context/AuthContext.tsx';
import { detectDuplicateVacancies } from '../lib/adminDashboard.ts';
import {
  fetchAdminMonitoringSummaryOnServer,
  fetchLatestGeminiDiagnosticsOnServer,
  runGeminiDiagnosticsOnServer,
} from '../services/apiClient.ts';
import {
  fetchAllApplicantSummariesForAdmin,
  fetchAllApplicationSubmissionsForAdmin,
} from '../services/applicantService.ts';
import type {
  AdminApplicantSummary,
  AdminApplicationMonitorRecord,
  AdminMonitoringSnapshot,
  GeminiCapabilityReport,
} from '../shared/types.ts';

type AdminSubTab = 'telemetry' | 'sources' | 'accounts' | 'audit';

export function AdminDashboardPage() {
  const {
    user,
    isAdmin,
    jobSources,
    adminAllJobs,
    jobVerifications,
    auditLogs,
    refreshWorkspaceData,
  } = useAuth();

  const [activeTab, setActiveTab] = useState<AdminSubTab>('telemetry');

  const [monitoring, setMonitoring] = useState<AdminMonitoringSnapshot | null>(null);
  const [monitoringLoading, setMonitoringLoading] = useState(false);
  const [monitoringError, setMonitoringError] = useState<string | null>(null);

  const [capabilityReport, setCapabilityReport] = useState<GeminiCapabilityReport | null>(null);
  const [diagLoading, setDiagLoading] = useState(false);
  const [diagError, setDiagError] = useState<string | null>(null);

  const [applicantSummaries, setApplicantSummaries] = useState<AdminApplicantSummary[]>([]);
  const [adminApplications, setAdminApplications] = useState<AdminApplicationMonitorRecord[]>([]);
  const [governanceLoading, setGovernanceLoading] = useState(false);
  const [governanceError, setGovernanceError] = useState<string | null>(null);

  const loadMonitoring = useCallback(async () => {
    setMonitoringLoading(true);
    setMonitoringError(null);
    try {
      const snap = await fetchAdminMonitoringSummaryOnServer();
      setMonitoring(snap);
    } catch (error) {
      setMonitoringError(
        error instanceof Error ? error.message : 'Unable to fetch server monitoring telemetry.'
      );
    } finally {
      setMonitoringLoading(false);
    }
  }, []);

  const loadGovernanceLists = useCallback(async () => {
    setGovernanceLoading(true);
    setGovernanceError(null);
    try {
      const [accounts, apps] = await Promise.all([
        fetchAllApplicantSummariesForAdmin(),
        fetchAllApplicationSubmissionsForAdmin(),
      ]);
      setApplicantSummaries(accounts);
      setAdminApplications(apps);
    } catch (error) {
      setGovernanceError(
        error instanceof Error
          ? error.message
          : 'Unable to load applicant account and submission governance records.'
      );
    } finally {
      setGovernanceLoading(false);
    }
  }, []);

  const handleRefreshAll = useCallback(async () => {
    await Promise.all([refreshWorkspaceData('all'), loadMonitoring(), loadGovernanceLists()]);
  }, [refreshWorkspaceData, loadMonitoring, loadGovernanceLists]);

  const handleRefreshSources = useCallback(async () => {
    await refreshWorkspaceData('jobs');
  }, [refreshWorkspaceData]);

  const handleRefreshAccounts = useCallback(async () => {
    await Promise.all([loadGovernanceLists(), refreshWorkspaceData('jobs')]);
  }, [loadGovernanceLists, refreshWorkspaceData]);

  useEffect(() => {
    if (!user || !isAdmin) return;
    void loadMonitoring();
    void loadGovernanceLists();
    void fetchLatestGeminiDiagnosticsOnServer()
      .then((rep) => {
        if (rep) setCapabilityReport(rep);
      })
      .catch(() => undefined);
  }, [user, isAdmin, loadMonitoring, loadGovernanceLists]);

  const handleRunDiagnostics = async () => {
    setDiagError(null);
    setDiagLoading(true);
    try {
      const report = await runGeminiDiagnosticsOnServer();
      setCapabilityReport(report);
      await loadMonitoring();
    } catch (error) {
      setDiagError(
        error instanceof Error ? error.message : 'Unable to execute Gemini capability diagnostics.'
      );
    } finally {
      setDiagLoading(false);
    }
  };

  if (!user || !isAdmin) {
    return (
      <EmptyStatePanel
        icon={ShieldCheck}
        title="Administrator Access Required"
        description="This governance workspace is restricted to server-verified JOBBRIDGE AI administrators."
      />
    );
  }

  const activeSourcesCount = jobSources.filter((s) => s.status === 'active').length;
  const verifiedJobsCount = adminAllJobs.filter((j) => j.verificationStatus === 'verified').length;
  const underReviewJobsCount = adminAllJobs.filter(
    (j) => j.verificationStatus === 'under_review'
  ).length;
  const duplicateGroupCount = detectDuplicateVacancies(adminAllJobs).length;
  const suspendedAccountsCount = applicantSummaries.filter(
    (a) => a.accountStatus === 'suspended'
  ).length;

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-lg p-5">
          <div className="text-xs font-medium text-slate-500">Registered Accounts</div>
          <div className="mt-2 text-lg font-semibold text-slate-900 tabular-nums">
            {applicantSummaries.length}
          </div>
          <div className="mt-1 text-xs text-slate-500 tabular-nums">
            {suspendedAccountsCount} suspended · {adminApplications.length} tracked applications
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-5">
          <div className="text-xs font-medium text-slate-500">Active / Total Sources</div>
          <div className="mt-2 text-lg font-semibold text-slate-900 tabular-nums">
            {activeSourcesCount} / {jobSources.length}
          </div>
          <div className="mt-1 text-xs text-slate-500 tabular-nums">
            {jobSources.length - activeSourcesCount} paused or revoked
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-5">
          <div className="text-xs font-medium text-slate-500">Verified / Queued Jobs</div>
          <div className="mt-2 text-lg font-semibold text-slate-900 tabular-nums">
            {verifiedJobsCount} / {underReviewJobsCount} under review
          </div>
          <div className="mt-1 text-xs text-slate-500 tabular-nums">
            {duplicateGroupCount} duplicate cluster(s) detected
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-5">
          <div className="text-xs font-medium text-slate-500">Gemini Requests &amp; Errors</div>
          <div className="mt-2 text-lg font-semibold text-slate-900 tabular-nums">
            {monitoring ? monitoring.totals.totalGeminiRequests : 0} calls
          </div>
          <div className="mt-1 text-xs text-slate-500 tabular-nums">
            {monitoring ? monitoring.totals.failedGeminiRequests : 0} AI errors ·{' '}
            {monitoring ? monitoring.totals.totalFailedExtractions : 0} extraction failures
          </div>
        </div>
      </div>

      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div
          role="tablist"
          aria-label="Administration governance sections"
          onKeyDown={(e) => {
            const tabs: AdminSubTab[] = ['telemetry', 'sources', 'accounts', 'audit'];
            const idx = tabs.indexOf(activeTab);
            if (e.key === 'ArrowRight') {
              e.preventDefault();
              setActiveTab(tabs[(idx + 1) % tabs.length]);
            } else if (e.key === 'ArrowLeft') {
              e.preventDefault();
              setActiveTab(tabs[(idx - 1 + tabs.length) % tabs.length]);
            }
          }}
          className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg"
        >
          {(
            [
              { id: 'telemetry', label: 'Monitoring & Telemetry' },
              { id: 'sources', label: 'Sources & Verification' },
              { id: 'accounts', label: 'Accounts & Submissions' },
              { id: 'audit', label: `Audit Logs (${auditLogs.length})` },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              id={`admin-tab-${tab.id}`}
              type="button"
              role="tab"
              aria-selected={activeTab === tab.id}
              aria-controls={`admin-panel-${tab.id}`}
              onClick={() => setActiveTab(tab.id)}
              className={`px-3.5 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                activeTab === tab.id
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <button
          type="button"
          disabled={monitoringLoading || governanceLoading}
          onClick={() => void handleRefreshAll()}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-800 bg-white border border-slate-300 hover:bg-slate-50 disabled:bg-slate-100 rounded-md whitespace-nowrap shrink-0 cursor-pointer"
        >
          <RefreshCw
            className={`w-3.5 h-3.5 ${monitoringLoading || governanceLoading ? 'animate-spin' : ''}`}
            aria-hidden="true"
          />
          <span>Refresh Governance Data</span>
        </button>
      </div>

      <div
        id={`admin-panel-${activeTab}`}
        role="tabpanel"
        aria-labelledby={`admin-tab-${activeTab}`}
      >
        {activeTab === 'telemetry' && (
          <AdminTelemetryPanel
            monitoring={monitoring}
            monitoringLoading={monitoringLoading}
            monitoringError={monitoringError}
            onRefreshMonitoring={loadMonitoring}
            capabilityReport={capabilityReport}
            diagLoading={diagLoading}
            diagError={diagError}
            onRunDiagnostics={handleRunDiagnostics}
          />
        )}

        {activeTab === 'sources' && (
          <AdminSourcesAndVerificationPanel
            adminUid={user.uid}
            jobSources={jobSources}
            adminAllJobs={adminAllJobs}
            jobVerifications={jobVerifications}
            onRefreshWorkspace={handleRefreshSources}
          />
        )}

        {activeTab === 'accounts' && (
          <AdminAccountsAndSubmissionsPanel
            currentAdminUid={user.uid}
            applicantSummaries={applicantSummaries}
            adminApplications={adminApplications}
            loading={governanceLoading}
            loadError={governanceError}
            onRefresh={handleRefreshAccounts}
          />
        )}

        {activeTab === 'audit' && <AdminAuditLogsPanel auditLogs={auditLogs} />}
      </div>
    </div>
  );
}
