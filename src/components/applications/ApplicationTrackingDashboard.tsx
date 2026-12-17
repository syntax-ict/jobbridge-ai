import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowUpRight,
  Briefcase,
  CheckCircle2,
  ExternalLink,
  FilterX,
  Loader2,
  MessageSquarePlus,
  NotebookPen,
  Search,
  ShieldCheck,
} from 'lucide-react';
import {
  buildKnownJobsMap,
  computeApplicationDashboardMetrics,
  DEFAULT_APPLICATION_FILTERS,
  filterApplications,
  formatApplicationDateCell,
  getApplicationStatusDisplayLabel,
  getSectorLabel,
  resolveApplicationCategory,
  resolveNextActionForApplication,
  resolveSafeHttpsUrl,
  type ApplicationDashboardFilters,
  type ApplicationDatePreset,
} from '../../lib/applicationDashboard.ts';
import {
  APPLICATION_STATUS_LABELS,
  DUBAI_SECTORS,
  EMPLOYER_RESPONSE_TYPE_LABELS,
  SUBMISSION_CHANNEL_LABELS,
} from '../../shared/constants.ts';
import type {
  ApplicationStatus,
  DubaiSector,
  EmployerResponseType,
  JobApplicationRecord,
  JobMatchRecord,
  NavModuleId,
  VerifiedJob,
} from '../../shared/types.ts';
import {
  recordApplicationSubmissionOutcome,
  saveApplicationReferenceAndResponse,
  updateApplicationNotes,
} from '../../services/applicantService.ts';
import { EmptyStatePanel, LoadingSkeletonPanel, SectionCard } from '../common/StatePanels.tsx';

interface ApplicationTrackingDashboardProps {
  uid: string;
  loadingData: boolean;
  verifiedJobs: VerifiedJob[];
  underReviewJobs: VerifiedJob[];
  adminAllJobs: VerifiedJob[];
  jobMatches: JobMatchRecord[];
  applications: JobApplicationRecord[];
  onNavigate: (module: NavModuleId) => void;
  onRefreshWorkspace: () => Promise<void>;
  onOpenAuthorizationTab: (jobId: string) => void;
}

const ALL_STATUSES: ApplicationStatus[] = [
  'prepared',
  'awaiting_approval',
  'approved',
  'submitted',
  'submission_failed',
  'interview_invited',
  'rejected',
  'withdrawn',
];

function getStatusTextClass(status: ApplicationStatus): string {
  switch (status) {
    case 'submitted':
    case 'interview_invited':
      return 'text-emerald-800 font-semibold';
    case 'approved':
      return 'text-slate-900 font-semibold';
    case 'submission_failed':
    case 'rejected':
      return 'text-red-700 font-medium';
    case 'withdrawn':
      return 'text-slate-500';
    default:
      return 'text-amber-800 font-medium';
  }
}

export function ApplicationTrackingDashboard({
  uid,
  loadingData,
  verifiedJobs,
  underReviewJobs,
  adminAllJobs,
  jobMatches,
  applications,
  onNavigate,
  onRefreshWorkspace,
  onOpenAuthorizationTab,
}: ApplicationTrackingDashboardProps) {
  const [filters, setFilters] = useState<ApplicationDashboardFilters>(DEFAULT_APPLICATION_FILTERS);
  const [selectedAppId, setSelectedAppId] = useState<string | null>(null);

  const [notesDraft, setNotesDraft] = useState('');
  const [refNumberInput, setRefNumberInput] = useState('');
  const [responseType, setResponseType] = useState<EmployerResponseType>('acknowledgement');
  const [nextStatus, setNextStatus] = useState<
    'submitted' | 'interview_invited' | 'rejected' | 'withdrawn'
  >('submitted');
  const [responseNote, setResponseNote] = useState('');
  const [confirmPortalRef, setConfirmPortalRef] = useState('');

  const [savingNotes, setSavingNotes] = useState(false);
  const [savingResponse, setSavingResponse] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const notesInputRef = useRef<HTMLTextAreaElement | null>(null);
  const responseNoteRef = useRef<HTMLTextAreaElement | null>(null);

  const jobsById = useMemo(
    () =>
      buildKnownJobsMap({
        verifiedJobs,
        underReviewJobs,
        adminAllJobs,
      }),
    [verifiedJobs, underReviewJobs, adminAllJobs]
  );

  const metrics = useMemo(
    () =>
      computeApplicationDashboardMetrics({
        verifiedJobs,
        underReviewJobs,
        adminAllJobs,
        jobMatches,
        applications,
      }),
    [verifiedJobs, underReviewJobs, adminAllJobs, jobMatches, applications]
  );

  const filteredApplications = useMemo(
    () =>
      filterApplications({
        applications,
        jobsById,
        filters,
      }),
    [applications, jobsById, filters]
  );

  const selectedApplication: JobApplicationRecord | null = useMemo(() => {
    if (filteredApplications.length === 0) return null;
    if (selectedAppId) {
      const match = filteredApplications.find((app) => app.id === selectedAppId);
      if (match) return match;
    }
    return filteredApplications[0];
  }, [filteredApplications, selectedAppId]);

  useEffect(() => {
    if (!selectedApplication) {
      setNotesDraft('');
      setRefNumberInput('');
      setResponseNote('');
      setConfirmPortalRef('');
      return;
    }
    setNotesDraft(selectedApplication.applicantNotes ?? '');
    setRefNumberInput(selectedApplication.applicationReferenceNumber ?? '');
    setConfirmPortalRef('');
    setResponseNote('');
    if (selectedApplication.status === 'interview_invited') {
      setNextStatus('interview_invited');
    } else if (selectedApplication.status === 'rejected') {
      setNextStatus('rejected');
    } else if (selectedApplication.status === 'withdrawn') {
      setNextStatus('withdrawn');
    } else {
      setNextStatus('submitted');
    }
  }, [selectedApplication]);

  const hasActiveFilters =
    filters.status !== 'all' ||
    filters.category !== 'all' ||
    filters.datePreset !== 'all' ||
    filters.dateFrom !== '' ||
    filters.dateTo !== '' ||
    filters.searchQuery.trim() !== '';

  const selectRow = (app: JobApplicationRecord) => {
    setSelectedAppId(app.id);
    setErrorMsg(null);
    setSuccessMsg(null);
  };

  const handleNextActionClick = (app: JobApplicationRecord) => {
    selectRow(app);
    const descriptor = resolveNextActionForApplication(app);
    if (descriptor.kind === 'authorize' || descriptor.kind === 'submit_or_confirm') {
      onOpenAuthorizationTab(app.jobId);
      return;
    }
    if (descriptor.kind === 'record_response') {
      window.setTimeout(() => responseNoteRef.current?.focus(), 60);
      return;
    }
    window.setTimeout(() => notesInputRef.current?.focus(), 60);
  };

  const handleSaveNotes = async (app: JobApplicationRecord) => {
    setErrorMsg(null);
    setSuccessMsg(null);
    setSavingNotes(true);
    try {
      await updateApplicationNotes({
        uid,
        applicationId: app.id,
        jobTitle: app.jobTitle,
        employerName: app.employerName,
        applicantNotes: notesDraft,
      });
      await onRefreshWorkspace();
      setSuccessMsg(`Saved notes for "${app.jobTitle}" at ${app.employerName}.`);
    } catch (error) {
      setErrorMsg(error instanceof Error ? error.message : 'Unable to save applicant notes.');
    } finally {
      setSavingNotes(false);
    }
  };


  const handleConfirmSubmissionInline = async (app: JobApplicationRecord) => {
    if (!app.applicantApproved) {
      setErrorMsg('Application must be authorized before confirming submission.');
      return;
    }
    setErrorMsg(null);
    setSuccessMsg(null);
    setSavingResponse(true);
    try {
      const refTrimmed = confirmPortalRef.trim();
      await recordApplicationSubmissionOutcome({
        uid,
        applicationId: app.id,
        jobTitle: app.jobTitle,
        employerName: app.employerName,
        status: 'submitted',
        submissionChannel: 'official_portal_manual',
        confirmedSubmittedAt: new Date().toISOString(),
        ...(refTrimmed.length >= 2 ? { applicationReferenceNumber: refTrimmed } : {}),
        submissionOutcomeNote: refTrimmed
          ? `Confirmed submitted on official employer portal (Ref: ${refTrimmed}).`
          : 'Confirmed submitted on official employer portal.',
      });
      setConfirmPortalRef('');
      await onRefreshWorkspace();
      setSuccessMsg(`Confirmed submission recorded for "${app.jobTitle}".`);
    } catch (error) {
      setErrorMsg(
        error instanceof Error ? error.message : 'Unable to confirm official submission.'
      );
    } finally {
      setSavingResponse(false);
    }
  };

  const handleSaveEmployerResponse = async (app: JobApplicationRecord) => {
    setErrorMsg(null);
    setSuccessMsg(null);
    setSavingResponse(true);
    try {
      await saveApplicationReferenceAndResponse({
        uid,
        applicationId: app.id,
        jobTitle: app.jobTitle,
        employerName: app.employerName,
        nextStatus,
        applicationReferenceNumber: refNumberInput.trim() || undefined,
        responseType,
        responseNote: responseNote.trim() || undefined,
        applicantNotes: notesDraft,
        existingNotes: app.employerResponseNotes ?? [],
      });
      setResponseNote('');
      await onRefreshWorkspace();
      setSuccessMsg(
        `Saved employer response (${getApplicationStatusDisplayLabel(nextStatus)}) for "${app.jobTitle}".`
      );
    } catch (error) {
      setErrorMsg(
        error instanceof Error ? error.message : 'Unable to record employer response.'
      );
    } finally {
      setSavingResponse(false);
    }
  };

  if (loadingData) {
    return <LoadingSkeletonPanel rows={6} />;
  }

  const metricTiles = [
    {
      label: 'Jobs discovered',
      value: metrics.jobsDiscovered,
      detail: 'Real vacancy records stored',
      action: () => onNavigate('discovery'),
    },
    {
      label: 'Verified jobs',
      value: metrics.verifiedJobs,
      detail: 'Confirmed active Dubai vacancies',
      action: () => onNavigate('discovery'),
    },
    {
      label: 'Top 10 matches',
      value: metrics.top10Matches,
      detail: 'Non-rejected ranked matches',
      action: () => onNavigate('recommendations'),
    },
    {
      label: 'Applications prepared',
      value: metrics.applicationsPrepared,
      detail: `${metrics.totalApplicationsTracked} total tracked records`,
      action: () => setFilters({ ...DEFAULT_APPLICATION_FILTERS, status: 'prepared' }),
    },
    {
      label: 'Applications awaiting approval',
      value: metrics.applicationsAwaitingApproval,
      detail:
        metrics.approvedPendingSubmission > 0
          ? `${metrics.approvedPendingSubmission} approved awaiting submit`
          : 'Requires applicant authorization',
      action: () => setFilters({ ...DEFAULT_APPLICATION_FILTERS, status: 'awaiting_approval' }),
    },
    {
      label: 'Successfully submitted applications',
      value: metrics.successfullySubmittedApplications,
      detail: 'Confirmed via official channel',
      action: () => setFilters({ ...DEFAULT_APPLICATION_FILTERS, status: 'submitted' }),
    },
    {
      label: 'Failed submissions',
      value: metrics.failedSubmissions,
      detail: 'Requires retry or portal review',
      action: () => setFilters({ ...DEFAULT_APPLICATION_FILTERS, status: 'submission_failed' }),
    },
    {
      label: 'Interview invitations',
      value: metrics.interviewInvitations,
      detail: 'Confirmed employer invitations',
      action: () => setFilters({ ...DEFAULT_APPLICATION_FILTERS, status: 'interview_invited' }),
    },
    {
      label: 'Rejections',
      value: metrics.rejections,
      detail: 'Closed / not selected outcomes',
      action: () => setFilters({ ...DEFAULT_APPLICATION_FILTERS, status: 'rejected' }),
    },
  ];

  const selectedOfficialHref = selectedApplication
    ? resolveSafeHttpsUrl(
        selectedApplication.officialApplicationUrl ||
          jobsById.get(selectedApplication.jobId)?.officialApplicationUrl
      )
    : null;

  const selectedCategory = selectedApplication
    ? getSectorLabel(resolveApplicationCategory(selectedApplication, jobsById))
    : null;

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {metricTiles.map((tile) => (
          <button
            key={tile.label}
            type="button"
            onClick={tile.action}
            className="text-left bg-white border border-slate-200 hover:border-slate-300 rounded-lg p-5 transition-colors cursor-pointer"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-slate-600">{tile.label}</span>
              <ArrowUpRight className="w-3.5 h-3.5 text-slate-400 shrink-0" aria-hidden="true" />
            </div>
            <div className="mt-2 text-2xl font-semibold text-slate-900 tabular-nums">
              {tile.value}
            </div>
            <div className="mt-1 text-xs text-slate-500">{tile.detail}</div>
          </button>
        ))}
      </div>

      {applications.length === 0 ? (
        <EmptyStatePanel
          icon={Briefcase}
          title="No Saved Application Records Yet"
          description="Your live metrics reflect exact Cloud Firestore counts (zero synthetic entries). Prepare an application package or approve a tailored CV to populate the application tracking table."
          actionLabel="Explore Top 10 Career Matches"
          onAction={() => onNavigate('recommendations')}
        />
      ) : (
        <SectionCard
          title="Application Tracking Table"
          subtitle="Live Cloud Firestore application records. Click any row to edit personal notes or record confirmed employer responses."
          action={
            hasActiveFilters ? (
              <button
                type="button"
                onClick={() => setFilters(DEFAULT_APPLICATION_FILTERS)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-md cursor-pointer"
              >
                <FilterX className="w-3.5 h-3.5" aria-hidden="true" />
                Reset Filters
              </button>
            ) : (
              <span className="text-xs text-slate-500 tabular-nums">
                Showing {filteredApplications.length} of {applications.length}
              </span>
            )
          }
        >
          <div className="space-y-5">
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-3 bg-slate-50 border border-slate-200 rounded-md p-3.5">
              <div>
                <label
                  htmlFor="dash-filter-search"
                  className="block text-[11px] font-medium uppercase tracking-wide text-slate-600 mb-1"
                >
                  Employer / Role / Ref
                </label>
                <div className="relative">
                  <Search
                    className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
                    aria-hidden="true"
                  />
                  <input
                    id="dash-filter-search"
                    type="text"
                    value={filters.searchQuery}
                    onChange={(e) =>
                      setFilters((prev) => ({ ...prev, searchQuery: e.target.value }))
                    }
                    placeholder="Filter employer or position"
                    className="w-full pl-8 pr-2.5 py-1.5 text-xs border border-slate-300 rounded bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-600"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="dash-filter-status"
                  className="block text-[11px] font-medium uppercase tracking-wide text-slate-600 mb-1"
                >
                  Application Status
                </label>
                <select
                  id="dash-filter-status"
                  value={filters.status}
                  onChange={(e) =>
                    setFilters((prev) => ({
                      ...prev,
                      status: e.target.value as 'all' | ApplicationStatus,
                    }))
                  }
                  className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-600"
                >
                  <option value="all">All Statuses ({applications.length})</option>
                  {ALL_STATUSES.map((status) => (
                    <option key={status} value={status}>
                      {APPLICATION_STATUS_LABELS[status]}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor="dash-filter-category"
                  className="block text-[11px] font-medium uppercase tracking-wide text-slate-600 mb-1"
                >
                  Job Category
                </label>
                <select
                  id="dash-filter-category"
                  value={filters.category}
                  onChange={(e) =>
                    setFilters((prev) => ({
                      ...prev,
                      category: e.target.value as 'all' | DubaiSector,
                    }))
                  }
                  className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-600"
                >
                  <option value="all">All Job Categories</option>
                  {DUBAI_SECTORS.map((sec) => (
                    <option key={sec.value} value={sec.value}>
                      {sec.label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor="dash-filter-date-preset"
                  className="block text-[11px] font-medium uppercase tracking-wide text-slate-600 mb-1"
                >
                  Date Window
                </label>
                <select
                  id="dash-filter-date-preset"
                  value={filters.datePreset}
                  onChange={(e) =>
                    setFilters((prev) => ({
                      ...prev,
                      datePreset: e.target.value as ApplicationDatePreset,
                    }))
                  }
                  className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-600"
                >
                  <option value="all">All Dates</option>
                  <option value="7d">Last 7 Days</option>
                  <option value="30d">Last 30 Days</option>
                  <option value="90d">Last 90 Days</option>
                </select>
              </div>

              <div className="grid grid-cols-2 gap-2 md:col-span-2 lg:col-span-2 xl:col-span-2">
                <div>
                  <label
                    htmlFor="dash-filter-from"
                    className="block text-[11px] font-medium uppercase tracking-wide text-slate-600 mb-1"
                  >
                    From Date
                  </label>
                  <input
                    id="dash-filter-from"
                    type="date"
                    value={filters.dateFrom}
                    onChange={(e) =>
                      setFilters((prev) => ({ ...prev, dateFrom: e.target.value }))
                    }
                    className="w-full px-2 py-1.5 text-xs border border-slate-300 rounded bg-white text-slate-900 tabular-nums focus:outline-none focus:ring-2 focus:ring-emerald-600"
                  />
                </div>
                <div>
                  <label
                    htmlFor="dash-filter-to"
                    className="block text-[11px] font-medium uppercase tracking-wide text-slate-600 mb-1"
                  >
                    To Date
                  </label>
                  <input
                    id="dash-filter-to"
                    type="date"
                    value={filters.dateTo}
                    onChange={(e) =>
                      setFilters((prev) => ({ ...prev, dateTo: e.target.value }))
                    }
                    className="w-full px-2 py-1.5 text-xs border border-slate-300 rounded bg-white text-slate-900 tabular-nums focus:outline-none focus:ring-2 focus:ring-emerald-600"
                  />
                </div>
              </div>
            </div>

            {errorMsg && (
              <div
                role="alert"
                className="bg-red-50 border border-red-200 rounded-md p-3 text-xs text-red-900 flex items-start gap-2"
              >
                <AlertCircle className="w-4 h-4 text-red-700 shrink-0 mt-0.5" aria-hidden="true" />
                <span>{errorMsg}</span>
              </div>
            )}

            {successMsg && (
              <div
                role="status"
                aria-live="polite"
                className="bg-emerald-50 border border-emerald-200 rounded-md p-3 text-xs text-emerald-900 flex items-start gap-2"
              >
                <CheckCircle2
                  className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5"
                  aria-hidden="true"
                />
                <span>{successMsg}</span>
              </div>
            )}

            <div className="md:hidden space-y-3">
              {filteredApplications.length === 0 ? (
                <div className="border border-slate-200 rounded-md py-8 px-4 text-center text-xs text-slate-500">
                  No application records match the current status, category, or date filters.
                </div>
              ) : (
                filteredApplications.map((app) => {
                  const isSelected = selectedApplication?.id === app.id;
                  const sector = resolveApplicationCategory(app, jobsById);
                  const officialUrl = resolveSafeHttpsUrl(
                    app.officialApplicationUrl || jobsById.get(app.jobId)?.officialApplicationUrl
                  );
                  const nextAction = resolveNextActionForApplication(app);

                  return (
                    <div
                      key={`mob-${app.id}`}
                      className={`border rounded-md p-3.5 space-y-2.5 text-xs ${
                        isSelected
                          ? 'border-emerald-600 bg-emerald-50/60'
                          : 'border-slate-200 bg-white'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => selectRow(app)}
                          className="text-left min-w-0 cursor-pointer"
                        >
                          <div className="font-semibold text-slate-900">{app.jobTitle}</div>
                          <div className="text-slate-600">
                            {app.employerName} · {getSectorLabel(sector)}
                          </div>
                        </button>
                        <span className="font-mono tabular-nums text-slate-800 shrink-0">
                          {app.compatibilityScore}%
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                        <span className={getStatusTextClass(app.status)}>
                          {getApplicationStatusDisplayLabel(app.status)}
                        </span>
                        <span className="font-mono tabular-nums text-slate-600">
                          {formatApplicationDateCell(app)}
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center justify-between gap-2 pt-1.5 border-t border-slate-100">
                        {officialUrl ? (
                          <a
                            href={officialUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-emerald-700 hover:underline font-medium"
                          >
                            Official Portal
                            <ExternalLink className="w-3 h-3 shrink-0" aria-hidden="true" />
                          </a>
                        ) : (
                          <span className="text-slate-600">Portal URL not published</span>
                        )}
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => selectRow(app)}
                            className="px-2.5 py-1 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded cursor-pointer"
                          >
                            {isSelected ? 'Selected' : 'Details'}
                          </button>
                          <button
                            type="button"
                            onClick={() => handleNextActionClick(app)}
                            className="px-2.5 py-1 text-xs font-medium text-emerald-800 bg-white border border-slate-300 hover:border-emerald-600 rounded cursor-pointer"
                          >
                            {nextAction.label}
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            <div className="hidden md:block overflow-x-auto border border-slate-200 rounded-md">
              <table className="w-full text-left border-collapse text-xs">
                <thead className="bg-slate-50 border-b border-slate-200 text-[11px] uppercase tracking-wide text-slate-600">
                  <tr>
                    <th className="py-2.5 px-3 font-medium">Employer</th>
                    <th className="py-2.5 px-3 font-medium">Position</th>
                    <th className="py-2.5 px-3 font-medium text-right">Match score</th>
                    <th className="py-2.5 px-3 font-medium">Application date</th>
                    <th className="py-2.5 px-3 font-medium">Status</th>
                    <th className="py-2.5 px-3 font-medium">Official application URL</th>
                    <th className="py-2.5 px-3 font-medium text-right">Next action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredApplications.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="py-8 px-4 text-center text-slate-500">
                        No application records match the current status, category, or date filters.
                      </td>
                    </tr>
                  ) : (
                    filteredApplications.map((app) => {
                      const isSelected = selectedApplication?.id === app.id;
                      const sector = resolveApplicationCategory(app, jobsById);
                      const officialUrl = resolveSafeHttpsUrl(
                        app.officialApplicationUrl || jobsById.get(app.jobId)?.officialApplicationUrl
                      );
                      const nextAction = resolveNextActionForApplication(app);

                      return (
                        <tr
                          key={app.id}
                          onClick={() => selectRow(app)}
                          className={`cursor-pointer transition-colors ${
                            isSelected ? 'bg-emerald-50/70' : 'hover:bg-slate-50'
                          }`}
                        >
                          <td className="py-3 px-3 align-top">
                            <div className="font-medium text-slate-900">{app.employerName}</div>
                            <div className="text-[11px] text-slate-500 mt-0.5">
                              {getSectorLabel(sector)}
                            </div>
                          </td>
                          <td className="py-3 px-3 align-top">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                selectRow(app);
                              }}
                              aria-pressed={isSelected}
                              className="text-left font-medium text-slate-900 hover:text-emerald-800 focus:outline-none focus:underline cursor-pointer"
                            >
                              {app.jobTitle}
                            </button>
                            {(app.applicationReferenceNumber || app.status === 'submitted') && (
                              <div className="text-[11px] font-mono text-slate-500 mt-0.5">
                                Ref: {app.applicationReferenceNumber || 'Not issued'}
                              </div>
                            )}
                          </td>
                          <td className="py-3 px-3 align-top text-right font-mono tabular-nums text-slate-800">
                            {app.compatibilityScore}%
                          </td>
                          <td className="py-3 px-3 align-top font-mono tabular-nums text-slate-700 whitespace-nowrap">
                            {formatApplicationDateCell(app)}
                          </td>
                          <td className={`py-3 px-3 align-top whitespace-nowrap ${getStatusTextClass(app.status)}`}>
                            {getApplicationStatusDisplayLabel(app.status)}
                          </td>
                          <td
                            className="py-3 px-3 align-top"
                            onClick={(e) => e.stopPropagation()}
                          >
                            {officialUrl ? (
                              <a
                                href={officialUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 text-emerald-700 hover:underline font-medium"
                              >
                                Official Portal
                                <ExternalLink className="w-3 h-3 shrink-0" aria-hidden="true" />
                              </a>
                            ) : (
                              <span className="text-slate-600">Not published</span>
                            )}
                          </td>
                          <td
                            className="py-3 px-3 align-top text-right whitespace-nowrap"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <button
                              type="button"
                              onClick={() => handleNextActionClick(app)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-emerald-800 bg-white border border-slate-300 hover:border-emerald-600 rounded cursor-pointer"
                            >
                              {nextAction.label}
                            </button>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>

            {selectedApplication && (
              <div className="border border-slate-200 rounded-lg p-5 bg-slate-50/50 space-y-5">
                <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-200 pb-4">
                  <div className="space-y-1">
                    <h3 className="text-sm font-semibold text-slate-900">
                      {selectedApplication.jobTitle} — {selectedApplication.employerName}
                    </h3>
                    <div className="text-xs text-slate-600 flex flex-wrap items-center gap-x-2 gap-y-1">
                      <span>{selectedCategory}</span>
                      <span>·</span>
                      <span className={getStatusTextClass(selectedApplication.status)}>
                        {getApplicationStatusDisplayLabel(selectedApplication.status)}
                      </span>
                      <span>·</span>
                      <span className="tabular-nums">
                        Date: {formatApplicationDateCell(selectedApplication)}
                      </span>
                      {selectedApplication.submissionChannel && (
                        <>
                          <span>·</span>
                          <span>
                            {SUBMISSION_CHANNEL_LABELS[selectedApplication.submissionChannel] ??
                              selectedApplication.submissionChannel}
                          </span>
                        </>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {selectedOfficialHref && (
                      <a
                        href={selectedOfficialHref}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-emerald-800 bg-white border border-slate-300 hover:border-emerald-600 rounded-md"
                      >
                        Official Application URL
                        <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                      </a>
                    )}
                    <button
                      type="button"
                      onClick={() => onOpenAuthorizationTab(selectedApplication.jobId)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-md cursor-pointer"
                    >
                      Open Documents &amp; Authorization
                    </button>
                  </div>
                </div>

                {(selectedApplication.status === 'prepared' ||
                  selectedApplication.status === 'awaiting_approval') && (
                  <div className="bg-white border border-slate-200 rounded-md p-4 flex flex-wrap items-center justify-between gap-3">
                    <div className="text-xs text-slate-700">
                      Review tailored documents and explicitly authorize this application before any
                      submission occurs.
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => onOpenAuthorizationTab(selectedApplication.jobId)}
                        className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-white bg-emerald-700 hover:bg-emerald-800 rounded-md cursor-pointer"
                      >
                        <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
                        Review &amp; Authorize Application
                      </button>
                    </div>
                  </div>
                )}

                {selectedApplication.applicantApproved &&
                  (selectedApplication.status === 'approved' ||
                    selectedApplication.status === 'submission_failed') && (
                    <div className="bg-white border border-slate-200 rounded-md p-4 flex flex-wrap items-end gap-3">
                      <div className="flex-1 min-w-[220px]">
                        <label
                          htmlFor="dash-confirm-portal-ref"
                          className="block text-xs font-medium text-slate-700 mb-1"
                        >
                          Confirm Official Portal Submission &amp; Reference # (Only if actually
                          submitted)
                        </label>
                        <input
                          id="dash-confirm-portal-ref"
                          type="text"
                          value={confirmPortalRef}
                          onChange={(e) => setConfirmPortalRef(e.target.value)}
                          placeholder="Employer confirmation reference number (if issued)"
                          className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded bg-white text-slate-900"
                        />
                      </div>
                      <button
                        type="button"
                        onClick={() => handleConfirmSubmissionInline(selectedApplication)}
                        disabled={savingResponse}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-emerald-700 hover:bg-emerald-800 rounded-md disabled:opacity-60 cursor-pointer"
                      >
                        {savingResponse ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                        ) : (
                          <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                        )}
                        Confirm Submission
                      </button>
                    </div>
                  )}

                <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                  {/* Personal Applicant Notes Form */}
                  <div className="bg-white border border-slate-200 rounded-md p-4 space-y-3">
                    <div className="flex items-center gap-2 text-xs font-semibold text-slate-900">
                      <NotebookPen className="w-4 h-4 text-emerald-700" aria-hidden="true" />
                      <span>Applicant Notes &amp; Follow-Up Checklist</span>
                    </div>
                    <div>
                      <label
                        htmlFor="dash-applicant-notes"
                        className="block text-xs text-slate-600 mb-1"
                      >
                        Record interview prep, HR contact names, document reminders, or follow-up
                        dates
                      </label>
                      <textarea
                        ref={notesInputRef}
                        id="dash-applicant-notes"
                        rows={4}
                        maxLength={1950}
                        value={notesDraft}
                        onChange={(e) => setNotesDraft(e.target.value)}
                        placeholder="e.g., Called HR coordinator; attestation copy ready if shortlisted for second round."
                        className="w-full px-3 py-2 text-xs border border-slate-300 rounded bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-600"
                      />
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] text-slate-600 tabular-nums">
                        {notesDraft.length}/1950
                      </span>
                      <button
                        type="button"
                        onClick={() => handleSaveNotes(selectedApplication)}
                        disabled={savingNotes}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-900 bg-white border border-slate-300 hover:border-emerald-700 rounded-md disabled:opacity-60 cursor-pointer"
                      >
                        {savingNotes && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                        Save Notes
                      </button>
                    </div>
                  </div>

                  {/* Manual Employer Response & Status Recorder */}
                  <div className="bg-white border border-slate-200 rounded-md p-4 space-y-3">
                    <div className="flex items-center gap-2 text-xs font-semibold text-slate-900">
                      <MessageSquarePlus className="w-4 h-4 text-emerald-700" aria-hidden="true" />
                      <span>Record Employer Response &amp; Outcome</span>
                    </div>

                    {selectedApplication.status === 'submitted' ||
                    selectedApplication.status === 'interview_invited' ? (
                      <>
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                          <div>
                            <label
                              htmlFor="dash-ref-input"
                              className="block text-[11px] text-slate-600 mb-1"
                            >
                              Reference Number
                            </label>
                            <input
                              id="dash-ref-input"
                              type="text"
                              value={refNumberInput}
                              onChange={(e) => setRefNumberInput(e.target.value)}
                              placeholder="Official ref #"
                              className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded bg-white text-slate-900"
                            />
                          </div>
                          <div>
                            <label
                              htmlFor="dash-response-type"
                              className="block text-[11px] text-slate-600 mb-1"
                            >
                              Response Type
                            </label>
                            <select
                              id="dash-response-type"
                              value={responseType}
                              onChange={(e) =>
                                setResponseType(e.target.value as EmployerResponseType)
                              }
                              className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded bg-white text-slate-900"
                            >
                              {Object.entries(EMPLOYER_RESPONSE_TYPE_LABELS).map(([val, lbl]) => (
                                <option key={val} value={val}>
                                  {lbl}
                                </option>
                              ))}
                            </select>
                          </div>
                          <div>
                            <label
                              htmlFor="dash-next-status"
                              className="block text-[11px] text-slate-600 mb-1"
                            >
                              Updated Status
                            </label>
                            <select
                              id="dash-next-status"
                              value={nextStatus}
                              onChange={(e) =>
                                setNextStatus(
                                  e.target.value as
                                    | 'submitted'
                                    | 'interview_invited'
                                    | 'rejected'
                                    | 'withdrawn'
                                )
                              }
                              className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded bg-white text-slate-900"
                            >
                              <option value="submitted">Submitted (Confirmed)</option>
                              <option value="interview_invited">Interview Invited</option>
                              <option value="rejected">Not Selected (Rejected)</option>
                              <option value="withdrawn">Withdrawn</option>
                            </select>
                          </div>
                        </div>

                        <div>
                          <label
                            htmlFor="dash-response-note"
                            className="block text-xs text-slate-600 mb-1"
                          >
                            Employer Message / Interview Details
                          </label>
                          <textarea
                            ref={responseNoteRef}
                            id="dash-response-note"
                            rows={2}
                            value={responseNote}
                            onChange={(e) => setResponseNote(e.target.value)}
                            placeholder="e.g., Recruiter invited for video interview on 12 Dec at 11:00 AM GST."
                            className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded bg-white text-slate-900"
                          />
                        </div>

                        <div className="flex justify-end">
                          <button
                            type="button"
                            onClick={() => handleSaveEmployerResponse(selectedApplication)}
                            disabled={savingResponse}
                            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-emerald-700 hover:bg-emerald-800 rounded-md disabled:opacity-60 cursor-pointer"
                          >
                            {savingResponse && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                            Save Employer Response
                          </button>
                        </div>
                      </>
                    ) : (
                      <p className="text-xs text-slate-600 leading-relaxed">
                        {selectedApplication.status === 'rejected' ||
                        selectedApplication.status === 'withdrawn'
                          ? 'This application is in a closed status. You can still update your personal notes on the left.'
                          : 'Employer responses can be logged once official submission is confirmed for this application.'}
                      </p>
                    )}

                    {selectedApplication.employerResponseNotes &&
                      selectedApplication.employerResponseNotes.length > 0 && (
                        <div className="pt-3 border-t border-slate-100 space-y-1.5">
                          <div className="text-xs font-semibold text-slate-800">
                            Recorded Employer Responses
                          </div>
                          <ul className="space-y-1 text-xs text-slate-700 list-disc pl-4">
                            {selectedApplication.employerResponseNotes.map((entry, idx) => (
                              <li key={idx}>{entry}</li>
                            ))}
                          </ul>
                        </div>
                      )}
                  </div>
                </div>
              </div>
            )}
          </div>
        </SectionCard>
      )}
    </div>
  );
}
