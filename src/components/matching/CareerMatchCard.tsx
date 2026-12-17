import {
  AlertTriangle,
  Award,
  Ban,
  CheckCircle2,
  ExternalLink,
  FileCheck2,
  ShieldAlert,
  Sparkles,
} from 'lucide-react';
import type {
  CareerMatchEvaluation,
  HardEligibilityStatus,
  JobMatchRecord,
  NationalityMatchStatus,
  VisaMatchStatus,
} from '../../shared/types.ts';

export interface NormalizedCareerMatchDisplay {
  jobId: string;
  rank?: number;
  jobTitle: string;
  employerName: string;
  location?: string;
  salaryDisplay: string;
  mandatoryRequirements: string[];
  requiredExperience: string;
  visaStatus: VisaMatchStatus;
  nationalityStatus: NationalityMatchStatus;
  vacancyVerificationStatus: string;
  sourceName?: string;
  sourceUrl: string;
  officialApplicationUrl: string;
  sourceEvidence: string;
  lastCheckedAt: string;
  evaluatedAt: string;
  hardEligibilityStatus: HardEligibilityStatus;
  eligibilityLabel: string;
  vocationalDegreeExemptionApplied: boolean;
  hardEligibilityReasons: string[];
  totalScore: number;
  skillsScore: number;
  experienceScore: number;
  educationCertificationsScore: number;
  industryDutiesScore: number;
  languageDigitalScore: number;
  salaryPreferencesScore: number;
  relevantApplicantQualifications: string[];
  matchingExperience: string[];
  matchingSkills: string[];
  missingRequirements: string[];
  potentialWeaknesses: string[];
  eligibilityUncertainties: string[];
  recommendation: string;
}

export function fromCareerMatchEvaluation(
  evaluation: CareerMatchEvaluation & { rank?: number }
): NormalizedCareerMatchDisplay {
  return {
    jobId: evaluation.jobId,
    rank: evaluation.rank,
    jobTitle: evaluation.evidenceLinks.jobTitle,
    employerName: evaluation.evidenceLinks.employerName,
    location: evaluation.evidenceLinks.location,
    salaryDisplay: evaluation.evidenceLinks.salaryDisplay || 'Undisclosed',
    mandatoryRequirements: evaluation.evidenceLinks.mandatoryRequirements ?? [],
    requiredExperience:
      evaluation.evidenceLinks.requiredExperience || 'Not explicitly stated',
    visaStatus: evaluation.evidenceLinks.visaStatus,
    nationalityStatus: evaluation.evidenceLinks.nationalityStatus,
    vacancyVerificationStatus: evaluation.evidenceLinks.vacancyVerificationStatus,
    sourceName: evaluation.evidenceLinks.sourceName,
    sourceUrl: evaluation.evidenceLinks.sourceUrl,
    officialApplicationUrl: evaluation.evidenceLinks.officialApplicationUrl,
    sourceEvidence: evaluation.evidenceLinks.sourceEvidence,
    lastCheckedAt: evaluation.evidenceLinks.lastCheckedAt,
    evaluatedAt: evaluation.evaluatedAt,
    hardEligibilityStatus: evaluation.hardEligibilityStatus,
    eligibilityLabel: evaluation.eligibilityLabel,
    vocationalDegreeExemptionApplied: evaluation.vocationalDegreeExemptionApplied,
    hardEligibilityReasons: evaluation.hardEligibilityReasons,
    totalScore: evaluation.scoreBreakdown.totalScore,
    skillsScore: evaluation.scoreBreakdown.skillsScore,
    experienceScore: evaluation.scoreBreakdown.experienceScore,
    educationCertificationsScore: evaluation.scoreBreakdown.educationCertificationsScore,
    industryDutiesScore: evaluation.scoreBreakdown.industryDutiesScore,
    languageDigitalScore: evaluation.scoreBreakdown.languageDigitalScore,
    salaryPreferencesScore: evaluation.scoreBreakdown.salaryPreferencesScore,
    relevantApplicantQualifications: evaluation.explanation.relevantApplicantQualifications,
    matchingExperience: evaluation.explanation.matchingExperience,
    matchingSkills: evaluation.explanation.matchingSkills,
    missingRequirements: evaluation.explanation.missingRequirements,
    potentialWeaknesses: evaluation.explanation.potentialWeaknesses,
    eligibilityUncertainties: evaluation.explanation.eligibilityUncertainties,
    recommendation: evaluation.explanation.recommendation,
  };
}

export function fromJobMatchRecord(record: JobMatchRecord): NormalizedCareerMatchDisplay {
  return {
    jobId: record.jobId,
    rank: record.rankPosition,
    jobTitle: record.jobTitle,
    employerName: record.employerName,
    salaryDisplay: record.salaryDisplay || 'Undisclosed',
    mandatoryRequirements: record.mandatoryRequirements ?? [],
    requiredExperience: record.requiredExperience || 'Not explicitly stated',
    visaStatus: record.visaStatus ?? 'unknown',
    nationalityStatus: record.nationalityStatus ?? 'unknown',
    vacancyVerificationStatus: record.vacancyVerificationStatus || 'Directory Verified',
    sourceUrl: record.sourceUrl,
    officialApplicationUrl: record.officialApplicationUrl,
    sourceEvidence: record.sourceEvidence,
    lastCheckedAt: record.lastCheckedAt,
    evaluatedAt: record.matchedAt,
    hardEligibilityStatus: record.hardEligibilityStatus,
    eligibilityLabel: record.eligibilityLabel,
    vocationalDegreeExemptionApplied: record.vocationalDegreeExemptionApplied,
    hardEligibilityReasons: [],
    totalScore: record.totalScore,
    skillsScore: record.skillsScore,
    experienceScore: record.experienceScore,
    educationCertificationsScore: record.educationCertificationsScore,
    industryDutiesScore: record.industryDutiesScore,
    languageDigitalScore: record.languageDigitalScore,
    salaryPreferencesScore: record.salaryPreferencesScore,
    relevantApplicantQualifications: record.relevantApplicantQualifications,
    matchingExperience: record.matchingExperience,
    matchingSkills: record.matchingSkills,
    missingRequirements: record.missingRequirements,
    potentialWeaknesses: record.potentialWeaknesses,
    eligibilityUncertainties: record.eligibilityUncertainties,
    recommendation: record.recommendation,
  };
}

export function safeHttpsUrl(rawUrl: string): string | null {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol === 'https:') {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

export function formatVisaLabel(status: VisaMatchStatus): string {
  if (status === 'confirmed') return 'Confirmed';
  if (status === 'rejected') return 'No Sponsorship (Rejected)';
  return 'Unknown';
}

export function formatNationalityLabel(status: NationalityMatchStatus): string {
  if (status === 'confirmed') return 'Confirmed';
  if (status === 'restricted') return 'Restricted';
  return 'Unknown';
}

export function buildWhySuitableSummary(match: NormalizedCareerMatchDisplay): string {
  const parts: string[] = [];
  if (match.relevantApplicantQualifications.length > 0) {
    parts.push(match.relevantApplicantQualifications[0]);
  }
  if (match.matchingExperience.length > 0) {
    parts.push(match.matchingExperience[0]);
  }
  if (match.matchingSkills.length > 0) {
    parts.push(`Skills: ${match.matchingSkills.slice(0, 4).join(', ')}`);
  }
  if (parts.length === 0) {
    return match.recommendation;
  }
  return parts.join(' · ');
}

function ScoreMetricBar({
  label,
  score,
  max,
}: {
  label: string;
  score: number;
  max: number;
}) {
  const safeMax = max > 0 ? max : 100;
  const clampedScore = Math.min(safeMax, Math.max(0, score));
  return (
    <div className="bg-slate-50 border border-slate-200 rounded-md p-2.5">
      <div className="flex items-center justify-between text-xs gap-2">
        <span className="font-medium text-slate-700 truncate">{label}</span>
        <span className="font-semibold text-slate-900 tabular-nums shrink-0">
          {score} / {max}
        </span>
      </div>
      <progress
        max={safeMax}
        value={clampedScore}
        aria-label={`${label}: ${score} of ${max}`}
        className="mt-1.5 block h-1.5 w-full appearance-none overflow-hidden rounded-full bg-slate-200 [&::-webkit-progress-bar]:bg-slate-200 [&::-webkit-progress-value]:rounded-full [&::-webkit-progress-value]:bg-emerald-700 [&::-moz-progress-bar]:rounded-full [&::-moz-progress-bar]:bg-emerald-700"
      />
    </div>
  );
}

function ExplanationList({
  title,
  items,
  emptyLabel,
  tone = 'neutral',
}: {
  title: string;
  items: string[];
  emptyLabel: string;
  tone?: 'neutral' | 'positive' | 'warning' | 'danger';
}) {
  const borderClass =
    tone === 'positive'
      ? 'border-emerald-200 bg-emerald-50/40'
      : tone === 'warning'
        ? 'border-amber-200 bg-amber-50/50'
        : tone === 'danger'
          ? 'border-red-200 bg-red-50/40'
          : 'border-slate-200 bg-slate-50/50';

  return (
    <div className={`border rounded-md p-3.5 ${borderClass}`}>
      <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-700">{title}</h4>
      {items.length === 0 ? (
        <p className="mt-1.5 text-xs text-slate-500">{emptyLabel}</p>
      ) : (
        <ul className="mt-2 space-y-1 text-xs text-slate-700 list-disc pl-4">
          {items.map((item, idx) => (
            <li key={`${title}-${idx}`} className="leading-relaxed">
              {item}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function CareerMatchCard({
  match,
  isSavedInFirestore = false,
}: {
  match: NormalizedCareerMatchDisplay;
  isSavedInFirestore?: boolean;
}) {
  const safeSourceUrl = safeHttpsUrl(match.sourceUrl);
  const safeApplyUrl = safeHttpsUrl(match.officialApplicationUrl);

  const eligibilityBadge =
    match.hardEligibilityStatus === 'eligible_confirmed'
      ? {
          icon: CheckCircle2,
          classes: 'bg-emerald-50 text-emerald-800 border-emerald-200',
          label: match.eligibilityLabel || 'Confirmed Eligible',
        }
      : match.hardEligibilityStatus === 'rejected'
        ? {
            icon: Ban,
            classes: 'bg-red-50 text-red-800 border-red-200',
            label: match.eligibilityLabel || 'Hard Eligibility Rejected',
          }
        : {
            icon: ShieldAlert,
            classes: 'bg-amber-50 text-amber-800 border-amber-200',
            label:
              match.eligibilityLabel || 'Unverified Eligibility — Not Approved',
          };

  const EligibilityIcon = eligibilityBadge.icon;
  const visaText = formatVisaLabel(match.visaStatus);
  const nationalityText = formatNationalityLabel(match.nationalityStatus);

  return (
    <article className="bg-white border border-slate-200 rounded-lg overflow-hidden">
      {/* Header */}
      <div className="px-6 py-4 border-b border-slate-200 flex flex-wrap items-start justify-between gap-4 bg-slate-50/60">
        <div className="space-y-1 min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            {typeof match.rank === 'number' && (
              <span className="inline-flex items-center px-2 py-0.5 text-xs font-semibold rounded bg-slate-900 text-white tabular-nums">
                Rank #{match.rank}
              </span>
            )}
            <span
              className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 text-xs font-medium rounded border ${eligibilityBadge.classes}`}
            >
              <EligibilityIcon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              {eligibilityBadge.label}
            </span>
            {match.vocationalDegreeExemptionApplied && (
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 text-xs font-medium rounded border border-sky-200 bg-sky-50 text-sky-800">
                <Award className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                TVET / Vocational Fair Evaluation
              </span>
            )}
            {isSavedInFirestore && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 text-xs font-medium rounded border border-slate-200 bg-white text-slate-600">
                <FileCheck2 className="w-3 h-3 shrink-0" aria-hidden="true" />
                Saved in /job_matches
              </span>
            )}
          </div>
          <h3 className="text-base font-semibold text-slate-900 pt-1">{match.jobTitle}</h3>
          <p className="text-sm text-slate-600">
            <span className="font-medium text-slate-800">{match.employerName}</span>
            {match.location ? ` · ${match.location}` : ''}
            {match.sourceName ? ` · Source: ${match.sourceName}` : ''}
          </p>
        </div>

        <div className="text-right shrink-0">
          <div className="text-xs font-medium uppercase tracking-wide text-slate-500">
            Match Score
          </div>
          <div className="text-2xl font-bold text-slate-900 tabular-nums">
            {match.totalScore}%
          </div>
          <div className="text-[11px] text-slate-500 tabular-nums">
            ({match.totalScore} / 100 pts)
          </div>
        </div>
      </div>

      <div className="p-6 space-y-5">
        {/* Structured 12-Field Verification & Terms Summary Grid */}
        <dl className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 text-xs border border-slate-200 rounded-md p-4 bg-slate-50/40">
          <div>
            <dt className="font-semibold uppercase tracking-wide text-slate-500">Employer</dt>
            <dd className="mt-0.5 text-slate-900 font-medium">{match.employerName}</dd>
          </div>
          <div>
            <dt className="font-semibold uppercase tracking-wide text-slate-500">Position</dt>
            <dd className="mt-0.5 text-slate-900 font-medium">{match.jobTitle}</dd>
          </div>
          <div>
            <dt className="font-semibold uppercase tracking-wide text-slate-500">Salary</dt>
            <dd className="mt-0.5 text-slate-900">{match.salaryDisplay}</dd>
          </div>
          <div>
            <dt className="font-semibold uppercase tracking-wide text-slate-500">
              Experience (Required)
            </dt>
            <dd className="mt-0.5 text-slate-900">{match.requiredExperience}</dd>
          </div>
          <div>
            <dt className="font-semibold uppercase tracking-wide text-slate-500">Visa</dt>
            <dd
              className={`mt-0.5 font-medium ${
                match.visaStatus === 'confirmed'
                  ? 'text-emerald-800'
                  : match.visaStatus === 'rejected'
                    ? 'text-red-700'
                    : 'text-amber-800'
              }`}
            >
              {visaText}
            </dd>
          </div>
          <div>
            <dt className="font-semibold uppercase tracking-wide text-slate-500">Nationality</dt>
            <dd
              className={`mt-0.5 font-medium ${
                match.nationalityStatus === 'confirmed'
                  ? 'text-emerald-800'
                  : match.nationalityStatus === 'restricted'
                    ? 'text-red-700'
                    : 'text-amber-800'
              }`}
            >
              {nationalityText}
            </dd>
          </div>
          <div>
            <dt className="font-semibold uppercase tracking-wide text-slate-500">Vacancy Status</dt>
            <dd className="mt-0.5 text-slate-900 font-medium">
              {match.vacancyVerificationStatus}
            </dd>
          </div>
          <div className="sm:col-span-2">
            <dt className="font-semibold uppercase tracking-wide text-slate-500">
              Qualification (Mandatory Requirements)
            </dt>
            <dd className="mt-0.5 text-slate-900">
              {match.mandatoryRequirements.length > 0
                ? match.mandatoryRequirements.join(' · ')
                : 'No mandatory requirements explicitly published'}
            </dd>
          </div>
        </dl>

        {/* Hard Eligibility Reasons if present */}
        {match.hardEligibilityReasons.length > 0 && (
          <div
            className={`border rounded-md p-3.5 text-xs space-y-1 ${
              match.hardEligibilityStatus === 'rejected'
                ? 'border-red-200 bg-red-50 text-red-900'
                : 'border-slate-200 bg-slate-50 text-slate-700'
            }`}
          >
            <div className="font-semibold">Hard Eligibility Screening Notes</div>
            <ul className="list-disc pl-4 space-y-0.5">
              {match.hardEligibilityReasons.map((reason, idx) => (
                <li key={idx}>{reason}</li>
              ))}
            </ul>
          </div>
        )}

        {/* Deterministic 6-Component Score Breakdown */}
        <div>
          <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-500 mb-2.5">
            Deterministic TypeScript Score Breakdown (30 / 25 / 15 / 15 / 10 / 5)
          </h4>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
            <ScoreMetricBar label="Skills" score={match.skillsScore} max={30} />
            <ScoreMetricBar label="Experience" score={match.experienceScore} max={25} />
            <ScoreMetricBar
              label="Education & Certifications"
              score={match.educationCertificationsScore}
              max={15}
            />
            <ScoreMetricBar
              label="Industry & Job Duties"
              score={match.industryDutiesScore}
              max={15}
            />
            <ScoreMetricBar
              label="Language & Digital Skills"
              score={match.languageDigitalScore}
              max={10}
            />
            <ScoreMetricBar
              label="Salary & Preferences"
              score={match.salaryPreferencesScore}
              max={5}
            />
          </div>
        </div>

        {/* Recommendation Banner */}
        <div className="border border-slate-200 bg-slate-50 rounded-md p-4">
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-slate-700">
            <Sparkles className="w-3.5 h-3.5 text-emerald-700" aria-hidden="true" />
            Why Suitable &amp; Recommendation
          </div>
          <p className="mt-1.5 text-sm text-slate-800 leading-relaxed">{match.recommendation}</p>
        </div>

        {/* Applicant-Specific Evidence (Why Suitable) & Gaps */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
          <ExplanationList
            title="Why Suitable — Qualifications"
            items={match.relevantApplicantQualifications}
            emptyLabel="No directly matched qualifications recorded."
            tone="positive"
          />
          <ExplanationList
            title="Why Suitable — Matching Experience"
            items={match.matchingExperience}
            emptyLabel="No matching role history identified yet."
            tone="positive"
          />
          <ExplanationList
            title="Why Suitable — Matching Skills"
            items={match.matchingSkills}
            emptyLabel="No exact skill token matches found."
            tone="neutral"
          />
          <ExplanationList
            title="Gaps (Missing Requirements)"
            items={match.missingRequirements}
            emptyLabel="No missing mandatory or stated requirements detected."
            tone={match.missingRequirements.length > 0 ? 'danger' : 'neutral'}
          />
          <ExplanationList
            title="Potential Weaknesses"
            items={match.potentialWeaknesses}
            emptyLabel="No specific profile weaknesses flagged."
            tone="warning"
          />
          <ExplanationList
            title="Eligibility Uncertainties (Never Auto-Approved)"
            items={match.eligibilityUncertainties}
            emptyLabel="No unresolved verification or visa uncertainties."
            tone={match.eligibilityUncertainties.length > 0 ? 'warning' : 'neutral'}
          />
        </div>

        {/* Original Job Evidence & Official Application Link */}
        <div className="border-t border-slate-200 pt-4 flex flex-col gap-3">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
            <span className="font-semibold uppercase tracking-wide text-slate-500">
              Application &amp; Original Job Evidence
            </span>
            <span className="tabular-nums">
              Last checked: {new Date(match.lastCheckedAt).toLocaleString()}
            </span>
          </div>

          <blockquote className="text-xs text-slate-700 bg-slate-50 border-l-2 border-slate-300 pl-3 py-2 italic">
            &ldquo;{match.sourceEvidence}&rdquo;
          </blockquote>

          <div className="flex flex-wrap items-center gap-3 pt-1">
            {safeApplyUrl && (
              <a
                href={safeApplyUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-emerald-700 hover:bg-emerald-800 rounded-md transition-colors"
              >
                Official Application Link
                <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
              </a>
            )}

            {safeSourceUrl ? (
              <a
                href={safeSourceUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-md transition-colors"
              >
                Original Vacancy Listing
                <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
              </a>
            ) : (
              <span className="inline-flex items-center gap-1 text-xs text-amber-700">
                <AlertTriangle className="w-3.5 h-3.5" aria-hidden="true" />
                Invalid source URL format
              </span>
            )}
          </div>
        </div>
      </div>
    </article>
  );
}
