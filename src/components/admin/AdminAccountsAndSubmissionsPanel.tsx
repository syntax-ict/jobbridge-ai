import { useMemo, useState } from 'react';
import { Lock } from 'lucide-react';
import { validateAdminAccountGovernanceOnServer } from '../../services/apiClient.ts';
import { updateAdminUserAccountStatus } from '../../services/applicantService.ts';
import { APPLICATION_STATUS_LABELS, DUBAI_SECTORS } from '../../shared/constants.ts';
import type {
  AdminApplicantSummary,
  AdminApplicationMonitorRecord,
  ApplicationStatus,
  UserAccountStatus,
} from '../../shared/types.ts';
import { SectionCard } from '../common/StatePanels.tsx';

interface AdminAccountsAndSubmissionsPanelProps {
  currentAdminUid: string;
  applicantSummaries: AdminApplicantSummary[];
  adminApplications: AdminApplicationMonitorRecord[];
  loading: boolean;
  loadError: string | null;
  onRefresh: () => Promise<void>;
}

const SECTOR_LABEL_MAP = new Map<string, string>(
  DUBAI_SECTORS.map((s) => [s.value, s.label])
);

export function AdminAccountsAndSubmissionsPanel({
  currentAdminUid,
  applicantSummaries,
  adminApplications,
  loading,
  loadError,
  onRefresh,
}: AdminAccountsAndSubmissionsPanelProps) {
  const [accountSearch, setAccountSearch] = useState('');
  const [accountStatusFilter, setAccountStatusFilter] = useState<'all' | UserAccountStatus>('all');
  const [adultFilter, setAdultFilter] = useState<'all' | 'verified_adult' | 'unverified'>('all');
  const [updatingAccountUid, setUpdatingAccountUid] = useState<string | null>(null);
  const [accountActionMessage, setAccountActionMessage] = useState<string | null>(null);
  const [accountActionError, setAccountActionError] = useState<string | null>(null);

  const [appStatusFilter, setAppStatusFilter] = useState<'all' | ApplicationStatus>('all');
  const [appSearch, setAppSearch] = useState('');

  const filteredAccounts = useMemo(() => {
    const q = accountSearch.trim().toLowerCase();
    return applicantSummaries.filter((acct) => {
      if (accountStatusFilter !== 'all' && acct.accountStatus !== accountStatusFilter) {
        return false;
      }
      if (adultFilter !== 'all' && acct.adultEligibilityStatus !== adultFilter) {
        return false;
      }
      if (!q) return true;
      return (
        acct.displayName.toLowerCase().includes(q) ||
        acct.email.toLowerCase().includes(q) ||
        acct.role.toLowerCase().includes(q) ||
        (acct.targetDubaiSector ?? '').toLowerCase().includes(q)
      );
    });
  }, [applicantSummaries, accountSearch, accountStatusFilter, adultFilter]);

  const filteredApplications = useMemo(() => {
    const q = appSearch.trim().toLowerCase();
    return adminApplications.filter((app) => {
      if (appStatusFilter !== 'all' && app.status !== appStatusFilter) {
        return false;
      }
      if (!q) return true;
      return (
        app.employerName.toLowerCase().includes(q) ||
        app.jobTitle.toLowerCase().includes(q) ||
        app.applicantUid.toLowerCase().includes(q) ||
        (app.applicationReferenceNumber ?? '').toLowerCase().includes(q)
      );
    });
  }, [adminApplications, appStatusFilter, appSearch]);

  const handleToggleAccountStatus = async (
    targetUid: string,
    nextStatus: UserAccountStatus
  ) => {
    setAccountActionError(null);
    setAccountActionMessage(null);
    setUpdatingAccountUid(targetUid);
    try {
      await validateAdminAccountGovernanceOnServer({
        targetUid,
        accountStatus: nextStatus,
      });
      await updateAdminUserAccountStatus(currentAdminUid, targetUid, nextStatus);
      setAccountActionMessage(`Updated account ${targetUid} status to ${nextStatus}.`);
      await onRefresh();
    } catch (error) {
      setAccountActionError(
        error instanceof Error ? error.message : 'Unable to update user account status.'
      );
    } finally {
      setUpdatingAccountUid(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="bg-slate-50 border border-slate-200 rounded-lg px-5 py-3.5 flex items-start gap-3 text-xs text-slate-700">
        <Lock className="w-4 h-4 text-slate-600 shrink-0 mt-0.5" aria-hidden="true" />
        <div>
          <span className="font-semibold text-slate-900">Privacy Isolation Active:</span>{' '}
          Private applicant CV documents, extracted CV excerpts, cover letters, and screening
          answers are strictly restricted to account owners in Firestore security rules and stripped
          from administrator projections.
        </div>
      </div>

      {loadError && (
        <div
          role="alert"
          className="bg-red-50 border border-red-200 rounded-md p-3 text-xs text-red-900"
        >
          {loadError}
        </div>
      )}

      <SectionCard
        title="Applicant Account Management"
        subtitle="Inspect registered accounts, 18+ adult eligibility verification status, Dubai sector targets, and account suspension controls."
      >
        {accountActionError && (
          <div
            role="alert"
            className="mb-4 bg-red-50 border border-red-200 rounded-md p-3 text-xs text-red-900"
          >
            {accountActionError}
          </div>
        )}
        {accountActionMessage && (
          <div
            role="status"
            aria-live="polite"
            className="mb-4 bg-emerald-50 border border-emerald-200 rounded-md p-3 text-xs text-emerald-900"
          >
            {accountActionMessage}
          </div>
        )}

        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3 mb-4">
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
              {(['all', 'active', 'suspended'] as const).map((status) => (
                <button
                  key={status}
                  type="button"
                  onClick={() => setAccountStatusFilter(status)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    accountStatusFilter === status
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {status === 'all'
                    ? 'All Accounts'
                    : status === 'active'
                      ? 'Active'
                      : 'Suspended'}
                </button>
              ))}
            </div>
            <select
              value={adultFilter}
              onChange={(e) =>
                setAdultFilter(e.target.value as 'all' | 'verified_adult' | 'unverified')
              }
              aria-label="Filter by 18+ adult eligibility"
              className="px-3 py-1.5 text-xs border border-slate-300 rounded-md bg-white"
            >
              <option value="all">All Eligibility States</option>
              <option value="verified_adult">18+ Verified Adult</option>
              <option value="unverified">Pending 18+ Registration</option>
            </select>
          </div>
          <input
            type="search"
            aria-label="Search registered applicant accounts"
            value={accountSearch}
            onChange={(e) => setAccountSearch(e.target.value)}
            placeholder="Search by name, email, or Dubai sector..."
            className="px-3 py-1.5 text-xs border border-slate-300 rounded-md w-full lg:w-72"
          />
        </div>

        {loading && applicantSummaries.length === 0 ? (
          <p className="text-xs text-slate-600">Loading applicant account records...</p>
        ) : filteredAccounts.length === 0 ? (
          <p className="text-xs text-slate-600">
            No registered accounts match your current filters.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500">
                  <th className="py-2 pr-4 font-medium">Account</th>
                  <th className="py-2 pr-4 font-medium">Role</th>
                  <th className="py-2 pr-4 font-medium">18+ Eligibility</th>
                  <th className="py-2 pr-4 font-medium">Target Sector &amp; Profile</th>
                  <th className="py-2 pr-4 font-medium">Status</th>
                  <th className="py-2 font-medium text-right">Governance</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredAccounts.map((acct) => {
                  const isSelf = acct.uid === currentAdminUid;
                  return (
                    <tr key={acct.uid} className="hover:bg-slate-50 align-top">
                      <td className="py-2.5 pr-4">
                        <div className="font-medium text-slate-900">{acct.displayName}</div>
                        <div className="text-slate-600">{acct.email}</div>
                        <div className="font-mono text-[11px] text-slate-600">
                          {acct.uid.slice(0, 14)}
                        </div>
                      </td>
                      <td className="py-2.5 pr-4 font-mono text-slate-700">{acct.role}</td>
                      <td className="py-2.5 pr-4 whitespace-nowrap">
                        <span
                          className={
                            acct.adultEligibilityStatus === 'verified_adult'
                              ? 'text-emerald-800 font-medium'
                              : 'text-slate-600'
                          }
                        >
                          {acct.adultEligibilityStatus === 'verified_adult'
                            ? '18+ Confirmed'
                            : 'Unverified'}
                        </span>
                      </td>
                      <td className="py-2.5 pr-4">
                        <div className="text-slate-800">
                          {acct.targetDubaiSector
                            ? SECTOR_LABEL_MAP.get(acct.targetDubaiSector) ||
                              acct.targetDubaiSector
                            : 'Not set'}
                        </div>
                        <div className="text-[11px] text-slate-500 tabular-nums">
                          {typeof acct.profileCompletionPercent === 'number'
                            ? `${acct.profileCompletionPercent}% profile complete`
                            : 'No profile yet'}
                          {acct.locationSummary ? ` · ${acct.locationSummary}` : ''}
                        </div>
                      </td>
                      <td className="py-2.5 pr-4 font-semibold capitalize whitespace-nowrap">
                        <span
                          className={
                            acct.accountStatus === 'suspended'
                              ? 'text-red-700'
                              : 'text-emerald-800'
                          }
                        >
                          {acct.accountStatus}
                        </span>
                      </td>
                      <td className="py-2.5 text-right whitespace-nowrap">
                        {isSelf ? (
                          <span className="text-slate-600">Current Admin</span>
                        ) : acct.accountStatus === 'suspended' ? (
                          <button
                            type="button"
                            disabled={updatingAccountUid === acct.uid}
                            onClick={() => void handleToggleAccountStatus(acct.uid, 'active')}
                            className="text-emerald-800 font-medium hover:underline disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
                          >
                            {updatingAccountUid === acct.uid ? 'Updating...' : 'Reactivate'}
                          </button>
                        ) : (
                          <button
                            type="button"
                            disabled={updatingAccountUid === acct.uid}
                            onClick={() => void handleToggleAccountStatus(acct.uid, 'suspended')}
                            className="text-red-700 font-medium hover:underline disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
                          >
                            {updatingAccountUid === acct.uid ? 'Updating...' : 'Suspend'}
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </SectionCard>

      <SectionCard
        title="Application Submission Monitoring (Privacy-Redacted)"
        subtitle="Tracks workflow status, individual applicant authorization flags, submission channels, and employer reference numbers without exposing private CV or cover letter text."
      >
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mb-4">
          <select
            value={appStatusFilter}
            onChange={(e) => setAppStatusFilter(e.target.value as 'all' | ApplicationStatus)}
            aria-label="Filter submissions by workflow status"
            className="px-3 py-1.5 text-xs border border-slate-300 rounded-md bg-white w-full sm:w-64"
          >
            <option value="all">All Submission Statuses ({adminApplications.length})</option>
            {Object.entries(APPLICATION_STATUS_LABELS).map(([val, label]) => (
              <option key={val} value={val}>
                {label}
              </option>
            ))}
          </select>
          <input
            type="search"
            aria-label="Filter application submission records"
            value={appSearch}
            onChange={(e) => setAppSearch(e.target.value)}
            placeholder="Filter by employer, job title, UID, or reference..."
            className="px-3 py-1.5 text-xs border border-slate-300 rounded-md w-full sm:w-72"
          />
        </div>

        {loading && adminApplications.length === 0 ? (
          <p className="text-xs text-slate-600">Loading redacted submission monitor...</p>
        ) : filteredApplications.length === 0 ? (
          <p className="text-xs text-slate-600">
            No application submission records match your current filter.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500">
                  <th className="py-2 pr-4 font-medium">Vacancy &amp; Employer</th>
                  <th className="py-2 pr-4 font-medium">Applicant ID</th>
                  <th className="py-2 pr-4 font-medium">Status</th>
                  <th className="py-2 pr-4 font-medium">Authorized</th>
                  <th className="py-2 pr-4 font-medium">Channel &amp; Ref</th>
                  <th className="py-2 pr-4 font-medium text-right">Match</th>
                  <th className="py-2 font-medium text-right">Updated</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredApplications.map((app) => (
                  <tr key={app.id} className="hover:bg-slate-50 align-top">
                    <td className="py-2.5 pr-4">
                      <div className="font-medium text-slate-900">{app.jobTitle}</div>
                      <div className="text-slate-600">{app.employerName}</div>
                    </td>
                    <td className="py-2.5 pr-4 font-mono text-slate-600">
                      {app.applicantUid.slice(0, 12)}
                    </td>
                    <td className="py-2.5 pr-4 font-semibold whitespace-nowrap">
                      <span
                        className={
                          app.status === 'submitted' || app.status === 'interview_invited'
                            ? 'text-emerald-800'
                            : app.status === 'submission_failed' || app.status === 'rejected'
                              ? 'text-red-700'
                              : 'text-slate-800'
                        }
                      >
                        {APPLICATION_STATUS_LABELS[app.status] || app.status}
                      </span>
                    </td>
                    <td className="py-2.5 pr-4 whitespace-nowrap text-slate-700">
                      {app.applicantApproved ? 'Confirmed' : 'Pending'}
                    </td>
                    <td className="py-2.5 pr-4">
                      <div className="font-mono text-slate-700">
                        {app.submissionChannel || 'unsubmitted'}
                      </div>
                      {app.applicationReferenceNumber && (
                        <div className="font-mono text-[11px] text-slate-500">
                          Ref: {app.applicationReferenceNumber}
                        </div>
                      )}
                    </td>
                    <td className="py-2.5 pr-4 text-right tabular-nums font-medium text-slate-900">
                      {app.compatibilityScore}%
                    </td>
                    <td className="py-2.5 text-right tabular-nums text-slate-500 whitespace-nowrap">
                      {new Date(app.updatedAt).toLocaleString()}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </SectionCard>
    </div>
  );
}
