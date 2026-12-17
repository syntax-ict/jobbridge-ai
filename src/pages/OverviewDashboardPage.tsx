import { FileCheck2, ShieldCheck } from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { computeApplicationDashboardMetrics } from '../lib/applicationDashboard.ts';
import type { NavModuleId } from '../shared/types.ts';
import { LoadingSkeletonPanel, SectionCard } from '../components/common/StatePanels.tsx';
import { ApplicantJourneyPanel } from '../components/journey/ApplicantJourneyPanel.tsx';

interface OverviewDashboardPageProps {
  onNavigate: (module: NavModuleId) => void;
}

export function OverviewDashboardPage({ onNavigate }: OverviewDashboardPageProps) {
  const {
    user,
    isEmailVerified,
    loadingData,
    profile,
    educations,
    experiences,
    skills,
    cvDocuments,
    verifiedJobs,
    underReviewJobs,
    adminAllJobs,
    jobVerifications,
    jobMatches,
    applications,
    auditLogs,
  } = useAuth();

  if (loadingData) {
    return <LoadingSkeletonPanel rows={5} />;
  }

  const metrics = computeApplicationDashboardMetrics({
    verifiedJobs,
    underReviewJobs,
    adminAllJobs,
    jobMatches,
    applications,
  });

  return (
    <div className="space-y-6">
      {/* 4-Column Real Database KPI Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-lg p-5">
          <div className="text-xs font-medium text-slate-500">Jobs Discovered</div>
          <div className="mt-2 text-lg font-semibold text-slate-900 tabular-nums">
            {metrics.jobsDiscovered}
          </div>
          <div className="mt-1 text-xs text-slate-500 tabular-nums">
            {metrics.verifiedJobs} verified · {profile ? `${profile.profileCompletionPercent}% profile` : 'Pending profile'}
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-5">
          <div className="text-xs font-medium text-slate-500">Verified Jobs</div>
          <div className="mt-2 text-lg font-semibold text-slate-900 tabular-nums">
            {metrics.verifiedJobs}
          </div>
          <div className="mt-1 text-xs text-slate-500">Real confirmed Dubai listings</div>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-5">
          <div className="text-xs font-medium text-slate-500">Top 10 Matches</div>
          <div className="mt-2 text-lg font-semibold text-slate-900 tabular-nums">
            {metrics.top10Matches}
          </div>
          <div className="mt-1 text-xs text-slate-500">Non-rejected ranked vacancies</div>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-5">
          <div className="text-xs font-medium text-slate-500">Tracked Applications</div>
          <div className="mt-2 text-lg font-semibold text-slate-900 tabular-nums">
            {metrics.totalApplicationsTracked}
          </div>
          <div className="mt-1 flex items-center justify-between gap-2 text-xs text-slate-500 tabular-nums">
            <span>
              {metrics.successfullySubmittedApplications} submitted · {metrics.interviewInvitations} interviews
            </span>
            <button
              type="button"
              onClick={() => onNavigate('applications')}
              className="text-emerald-800 hover:underline font-medium shrink-0 cursor-pointer"
            >
              Open
            </button>
          </div>
        </div>
      </div>

      {/* 9-Stage JOBBRIDGE AI – Applicant Journey */}
      <ApplicantJourneyPanel
        snapshot={{
          isAuthenticated: Boolean(user),
          isEmailVerified,
          profile,
          educations,
          experiences,
          skills,
          cvDocuments,
          verifiedJobs,
          underReviewJobs,
          jobVerifications,
          jobMatches,
          applications,
        }}
        onNavigate={onNavigate}
      />

      {/* Immutable Security & Activity Audit Trail */}
      <SectionCard
        title="Recent Account Audit Trail"
        subtitle="Immutable compliance log recorded in Cloud Firestore."
      >
        {auditLogs.length === 0 ? (
          <p className="text-sm text-slate-600">
            No audit events recorded yet. Activity logs appear automatically when you register or
            update credentials.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-xs text-slate-500">
                  <th className="py-2 pr-4 font-medium">Action</th>
                  <th className="py-2 pr-4 font-medium">Collection</th>
                  <th className="py-2 pr-4 font-medium">Summary</th>
                  <th className="py-2 font-medium text-right">Timestamp</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {auditLogs.slice(0, 6).map((log) => (
                  <tr key={log.id} className="hover:bg-slate-50">
                    <td className="py-2.5 pr-4 font-mono text-xs text-slate-800">{log.action}</td>
                    <td className="py-2.5 pr-4 font-mono text-xs text-slate-600">
                      {log.targetCollection}
                    </td>
                    <td className="py-2.5 pr-4 text-slate-700">{log.summary}</td>
                    <td className="py-2.5 text-right text-xs text-slate-500 tabular-nums">
                      {new Date(log.createdAt).toLocaleString()}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </SectionCard>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="bg-white border border-slate-200 rounded-lg p-5 flex items-start gap-3.5">
          <ShieldCheck className="w-5 h-5 text-emerald-700 shrink-0 mt-0.5" aria-hidden="true" />
          <div className="space-y-1">
            <h3 className="text-sm font-semibold text-slate-900">Minimal Sensitive Data Policy</h3>
            <p className="text-xs text-slate-600 leading-relaxed">
              JOBBRIDGE AI never collects passport numbers, identity document scans, or bank
              information. Only readiness status and verified career history are stored.
            </p>
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-5 flex items-start gap-3.5">
          <FileCheck2 className="w-5 h-5 text-emerald-700 shrink-0 mt-0.5" aria-hidden="true" />
          <div className="space-y-1">
            <h3 className="text-sm font-semibold text-slate-900">
              Applicant-Authorized Submissions
            </h3>
            <p className="text-xs text-slate-600 leading-relaxed">
              No vacancy application can ever be submitted automatically. Every submission requires
              your explicit review and approval timestamp.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
