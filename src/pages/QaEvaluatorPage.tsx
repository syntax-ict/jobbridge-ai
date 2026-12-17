import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ClipboardCheck,
  Loader2,
  Lock,
  Play,
  ShieldAlert,
  XCircle,
} from 'lucide-react';
import { EmptyStatePanel, SectionCard } from '../components/common/StatePanels.tsx';
import { useAuth } from '../context/AuthContext.tsx';
import { runQaEvaluationOnServer } from '../services/apiClient.ts';
import type { QaEvaluationRequestInput } from '../shared/schemas.ts';
import type {
  NavModuleId,
  QaCheckOutcome,
  QaEvaluationReport,
  VerifiedJob,
} from '../shared/types.ts';

interface QaEvaluatorPageProps {
  onNavigate: (module: NavModuleId) => void;
}

function outcomeStyles(status: QaCheckOutcome): {
  label: string;
  textClass: string;
  bgClass: string;
  borderClass: string;
} {
  if (status === 'pass') {
    return {
      label: 'PASS',
      textClass: 'text-emerald-800',
      bgClass: 'bg-emerald-50',
      borderClass: 'border-emerald-200',
    };
  }
  if (status === 'fail') {
    return {
      label: 'FAIL',
      textClass: 'text-rose-800',
      bgClass: 'bg-rose-50',
      borderClass: 'border-rose-200',
    };
  }
  return {
    label: 'WARNING',
    textClass: 'text-amber-800',
    bgClass: 'bg-amber-50',
    borderClass: 'border-amber-200',
  };
}

export function QaEvaluatorPage({ onNavigate }: QaEvaluatorPageProps) {
  const {
    user,
    isAdmin,
    isEmailVerified,
    profile,
    educations,
    experiences,
    skills,
    cvDocuments,
    jobMatches,
    jobSources,
    verifiedJobs,
    underReviewJobs,
    adminAllJobs,
    jobVerifications,
    applications,
  } = useAuth();

  const candidateJobs = useMemo<VerifiedJob[]>(() => {
    const byId = new Map<string, VerifiedJob>();
    const combined = isAdmin
      ? [...adminAllJobs, ...verifiedJobs, ...underReviewJobs]
      : [...verifiedJobs, ...underReviewJobs];
    for (const job of combined) {
      if (!byId.has(job.id)) {
        byId.set(job.id, job);
      }
    }
    const matchedJobIds = new Set(jobMatches.map((m) => m.jobId));
    const appJobIds = new Set(applications.map((a) => a.jobId));

    return Array.from(byId.values()).sort((a, b) => {
      const aScore = (appJobIds.has(a.id) ? 4 : 0) + (matchedJobIds.has(a.id) ? 2 : 0) + (a.verificationStatus === 'verified' ? 1 : 0);
      const bScore = (appJobIds.has(b.id) ? 4 : 0) + (matchedJobIds.has(b.id) ? 2 : 0) + (b.verificationStatus === 'verified' ? 1 : 0);
      if (aScore !== bScore) return bScore - aScore;
      return b.updatedAt.localeCompare(a.updatedAt);
    });
  }, [adminAllJobs, applications, isAdmin, jobMatches, underReviewJobs, verifiedJobs]);

  const [selectedJobId, setSelectedJobId] = useState<string>('');
  const [evaluating, setEvaluating] = useState(false);
  const [evalError, setEvalError] = useState<string | null>(null);
  const [report, setReport] = useState<QaEvaluationReport | null>(null);

  useEffect(() => {
    if (candidateJobs.length === 0) {
      setSelectedJobId('');
      return;
    }
    if (!selectedJobId || !candidateJobs.some((j) => j.id === selectedJobId)) {
      setSelectedJobId(candidateJobs[0].id);
    }
  }, [candidateJobs, selectedJobId]);

  const selectedJob = useMemo(
    () => candidateJobs.find((j) => j.id === selectedJobId) ?? null,
    [candidateJobs, selectedJobId]
  );

  const correlatedSource = useMemo(() => {
    if (!selectedJob) return undefined;
    return jobSources.find((s) => s.id === selectedJob.sourceId);
  }, [jobSources, selectedJob]);

  const correlatedVerification = useMemo(() => {
    if (!selectedJob) return undefined;
    return [...jobVerifications]
      .filter((v) => v.jobId === selectedJob.id)
      .sort((a, b) => b.lastVerifiedAt.localeCompare(a.lastVerifiedAt))[0];
  }, [jobVerifications, selectedJob]);

  const correlatedMatch = useMemo(() => {
    if (!selectedJob) return undefined;
    return jobMatches.find((m) => m.jobId === selectedJob.id);
  }, [jobMatches, selectedJob]);

  const correlatedApplication = useMemo(() => {
    if (!selectedJob) return undefined;
    return [...applications]
      .filter((a) => a.jobId === selectedJob.id)
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))[0];
  }, [applications, selectedJob]);

  const originalCvExcerpt = useMemo(() => {
    return cvDocuments
      .map((doc) => doc.extractedTextExcerpt?.trim())
      .filter((text): text is string => Boolean(text && text.length > 0))
      .join('\n\n')
      .slice(0, 16000);
  }, [cvDocuments]);

  const canBuildApplicantPayload = Boolean(
    profile &&
      profile.fullName.trim().length >= 2 &&
      profile.email.trim().includes('@') &&
      profile.phoneNumber.trim().length >= 6
  );

  const handleRunEvaluation = async () => {
    if (!selectedJob) return;
    setEvaluating(true);
    setEvalError(null);

    try {
      const payload: QaEvaluationRequestInput = {
        job: {
          id: selectedJob.id,
          title: selectedJob.title,
          employerName: selectedJob.employerName,
          emirate: selectedJob.emirate,
          location: selectedJob.location,
          sector: selectedJob.sector,
          sourceId: selectedJob.sourceId,
          sourceName: selectedJob.sourceName,
          discoveryAdapter: selectedJob.discoveryAdapter,
          verificationStatus: selectedJob.verificationStatus,
          sourceUrl: selectedJob.sourceUrl,
          officialApplicationUrl: selectedJob.officialApplicationUrl,
          description: selectedJob.description,
          mandatoryRequirements: selectedJob.mandatoryRequirements,
          preferredQualifications: selectedJob.preferredQualifications,
          experienceRequirements: selectedJob.experienceRequirements,
          ...(selectedJob.salaryAedRange ? { salaryAedRange: selectedJob.salaryAedRange } : {}),
          ...(selectedJob.postingDate ? { postingDate: selectedJob.postingDate } : {}),
          ...(selectedJob.closingDate ? { closingDate: selectedJob.closingDate } : {}),
          ...(selectedJob.requiredSkills ? { requiredSkills: selectedJob.requiredSkills } : {}),
          sourceEvidence: selectedJob.sourceEvidence,
          ...(selectedJob.healthcareLicensingCheck
            ? { healthcareLicensingCheck: selectedJob.healthcareLicensingCheck }
            : {}),
          lastCheckedAt: selectedJob.lastCheckedAt,
        },
        ...(correlatedSource
          ? {
              jobSource: {
                id: correlatedSource.id,
                name: correlatedSource.name,
                domain: correlatedSource.domain,
                status: correlatedSource.status,
                ...(correlatedSource.adapterType ? { adapterType: correlatedSource.adapterType } : {}),
                ...(correlatedSource.feedOrCareerUrl
                  ? { feedOrCareerUrl: correlatedSource.feedOrCareerUrl }
                  : {}),
              },
            }
          : {}),
        ...(correlatedVerification
          ? {
              verification: {
                id: correlatedVerification.id,
                jobId: correlatedVerification.jobId,
                overallVerdict: correlatedVerification.overallVerdict,
                listingActiveStatus: correlatedVerification.listingActiveStatus,
                overseasApplicationsStatus: correlatedVerification.overseasApplicationsStatus,
                nationalityEligibilityStatus: correlatedVerification.nationalityEligibilityStatus,
                ethiopianEligibilityStatus: correlatedVerification.ethiopianEligibilityStatus,
                visaSponsorshipStatus: correlatedVerification.visaSponsorshipStatus,
                lastVerifiedAt: correlatedVerification.lastVerifiedAt,
                employerStatus: correlatedVerification.employerStatus,
                titleStatus: correlatedVerification.titleStatus,
                locationStatus: correlatedVerification.locationStatus,
                evidenceSourceTier: correlatedVerification.evidenceSourceTier,
                directEmployerEvidence: correlatedVerification.directEmployerEvidence,
                pageFetchOutcome: correlatedVerification.pageFetchOutcome,
                ...(correlatedVerification.postingDate
                  ? { postingDate: correlatedVerification.postingDate }
                  : {}),
                ...(correlatedVerification.closingDate
                  ? { closingDate: correlatedVerification.closingDate }
                  : {}),
              },
            }
          : {}),
        ...(canBuildApplicantPayload && profile
          ? {
              applicantProfile: {
                uid: profile.uid,
                fullName: profile.fullName,
                displayName: profile.displayName || profile.fullName,
                email: profile.email,
                phoneNumber: profile.phoneNumber,
                nationality: profile.nationality || 'Ethiopian',
                currentCountry: profile.currentCountry || 'Ethiopia',
                currentCity: profile.currentCity || 'Addis Ababa',
                targetDubaiSector: profile.targetDubaiSector,
                desiredJobCategories: profile.desiredJobCategories,
                salaryExpectationAed: profile.salaryExpectationAed,
                preferredLocation: profile.preferredLocation,
                relocationReadiness: profile.relocationReadiness,
                availability: profile.availability,
                workAuthorizationStatus: profile.workAuthorizationStatus,
                experienceLevel: profile.experienceLevel,
                passportStatus: profile.passportStatus,
                ...(profile.portfolioUrl ? { portfolioUrl: profile.portfolioUrl } : {}),
                isAdultConfirmed: profile.isAdultConfirmed,
                aiProcessingConsent: profile.aiProcessingConsent,
                dateOfBirth: profile.dateOfBirth,
                ageYearsAtVerification: profile.ageYearsAtVerification,
                adultEligibilityStatus: profile.adultEligibilityStatus,
                profileCompletionPercent: profile.profileCompletionPercent,
                educations: educations.map((ed) => ({
                  id: ed.id,
                  educationCategory: ed.educationCategory,
                  institution: ed.institution,
                  qualification: ed.qualification,
                  fieldOfStudy: ed.fieldOfStudy,
                  country: ed.country,
                  startDate: ed.startDate,
                  ...(ed.graduationDate ? { graduationDate: ed.graduationDate } : {}),
                  completionStatus: ed.completionStatus,
                })),
                experiences: experiences.map((ex) => ({
                  id: ex.id,
                  employer: ex.employer,
                  jobTitle: ex.jobTitle,
                  industry: ex.industry,
                  location: ex.location,
                  startDate: ex.startDate,
                  ...(ex.endDate ? { endDate: ex.endDate } : {}),
                  isCurrent: ex.isCurrent,
                  responsibilitiesSummary: ex.responsibilitiesSummary,
                  ...(ex.achievements ? { achievements: ex.achievements } : {}),
                  ...(ex.toolsAndSystems ? { toolsAndSystems: ex.toolsAndSystems } : {}),
                })),
                skills: skills.map((sk) => ({
                  name: sk.name,
                  category: sk.category,
                  proficiency: sk.proficiency,
                  ...(sk.issuingBody ? { issuingBody: sk.issuingBody } : {}),
                })),
                projects: [],
              },
              cvDocuments: cvDocuments.map((doc) => ({
                id: doc.id,
                fileName: doc.fileName,
                mimeType: doc.mimeType,
                sourceType: doc.sourceType,
                ...(doc.extractedTextExcerpt ? { extractedTextExcerpt: doc.extractedTextExcerpt } : {}),
              })),
            }
          : {}),
        originalCvExcerpt: canBuildApplicantPayload ? originalCvExcerpt : '',
        ...(correlatedMatch
          ? {
              savedMatch: {
                id: correlatedMatch.id,
                jobId: correlatedMatch.jobId,
                totalScore: correlatedMatch.totalScore,
                skillsScore: correlatedMatch.skillsScore,
                experienceScore: correlatedMatch.experienceScore,
                educationCertificationsScore: correlatedMatch.educationCertificationsScore,
                industryDutiesScore: correlatedMatch.industryDutiesScore,
                languageDigitalScore: correlatedMatch.languageDigitalScore,
                salaryPreferencesScore: correlatedMatch.salaryPreferencesScore,
                hardEligibilityStatus: correlatedMatch.hardEligibilityStatus,
                eligibilityLabel: correlatedMatch.eligibilityLabel,
                vocationalDegreeExemptionApplied: correlatedMatch.vocationalDegreeExemptionApplied,
                ...(typeof correlatedMatch.rankPosition === 'number'
                  ? { rankPosition: correlatedMatch.rankPosition }
                  : {}),
                eligibilityUncertainties: correlatedMatch.eligibilityUncertainties,
                sourceUrl: correlatedMatch.sourceUrl,
                officialApplicationUrl: correlatedMatch.officialApplicationUrl,
                matchedAt: correlatedMatch.matchedAt,
              },
            }
          : {}),
        ...(correlatedApplication
          ? {
              application: {
                id: correlatedApplication.id,
                applicantUid: correlatedApplication.applicantUid,
                jobId: correlatedApplication.jobId,
                jobTitle: correlatedApplication.jobTitle,
                employerName: correlatedApplication.employerName,
                ...(correlatedApplication.officialApplicationUrl
                  ? { officialApplicationUrl: correlatedApplication.officialApplicationUrl }
                  : {}),
                status: correlatedApplication.status,
                applicantApproved: correlatedApplication.applicantApproved,
                ...(correlatedApplication.applicantApprovedAt
                  ? { applicantApprovedAt: correlatedApplication.applicantApprovedAt }
                  : {}),
                compatibilityScore: correlatedApplication.compatibilityScore,
                ...(correlatedApplication.cvDocumentId
                  ? { cvDocumentId: correlatedApplication.cvDocumentId }
                  : {}),
                ...(correlatedApplication.cvDocumentTitle
                  ? { cvDocumentTitle: correlatedApplication.cvDocumentTitle }
                  : {}),
                ...(correlatedApplication.cvSummarySnapshot
                  ? { cvSummarySnapshot: correlatedApplication.cvSummarySnapshot }
                  : {}),
                ...(correlatedApplication.coverLetterSummary
                  ? { coverLetterSummary: correlatedApplication.coverLetterSummary }
                  : {}),
                ...(correlatedApplication.sharedAnswersText
                  ? { sharedAnswersText: correlatedApplication.sharedAnswersText }
                  : {}),
                ...(correlatedApplication.sharedApplicantSummary
                  ? { sharedApplicantSummary: correlatedApplication.sharedApplicantSummary }
                  : {}),
                ...(correlatedApplication.attachedDocumentsSummary
                  ? { attachedDocumentsSummary: correlatedApplication.attachedDocumentsSummary }
                  : {}),
                ...(typeof correlatedApplication.requiredFieldsValidated === 'boolean'
                  ? { requiredFieldsValidated: correlatedApplication.requiredFieldsValidated }
                  : {}),
                ...(correlatedApplication.submissionChannel
                  ? { submissionChannel: correlatedApplication.submissionChannel }
                  : {}),
                ...(correlatedApplication.applicationReferenceNumber
                  ? { applicationReferenceNumber: correlatedApplication.applicationReferenceNumber }
                  : {}),
                ...(correlatedApplication.confirmedSubmittedAt
                  ? { confirmedSubmittedAt: correlatedApplication.confirmedSubmittedAt }
                  : {}),
                ...(correlatedApplication.submissionOutcomeNote
                  ? { submissionOutcomeNote: correlatedApplication.submissionOutcomeNote }
                  : {}),
              },
            }
          : {}),
      };

      const qaResult = await runQaEvaluationOnServer(payload);
      setReport(qaResult);
    } catch (error) {
      setEvalError(
        error instanceof Error ? error.message : 'Unable to execute deterministic QA evaluation.'
      );
    } finally {
      setEvaluating(false);
    }
  };

  if (!user || !isEmailVerified) {
    return (
      <EmptyStatePanel
        icon={ClipboardCheck}
        title="Sign In and Verify Email to Run QA Audits"
        description="The JOBBRIDGE Quality Assurance Evaluator inspects your verified vacancy records, match calculations, and application evidence in strict read-only mode."
        actionLabel="Go to Applicant Registration"
        onAction={() => onNavigate('registration')}
      />
    );
  }

  return (
    <div className="space-y-6">
      {/* Strict Read-Only Policy Guardrail Bar */}
      <div className="bg-white border border-slate-200 rounded-lg px-5 py-4 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <Lock className="w-5 h-5 text-emerald-700 shrink-0 mt-0.5" aria-hidden="true" />
          <div>
            <div className="text-sm font-semibold text-slate-900">
              Read-Only Deterministic Governance Mode
            </div>
            <p className="text-xs text-slate-600 mt-0.5">
              Zero database writes. Never creates vacancies, modifies applicant qualifications, or approves failed checks.
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-4 text-xs text-slate-700 font-medium tabular-nums">
          <span>Vacancies Created: 0</span>
          <span className="text-slate-300">|</span>
          <span>Profile Mutations: 0</span>
          <span className="text-slate-300">|</span>
          <span>Self-Approval of Failures: Blocked</span>
        </div>
      </div>

      {/* Audit Scope Selection */}
      <SectionCard
        title="Select Vacancy & Correlated Pipeline Evidence"
        subtitle="Runs deterministic checks across all 9 JOBBRIDGE compliance dimensions using saved Firestore records."
        action={
          <button
            type="button"
            disabled={!selectedJob || evaluating}
            onClick={() => void handleRunEvaluation()}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-emerald-700 hover:bg-emerald-800 disabled:bg-slate-300 disabled:cursor-not-allowed rounded-md transition-colors whitespace-nowrap cursor-pointer"
          >
            {evaluating ? (
              <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
            ) : (
              <Play className="w-4 h-4" aria-hidden="true" />
            )}
            <span>{evaluating ? 'Evaluating 9 Dimensions...' : 'Run Deterministic QA Audit'}</span>
          </button>
        }
      >
        {candidateJobs.length === 0 ? (
          <div className="text-sm text-slate-600 space-y-3">
            <p>
              No verified or under-review Dubai vacancies were found in your workspace yet. Discover or inspect a real vacancy first before running QA checks.
            </p>
            <button
              type="button"
              onClick={() => onNavigate('discovery')}
              className="px-3.5 py-2 text-xs font-medium text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-md transition-colors cursor-pointer"
            >
              Open Job Discovery &amp; Audit
            </button>
          </div>
        ) : (
          <div className="space-y-4">
            <div>
              <label htmlFor="qa-vacancy-select" className="block text-xs font-medium text-slate-700 mb-1.5">
                Target Vacancy for Read-Only Audit
              </label>
              <select
                id="qa-vacancy-select"
                value={selectedJobId}
                onChange={(e) => {
                  setSelectedJobId(e.target.value);
                  setReport(null);
                  setEvalError(null);
                }}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-600"
              >
                {candidateJobs.map((job) => (
                  <option key={job.id} value={job.id}>
                    {job.employerName} — {job.title} [{job.verificationStatus}] ({job.location})
                  </option>
                ))}
              </select>
            </div>

            {selectedJob && (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 pt-1">
                <div className="border border-slate-200 rounded-md p-3 bg-slate-50">
                  <div className="text-xs text-slate-500">Source Registry</div>
                  <div className="text-xs font-semibold text-slate-900 mt-1 truncate">
                    {correlatedSource ? `${correlatedSource.name} (${correlatedSource.status})` : selectedJob.sourceName}
                  </div>
                </div>
                <div className="border border-slate-200 rounded-md p-3 bg-slate-50">
                  <div className="text-xs text-slate-500">12-Point Audit</div>
                  <div className="text-xs font-semibold text-slate-900 mt-1">
                    {correlatedVerification ? `Verdict: ${correlatedVerification.overallVerdict}` : 'Not yet recorded'}
                  </div>
                </div>
                <div className="border border-slate-200 rounded-md p-3 bg-slate-50">
                  <div className="text-xs text-slate-500">Applicant Profile</div>
                  <div className="text-xs font-semibold text-slate-900 mt-1">
                    {canBuildApplicantPayload
                      ? `${profile?.fullName} (${experiences.length} exp, ${educations.length} edu)`
                      : 'Vacancy-only mode (no private profile)'}
                  </div>
                </div>
                <div className="border border-slate-200 rounded-md p-3 bg-slate-50">
                  <div className="text-xs text-slate-500">Saved Match</div>
                  <div className="text-xs font-semibold text-slate-900 mt-1 tabular-nums">
                    {correlatedMatch
                      ? `${correlatedMatch.totalScore}% (${correlatedMatch.hardEligibilityStatus})`
                      : 'Not yet scored'}
                  </div>
                </div>
                <div className="border border-slate-200 rounded-md p-3 bg-slate-50">
                  <div className="text-xs text-slate-500">Application Record</div>
                  <div className="text-xs font-semibold text-slate-900 mt-1">
                    {correlatedApplication
                      ? `${correlatedApplication.status} (approved: ${correlatedApplication.applicantApproved ? 'yes' : 'no'})`
                      : 'No application yet'}
                  </div>
                </div>
              </div>
            )}

            {evalError && (
              <div
                role="alert"
                className="p-3.5 rounded-md border border-rose-200 bg-rose-50 text-xs text-rose-800 flex items-start gap-2.5"
              >
                <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                <span>{evalError}</span>
              </div>
            )}
          </div>
        )}
      </SectionCard>

      {/* QA Evaluation Report */}
      {report && (
        <>
          {/* KPI Summary Strip */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white border border-slate-200 rounded-lg p-5">
              <div className="text-xs font-medium text-slate-500">Overall QA Verdict</div>
              <div
                className={`mt-2 text-xl font-bold tracking-tight ${outcomeStyles(report.overallStatus).textClass}`}
              >
                {outcomeStyles(report.overallStatus).label}
              </div>
              <div className="mt-1 text-xs text-slate-500">
                {report.failedChecks.length > 0
                  ? 'Failed checks cannot be self-approved'
                  : 'Read-only deterministic audit'}
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-lg p-5">
              <div className="text-xs font-medium text-slate-500">Passed Checks</div>
              <div className="mt-2 text-2xl font-bold text-emerald-700 tabular-nums">
                {report.passedChecks.length}
              </div>
              <div className="mt-1 text-xs text-slate-500">Verified deterministic rules</div>
            </div>

            <div className="bg-white border border-slate-200 rounded-lg p-5">
              <div className="text-xs font-medium text-slate-500">Failed Checks</div>
              <div className="mt-2 text-2xl font-bold text-rose-700 tabular-nums">
                {report.failedChecks.length}
              </div>
              <div className="mt-1 text-xs text-slate-500">Mandatory corrections needed</div>
            </div>

            <div className="bg-white border border-slate-200 rounded-lg p-5">
              <div className="text-xs font-medium text-slate-500">Warnings</div>
              <div className="mt-2 text-2xl font-bold text-amber-700 tabular-nums">
                {report.warnings.length}
              </div>
              <div className="mt-1 text-xs text-slate-500">Unverified or pending items</div>
            </div>
          </div>

          {/* 9-Dimension Compliance Matrix */}
          <SectionCard
            title="9-Dimension Quality Assurance Breakdown"
            subtitle={`Evaluated ${report.targetEmployerName} — ${report.targetJobTitle} at ${new Date(report.evaluatedAt).toLocaleString()}`}
          >
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 text-xs font-semibold text-slate-500">
                    <th className="py-2.5 pr-4">#</th>
                    <th className="py-2.5 pr-4">Evaluation Dimension</th>
                    <th className="py-2.5 pr-4 text-right">Passed</th>
                    <th className="py-2.5 pr-4 text-right">Failed</th>
                    <th className="py-2.5 pr-4 text-right">Warnings</th>
                    <th className="py-2.5 text-right">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {report.dimensionSummaries.map((dim) => {
                    const style = outcomeStyles(dim.status);
                    return (
                      <tr key={dim.dimensionId}>
                        <td className="py-3 pr-4 text-slate-500 tabular-nums">{dim.dimensionNumber}</td>
                        <td className="py-3 pr-4 font-medium text-slate-900">{dim.dimensionLabel}</td>
                        <td className="py-3 pr-4 text-right text-emerald-700 font-medium tabular-nums">
                          {dim.passedCount}
                        </td>
                        <td className="py-3 pr-4 text-right text-rose-700 font-medium tabular-nums">
                          {dim.failedCount}
                        </td>
                        <td className="py-3 pr-4 text-right text-amber-700 font-medium tabular-nums">
                          {dim.warningCount}
                        </td>
                        <td className="py-3 text-right">
                          <span
                            className={`inline-block px-2 py-0.5 text-xs font-semibold border rounded ${style.bgClass} ${style.textClass} ${style.borderClass}`}
                          >
                            {style.label}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </SectionCard>

          {/* Failed Checks */}
          <SectionCard
            title={`Failed Checks (${report.failedChecks.length})`}
            subtitle="Deterministic policy failures requiring correction before proceeding. Failed checks remain blocked."
          >
            {report.failedChecks.length === 0 ? (
              <p className="text-sm text-emerald-800">
                No deterministic failures detected across the 9 evaluated dimensions.
              </p>
            ) : (
              <div className="space-y-3">
                {report.failedChecks.map((item) => (
                  <div
                    key={item.id}
                    className="border border-rose-200 bg-rose-50/50 rounded-md p-4 space-y-2"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2 text-sm font-semibold text-rose-900">
                        <XCircle className="w-4 h-4 text-rose-700 shrink-0" aria-hidden="true" />
                        <span>
                          {item.dimensionNumber}. {item.title}
                        </span>
                      </div>
                      <span className="text-xs font-medium text-rose-800">{item.dimensionLabel}</span>
                    </div>
                    <p className="text-sm text-slate-800">{item.detail}</p>
                    {item.recommendedCorrection && (
                      <div className="text-xs text-rose-900 bg-white border border-rose-200 rounded px-3 py-2">
                        <span className="font-semibold">Recommended Correction: </span>
                        {item.recommendedCorrection}
                      </div>
                    )}
                    {item.evidenceReferences.length > 0 && (
                      <div className="text-xs text-slate-600 break-all">
                        <span className="font-medium text-slate-700">Evidence: </span>
                        {item.evidenceReferences.join(' · ')}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </SectionCard>

          {/* Warnings */}
          <SectionCard
            title={`Warnings (${report.warnings.length})`}
            subtitle="Missing corroboration, unverified status, or pending steps requiring review."
          >
            {report.warnings.length === 0 ? (
              <p className="text-sm text-slate-600">No warnings raised for this evaluation.</p>
            ) : (
              <div className="space-y-3">
                {report.warnings.map((item) => (
                  <div
                    key={item.id}
                    className="border border-amber-200 bg-amber-50/40 rounded-md p-4 space-y-2"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2 text-sm font-semibold text-amber-900">
                        <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0" aria-hidden="true" />
                        <span>
                          {item.dimensionNumber}. {item.title}
                        </span>
                      </div>
                      <span className="text-xs font-medium text-amber-800">{item.dimensionLabel}</span>
                    </div>
                    <p className="text-sm text-slate-800">{item.detail}</p>
                    {item.recommendedCorrection && (
                      <div className="text-xs text-amber-900 bg-white border border-amber-200 rounded px-3 py-2">
                        <span className="font-semibold">Recommended Correction: </span>
                        {item.recommendedCorrection}
                      </div>
                    )}
                    {item.evidenceReferences.length > 0 && (
                      <div className="text-xs text-slate-600 break-all">
                        <span className="font-medium text-slate-700">Evidence: </span>
                        {item.evidenceReferences.join(' · ')}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </SectionCard>

          {/* Passed Checks */}
          <SectionCard
            title={`Passed Checks (${report.passedChecks.length})`}
            subtitle="Verified compliance rules satisfied with deterministic evidence."
          >
            {report.passedChecks.length === 0 ? (
              <p className="text-sm text-slate-600">No checks passed for this record.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 text-xs font-semibold text-slate-500">
                      <th className="py-2.5 pr-4">Dim</th>
                      <th className="py-2.5 pr-4">Check</th>
                      <th className="py-2.5 pr-4">Verification Detail</th>
                      <th className="py-2.5">Evidence References</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-sm">
                    {report.passedChecks.map((item) => (
                      <tr key={item.id} className="align-top">
                        <td className="py-3 pr-4 text-slate-500 tabular-nums">{item.dimensionNumber}</td>
                        <td className="py-3 pr-4 font-medium text-slate-900 whitespace-nowrap">
                          <span className="inline-flex items-center gap-1.5">
                            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700 shrink-0" aria-hidden="true" />
                            <span>{item.title}</span>
                          </span>
                        </td>
                        <td className="py-3 pr-4 text-slate-700">{item.detail}</td>
                        <td className="py-3 text-xs text-slate-500 break-all">
                          {item.evidenceReferences.join(' · ')}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </SectionCard>

          {/* Aggregated Evidence & Recommended Correction Summary */}
          <SectionCard
            title="Evidence References & Recommended Correction Summary"
            subtitle="Consolidated audit trail returned by the read-only evaluator."
          >
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <div className="space-y-2">
                <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                  Recommended Correction Actions ({report.recommendedCorrections.length})
                </h3>
                {report.recommendedCorrections.length === 0 ? (
                  <p className="text-sm text-emerald-800">{report.recommendedCorrection}</p>
                ) : (
                  <ul className="space-y-2 text-sm text-slate-800 list-disc pl-5">
                    {report.recommendedCorrections.map((correction, idx) => (
                      <li key={idx}>{correction}</li>
                    ))}
                  </ul>
                )}
              </div>

              <div className="space-y-2">
                <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                  Evidence References ({report.evidenceReferences.length})
                </h3>
                <div className="border border-slate-200 rounded-md bg-slate-50 p-3 max-h-56 overflow-y-auto space-y-1">
                  {report.evidenceReferences.map((ref, idx) => (
                    <div key={idx} className="text-xs font-mono text-slate-700 break-all">
                      {ref}
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </SectionCard>
        </>
      )}
    </div>
  );
}
