import type {
  AdminApplicantSummary,
  AdminApplicationMonitorRecord,
  ApplicationStatus,
  ApplicationSubmissionChannel,
  DubaiSector,
  DuplicateVacancyGroup,
  ExperienceLevel,
  JobVerificationRecord,
  JobVerificationReport,
  UserAccount,
  VerifiedJob,
} from '../shared/types.ts';

function normalizeTextToken(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function normalizeUrlForDuplicateCheck(rawUrl: string): string {
  try {
    const u = new URL(rawUrl.trim());
    const cleanedParams = new URLSearchParams();
    for (const [k, v] of u.searchParams.entries()) {
      if (!/^utm_|^fbclid$|^gclid$/i.test(k)) {
        cleanedParams.append(k, v);
      }
    }
    const qs = cleanedParams.toString();
    const cleanPath = u.pathname.replace(/\/+$/, '') || '/';
    return `${u.hostname.toLowerCase()}${cleanPath}${qs ? `?${qs}` : ''}`;
  } catch {
    return rawUrl.trim().toLowerCase();
  }
}

function scoreCanonicalJobCandidate(job: VerifiedJob): number {
  let score = 0;
  if (job.verificationStatus === 'verified') score += 1000;
  else if (job.verificationStatus === 'under_review') score += 200;

  if (job.discoveryAdapter === 'official_employer_career_page') score += 40;
  if (job.discoveryAdapter === 'admin_imported_url') score += 30;
  if (job.salaryAedRange) score += 15;
  score += Math.min(20, job.mandatoryRequirements.length * 3);

  const ts = Date.parse(job.lastCheckedAt || job.updatedAt || job.createdAt);
  if (!Number.isNaN(ts)) {
    score += Math.floor(ts / 10_000_000_000);
  }
  return score;
}

export function detectDuplicateVacancies(jobs: VerifiedJob[]): DuplicateVacancyGroup[] {
  const activeCandidates = jobs.filter((job) => job.verificationStatus !== 'archived');
  if (activeCandidates.length < 2) {
    return [];
  }

  const parent = new Map<string, string>();
  const basisByRoot = new Map<string, DuplicateVacancyGroup['matchBasis']>();
  for (const job of activeCandidates) {
    parent.set(job.id, job.id);
  }

  const find = (id: string): string => {
    let cur = id;
    while (parent.get(cur) !== cur) {
      cur = parent.get(cur)!;
    }
    return cur;
  };

  const union = (a: string, b: string, basis: DuplicateVacancyGroup['matchBasis']) => {
    const ra = find(a);
    const rb = find(b);
    if (ra !== rb) {
      parent.set(rb, ra);
      if (!basisByRoot.has(ra)) {
        basisByRoot.set(ra, basis);
      }
    }
  };

  const bySourceUrl = new Map<string, string>();
  const byApplyUrl = new Map<string, string>();
  const byTitleEmployer = new Map<string, string>();

  for (const job of activeCandidates) {
    const srcKey = normalizeUrlForDuplicateCheck(job.sourceUrl);
    if (srcKey) {
      const existingId = bySourceUrl.get(srcKey);
      if (existingId) {
        union(existingId, job.id, 'same_source_url');
      } else {
        bySourceUrl.set(srcKey, job.id);
      }
    }

    const appKey = normalizeUrlForDuplicateCheck(job.officialApplicationUrl);
    if (appKey) {
      const existingId = byApplyUrl.get(appKey);
      if (existingId) {
        union(existingId, job.id, 'same_application_url');
      } else {
        byApplyUrl.set(appKey, job.id);
      }
    }

    const titleEmpKey = `${normalizeTextToken(job.employerName)}::${normalizeTextToken(job.title)}`;
    if (titleEmpKey.length > 4) {
      const existingId = byTitleEmployer.get(titleEmpKey);
      if (existingId) {
        union(existingId, job.id, 'same_title_and_employer');
      } else {
        byTitleEmployer.set(titleEmpKey, job.id);
      }
    }
  }

  const clusters = new Map<string, VerifiedJob[]>();
  for (const job of activeCandidates) {
    const root = find(job.id);
    const arr = clusters.get(root) ?? [];
    arr.push(job);
    clusters.set(root, arr);
  }

  const groups: DuplicateVacancyGroup[] = [];
  for (const [root, clusterJobs] of clusters.entries()) {
    if (clusterJobs.length < 2) continue;
    const sorted = [...clusterJobs].sort(
      (a, b) => scoreCanonicalJobCandidate(b) - scoreCanonicalJobCandidate(a)
    );
    groups.push({
      groupKey: root,
      matchBasis: basisByRoot.get(root) ?? 'same_title_and_employer',
      canonicalJob: sorted[0],
      duplicateJobs: sorted.slice(1),
    });
  }

  return groups;
}

function normalizeStatus(raw: unknown): ApplicationStatus {
  if (
    raw === 'prepared' ||
    raw === 'awaiting_approval' ||
    raw === 'approved' ||
    raw === 'submitted' ||
    raw === 'submission_failed' ||
    raw === 'interview_invited' ||
    raw === 'rejected' ||
    raw === 'withdrawn'
  ) {
    return raw;
  }
  return 'prepared';
}

export function sanitizeApplicationForAdminMonitor(
  id: string,
  d: Record<string, unknown>,
  createdAtIso: string,
  updatedAtIso: string,
  applicantApprovedAtIso?: string
): AdminApplicationMonitorRecord {
  // Privacy safeguard: explicitly project metadata only. Private CV excerpts,
  // cover letters, and screening answers are intentionally omitted from admin state.
  return {
    id,
    applicantUid: String(d.applicantUid || ''),
    jobId: String(d.jobId || ''),
    jobTitle: String(d.jobTitle || ''),
    employerName: String(d.employerName || ''),
    ...(typeof d.jobSector === 'string' ? { jobSector: d.jobSector as DubaiSector } : {}),
    status: normalizeStatus(d.status),
    applicantApproved: Boolean(d.applicantApproved),
    ...(applicantApprovedAtIso ? { applicantApprovedAt: applicantApprovedAtIso } : {}),
    compatibilityScore: Number(d.compatibilityScore ?? 0),
    ...(typeof d.submissionChannel === 'string'
      ? { submissionChannel: d.submissionChannel as ApplicationSubmissionChannel }
      : {}),
    ...(typeof d.applicationReferenceNumber === 'string'
      ? { applicationReferenceNumber: d.applicationReferenceNumber }
      : {}),
    ...(typeof d.confirmedSubmittedAt === 'string'
      ? { confirmedSubmittedAt: d.confirmedSubmittedAt }
      : {}),
    ...(typeof d.requiredFieldsValidated === 'boolean'
      ? { requiredFieldsValidated: d.requiredFieldsValidated }
      : {}),
    createdAt: createdAtIso,
    updatedAt: updatedAtIso,
  };
}

export function mergeApplicantAccountSummaries(
  users: UserAccount[],
  applicantDocs: Array<{
    uid: string;
    isAdultConfirmed?: boolean;
    targetDubaiSector?: DubaiSector;
    experienceLevel?: ExperienceLevel;
    profileCompletionPercent?: number;
    currentCity?: string;
    currentCountry?: string;
  }>
): AdminApplicantSummary[] {
  const profileMap = new Map(applicantDocs.map((p) => [p.uid, p]));

  return users.map((user) => {
    const prof = profileMap.get(user.uid);
    const cityCountry = [prof?.currentCity, prof?.currentCountry].filter(Boolean).join(', ');
    return {
      uid: user.uid,
      email: user.email,
      displayName: user.displayName,
      role: user.role,
      accountStatus: user.accountStatus === 'suspended' ? 'suspended' : 'active',
      emailVerified: user.emailVerified,
      authProvider: user.authProvider,
      adultEligibilityStatus: prof?.isAdultConfirmed ? 'verified_adult' : 'unverified',
      ...(prof?.targetDubaiSector ? { targetDubaiSector: prof.targetDubaiSector } : {}),
      ...(prof?.experienceLevel ? { experienceLevel: prof.experienceLevel } : {}),
      ...(typeof prof?.profileCompletionPercent === 'number'
        ? { profileCompletionPercent: prof.profileCompletionPercent }
        : {}),
      ...(cityCountry ? { locationSummary: cityCountry } : {}),
      createdAt: user.createdAt,
      updatedAt: user.updatedAt,
    };
  });
}

export function canPublishVerifiedVacancy(
  report: Pick<JobVerificationReport, 'overallVerdict'> | null | undefined
): boolean {
  return Boolean(report && report.overallVerdict === 'confirmed');
}

export function hasConfirmedQueueVerification(
  jobId: string,
  activeQueueVerification: { jobId: string; report: Pick<JobVerificationReport, 'overallVerdict'> } | null,
  jobVerifications: Array<Pick<JobVerificationRecord, 'jobId' | 'overallVerdict'>>
): boolean {
  if (activeQueueVerification && activeQueueVerification.jobId === jobId) {
    return activeQueueVerification.report.overallVerdict === 'confirmed';
  }
  return jobVerifications.some((v) => v.jobId === jobId && v.overallVerdict === 'confirmed');
}
