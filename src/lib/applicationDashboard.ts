import { APPLICATION_STATUS_LABELS, DUBAI_SECTORS } from '../shared/constants.ts';
import type {
  ApplicationStatus,
  DubaiSector,
  JobApplicationRecord,
  JobMatchRecord,
  VerifiedJob,
} from '../shared/types.ts';

export interface ApplicationDashboardMetrics {
  jobsDiscovered: number;
  verifiedJobs: number;
  top10Matches: number;
  applicationsPrepared: number;
  applicationsAwaitingApproval: number;
  successfullySubmittedApplications: number;
  failedSubmissions: number;
  interviewInvitations: number;
  rejections: number;
  totalApplicationsTracked: number;
  approvedPendingSubmission: number;
}

export type ApplicationDatePreset = 'all' | '7d' | '30d' | '90d';

export interface ApplicationDashboardFilters {
  status: 'all' | ApplicationStatus;
  category: 'all' | DubaiSector;
  datePreset: ApplicationDatePreset;
  dateFrom: string;
  dateTo: string;
  searchQuery: string;
}

export const DEFAULT_APPLICATION_FILTERS: ApplicationDashboardFilters = {
  status: 'all',
  category: 'all',
  datePreset: 'all',
  dateFrom: '',
  dateTo: '',
  searchQuery: '',
};

export interface NextActionDescriptor {
  kind: 'authorize' | 'submit_or_confirm' | 'record_response' | 'update_notes';
  label: string;
}

export function buildKnownJobsMap(params: {
  verifiedJobs: VerifiedJob[];
  underReviewJobs: VerifiedJob[];
  adminAllJobs: VerifiedJob[];
}): Map<string, VerifiedJob> {
  const byId = new Map<string, VerifiedJob>();
  for (const job of [...params.verifiedJobs, ...params.underReviewJobs, ...params.adminAllJobs]) {
    if (!byId.has(job.id)) {
      byId.set(job.id, job);
    }
  }
  return byId;
}

export function computeApplicationDashboardMetrics(params: {
  verifiedJobs: VerifiedJob[];
  underReviewJobs: VerifiedJob[];
  adminAllJobs: VerifiedJob[];
  jobMatches: JobMatchRecord[];
  applications: JobApplicationRecord[];
}): ApplicationDashboardMetrics {
  const knownJobs = buildKnownJobsMap({
    verifiedJobs: params.verifiedJobs,
    underReviewJobs: params.underReviewJobs,
    adminAllJobs: params.adminAllJobs,
  });

  const eligibleTopMatches = params.jobMatches
    .filter((match) => match.hardEligibilityStatus !== 'rejected')
    .slice(0, 10);

  let applicationsPrepared = 0;
  let applicationsAwaitingApproval = 0;
  let approvedPendingSubmission = 0;
  let successfullySubmittedApplications = 0;
  let failedSubmissions = 0;
  let interviewInvitations = 0;
  let rejections = 0;

  for (const app of params.applications) {
    switch (app.status) {
      case 'prepared':
        applicationsPrepared += 1;
        break;
      case 'awaiting_approval':
        applicationsAwaitingApproval += 1;
        break;
      case 'approved':
        approvedPendingSubmission += 1;
        break;
      case 'submitted':
        successfullySubmittedApplications += 1;
        break;
      case 'submission_failed':
        failedSubmissions += 1;
        break;
      case 'interview_invited':
        interviewInvitations += 1;
        break;
      case 'rejected':
        rejections += 1;
        break;
      case 'withdrawn':
        break;
    }
  }

  return {
    jobsDiscovered: knownJobs.size,
    verifiedJobs: params.verifiedJobs.length,
    top10Matches: eligibleTopMatches.length,
    applicationsPrepared,
    applicationsAwaitingApproval,
    successfullySubmittedApplications,
    failedSubmissions,
    interviewInvitations,
    rejections,
    totalApplicationsTracked: params.applications.length,
    approvedPendingSubmission,
  };
}

export function resolveApplicationCategory(
  app: JobApplicationRecord,
  jobsById: Map<string, VerifiedJob>
): DubaiSector | null {
  if (app.jobSector) return app.jobSector;
  return jobsById.get(app.jobId)?.sector ?? null;
}

export function getSectorLabel(sector: DubaiSector | null): string {
  if (!sector) return 'Uncategorized';
  return DUBAI_SECTORS.find((s) => s.value === sector)?.label ?? sector;
}

export function resolveApplicationDateIso(app: JobApplicationRecord): string {
  return app.confirmedSubmittedAt || app.applicantApprovedAt || app.createdAt;
}

export function formatApplicationDateCell(app: JobApplicationRecord): string {
  const iso = resolveApplicationDateIso(app);
  if (!iso || iso.length < 10) return '—';
  return iso.slice(0, 10);
}

export function resolveSafeHttpsUrl(rawUrl: string | undefined): string | null {
  if (!rawUrl) return null;
  try {
    const parsed = new URL(rawUrl);
    return parsed.protocol === 'https:' ? parsed.toString() : null;
  } catch {
    return null;
  }
}

export function resolveNextActionForApplication(app: JobApplicationRecord): NextActionDescriptor {
  if (app.status === 'prepared' || app.status === 'awaiting_approval') {
    return { kind: 'authorize', label: 'Review & Authorize' };
  }
  if (app.status === 'approved' || app.status === 'submission_failed') {
    return { kind: 'submit_or_confirm', label: 'Submit / Confirm' };
  }
  if (app.status === 'submitted' || app.status === 'interview_invited') {
    return { kind: 'record_response', label: 'Record Response' };
  }
  return { kind: 'update_notes', label: 'Update Notes' };
}

export function filterApplications(params: {
  applications: JobApplicationRecord[];
  jobsById: Map<string, VerifiedJob>;
  filters: ApplicationDashboardFilters;
  referenceNowMs?: number;
}): JobApplicationRecord[] {
  const { applications, jobsById, filters, referenceNowMs = Date.now() } = params;
  const queryText = filters.searchQuery.trim().toLowerCase();

  let presetCutoffMs: number | null = null;
  if (filters.datePreset === '7d') {
    presetCutoffMs = referenceNowMs - 7 * 24 * 60 * 60 * 1000;
  } else if (filters.datePreset === '30d') {
    presetCutoffMs = referenceNowMs - 30 * 24 * 60 * 60 * 1000;
  } else if (filters.datePreset === '90d') {
    presetCutoffMs = referenceNowMs - 90 * 24 * 60 * 60 * 1000;
  }

  return applications
    .filter((app) => {
      if (filters.status !== 'all' && app.status !== filters.status) {
        return false;
      }

      if (filters.category !== 'all') {
        const category = resolveApplicationCategory(app, jobsById);
        if (category !== filters.category) {
          return false;
        }
      }

      const appDateIso = resolveApplicationDateIso(app);
      const appDateDay = appDateIso.slice(0, 10);

      if (presetCutoffMs !== null) {
        const parsedMs = Date.parse(appDateIso);
        if (Number.isNaN(parsedMs) || parsedMs < presetCutoffMs) {
          return false;
        }
      }

      if (filters.dateFrom && appDateDay < filters.dateFrom) {
        return false;
      }

      if (filters.dateTo && appDateDay > filters.dateTo) {
        return false;
      }

      if (queryText.length > 0) {
        const haystack = `${app.employerName} ${app.jobTitle} ${app.applicationReferenceNumber || ''}`.toLowerCase();
        if (!haystack.includes(queryText)) {
          return false;
        }
      }

      return true;
    })
    .sort((a, b) => resolveApplicationDateIso(b).localeCompare(resolveApplicationDateIso(a)));
}

export function getApplicationStatusDisplayLabel(status: ApplicationStatus): string {
  return APPLICATION_STATUS_LABELS[status] ?? status;
}
