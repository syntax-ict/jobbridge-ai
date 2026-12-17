import { useMemo, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  Filter,
  Loader2,
  Play,
  SearchCheck,
  ShieldCheck,
  Target,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import type {
  CareerMatchEvaluation,
  NavModuleId,
  RankedCareerMatchesResult,
  VerifiedJob,
} from '../shared/types.ts';
import type {
  CareerMatchingRankRequestInput,
  CareerMatchingSingleRequestInput,
} from '../shared/schemas.ts';
import {
  evaluateCareerMatchOnServer,
  rankCareerMatchesOnServer,
} from '../services/apiClient.ts';
import { saveCareerMatchesToFirestore } from '../services/applicantService.ts';
import {
  AdultEligibilityGateNotice,
  EmptyStatePanel,
  LoadingSkeletonPanel,
  SectionCard,
} from '../components/common/StatePanels.tsx';
import {
  buildWhySuitableSummary,
  CareerMatchCard,
  formatNationalityLabel,
  formatVisaLabel,
  fromCareerMatchEvaluation,
  fromJobMatchRecord,
  safeHttpsUrl,
} from '../components/matching/CareerMatchCard.tsx';

interface RecommendationsPageProps {
  onNavigate: (module: NavModuleId) => void;
}

const RUBRIC_WEIGHTS = [
  { label: 'Skills', points: 30, note: 'Matched required & technical skills' },
  { label: 'Experience', points: 25, note: 'Years & relevant seniority depth' },
  { label: 'Education & Certifications', points: 15, note: 'TVET, diplomas, degrees & certs' },
  { label: 'Industry & Job Duties', points: 15, note: 'Sector & responsibility alignment' },
  { label: 'Language & Digital Skills', points: 10, note: 'English, Arabic & tools/software' },
  { label: 'Salary & Preferences', points: 5, note: 'AED range, location & readiness' },
] as const;

function toMatchingVacancy(job: VerifiedJob): CareerMatchingRankRequestInput['vacancies'][number] {
  const safeEvidence =
    job.sourceEvidence && job.sourceEvidence.trim().length >= 10
      ? job.sourceEvidence.trim().slice(0, 600)
      : job.description.trim().slice(0, 200);

  return {
    id: job.id,
    title: job.title,
    employerName: job.employerName,
    location: job.location,
    sector: job.sector,
    sourceName: job.sourceName,
    verificationStatus: job.verificationStatus,
    sourceUrl: job.sourceUrl,
    officialApplicationUrl: job.officialApplicationUrl,
    description: job.description,
    mandatoryRequirements: job.mandatoryRequirements.slice(0, 20),
    preferredQualifications: job.preferredQualifications.slice(0, 20),
    experienceRequirements: job.experienceRequirements,
    ...(job.salaryAedRange ? { salaryAedRange: job.salaryAedRange } : {}),
    ...(job.postingDate ? { postingDate: job.postingDate } : {}),
    ...(job.closingDate ? { closingDate: job.closingDate } : {}),
    ...(job.requiredSkills && job.requiredSkills.length > 0
      ? { requiredSkills: job.requiredSkills.slice(0, 20) }
      : {}),
    sourceEvidence: safeEvidence,
    ...(job.healthcareLicensingCheck
      ? { healthcareLicensingCheck: job.healthcareLicensingCheck }
      : {}),
    lastCheckedAt: job.lastCheckedAt,
  };
}

export function RecommendationsPage({ onNavigate }: RecommendationsPageProps) {
  const {
    user,
    loadingData,
    isAdmin,
    profile,
    educations,
    experiences,
    skills,
    verifiedJobs,
    underReviewJobs,
    adminAllJobs,
    jobVerifications,
    jobMatches,
    signInWithGoogle,
    refreshWorkspaceData,
  } = useAuth();

  const [rankingLoading, setRankingLoading] = useState(false);
  const [singleLoading, setSingleLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const [rankedResult, setRankedResult] = useState<RankedCareerMatchesResult | null>(null);
  const [singleInspection, setSingleInspection] = useState<CareerMatchEvaluation | null>(null);
  const [selectedJobId, setSelectedJobId] = useState<string>('');
  const [showExcludedDetails, setShowExcludedDetails] = useState(false);

  const inspectableJobs = useMemo(() => {
    const merged = new Map<string, VerifiedJob>();
    for (const job of verifiedJobs) {
      merged.set(job.id, job);
    }
    for (const job of underReviewJobs) {
      if (!merged.has(job.id)) merged.set(job.id, job);
    }
    if (isAdmin) {
      for (const job of adminAllJobs) {
        if (!merged.has(job.id)) merged.set(job.id, job);
      }
    }
    return Array.from(merged.values());
  }, [verifiedJobs, underReviewJobs, adminAllJobs, isAdmin]);

  const savedJobIdSet = useMemo(
    () => new Set(jobMatches.map((m) => m.jobId)),
    [jobMatches]
  );

  if (user && loadingData && !profile) {
    return <LoadingSkeletonPanel rows={4} />;
  }

  if (!user || !profile?.isAdultConfirmed) {
    return (
      <AdultEligibilityGateNotice
        isSignedIn={Boolean(user)}
        onSignIn={signInWithGoogle}
        onGoToRegistration={() => onNavigate('registration')}
        moduleName="Job Compatibility & Top 10 Matches"
      />
    );
  }

  const buildApplicantPayload = (): CareerMatchingRankRequestInput['applicantProfile'] => ({
    uid: profile.uid,
    displayName: (profile.displayName || profile.fullName).trim(),
    nationality: profile.nationality,
    currentCountry: profile.currentCountry,
    currentCity: profile.currentCity,
    targetDubaiSector: profile.targetDubaiSector,
    desiredJobCategories:
      profile.desiredJobCategories.length > 0
        ? profile.desiredJobCategories.slice(0, 8)
        : ['General Dubai Employment'],
    salaryExpectationAed: profile.salaryExpectationAed,
    preferredLocation: profile.preferredLocation,
    relocationReadiness: profile.relocationReadiness,
    availability: profile.availability,
    workAuthorizationStatus: profile.workAuthorizationStatus,
    experienceLevel: profile.experienceLevel,
    passportStatus: profile.passportStatus,
    portfolioUrl: profile.portfolioUrl || '',
    isAdultConfirmed: Boolean(profile.isAdultConfirmed),
    educations: educations.slice(0, 25).map((edu) => ({
      educationCategory: edu.educationCategory,
      institution: edu.institution,
      qualification: edu.qualification,
      fieldOfStudy: edu.fieldOfStudy,
      startDate: edu.startDate,
      ...(edu.graduationDate ? { graduationDate: edu.graduationDate } : {}),
      completionStatus: edu.completionStatus,
    })),
    experiences: experiences.slice(0, 25).map((exp) => ({
      employer: exp.employer,
      jobTitle: exp.jobTitle,
      industry: exp.industry,
      location: exp.location,
      startDate: exp.startDate,
      ...(exp.endDate ? { endDate: exp.endDate } : {}),
      isCurrent: exp.isCurrent,
      responsibilitiesSummary: exp.responsibilitiesSummary,
      ...(exp.achievements ? { achievements: exp.achievements } : {}),
      ...(exp.toolsAndSystems ? { toolsAndSystems: exp.toolsAndSystems } : {}),
    })),
    skills: skills.slice(0, 50).map((sk) => ({
      name: sk.name,
      category: sk.category,
      proficiency: sk.proficiency,
      ...(sk.issuingBody ? { issuingBody: sk.issuingBody } : {}),
    })),
  });

  const buildVerificationPayloads = (): CareerMatchingRankRequestInput['verifications'] =>
    jobVerifications.slice(0, 80).map((v) => ({
      id: v.id,
      jobId: v.jobId,
      overallVerdict: v.overallVerdict,
      listingActiveStatus: v.listingActiveStatus,
      overseasApplicationsStatus: v.overseasApplicationsStatus,
      nationalityEligibilityStatus: v.nationalityEligibilityStatus,
      ethiopianEligibilityStatus: v.ethiopianEligibilityStatus,
      visaSponsorshipStatus: v.visaSponsorshipStatus,
      lastVerifiedAt: v.lastVerifiedAt,
    }));

  const handleRunTop10Ranking = async () => {
    setErrorMsg(null);
    setStatusMsg(null);
    if (inspectableJobs.length === 0) {
      setErrorMsg(
        'No verified or discovered vacancies are available to rank yet. Discover or verify Dubai jobs first.'
      );
      return;
    }

    setRankingLoading(true);
    try {
      const payload: CareerMatchingRankRequestInput = {
        applicantProfile: buildApplicantPayload(),
        vacancies: inspectableJobs.slice(0, 60).map(toMatchingVacancy),
        verifications: buildVerificationPayloads(),
      };

      const result = await rankCareerMatchesOnServer(payload);
      setRankedResult(result);

      let persistedCount = 0;
      if (result.rankedMatches.length > 0) {
        persistedCount = await saveCareerMatchesToFirestore({
          uid: user.uid,
          evaluations: result.rankedMatches,
        });
        await refreshWorkspaceData('matches');
      }

      setStatusMsg(
        result.rankedMatches.length > 0
          ? `Evaluated ${result.totalCandidateJobsEvaluated} vacancies, saved ${persistedCount} ranked Top-${result.rankedMatches.length} match(es) to Firestore /job_matches.`
          : `Evaluated ${result.totalCandidateJobsEvaluated} vacancies. 0 qualified after deduplication, expiry, verification, and hard eligibility checks — no artificial jobs were created.`
      );
    } catch (error) {
      setErrorMsg(error instanceof Error ? error.message : 'Unable to compute career matches.');
    } finally {
      setRankingLoading(false);
    }
  };

  const handleEvaluateSingleVacancy = async () => {
    setErrorMsg(null);
    setStatusMsg(null);
    const targetId = selectedJobId || inspectableJobs[0]?.id;
    const job = inspectableJobs.find((j) => j.id === targetId);
    if (!job) {
      setErrorMsg('Please select a vacancy from the directory to evaluate.');
      return;
    }

    setSingleLoading(true);
    try {
      const matchingVerification = jobVerifications.find((v) => v.jobId === job.id);
      const payload: CareerMatchingSingleRequestInput = {
        applicantProfile: buildApplicantPayload(),
        vacancy: toMatchingVacancy(job),
        ...(matchingVerification
          ? {
              verification: {
                id: matchingVerification.id,
                jobId: matchingVerification.jobId,
                overallVerdict: matchingVerification.overallVerdict,
                listingActiveStatus: matchingVerification.listingActiveStatus,
                overseasApplicationsStatus: matchingVerification.overseasApplicationsStatus,
                nationalityEligibilityStatus: matchingVerification.nationalityEligibilityStatus,
                ethiopianEligibilityStatus: matchingVerification.ethiopianEligibilityStatus,
                visaSponsorshipStatus: matchingVerification.visaSponsorshipStatus,
                lastVerifiedAt: matchingVerification.lastVerifiedAt,
              },
            }
          : {}),
      };

      const evaluation = await evaluateCareerMatchOnServer(payload);
      setSingleInspection(evaluation);
      setStatusMsg(
        `Evaluated "${evaluation.evidenceLinks.jobTitle}": ${evaluation.scoreBreakdown.totalScore}/100 (${evaluation.eligibilityLabel}).`
      );
    } catch (error) {
      setErrorMsg(error instanceof Error ? error.message : 'Single-vacancy evaluation failed.');
    } finally {
      setSingleLoading(false);
    }
  };

  const activeRankedMatches = rankedResult
    ? rankedResult.rankedMatches.map(fromCareerMatchEvaluation)
    : jobMatches.map(fromJobMatchRecord);

  return (
    <div className="space-y-6">
      {/* 100-Point Deterministic Rubric Banner */}
      <SectionCard
        title="Deterministic Career Matching Engine (100 Points)"
        subtitle="Hard eligibility screening runs first, then exact TypeScript scoring. Vocational & TVET applicants are never rejected merely for lacking a university degree."
        action={
          <button
            type="button"
            disabled={rankingLoading || inspectableJobs.length === 0 || !profile.aiProcessingConsent}
            onClick={() => void handleRunTop10Ranking()}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-emerald-700 hover:bg-emerald-800 disabled:bg-slate-300 disabled:cursor-not-allowed rounded-md transition-colors whitespace-nowrap cursor-pointer"
          >
            {rankingLoading ? (
              <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
            ) : (
              <Play className="w-4 h-4" aria-hidden="true" />
            )}
            Compute &amp; Rank Top 10 Matches
          </button>
        }
      >
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5 text-sm">
          {RUBRIC_WEIGHTS.map((item) => (
            <div key={item.label} className="border border-slate-200 rounded-md p-3.5 bg-slate-50/50">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-slate-600">{item.label}</span>
                <span className="text-sm font-semibold text-slate-900 tabular-nums">
                  {item.points} pts
                </span>
              </div>
              <p className="mt-1 text-xs text-slate-500">{item.note}</p>
            </div>
          ))}
        </div>

        <div className="mt-4 flex flex-wrap items-center gap-4 text-xs text-slate-600">
          <span className="inline-flex items-center gap-1.5">
            <ShieldCheck className="w-4 h-4 text-emerald-700" aria-hidden="true" />
            Unknown visa or nationality terms are flagged as &ldquo;Unverified Eligibility — Not Approved&rdquo;
          </span>
          <span className="inline-flex items-center gap-1.5 tabular-nums">
            <Filter className="w-4 h-4 text-slate-500" aria-hidden="true" />
            Verified directory: {verifiedJobs.length} · Saved Firestore matches: {jobMatches.length}
          </span>
        </div>

        {!profile.aiProcessingConsent && (
          <div
            role="alert"
            className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-md border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-950"
          >
            <span>
              AI processing consent is currently withdrawn. Re-enable consent in Profile &amp;
              Credentials → Privacy, Consent &amp; Retention to run new matching evaluations.
            </span>
            <button
              type="button"
              onClick={() => onNavigate('profile')}
              className="px-3 py-1.5 font-medium text-amber-900 bg-white border border-amber-300 hover:bg-amber-100 rounded-md cursor-pointer"
            >
              Manage Privacy Consent
            </button>
          </div>
        )}

        {errorMsg && (
          <div
            role="alert"
            className="mt-4 flex items-start gap-2 rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
          >
            <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" aria-hidden="true" />
            <span>{errorMsg}</span>
          </div>
        )}

        {statusMsg && (
          <div
            role="status"
            aria-live="polite"
            className="mt-4 flex items-start gap-2 rounded-md border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900"
          >
            <CheckCircle2 className="w-4 h-4 mt-0.5 shrink-0" aria-hidden="true" />
            <span>{statusMsg}</span>
          </div>
        )}
      </SectionCard>

      {/* Single-Vacancy Eligibility & Score Inspector */}
      {inspectableJobs.length > 0 && (
        <SectionCard
          title="Inspect Single Vacancy Compatibility"
          subtitle="Run hard eligibility rules and full 8-point match explanation on any specific vacancy — including roles excluded from Top 10."
        >
          <div className="flex flex-col sm:flex-row gap-3">
            <select
              aria-label="Select a Dubai vacancy to inspect"
              value={selectedJobId || inspectableJobs[0]?.id || ''}
              onChange={(e) => setSelectedJobId(e.target.value)}
              className="flex-1 rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-emerald-600 focus:outline-none"
            >
              {inspectableJobs.map((job) => (
                <option key={job.id} value={job.id}>
                  {job.title} — {job.employerName} ({job.verificationStatus})
                </option>
              ))}
            </select>
            <button
              type="button"
              disabled={singleLoading}
              onClick={() => void handleEvaluateSingleVacancy()}
              className="inline-flex items-center justify-center gap-2 px-4 py-2 text-sm font-medium text-slate-800 bg-white border border-slate-300 hover:bg-slate-50 rounded-md transition-colors whitespace-nowrap cursor-pointer"
            >
              {singleLoading ? (
                <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
              ) : (
                <SearchCheck className="w-4 h-4" aria-hidden="true" />
              )}
              Evaluate Single Vacancy
            </button>
          </div>

          {singleInspection && (
            <div className="mt-5">
              <CareerMatchCard
                match={fromCareerMatchEvaluation(singleInspection)}
                isSavedInFirestore={savedJobIdSet.has(singleInspection.jobId)}
              />
            </div>
          )}
        </SectionCard>
      )}

      {/* Exclusion & Deduplication Summary after a Live Ranking Run */}
      {rankedResult && (
        <SectionCard
          title="Deduplication & Exclusion Summary"
          subtitle="Expired, verification-rejected, duplicate, and hard-eligibility-rejected vacancies are excluded without inventing artificial placeholders."
          action={
            rankedResult.excludedJobs.length > 0 ? (
              <button
                type="button"
                onClick={() => setShowExcludedDetails((prev) => !prev)}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-700 hover:text-slate-900 cursor-pointer"
              >
                {showExcludedDetails ? 'Hide' : 'Show'} Excluded Listings (
                {rankedResult.excludedJobs.length})
                {showExcludedDetails ? (
                  <ChevronUp className="w-4 h-4" aria-hidden="true" />
                ) : (
                  <ChevronDown className="w-4 h-4" aria-hidden="true" />
                )}
              </button>
            ) : null
          }
        >
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 text-sm">
            <div className="border border-slate-200 rounded-md p-3">
              <div className="text-xs text-slate-500">Evaluated Listings</div>
              <div className="mt-1 text-lg font-semibold text-slate-900 tabular-nums">
                {rankedResult.totalCandidateJobsEvaluated}
              </div>
            </div>
            <div className="border border-slate-200 rounded-md p-3">
              <div className="text-xs text-slate-500">Duplicates Removed</div>
              <div className="mt-1 text-lg font-semibold text-slate-900 tabular-nums">
                {rankedResult.duplicatesRemovedCount}
              </div>
            </div>
            <div className="border border-slate-200 rounded-md p-3">
              <div className="text-xs text-slate-500">Expired / Unverified</div>
              <div className="mt-1 text-lg font-semibold text-slate-900 tabular-nums">
                {rankedResult.excludedExpiredOrRejectedCount}
              </div>
            </div>
            <div className="border border-slate-200 rounded-md p-3">
              <div className="text-xs text-slate-500">Hard Eligibility Rejected</div>
              <div className="mt-1 text-lg font-semibold text-slate-900 tabular-nums">
                {rankedResult.excludedHardEligibilityCount}
              </div>
            </div>
          </div>

          {showExcludedDetails && rankedResult.excludedJobs.length > 0 && (
            <div className="mt-4 overflow-x-auto border border-slate-200 rounded-md">
              <table className="min-w-full divide-y divide-slate-200 text-xs">
                <thead className="bg-slate-50 text-slate-600">
                  <tr>
                    <th className="px-3 py-2 text-left font-semibold">Vacancy</th>
                    <th className="px-3 py-2 text-left font-semibold">Employer</th>
                    <th className="px-3 py-2 text-left font-semibold">Reason</th>
                    <th className="px-3 py-2 text-left font-semibold">Detail</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 bg-white">
                  {rankedResult.excludedJobs.map((ex) => (
                    <tr key={`${ex.jobId}-${ex.exclusionReason}`}>
                      <td className="px-3 py-2 font-medium text-slate-900">{ex.jobTitle}</td>
                      <td className="px-3 py-2 text-slate-600">{ex.employerName}</td>
                      <td className="px-3 py-2 text-red-700 font-medium">{ex.exclusionReason}</td>
                      <td className="px-3 py-2 text-slate-600">{ex.detail}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </SectionCard>
      )}

      {/* Ranked Top 10 List OR Empty State */}
      {activeRankedMatches.length === 0 ? (
        <EmptyStatePanel
          icon={Target}
          title={
            inspectableJobs.length === 0
              ? 'Top 10 Recommendations Awaiting Verified Vacancies'
              : 'No Saved or Qualified Top 10 Matches Displayed Yet'
          }
          description={
            inspectableJobs.length === 0
              ? 'Once verified Dubai employers publish roles into the directory, our deterministic engine will rank up to 10 compatible matches without inventing placeholder vacancies.'
              : 'Click "Compute & Rank Top 10 Matches" above to evaluate verified Dubai jobs against your confirmed profile and save your ranked matches to Firestore.'
          }
          actionLabel={inspectableJobs.length === 0 ? 'Go to Job Discovery' : 'Compute Top 10 Now'}
          onAction={
            inspectableJobs.length === 0
              ? () => onNavigate('discovery')
              : () => void handleRunTop10Ranking()
          }
        />
      ) : (
        <div className="space-y-6">
          <SectionCard
            title={
              rankedResult
                ? `Top Ranked Dubai Recommendations (${activeRankedMatches.length} of max 10)`
                : `Saved Dubai Recommendations (${activeRankedMatches.length} of max 10)`
            }
            subtitle="Showing only real, eligible vacancies. If fewer than 10 vacancies meet all criteria, only those qualifying opportunities are displayed — zero fictional jobs are added."
          >
            <div className="md:hidden space-y-3">
              {activeRankedMatches.map((match) => {
                const applyHref = safeHttpsUrl(match.officialApplicationUrl);
                return (
                  <div
                    key={`mob-${match.jobId}`}
                    className="border border-slate-200 rounded-md p-3.5 bg-white space-y-2 text-xs"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="font-semibold text-slate-900">
                          {typeof match.rank === 'number' ? `#${match.rank} ` : ''}
                          {match.jobTitle}
                        </div>
                        <div className="text-slate-600">{match.employerName}</div>
                      </div>
                      <span className="font-semibold text-emerald-800 tabular-nums shrink-0">
                        {match.totalScore}%
                      </span>
                    </div>
                    <div className="grid grid-cols-2 gap-2 text-[11px] text-slate-700 pt-1 border-t border-slate-100">
                      <div>
                        <span className="text-slate-500">Salary:</span> {match.salaryDisplay}
                      </div>
                      <div>
                        <span className="text-slate-500">Status:</span>{' '}
                        {match.vacancyVerificationStatus}
                      </div>
                      <div>
                        <span className="text-slate-500">Visa:</span>{' '}
                        <span
                          className={
                            match.visaStatus === 'confirmed'
                              ? 'text-emerald-800 font-medium'
                              : match.visaStatus === 'rejected'
                                ? 'text-red-700 font-medium'
                                : 'text-amber-800 font-medium'
                          }
                        >
                          {formatVisaLabel(match.visaStatus)}
                        </span>
                      </div>
                      <div>
                        <span className="text-slate-500">Nationality:</span>{' '}
                        <span
                          className={
                            match.nationalityStatus === 'confirmed'
                              ? 'text-emerald-800 font-medium'
                              : match.nationalityStatus === 'restricted'
                                ? 'text-red-700 font-medium'
                                : 'text-amber-800 font-medium'
                          }
                        >
                          {formatNationalityLabel(match.nationalityStatus)}
                        </span>
                      </div>
                    </div>
                    <div className="text-[11px] text-slate-700">
                      <span className="font-medium text-slate-800">Why suitable:</span>{' '}
                      {buildWhySuitableSummary(match)}
                    </div>
                    {applyHref ? (
                      <a
                        href={applyHref}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 font-medium text-emerald-700 hover:text-emerald-900 underline"
                      >
                        Official link
                        <ExternalLink className="w-3 h-3" aria-hidden="true" />
                      </a>
                    ) : (
                      <span className="text-slate-600">Application link unavailable</span>
                    )}
                  </div>
                );
              })}
            </div>

            <div className="hidden md:block overflow-x-auto border border-slate-200 rounded-md">
              <table className="w-full table-auto divide-y divide-slate-200 text-xs">
                <thead className="bg-slate-50 text-slate-600">
                  <tr>
                    <th className="px-2 py-2 text-left font-semibold">Employer</th>
                    <th className="px-2 py-2 text-left font-semibold">Position</th>
                    <th className="px-2 py-2 text-left font-semibold whitespace-nowrap">Score</th>
                    <th className="px-2 py-2 text-left font-semibold">Salary</th>
                    <th className="px-2 py-2 text-left font-semibold">Qualification</th>
                    <th className="px-2 py-2 text-left font-semibold">Experience</th>
                    <th className="px-2 py-2 text-left font-semibold">Why suitable</th>
                    <th className="px-2 py-2 text-left font-semibold">Gaps</th>
                    <th className="px-2 py-2 text-left font-semibold">Visa</th>
                    <th className="px-2 py-2 text-left font-semibold">Nationality</th>
                    <th className="px-2 py-2 text-left font-semibold">Vacancy</th>
                    <th className="px-2 py-2 text-left font-semibold">Apply</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 bg-white align-top">
                  {activeRankedMatches.map((match) => {
                    const applyHref = safeHttpsUrl(match.officialApplicationUrl);
                    return (
                      <tr key={`row-${match.jobId}`}>
                        <td className="px-2 py-2 font-medium text-slate-900 break-words">
                          {match.employerName}
                        </td>
                        <td className="px-2 py-2 font-medium text-slate-900 break-words">
                          {typeof match.rank === 'number' ? `#${match.rank} ` : ''}
                          {match.jobTitle}
                        </td>
                        <td className="px-2 py-2 font-semibold text-emerald-800 tabular-nums whitespace-nowrap">
                          {match.totalScore}%
                        </td>
                        <td className="px-2 py-2 text-slate-700 break-words">
                          {match.salaryDisplay}
                        </td>
                        <td className="px-2 py-2 text-slate-700 break-words">
                          {match.mandatoryRequirements.length > 0
                            ? match.mandatoryRequirements.join('; ')
                            : 'None stated'}
                        </td>
                        <td className="px-2 py-2 text-slate-700 break-words">
                          {match.requiredExperience}
                        </td>
                        <td className="px-2 py-2 text-slate-700 break-words">
                          {buildWhySuitableSummary(match)}
                        </td>
                        <td className="px-2 py-2 text-slate-700 break-words">
                          {match.missingRequirements.length > 0
                            ? match.missingRequirements.join('; ')
                            : 'None detected'}
                        </td>
                        <td className="px-2 py-2">
                          <span
                            className={
                              match.visaStatus === 'confirmed'
                                ? 'text-emerald-800 font-medium'
                                : match.visaStatus === 'rejected'
                                  ? 'text-red-700 font-medium'
                                  : 'text-amber-800 font-medium'
                            }
                          >
                            {formatVisaLabel(match.visaStatus)}
                          </span>
                        </td>
                        <td className="px-2 py-2">
                          <span
                            className={
                              match.nationalityStatus === 'confirmed'
                                ? 'text-emerald-800 font-medium'
                                : match.nationalityStatus === 'restricted'
                                  ? 'text-red-700 font-medium'
                                  : 'text-amber-800 font-medium'
                            }
                          >
                            {formatNationalityLabel(match.nationalityStatus)}
                          </span>
                        </td>
                        <td className="px-2 py-2 text-slate-700 break-words">
                          {match.vacancyVerificationStatus}
                        </td>
                        <td className="px-2 py-2 whitespace-nowrap">
                          {applyHref ? (
                            <a
                              href={applyHref}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 font-medium text-emerald-700 hover:text-emerald-900 underline"
                            >
                              Official link
                              <ExternalLink className="w-3 h-3" aria-hidden="true" />
                            </a>
                          ) : (
                            <span className="text-slate-600">Unavailable</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </SectionCard>

          <div className="space-y-4">
            <div className="px-1">
              <h2 className="text-base font-semibold text-slate-900">
                Detailed Match Evidence &amp; 6-Component Score Breakdown
              </h2>
              <p className="text-xs text-slate-500">
                Each recommendation displays full score weights, gaps, uncertainties, and original employer evidence.
              </p>
            </div>

            <div className="space-y-5">
              {activeRankedMatches.map((match) => (
                <CareerMatchCard
                  key={match.jobId}
                  match={match}
                  isSavedInFirestore={savedJobIdSet.has(match.jobId)}
                />
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
