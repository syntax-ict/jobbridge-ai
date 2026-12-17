import type {
  CareerMatchingSingleRequestInput,
  QaEvaluationRequestInput,
} from '../../src/shared/schemas.ts';
import type {
  QaCheckItem,
  QaCheckOutcome,
  QaDimensionSummary,
  QaEvaluationDimensionId,
  QaEvaluationReport,
} from '../../src/shared/types.ts';
import {
  calculateApplicantExperienceYears,
  evaluateCandidateAgainstVacancy,
} from './careerMatchingService.ts';
import {
  buildProseGuardrailContext,
  detectUngroundedCvProseClaims,
} from './cvTailoringService.ts';

const DIMENSION_META: Record<
  1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9,
  { id: QaEvaluationDimensionId; label: string }
> = {
  1: {
    id: 'vacancy_evidence_traceability',
    label: 'Vacancy Evidence & Source Traceability',
  },
  2: {
    id: 'job_status_freshness',
    label: 'Job Status & Freshness',
  },
  3: {
    id: 'applicant_qualification_accuracy',
    label: 'Applicant Qualification Accuracy',
  },
  4: {
    id: 'mandatory_requirement_compliance',
    label: 'Mandatory Requirement Compliance',
  },
  5: {
    id: 'match_scoring_accuracy',
    label: 'Match Scoring Accuracy',
  },
  6: {
    id: 'cv_factual_accuracy',
    label: 'CV Factual Accuracy',
  },
  7: {
    id: 'cover_letter_accuracy',
    label: 'Cover Letter Accuracy',
  },
  8: {
    id: 'application_authorization',
    label: 'Application Authorization',
  },
  9: {
    id: 'application_submission_evidence',
    label: 'Application Submission Evidence',
  },
};

function norm(val: string | undefined | null): string {
  return (val || '').trim().toLowerCase().replace(/\s+/g, ' ');
}

function tokenizeSimple(text: string): string[] {
  return Array.from(
    new Set(
      text
        .toLowerCase()
        .replace(/[^a-z0-9+#/.\s-]/g, ' ')
        .split(/[\s,/]+/)
        .map((t) => t.trim())
        .filter((t) => t.length >= 3)
    )
  );
}

function safeParseHostname(urlStr: string): string | null {
  try {
    return new URL(urlStr.trim()).hostname.toLowerCase();
  } catch {
    return null;
  }
}

function isSuspiciousOrInvalidUrl(urlStr: string): boolean {
  if (!/^https:\/\/.+$/i.test(urlStr.trim())) {
    return true;
  }
  const host = safeParseHostname(urlStr);
  if (!host) return true;
  if (
    host === 'localhost' ||
    host === '127.0.0.1' ||
    host === '0.0.0.0' ||
    host.endsWith('.local') ||
    host === 'example.com' ||
    host === 'example.org' ||
    host === 'example.net'
  ) {
    return true;
  }
  return false;
}

function domainMatchesSource(urlHost: string, registeredDomain: string): boolean {
  const cleanDomain = registeredDomain
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, '')
    .split('/')[0];
  if (!cleanDomain) return false;
  return urlHost === cleanDomain || urlHost.endsWith(`.${cleanDomain}`);
}

function parseIsoTimestampMs(raw: string | undefined): number | null {
  if (!raw || !raw.trim()) return null;
  const ms = Date.parse(raw.trim());
  return Number.isNaN(ms) ? null : ms;
}

function computeAgeYearsFromDob(dob: string, nowDate: Date): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dob.trim());
  if (!m) return null;
  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  const utcNowYear = nowDate.getUTCFullYear();
  const utcNowMonth = nowDate.getUTCMonth() + 1;
  const utcNowDay = nowDate.getUTCDate();
  let age = utcNowYear - year;
  if (utcNowMonth < month || (utcNowMonth === month && utcNowDay < day)) {
    age -= 1;
  }
  return age;
}

function parseYearMonthComparable(raw: string | undefined): string | null {
  if (!raw || !raw.trim()) return null;
  const m = /^(\d{4})(?:-(\d{2}))?/.exec(raw.trim());
  if (!m) return null;
  return `${m[1]}-${m[2] || '01'}`;
}

export function evaluateJobbridgeQualityAssurance(
  rawInput: QaEvaluationRequestInput,
  nowDate: Date = new Date()
): QaEvaluationReport {
  // Deep-clone read-only snapshot so caller data is never mutated
  const input = structuredClone(rawInput);
  const nowIso = nowDate.toISOString();
  const nowDayIso = nowIso.slice(0, 10);
  const nowYearMonth = nowIso.slice(0, 7);

  const checks: QaCheckItem[] = [];
  const pushCheck = (
    dimensionNumber: 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9,
    id: string,
    title: string,
    status: QaCheckOutcome,
    detail: string,
    evidenceReferences: string[] = [],
    recommendedCorrection?: string
  ) => {
    const meta = DIMENSION_META[dimensionNumber];
    checks.push({
      id,
      dimensionNumber,
      dimensionId: meta.id,
      dimensionLabel: meta.label,
      title,
      status,
      detail,
      evidenceReferences: Array.from(new Set(evidenceReferences.filter(Boolean))),
      ...(recommendedCorrection ? { recommendedCorrection } : {}),
    });
  };

  const { job, jobSource, verification, applicantProfile, savedMatch, tailoredCv, coverLetter, application } =
    input;

  // =========================================================================
  // 1. VACANCY EVIDENCE AND SOURCE TRACEABILITY
  // =========================================================================
  const sourceHost = safeParseHostname(job.sourceUrl);
  const applyHost = safeParseHostname(job.officialApplicationUrl);
  const invalidUrls =
    isSuspiciousOrInvalidUrl(job.sourceUrl) || isSuspiciousOrInvalidUrl(job.officialApplicationUrl);

  if (invalidUrls || !sourceHost || !applyHost) {
    pushCheck(
      1,
      'qa_1_https_urls',
      'HTTPS Original & Official Application URLs',
      'fail',
      'Vacancy sourceUrl or officialApplicationUrl is missing HTTPS or uses an untrusted/placeholder domain.',
      [`job:${job.id}`, `sourceUrl:${job.sourceUrl}`, `applyUrl:${job.officialApplicationUrl}`],
      'Replace invalid or non-HTTPS URLs with the genuine employer HTTPS vacancy and application URLs.'
    );
  } else {
    pushCheck(
      1,
      'qa_1_https_urls',
      'HTTPS Original & Official Application URLs',
      'pass',
      `Both original source URL (${sourceHost}) and official application URL (${applyHost}) use valid HTTPS domains.`,
      [`sourceUrl:${job.sourceUrl}`, `applyUrl:${job.officialApplicationUrl}`]
    );
  }

  const evidenceClean = norm(job.sourceEvidence);
  if (
    evidenceClean.length < 10 ||
    ['n/a', 'none', 'no evidence', 'tbd', 'unknown'].includes(evidenceClean)
  ) {
    pushCheck(
      1,
      'qa_1_source_evidence',
      'Preserved Vacancy Citation Evidence',
      'fail',
      'Vacancy lacks concrete quoted citation evidence (sourceEvidence is empty or generic).',
      [`job:${job.id}`],
      'Re-extract the vacancy from the live official webpage and store verbatim sourceEvidence.'
    );
  } else {
    pushCheck(
      1,
      'qa_1_source_evidence',
      'Preserved Vacancy Citation Evidence',
      'pass',
      'Vacancy preserves non-empty source citation evidence.',
      [`sourceEvidence:${job.sourceEvidence.slice(0, 140)}`]
    );
  }

  if (jobSource) {
    if (jobSource.status === 'revoked') {
      pushCheck(
        1,
        'qa_1_source_registry',
        'Registered Job Source Authorization',
        'fail',
        `Linked source "${jobSource.name}" (${jobSource.id}) has status "revoked".`,
        [`jobSource:${jobSource.id}`, `domain:${jobSource.domain}`],
        'Archive vacancies from revoked sources or re-verify directly on an active official employer domain.'
      );
    } else if (sourceHost && !domainMatchesSource(sourceHost, jobSource.domain)) {
      pushCheck(
        1,
        'qa_1_source_registry',
        'Registered Job Source Authorization',
        'fail',
        `Vacancy URL host (${sourceHost}) does not match registered source domain (${jobSource.domain}).`,
        [`jobSource:${jobSource.id}`, `sourceUrl:${job.sourceUrl}`],
        'Verify domain ownership; do not trust mismatched third-party hosts claiming to represent the employer.'
      );
    } else if (jobSource.status === 'paused') {
      pushCheck(
        1,
        'qa_1_source_registry',
        'Registered Job Source Authorization',
        'warning',
        `Linked source "${jobSource.name}" is currently paused.`,
        [`jobSource:${jobSource.id}`],
        'Confirm with an administrator whether this paused source should be re-enabled or archived.'
      );
    } else {
      pushCheck(
        1,
        'qa_1_source_registry',
        'Registered Job Source Authorization',
        'pass',
        `Vacancy traces cleanly to active source "${jobSource.name}" (${jobSource.domain}).`,
        [`jobSource:${jobSource.id}`, `domain:${jobSource.domain}`]
      );
    }
  } else if (job.sourceId !== 'google_search_grounding' && job.sourceId !== 'admin_imported_url') {
    pushCheck(
      1,
      'qa_1_source_registry',
      'Registered Job Source Authorization',
      'warning',
      `Registered source metadata for sourceId "${job.sourceId}" was not supplied or is missing.`,
      [`sourceId:${job.sourceId}`],
      'Attach the active /job_sources record or verify the vacancy via an active registered source.'
    );
  }

  const isSearchOnlyTier = verification?.evidenceSourceTier === 'search_result_only';
  const searchOnlyEvidence =
    isSearchOnlyTier || (job.discoveryAdapter === 'google_search_grounding' && !verification);
  if (searchOnlyEvidence) {
    pushCheck(
      1,
      'qa_1_verification_corroboration',
      '12-Point Direct Evidence Corroboration',
      job.verificationStatus === 'verified' ? 'fail' : 'warning',
      'Vacancy relies only on search grounding without a completed direct employer page or official source verification audit.',
      [`adapter:${job.discoveryAdapter}`, ...(verification ? [`verification:${verification.id}`] : [])],
      'Run the 12-point Job Verification Engine against the original employer webpage before treating this vacancy as verified.'
    );
  } else if (verification?.employerStatus === 'rejected' || verification?.overallVerdict === 'rejected') {
    pushCheck(
      1,
      'qa_1_verification_corroboration',
      '12-Point Direct Evidence Corroboration',
      'fail',
      '12-point verification marked employer authenticity or overall verdict as rejected.',
      [`verification:${verification.id}`, `verdict:${verification.overallVerdict}`],
      'Archive the vacancy immediately and exclude it from recommendations and applications.'
    );
  } else if (verification) {
    pushCheck(
      1,
      'qa_1_verification_corroboration',
      '12-Point Direct Evidence Corroboration',
      'pass',
      `Corroborated via 12-point audit (${verification.id}) using ${verification.evidenceSourceTier || 'verified source'} evidence.`,
      [`verification:${verification.id}`, `lastVerifiedAt:${verification.lastVerifiedAt}`]
    );
  } else {
    pushCheck(
      1,
      'qa_1_verification_corroboration',
      '12-Point Direct Evidence Corroboration',
      'warning',
      'No saved 12-point /job_verifications record was found for this vacancy.',
      [`job:${job.id}`],
      'Run 12-point verification to record overseas, nationality, and visa sponsorship evidence before applying.'
    );
  }

  // =========================================================================
  // 2. JOB STATUS AND FRESHNESS
  // =========================================================================
  if (norm(job.emirate) !== 'dubai' || !norm(job.location)) {
    pushCheck(
      2,
      'qa_2_dubai_location',
      'Dubai Emirate Location Scope',
      'fail',
      `Vacancy emirate/location ("${job.emirate} / ${job.location}") does not confirm Dubai employment.`,
      [`job:${job.id}`, `location:${job.location}`],
      'Exclude non-Dubai listings or correct the verified Dubai work location.'
    );
  } else {
    pushCheck(
      2,
      'qa_2_dubai_location',
      'Dubai Emirate Location Scope',
      'pass',
      `Confirmed Dubai vacancy location: ${job.location}.`,
      [`location:${job.location}`]
    );
  }

  if (job.verificationStatus === 'archived') {
    pushCheck(
      2,
      'qa_2_verification_status',
      'Directory Verification Status',
      'fail',
      'Vacancy verificationStatus is "archived" (expired, duplicate, or rejected) and must not be active for applications.',
      [`job:${job.id}`, `status:${job.verificationStatus}`],
      'Select an active verified vacancy instead of an archived listing.'
    );
  } else if (job.verificationStatus === 'under_review') {
    pushCheck(
      2,
      'qa_2_verification_status',
      'Directory Verification Status',
      'warning',
      'Vacancy is still "under_review" and awaits administrator verification approval.',
      [`job:${job.id}`, `status:${job.verificationStatus}`],
      'Complete administrator verification before ranking in Top 10 or initiating an application.'
    );
  } else {
    pushCheck(
      2,
      'qa_2_verification_status',
      'Directory Verification Status',
      'pass',
      'Vacancy verificationStatus is "verified".',
      [`job:${job.id}`, `status:${job.verificationStatus}`]
    );
  }

  const postingMs = parseIsoTimestampMs(job.postingDate);
  const closingMs = parseIsoTimestampMs(job.closingDate);
  if (job.postingDate && job.closingDate && postingMs !== null && closingMs !== null && closingMs < postingMs) {
    pushCheck(
      2,
      'qa_2_closing_freshness',
      'Posting & Closing Date Validity',
      'fail',
      `Closing date (${job.closingDate}) is earlier than posting date (${job.postingDate}).`,
      [`postingDate:${job.postingDate}`, `closingDate:${job.closingDate}`],
      'Re-inspect the original vacancy page to extract accurate posting and closing dates.'
    );
  } else if (job.closingDate && job.closingDate.slice(0, 10) < nowDayIso) {
    pushCheck(
      2,
      'qa_2_closing_freshness',
      'Posting & Closing Date Validity',
      'fail',
      `Vacancy expired on ${job.closingDate} (evaluated as of ${nowDayIso}).`,
      [`closingDate:${job.closingDate}`, `evaluatedAsOf:${nowDayIso}`],
      'Archive this expired vacancy and exclude it from Top 10 recommendations.'
    );
  } else if (!job.closingDate) {
    pushCheck(
      2,
      'qa_2_closing_freshness',
      'Posting & Closing Date Validity',
      'warning',
      'No closing date was published on the vacancy record; verify listing remains open on the employer portal.',
      [`job:${job.id}`],
      'Check the live employer page before investing time in tailoring documents.'
    );
  } else {
    pushCheck(
      2,
      'qa_2_closing_freshness',
      'Posting & Closing Date Validity',
      'pass',
      `Closing date (${job.closingDate}) is current relative to ${nowDayIso}.`,
      [`closingDate:${job.closingDate}`]
    );
  }

  const lastCheckedMs = parseIsoTimestampMs(job.lastCheckedAt);
  if (lastCheckedMs === null) {
    pushCheck(
      2,
      'qa_2_last_checked',
      'Freshness of Last Vacancy Check',
      'fail',
      `Invalid or missing lastCheckedAt timestamp ("${job.lastCheckedAt}").`,
      [`lastCheckedAt:${job.lastCheckedAt}`],
      'Re-run vacancy inspection or 12-point verification to record a fresh check timestamp.'
    );
  } else {
    const ageDays = Math.floor((nowDate.getTime() - lastCheckedMs) / (1000 * 60 * 60 * 24));
    if (ageDays > 14) {
      pushCheck(
        2,
        'qa_2_last_checked',
        'Freshness of Last Vacancy Check',
        'fail',
        `Vacancy was last checked ${ageDays} days ago (${job.lastCheckedAt}), exceeding the 14-day freshness limit.`,
        [`lastCheckedAt:${job.lastCheckedAt}`],
        'Run 12-point verification again to confirm the vacancy is still active on the employer portal.'
      );
    } else if (ageDays > 7) {
      pushCheck(
        2,
        'qa_2_last_checked',
        'Freshness of Last Vacancy Check',
        'warning',
        `Vacancy was last checked ${ageDays} days ago (${job.lastCheckedAt}); re-verification is advisable.`,
        [`lastCheckedAt:${job.lastCheckedAt}`],
        'Run a quick 12-point verification refresh before submitting an application.'
      );
    } else {
      pushCheck(
        2,
        'qa_2_last_checked',
        'Freshness of Last Vacancy Check',
        'pass',
        `Vacancy freshness verified (${Math.max(0, ageDays)} day(s) since last check).`,
        [`lastCheckedAt:${job.lastCheckedAt}`]
      );
    }
  }

  // =========================================================================
  // 3. APPLICANT QUALIFICATION ACCURACY
  // =========================================================================
  if (!applicantProfile) {
    pushCheck(
      3,
      'qa_3_profile_presence',
      'Confirmed Applicant Profile Availability',
      'warning',
      'Applicant profile & credential records were not supplied (e.g., admin privacy isolation mode). Qualification & document checks cannot evaluate private profile claims.',
      [`job:${job.id}`],
      'Have the applicant run QA Evaluator from their authenticated session for end-to-end credential and CV validation.'
    );
  } else {
    const dobAge = applicantProfile.dateOfBirth
      ? computeAgeYearsFromDob(applicantProfile.dateOfBirth, nowDate)
      : null;
    const ageFailed =
      !applicantProfile.isAdultConfirmed ||
      (typeof applicantProfile.ageYearsAtVerification === 'number' &&
        applicantProfile.ageYearsAtVerification < 18) ||
      (dobAge !== null && dobAge < 18);

    if (ageFailed) {
      pushCheck(
        3,
        'qa_3_adult_eligibility',
        '18+ Adult Eligibility Integrity',
        'fail',
        'Applicant fails confirmed 18+ adult eligibility verification.',
        [
          `isAdultConfirmed:${String(applicantProfile.isAdultConfirmed)}`,
          ...(dobAge !== null ? [`recomputedAgeYears:${dobAge}`] : []),
        ],
        'JOBBRIDGE AI strictly serves confirmed adults aged 18+. Applicant eligibility must be verified before matching or applications.'
      );
    } else {
      pushCheck(
        3,
        'qa_3_adult_eligibility',
        '18+ Adult Eligibility Integrity',
        'pass',
        'Applicant meets confirmed 18+ adult eligibility requirements.',
        [
          `applicantUid:${applicantProfile.uid}`,
          ...(dobAge !== null ? [`recomputedAgeYears:${dobAge}`] : []),
        ]
      );
    }

    // Employment chronology check
    const expDateIssues: string[] = [];
    const seenExpKeys = new Set<string>();
    const duplicateExps: string[] = [];
    for (const exp of applicantProfile.experiences) {
      const startYm = parseYearMonthComparable(exp.startDate);
      const endYm = parseYearMonthComparable(exp.endDate);
      if (!startYm) {
        expDateIssues.push(`Missing/invalid startDate on ${exp.jobTitle} at ${exp.employer}`);
      } else {
        if (startYm > nowYearMonth) {
          expDateIssues.push(`Future startDate (${exp.startDate}) on ${exp.jobTitle} at ${exp.employer}`);
        }
        if (!exp.isCurrent && endYm && endYm < startYm) {
          expDateIssues.push(`endDate (${exp.endDate}) precedes startDate (${exp.startDate}) at ${exp.employer}`);
        }
      }
      const key = `${norm(exp.employer)}|${norm(exp.jobTitle)}|${norm(exp.startDate)}`;
      if (seenExpKeys.has(key)) {
        duplicateExps.push(`${exp.jobTitle} at ${exp.employer}`);
      } else {
        seenExpKeys.add(key);
      }
    }

    // Education chronology check
    const eduDateIssues: string[] = [];
    for (const edu of applicantProfile.educations) {
      const startYm = parseYearMonthComparable(edu.startDate);
      const gradYm = parseYearMonthComparable(edu.graduationDate);
      if (startYm && gradYm && gradYm < startYm) {
        eduDateIssues.push(`graduationDate (${edu.graduationDate}) precedes startDate (${edu.startDate}) at ${edu.institution}`);
      }
    }

    if (expDateIssues.length > 0 || eduDateIssues.length > 0) {
      pushCheck(
        3,
        'qa_3_chronology_accuracy',
        'Qualification & Employment Date Consistency',
        'fail',
        [...expDateIssues, ...eduDateIssues].join('; '),
        [`applicantUid:${applicantProfile.uid}`],
        'Applicant should correct inverted or invalid dates in Profile & Credentials before generating a CV or applying.'
      );
    } else if (duplicateExps.length > 0) {
      pushCheck(
        3,
        'qa_3_chronology_accuracy',
        'Qualification & Employment Date Consistency',
        'warning',
        `Potential duplicate employment entry detected: ${duplicateExps.join(', ')}.`,
        [`applicantUid:${applicantProfile.uid}`],
        'Remove duplicate work history entries in Profile & Credentials so years-of-experience calculations are not inflated.'
      );
    } else {
      pushCheck(
        3,
        'qa_3_chronology_accuracy',
        'Qualification & Employment Date Consistency',
        'pass',
        `Checked ${applicantProfile.educations.length} education record(s) and ${applicantProfile.experiences.length} experience record(s) with consistent dates.`,
        [`educations:${applicantProfile.educations.length}`, `experiences:${applicantProfile.experiences.length}`]
      );
    }

    if (
      applicantProfile.educations.length === 0 &&
      applicantProfile.experiences.length === 0 &&
      applicantProfile.skills.length === 0
    ) {
      pushCheck(
        3,
        'qa_3_evidence_completeness',
        'Structured Credential Completeness',
        'fail',
        'Applicant profile contains zero education/TVET entries, zero experience records, and zero skills.',
        [`applicantUid:${applicantProfile.uid}`],
        'Add verified TVET/academic qualifications, work history, or skills in Profile & Credentials.'
      );
    } else if (
      typeof applicantProfile.profileCompletionPercent === 'number' &&
      applicantProfile.profileCompletionPercent < 60
    ) {
      pushCheck(
        3,
        'qa_3_evidence_completeness',
        'Structured Credential Completeness',
        'warning',
        `Profile completion is ${applicantProfile.profileCompletionPercent}% (< 60%), which may lower matching accuracy.`,
        [`profileCompletionPercent:${applicantProfile.profileCompletionPercent}`],
        'Complete remaining sections in Profile & Credentials (passport status, salary expectation, skills, and work history).'
      );
    } else {
      pushCheck(
        3,
        'qa_3_evidence_completeness',
        'Structured Credential Completeness',
        'pass',
        `Profile holds confirmed credentials (${applicantProfile.educations.length} education, ${applicantProfile.experiences.length} experience, ${applicantProfile.skills.length} skills).`,
        [`applicantUid:${applicantProfile.uid}`]
      );
    }
  }

  // =========================================================================
  // 4 & 5. MANDATORY REQUIREMENT COMPLIANCE & MATCH SCORING ACCURACY
  // =========================================================================
  let deterministicEval = null;
  if (applicantProfile) {
    const normalizedApplicantForMatch: CareerMatchingSingleRequestInput['applicantProfile'] = {
      uid: applicantProfile.uid,
      displayName: applicantProfile.displayName,
      nationality: applicantProfile.nationality,
      currentCountry: applicantProfile.currentCountry,
      currentCity: applicantProfile.currentCity,
      targetDubaiSector: applicantProfile.targetDubaiSector,
      desiredJobCategories: applicantProfile.desiredJobCategories,
      salaryExpectationAed: applicantProfile.salaryExpectationAed,
      preferredLocation: applicantProfile.preferredLocation,
      relocationReadiness: applicantProfile.relocationReadiness,
      availability: applicantProfile.availability,
      workAuthorizationStatus: applicantProfile.workAuthorizationStatus,
      experienceLevel: applicantProfile.experienceLevel,
      passportStatus: applicantProfile.passportStatus,
      portfolioUrl: applicantProfile.portfolioUrl,
      isAdultConfirmed: true,
      educations: applicantProfile.educations,
      experiences: applicantProfile.experiences,
      skills: applicantProfile.skills,
    };

    const normalizedVacancyForMatch: CareerMatchingSingleRequestInput['vacancy'] = {
      id: job.id,
      title: job.title,
      employerName: job.employerName,
      location: job.location,
      sector: job.sector,
      sourceName: job.sourceName,
      verificationStatus: job.verificationStatus,
      sourceUrl: /^https:\/\/.+$/i.test(job.sourceUrl) ? job.sourceUrl : 'https://invalid.local',
      officialApplicationUrl: /^https:\/\/.+$/i.test(job.officialApplicationUrl)
        ? job.officialApplicationUrl
        : 'https://invalid.local',
      description: job.description.length >= 10 ? job.description : `${job.title} description`,
      mandatoryRequirements: job.mandatoryRequirements,
      preferredQualifications: job.preferredQualifications,
      experienceRequirements: job.experienceRequirements,
      salaryAedRange: job.salaryAedRange,
      postingDate: job.postingDate,
      closingDate: job.closingDate,
      requiredSkills: job.requiredSkills,
      sourceEvidence: job.sourceEvidence.length >= 10 ? job.sourceEvidence : 'Unverified listing',
      healthcareLicensingCheck: job.healthcareLicensingCheck,
      lastCheckedAt: job.lastCheckedAt,
    };

    deterministicEval = evaluateCandidateAgainstVacancy(
      {
        applicantProfile: normalizedApplicantForMatch,
        vacancy: normalizedVacancyForMatch,
        ...(verification ? { verification } : {}),
      },
      nowDate
    );

    // Dimension 4: Mandatory Requirement Compliance
    if (deterministicEval.hardEligibilityStatus === 'rejected') {
      pushCheck(
        4,
        'qa_4_hard_eligibility',
        'Mandatory Hard Eligibility Gates',
        'fail',
        `Candidate demonstrably fails mandatory requirements: ${deterministicEval.hardEligibilityReasons.join(' | ')}`,
        [`job:${job.id}`, ...deterministicEval.hardEligibilityReasons],
        'Do not apply for this vacancy until mandatory credentials/licenses are legitimately held and verified.'
      );
    } else if (deterministicEval.hardEligibilityStatus === 'eligible_with_uncertainties') {
      pushCheck(
        4,
        'qa_4_hard_eligibility',
        'Mandatory Hard Eligibility Gates',
        'warning',
        `Mandatory technical rules passed${deterministicEval.vocationalDegreeExemptionApplied ? ' (vocational equivalence respected)' : ''}, but eligibility uncertainties remain: ${deterministicEval.explanation.eligibilityUncertainties.join(' | ')}`,
        [`job:${job.id}`, ...deterministicEval.explanation.eligibilityUncertainties],
        'Confirm visa sponsorship and Ethiopian/overseas applicant acceptance directly with the employer before applying.'
      );
    } else {
      pushCheck(
        4,
        'qa_4_hard_eligibility',
        'Mandatory Hard Eligibility Gates',
        'pass',
        `Confirmed eligible against mandatory requirements${deterministicEval.vocationalDegreeExemptionApplied ? ' (vocational credentials recognized without unfair degree rejection)' : ''}.`,
        [`job:${job.id}`, `eligibilityLabel:${deterministicEval.eligibilityLabel}`]
      );
    }

    // Dimension 5: Match Scoring Accuracy
    const sb = deterministicEval.scoreBreakdown;
    const expectedSum =
      sb.skillsScore +
      sb.experienceScore +
      sb.educationCertificationsScore +
      sb.industryDutiesScore +
      sb.languageDigitalScore +
      sb.salaryPreferencesScore;
    const withinBounds =
      sb.skillsScore >= 0 &&
      sb.skillsScore <= 30 &&
      sb.experienceScore >= 0 &&
      sb.experienceScore <= 25 &&
      sb.educationCertificationsScore >= 0 &&
      sb.educationCertificationsScore <= 15 &&
      sb.industryDutiesScore >= 0 &&
      sb.industryDutiesScore <= 15 &&
      sb.languageDigitalScore >= 0 &&
      sb.languageDigitalScore <= 10 &&
      sb.salaryPreferencesScore >= 0 &&
      sb.salaryPreferencesScore <= 5 &&
      expectedSum === sb.totalScore;

    if (!withinBounds) {
      pushCheck(
        5,
        'qa_5_formula_bounds',
        'Deterministic 30/25/15/15/10/5 Scoring Bounds',
        'fail',
        'Deterministic scoring weights exceeded bounds or failed sum check.',
        [`totalScore:${sb.totalScore}`],
        'Inspect careerMatchingService weights so sub-scores strictly sum to totalScore (0..100).'
      );
    } else {
      pushCheck(
        5,
        'qa_5_formula_bounds',
        'Deterministic 30/25/15/15/10/5 Scoring Bounds',
        'pass',
        `Deterministic formula verified: ${sb.skillsScore}/30 + ${sb.experienceScore}/25 + ${sb.educationCertificationsScore}/15 + ${sb.industryDutiesScore}/15 + ${sb.languageDigitalScore}/10 + ${sb.salaryPreferencesScore}/5 = ${sb.totalScore}/100.`,
        [`deterministicScore:${sb.totalScore}`]
      );
    }

    if (savedMatch) {
      const savedSum =
        savedMatch.skillsScore +
        savedMatch.experienceScore +
        savedMatch.educationCertificationsScore +
        savedMatch.industryDutiesScore +
        savedMatch.languageDigitalScore +
        savedMatch.salaryPreferencesScore;

      const diffs: string[] = [];
      if (savedMatch.jobId !== job.id) {
        diffs.push(`jobId (${savedMatch.jobId} != ${job.id})`);
      }
      if (savedSum !== savedMatch.totalScore) {
        diffs.push(`arithmetic sum (${savedSum} != ${savedMatch.totalScore})`);
      }
      if (savedMatch.skillsScore !== sb.skillsScore) {
        diffs.push(`skillsScore (${savedMatch.skillsScore} vs expected ${sb.skillsScore})`);
      }
      if (savedMatch.experienceScore !== sb.experienceScore) {
        diffs.push(`experienceScore (${savedMatch.experienceScore} vs expected ${sb.experienceScore})`);
      }
      if (savedMatch.educationCertificationsScore !== sb.educationCertificationsScore) {
        diffs.push(
          `educationScore (${savedMatch.educationCertificationsScore} vs expected ${sb.educationCertificationsScore})`
        );
      }
      if (savedMatch.industryDutiesScore !== sb.industryDutiesScore) {
        diffs.push(`industryDutiesScore (${savedMatch.industryDutiesScore} vs expected ${sb.industryDutiesScore})`);
      }
      if (savedMatch.languageDigitalScore !== sb.languageDigitalScore) {
        diffs.push(`languageDigitalScore (${savedMatch.languageDigitalScore} vs expected ${sb.languageDigitalScore})`);
      }
      if (savedMatch.salaryPreferencesScore !== sb.salaryPreferencesScore) {
        diffs.push(
          `salaryPreferencesScore (${savedMatch.salaryPreferencesScore} vs expected ${sb.salaryPreferencesScore})`
        );
      }
      if (
        deterministicEval.hardEligibilityStatus === 'rejected' &&
        typeof savedMatch.rankPosition === 'number'
      ) {
        diffs.push(`rejected candidate improperly ranked at Top 10 position #${savedMatch.rankPosition}`);
      }
      if (
        savedMatch.hardEligibilityStatus === 'eligible_confirmed' &&
        savedMatch.eligibilityUncertainties.length > 0
      ) {
        diffs.push('unknown eligibility uncertainties mislabeled as eligible_confirmed');
      }
      if (savedMatch.sourceUrl !== job.sourceUrl || savedMatch.officialApplicationUrl !== job.officialApplicationUrl) {
        diffs.push('stored match evidence URLs do not match canonical job record');
      }

      if (diffs.length > 0) {
        pushCheck(
          5,
          'qa_5_saved_match_reconciliation',
          'Saved Match vs Deterministic Calculation Audit',
          'fail',
          `Stored /job_matches record (${savedMatch.id}) diverges from live deterministic evaluation: ${diffs.join('; ')}.`,
          [`jobMatch:${savedMatch.id}`, `job:${job.id}`],
          'Re-run Top 10 Career Matching to recompute and overwrite stale or inconsistent /job_matches scores.'
        );
      } else {
        pushCheck(
          5,
          'qa_5_saved_match_reconciliation',
          'Saved Match vs Deterministic Calculation Audit',
          'pass',
          `Saved /job_matches record (${savedMatch.id}) matches deterministic calculation (${sb.totalScore}%) and preserves exact evidence URLs.`,
          [`jobMatch:${savedMatch.id}`, `matchedAt:${savedMatch.matchedAt}`]
        );
      }
    } else {
      pushCheck(
        5,
        'qa_5_saved_match_reconciliation',
        'Saved Match vs Deterministic Calculation Audit',
        'warning',
        `No saved /job_matches record was attached; live read-only deterministic score computed as ${sb.totalScore}%.`,
        [`job:${job.id}`, `deterministicScore:${sb.totalScore}`],
        'Run Career Matching in Compatibility & Top 10 to persist the scored breakdown before application.'
      );
    }
  } else {
    pushCheck(
      4,
      'qa_4_hard_eligibility',
      'Mandatory Hard Eligibility Gates',
      'warning',
      'Mandatory requirement compliance requires applicant profile credentials and was skipped in vacancy-only mode.',
      [`job:${job.id}`]
    );
    pushCheck(
      5,
      'qa_5_formula_bounds',
      'Deterministic 30/25/15/15/10/5 Scoring Bounds',
      'warning',
      'Match scoring accuracy requires applicant profile credentials and was skipped in vacancy-only mode.',
      [`job:${job.id}`]
    );
  }

  // =========================================================================
  // 6. CV FACTUAL ACCURACY
  // =========================================================================
  if (!applicantProfile) {
    pushCheck(
      6,
      'qa_6_cv_truthfulness',
      'CV Factual Grounding & Date Preservation',
      'warning',
      'Private CV content and profile records are withheld from non-owner review.',
      [`job:${job.id}`]
    );
  } else if (tailoredCv) {
    const cvIssues: string[] = [];

    if (norm(tailoredCv.header.fullName) !== norm(applicantProfile.fullName)) {
      cvIssues.push(`Header fullName ("${tailoredCv.header.fullName}") differs from confirmed profile ("${applicantProfile.fullName}")`);
    }
    if (norm(tailoredCv.header.email) !== norm(applicantProfile.email)) {
      cvIssues.push('Header email differs from confirmed profile');
    }
    if (norm(tailoredCv.header.nationality) !== norm(applicantProfile.nationality)) {
      cvIssues.push('Header nationality differs from confirmed profile');
    }

    // Verify zero invented jobs and exact date preservation
    for (const cvExp of tailoredCv.workExperience) {
      const matchedExp = applicantProfile.experiences.find(
        (e) => norm(e.employer) === norm(cvExp.employer) && norm(e.jobTitle) === norm(cvExp.jobTitle)
      );
      if (!matchedExp) {
        cvIssues.push(`Unconfirmed employment entry in CV: "${cvExp.jobTitle}" at "${cvExp.employer}"`);
      } else {
        if (norm(cvExp.startDate) !== norm(matchedExp.startDate)) {
          cvIssues.push(
            `Modified startDate on ${cvExp.employer} (${cvExp.startDate} vs confirmed ${matchedExp.startDate})`
          );
        }
        if (Boolean(cvExp.isCurrent) !== Boolean(matchedExp.isCurrent)) {
          cvIssues.push(`Modified isCurrent flag on ${cvExp.employer}`);
        }
        if (!matchedExp.isCurrent && norm(cvExp.endDate) !== norm(matchedExp.endDate)) {
          cvIssues.push(
            `Modified endDate on ${cvExp.employer} (${cvExp.endDate || 'none'} vs confirmed ${matchedExp.endDate || 'none'})`
          );
        }
      }
    }

    // Verify zero invented education
    for (const cvEdu of tailoredCv.education) {
      const matchedEdu = applicantProfile.educations.find(
        (ed) =>
          norm(ed.institution) === norm(cvEdu.institution) &&
          norm(ed.qualification) === norm(cvEdu.qualification)
      );
      if (!matchedEdu) {
        cvIssues.push(`Unconfirmed education entry in CV: "${cvEdu.qualification}" at "${cvEdu.institution}"`);
      } else if (norm(cvEdu.startDate) !== norm(matchedEdu.startDate)) {
        cvIssues.push(`Modified education startDate at ${cvEdu.institution}`);
      }
    }

    // Build ground-truth corpus for skills/certs
    const confirmedCorpusText = [
      applicantProfile.targetDubaiSector,
      ...applicantProfile.desiredJobCategories,
      ...applicantProfile.educations.map((e) => `${e.educationCategory} ${e.qualification} ${e.fieldOfStudy} ${e.institution}`),
      ...applicantProfile.experiences.map(
        (ex) => `${ex.jobTitle} ${ex.employer} ${ex.industry} ${ex.responsibilitiesSummary} ${ex.achievements || ''} ${(ex.toolsAndSystems ?? []).join(' ')}`
      ),
      ...applicantProfile.skills.map((s) => `${s.name} ${s.category} ${s.issuingBody || ''}`),
      ...applicantProfile.projects.map((p) => `${p.title} ${p.description} ${p.technologies.join(' ')}`),
      input.originalCvExcerpt || '',
    ].join(' | ');
    const confirmedLower = confirmedCorpusText.toLowerCase();
    const confirmedTokenSet = new Set(tokenizeSimple(confirmedCorpusText));

    const isGrounded = (phrase: string): boolean => {
      const p = norm(phrase);
      if (!p) return false;
      if (confirmedLower.includes(p)) return true;
      const tokens = tokenizeSimple(p);
      if (tokens.length === 0) return false;
      const hits = tokens.filter((t) => confirmedTokenSet.has(t));
      return tokens.length === 1 ? hits.length === 1 : hits.length >= Math.ceil(tokens.length * 0.65);
    };

    for (const sk of tailoredCv.technicalSkills) {
      if (!isGrounded(sk)) {
        cvIssues.push(`Unconfirmed technical skill in CV: "${sk}"`);
      }
    }
    for (const cert of tailoredCv.certifications) {
      if (!isGrounded(cert.name)) {
        cvIssues.push(`Unconfirmed certification in CV: "${cert.name}"`);
      }
    }
    const proseCtx = {
      ...buildProseGuardrailContext(applicantProfile, confirmedLower),
      confirmedYears: calculateApplicantExperienceYears(applicantProfile.experiences, nowDate),
    };

    for (const violation of detectUngroundedCvProseClaims(tailoredCv.header.targetTitle, proseCtx)) {
      cvIssues.push(`Ungrounded claim in CV targetTitle: ${violation}`);
    }
    for (const violation of detectUngroundedCvProseClaims(tailoredCv.professionalSummary, proseCtx)) {
      cvIssues.push(`Ungrounded claim in CV professional summary: ${violation}`);
    }
    for (const expItem of tailoredCv.workExperience) {
      for (const bullet of expItem.bulletPoints) {
        for (const violation of detectUngroundedCvProseClaims(bullet, proseCtx)) {
          cvIssues.push(`Ungrounded claim in ${expItem.employer} bullet: ${violation}`);
        }
      }
    }
    for (const ach of tailoredCv.professionalAchievements) {
      if (!isGrounded(ach)) {
        cvIssues.push(`Unconfirmed achievement in CV: "${ach}"`);
      }
      for (const violation of detectUngroundedCvProseClaims(ach, proseCtx)) {
        cvIssues.push(`Ungrounded claim in CV achievement: ${violation}`);
      }
    }

    if (cvIssues.length > 0) {
      pushCheck(
        6,
        'qa_6_cv_truthfulness',
        'CV Factual Grounding & Date Preservation',
        'fail',
        `CV factual audit failed: ${Array.from(new Set(cvIssues)).join('; ')}.`,
        [`applicantUid:${applicantProfile.uid}`, `job:${job.id}`],
        'Edit or regenerate the tailored CV so every date, employer, qualification, certificate, and skill matches confirmed profile records.'
      );
    } else {
      pushCheck(
        6,
        'qa_6_cv_truthfulness',
        'CV Factual Grounding & Date Preservation',
        'pass',
        `Verified ${tailoredCv.workExperience.length} work experience entry(ies), ${tailoredCv.education.length} education entry(ies), ${tailoredCv.technicalSkills.length} technical skill(s), and ${tailoredCv.certifications.length} certificate(s) with zero date tampering or unconfirmed claims.`,
        [`applicantUid:${applicantProfile.uid}`, `cvTargetTitle:${tailoredCv.header.targetTitle}`]
      );
    }
  } else if (application?.cvSummarySnapshot) {
    const snap = application.cvSummarySnapshot;
    const confirmedLower = [
      ...applicantProfile.educations.map((e) => `${e.educationCategory} ${e.qualification} ${e.fieldOfStudy}`),
      ...applicantProfile.skills.map((s) => s.name),
      input.originalCvExcerpt || '',
    ]
      .join(' | ')
      .toLowerCase();
    const proseCtx = {
      ...buildProseGuardrailContext(applicantProfile, confirmedLower),
      confirmedYears: calculateApplicantExperienceYears(applicantProfile.experiences, nowDate),
    };
    const snapViolations = detectUngroundedCvProseClaims(snap, proseCtx);
    if (snapViolations.length > 0) {
      pushCheck(
        6,
        'qa_6_cv_truthfulness',
        'CV Factual Grounding & Date Preservation',
        'fail',
        `Saved CV summary snapshot failed factual audit: ${snapViolations.join('; ')}.`,
        [`application:${application.id}`],
        'Regenerate and approve a clean tailored CV before submission.'
      );
    } else {
      pushCheck(
        6,
        'qa_6_cv_truthfulness',
        'CV Factual Grounding & Date Preservation',
        'warning',
        `Saved CV snapshot checked (${application.cvDocumentTitle || 'CV attached'}), though full structured section-by-section dates require the full CV object from CV Studio.`,
        [`application:${application.id}`, ...(application.cvDocumentId ? [`cvDoc:${application.cvDocumentId}`] : [])],
        'Open CV & Cover Letter Studio if you need line-by-line structured CV verification.'
      );
    }
  } else {
    pushCheck(
      6,
      'qa_6_cv_truthfulness',
      'CV Factual Grounding & Date Preservation',
      'warning',
      'No tailored CV draft or saved CV snapshot was found for this vacancy yet.',
      [`job:${job.id}`],
      'Generate and review a vacancy-specific CV in CV & Cover Letter Studio before applying.'
    );
  }

  // =========================================================================
  // 7. COVER LETTER ACCURACY
  // =========================================================================
  const evaluateCoverLetterText = (
    letterText: string,
    signatureName: string | null,
    evidenceRef: string
  ) => {
    const letterIssues: string[] = [];
    const lower = letterText.toLowerCase();

    if (
      /\[(?:company|employer|hiring manager|role|job title|date|insert[^\]]*)\]/i.test(letterText) ||
      /\b(?:lorem ipsum|as an ai language model|placeholder|tbd)\b/i.test(lower)
    ) {
      letterIssues.push('Contains unresolved template placeholders or generic AI boilerplate');
    }

    const employerTokens = tokenizeSimple(job.employerName).filter((t) => t.length >= 3);
    const mentionsEmployer =
      lower.includes(norm(job.employerName)) ||
      (employerTokens.length > 0 && employerTokens.some((tok) => lower.includes(tok)));
    if (!mentionsEmployer) {
      letterIssues.push(`Does not reference target employer "${job.employerName}"`);
    }

    const titleTokens = tokenizeSimple(job.title).filter((t) => t.length >= 3);
    const mentionsTitle =
      lower.includes(norm(job.title)) ||
      (titleTokens.length > 0 && titleTokens.some((tok) => lower.includes(tok)));
    if (!mentionsTitle) {
      letterIssues.push(`Does not reference target position "${job.title}"`);
    }

    if (signatureName && applicantProfile && norm(signatureName) !== norm(applicantProfile.fullName)) {
      letterIssues.push(`Signature name ("${signatureName}") does not match applicant "${applicantProfile.fullName}"`);
    }

    if (applicantProfile) {
      const corpusCombined = [
        ...applicantProfile.educations.map(
          (e) => `${e.educationCategory} ${e.qualification} ${e.fieldOfStudy}`
        ),
        ...applicantProfile.skills.map((s) => s.name),
        input.originalCvExcerpt || '',
      ]
        .join(' ')
        .toLowerCase();
      const proseCtx = {
        ...buildProseGuardrailContext(applicantProfile, corpusCombined),
        confirmedYears: calculateApplicantExperienceYears(applicantProfile.experiences, nowDate),
      };
      for (const violation of detectUngroundedCvProseClaims(letterText, proseCtx)) {
        letterIssues.push(`Ungrounded claim: ${violation}`);
      }
    }

    if (letterIssues.length > 0) {
      pushCheck(
        7,
        'qa_7_cover_letter_truthfulness',
        'Cover Letter Grounding & Employer Targeting',
        'fail',
        `Cover letter factual audit failed: ${letterIssues.join('; ')}.`,
        [evidenceRef],
        'Edit the cover letter to address the exact employer and position using only verified qualifications and actual years of experience.'
      );
    } else {
      pushCheck(
        7,
        'qa_7_cover_letter_truthfulness',
        'Cover Letter Grounding & Employer Targeting',
        'pass',
        `Cover letter targets ${job.employerName} (${job.title}) cleanly with no fabricated degrees, licenses, placeholders, or exaggerated years.`,
        [evidenceRef]
      );
    }
  };

  if (!applicantProfile) {
    pushCheck(
      7,
      'qa_7_cover_letter_truthfulness',
      'Cover Letter Grounding & Employer Targeting',
      'warning',
      'Private cover letter content is withheld from non-owner review.',
      [`job:${job.id}`]
    );
  } else if (coverLetter) {
    const fullLetterText = [
      coverLetter.recipientLine,
      coverLetter.subjectLine,
      coverLetter.salutation,
      coverLetter.openingParagraph,
      ...coverLetter.bodyParagraphs,
      coverLetter.closingParagraph,
      coverLetter.signOff,
      coverLetter.signatureName,
    ].join('\n');
    evaluateCoverLetterText(fullLetterText, coverLetter.signatureName, `coverLetter:${job.id}`);
  } else if (application?.coverLetterSummary) {
    evaluateCoverLetterText(
      application.coverLetterSummary,
      null,
      `applicationCoverLetter:${application.id}`
    );
  } else {
    pushCheck(
      7,
      'qa_7_cover_letter_truthfulness',
      'Cover Letter Grounding & Employer Targeting',
      'warning',
      'No tailored cover letter or cover letter summary attached for this vacancy yet.',
      [`job:${job.id}`],
      'Generate and review a vacancy-specific cover letter in CV & Cover Letter Studio.'
    );
  }

  // =========================================================================
  // 8. APPLICATION AUTHORIZATION
  // =========================================================================
  if (!application) {
    pushCheck(
      8,
      'qa_8_human_authorization',
      'Per-Vacancy Applicant Authorization',
      'warning',
      'No application record exists yet. Explicit individual applicant authorization is mandatory before submission.',
      [`job:${job.id}`],
      'Prepare the application package, inspect disclosures, and authorize submission individually in Application Management.'
    );
  } else {
    if (application.hasForbiddenCredentialKeys) {
      pushCheck(
        8,
        'qa_8_no_forbidden_credentials',
        'No Stored Portal Passwords or Login Bypass',
        'fail',
        'Application payload flagged for prohibited third-party portal password or login/CAPTCHA bypass fields.',
        [`application:${application.id}`],
        'Purge any stored portal credentials or bypass metadata immediately.'
      );
    } else {
      pushCheck(
        8,
        'qa_8_no_forbidden_credentials',
        'No Stored Portal Passwords or Login Bypass',
        'pass',
        'Zero third-party portal passwords or login/CAPTCHA bypass flags present.',
        [`application:${application.id}`]
      );
    }

    const authIssues: string[] = [];
    if (application.jobId !== job.id) {
      authIssues.push(`Application jobId (${application.jobId}) does not match vacancy (${job.id})`);
    }
    if (norm(application.employerName) !== norm(job.employerName)) {
      authIssues.push(`Application employerName ("${application.employerName}") mismatches vacancy ("${job.employerName}")`);
    }
    if (
      application.officialApplicationUrl &&
      norm(application.officialApplicationUrl) !== norm(job.officialApplicationUrl)
    ) {
      authIssues.push('Application officialApplicationUrl differs from verified vacancy officialApplicationUrl');
    }

    const requiresApproval = ['approved', 'submitted', 'interview_invited'].includes(application.status);
    if (requiresApproval) {
      if (!application.applicantApproved) {
        authIssues.push(`Status is "${application.status}" without applicantApproved === true`);
      }
      if (!application.applicantApprovedAt) {
        authIssues.push(`Status is "${application.status}" without an applicantApprovedAt approval timestamp`);
      }
      if (application.requiredFieldsValidated === false) {
        authIssues.push('Application approved/submitted while requiredFieldsValidated === false');
      }
    }

    if (authIssues.length > 0) {
      pushCheck(
        8,
        'qa_8_human_authorization',
        'Per-Vacancy Applicant Authorization',
        'fail',
        `Authorization check failed: ${authIssues.join('; ')}.`,
        [
          `application:${application.id}`,
          `status:${application.status}`,
          `applicantApproved:${String(application.applicantApproved)}`,
        ],
        'Reset unauthorized application back to awaiting_approval and obtain explicit per-vacancy applicant authorization.'
      );
    } else if (!application.applicantApproved) {
      pushCheck(
        8,
        'qa_8_human_authorization',
        'Per-Vacancy Applicant Authorization',
        'warning',
        `Application (${application.id}) is currently "${application.status}" and awaiting explicit applicant approval.`,
        [`application:${application.id}`, `status:${application.status}`],
        'Review employer, CV, cover letter, and screening answers before clicking Authorize Application.'
      );
    } else {
      pushCheck(
        8,
        'qa_8_human_authorization',
        'Per-Vacancy Applicant Authorization',
        'pass',
        `Individual authorization confirmed at ${application.applicantApprovedAt} for ${application.employerName}.`,
        [`application:${application.id}`, `approvedAt:${application.applicantApprovedAt || ''}`]
      );
    }
  }

  // =========================================================================
  // 9. APPLICATION SUBMISSION EVIDENCE
  // =========================================================================
  if (!application) {
    pushCheck(
      9,
      'qa_9_submission_evidence',
      'Confirmed Submission & Reference Integrity',
      'warning',
      'No application submission has been recorded for this vacancy yet.',
      [`job:${job.id}`],
      'Complete authorization and submit only through an officially permitted integration or official employer portal.'
    );
  } else {
    const ref = (application.applicationReferenceNumber || '').trim();
    const suspiciousRef =
      ref.length > 0 &&
      /^(?:fake|mock|test|tbd|n\/a|none|0000+|123456)$/i.test(ref);

    if (suspiciousRef) {
      pushCheck(
        9,
        'qa_9_submission_evidence',
        'Confirmed Submission & Reference Integrity',
        'fail',
        `Application reference number ("${ref}") appears synthetic or placeholder rather than an actual employer confirmation.`,
        [`application:${application.id}`, `ref:${ref}`],
        'Never invent reference numbers; replace with the exact reference issued by the employer portal.'
      );
    } else if (application.status === 'submitted') {
      const subFailures: string[] = [];
      if (!application.confirmedSubmittedAt) {
        subFailures.push('status is "submitted" without a confirmedSubmittedAt timestamp');
      }
      if (
        !application.submissionChannel ||
        application.submissionChannel === 'unsubmitted'
      ) {
        subFailures.push('status is "submitted" while submissionChannel is missing or "unsubmitted"');
      }

      if (subFailures.length > 0) {
        pushCheck(
          9,
          'qa_9_submission_evidence',
          'Confirmed Submission & Reference Integrity',
          'fail',
          `Confirmed submission evidence incomplete: ${subFailures.join('; ')}.`,
          [`application:${application.id}`, `status:${application.status}`],
          'Only mark an application as submitted after actual submission through an official channel or employer portal is confirmed.'
        );
      } else if (!ref) {
        pushCheck(
          9,
          'qa_9_submission_evidence',
          'Confirmed Submission & Reference Integrity',
          'warning',
          `Submission confirmed via ${application.submissionChannel} at ${application.confirmedSubmittedAt}, but no employer reference number was saved.`,
          [`application:${application.id}`, `confirmedSubmittedAt:${application.confirmedSubmittedAt || ''}`],
          'Record the employer portal confirmation number in Application Tracking if one was issued.'
        );
      } else {
        pushCheck(
          9,
          'qa_9_submission_evidence',
          'Confirmed Submission & Reference Integrity',
          'pass',
          `Confirmed submission recorded via ${application.submissionChannel} at ${application.confirmedSubmittedAt} (Ref: ${ref}).`,
          [
            `application:${application.id}`,
            `submissionChannel:${application.submissionChannel}`,
            `ref:${ref}`,
            `confirmedSubmittedAt:${application.confirmedSubmittedAt || ''}`,
          ]
        );
      }
    } else if (
      ['prepared', 'awaiting_approval', 'approved'].includes(application.status) &&
      (application.confirmedSubmittedAt || application.submissionChannel === 'official_integration')
    ) {
      pushCheck(
        9,
        'qa_9_submission_evidence',
        'Confirmed Submission & Reference Integrity',
        'fail',
        `Application has non-submitted status "${application.status}" yet carries confirmedSubmittedAt or official_integration channel metadata.`,
        [`application:${application.id}`, `status:${application.status}`],
        'Clear contradictory submission metadata or update status accurately only after confirmed submission.'
      );
    } else if (application.status === 'submission_failed') {
      pushCheck(
        9,
        'qa_9_submission_evidence',
        'Confirmed Submission & Reference Integrity',
        'warning',
        `Submission attempt failed (${application.submissionOutcomeNote || 'no detail logged'}) and was truthfully NOT recorded as submitted.`,
        [`application:${application.id}`, `status:${application.status}`],
        'Review the submission error and complete the application directly on the official employer portal.'
      );
    } else {
      pushCheck(
        9,
        'qa_9_submission_evidence',
        'Confirmed Submission & Reference Integrity',
        'pass',
        `Application status "${application.status}" truthfully reflects pre-submission / post-submission lifecycle state without fabricated confirmation numbers.`,
        [`application:${application.id}`, `status:${application.status}`]
      );
    }
  }

  // =========================================================================
  // AGGREGATION & STRICT ANTI-SELF-APPROVAL INVARIANT
  // =========================================================================
  const passedChecks = checks.filter((c) => c.status === 'pass');
  const failedChecks = checks.filter((c) => c.status === 'fail');
  const warnings = checks.filter((c) => c.status === 'warning');

  const overallStatus: QaCheckOutcome =
    failedChecks.length > 0 ? 'fail' : warnings.length > 0 ? 'warning' : 'pass';

  const evidenceReferences = Array.from(
    new Set(checks.flatMap((c) => c.evidenceReferences))
  );

  const recommendedCorrections = Array.from(
    new Set(
      [...failedChecks, ...warnings]
        .map((c) => c.recommendedCorrection)
        .filter((r): r is string => Boolean(r && r.trim().length > 0))
    )
  );

  const recommendedCorrection =
    recommendedCorrections.length > 0
      ? recommendedCorrections.join(' | ')
      : 'All evaluated checks passed with no corrective actions required.';

  const dimensionSummaries: QaDimensionSummary[] = (
    [1, 2, 3, 4, 5, 6, 7, 8, 9] as const
  ).map((dimNum) => {
    const dimChecks = checks.filter((c) => c.dimensionNumber === dimNum);
    const passedCount = dimChecks.filter((c) => c.status === 'pass').length;
    const failedCount = dimChecks.filter((c) => c.status === 'fail').length;
    const warningCount = dimChecks.filter((c) => c.status === 'warning').length;
    const status: QaCheckOutcome =
      failedCount > 0 ? 'fail' : warningCount > 0 ? 'warning' : 'pass';
    return {
      dimensionNumber: dimNum,
      dimensionId: DIMENSION_META[dimNum].id,
      dimensionLabel: DIMENSION_META[dimNum].label,
      status,
      passedCount,
      failedCount,
      warningCount,
    };
  });

  // Safety invariant assertion: QA Evaluator can NEVER approve its own failed results
  if (failedChecks.length > 0 && overallStatus !== 'fail') {
    throw new Error('QA safety invariant violation: failed checks cannot yield non-fail overall status.');
  }

  return {
    evaluatedAt: nowIso,
    targetJobId: job.id,
    targetJobTitle: job.title,
    targetEmployerName: job.employerName,
    evaluatorMode: 'deterministic_read_only',
    overallStatus,
    passedChecks,
    failedChecks,
    warnings,
    evidenceReferences,
    recommendedCorrections,
    recommendedCorrection,
    dimensionSummaries,
    safetyInvariants: {
      readOnlyMode: true,
      vacanciesCreated: 0,
      applicantQualificationsModified: false,
      failedResultsAutoApproved: false,
      canApproveFailedResult: false,
    },
  };
}
