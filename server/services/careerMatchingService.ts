import { DUBAI_SECTORS, EDUCATION_CATEGORIES } from '../../src/shared/constants.ts';
import type {
  CareerMatchingRankRequestInput,
  CareerMatchingSingleRequestInput,
} from '../../src/shared/schemas.ts';
import type {
  CareerMatchEvaluation,
  CareerMatchExplanation,
  CareerMatchScoreBreakdown,
  EducationCategory,
  ExcludedRankedJobSummary,
  ExperienceLevel,
  HardEligibilityStatus,
  RankedCareerMatchesResult,
} from '../../src/shared/types.ts';

type ProfileInput = CareerMatchingRankRequestInput['applicantProfile'];
type VacancyInput = CareerMatchingRankRequestInput['vacancies'][number];
type VerificationContextInput = CareerMatchingRankRequestInput['verifications'][number];

const EXPERIENCE_RANK: Record<ExperienceLevel, number> = {
  entry: 1,
  mid: 2,
  senior: 3,
  executive: 4,
};

const STOP_WORDS = new Set([
  'the',
  'and',
  'for',
  'with',
  'that',
  'this',
  'from',
  'into',
  'your',
  'will',
  'have',
  'must',
  'able',
  'role',
  'work',
  'team',
  'dubai',
  'uae',
  'job',
  'years',
  'year',
  'minimum',
  'required',
  'preferred',
  'experience',
  'skills',
  'ability',
  'including',
  'across',
  'ensure',
  'within',
  'support',
  'strong',
  'good',
  'excellent',
]);

const KNOWN_DIGITAL_KEYWORDS = [
  'excel',
  'microsoft office',
  'ms office',
  'word',
  'powerpoint',
  'erp',
  'sap',
  'oracle',
  'pos',
  'pms',
  'opera',
  'autocad',
  'revit',
  'crm',
  'salesforce',
  'quickbooks',
  'tally',
  'python',
  'javascript',
  'typescript',
  'sql',
  'react',
  'aws',
  'cloud',
  'wms',
  'cad',
  'ehr',
  'emr',
  'computer',
  'digital',
];

function tokenizeMeaningful(text: string): string[] {
  return Array.from(
    new Set(
      text
        .toLowerCase()
        .replace(/[^a-z0-9+#/\s-]/g, ' ')
        .split(/[\s,/]+/)
        .map((t) => t.trim())
        .filter((t) => t.length >= 2 && !STOP_WORDS.has(t))
    )
  );
}

function normalizeTerm(val: string): string {
  return val.trim().toLowerCase().replace(/\s+/g, ' ');
}

function termMatchesApplicantCorpus(term: string, corpusLower: string, applicantTokenSet: Set<string>): boolean {
  const norm = normalizeTerm(term);
  if (!norm) return false;
  if (corpusLower.includes(norm)) return true;

  const termTokens = tokenizeMeaningful(norm);
  if (termTokens.length === 0) return false;
  const matchedTokens = termTokens.filter((t) => applicantTokenSet.has(t));
  if (termTokens.length === 1) return matchedTokens.length === 1;
  return matchedTokens.length >= Math.ceil(termTokens.length * 0.6);
}

function parseYearMonthToMonths(dateStr: string | undefined): number | null {
  if (!dateStr) return null;
  const match = /^(\d{4})(?:-(\d{2}))?/.exec(dateStr.trim());
  if (!match) return null;
  const year = Number(match[1]);
  const month = match[2] ? Number(match[2]) : 1;
  if (Number.isNaN(year) || Number.isNaN(month) || month < 1 || month > 12) return null;
  return year * 12 + (month - 1);
}

export function calculateApplicantExperienceYears(
  experiences: ProfileInput['experiences'],
  nowDate: Date = new Date()
): number {
  const nowMonths = nowDate.getUTCFullYear() * 12 + nowDate.getUTCMonth();
  let totalMonths = 0;

  for (const exp of experiences) {
    const startM = parseYearMonthToMonths(exp.startDate);
    if (startM === null) continue;
    const endM = exp.isCurrent
      ? nowMonths
      : (parseYearMonthToMonths(exp.endDate) ?? startM + 6);
    if (endM >= startM) {
      totalMonths += Math.max(1, endM - startM + 1);
    }
  }

  return Math.round((totalMonths / 12) * 10) / 10;
}

function extractRequiredExperience(
  experienceRequirements: string,
  mandatoryRequirements: string[]
): { minYears: number | null; level: ExperienceLevel } {
  const combined = `${experienceRequirements} ${mandatoryRequirements.join(' ')}`.toLowerCase();

  let minYears: number | null = null;
  const yearMatch =
    /(?:minimum|at least|min\.?)?\s*(\d{1,2})\s*(?:\+|plus|-\s*\d+|to\s*\d+)?\s*(?:years?|yrs?)\b/i.exec(
      combined
    );
  if (yearMatch) {
    const parsed = Number(yearMatch[1]);
    if (!Number.isNaN(parsed) && parsed >= 0 && parsed <= 30) {
      minYears = parsed;
    }
  }

  let level: ExperienceLevel = 'mid';
  if (/\b(executive|director|vp|head of|chief)\b/i.test(combined)) {
    level = 'executive';
  } else if (/\b(senior|lead|supervisor|manager|principal)\b/i.test(combined) || (minYears ?? 0) >= 5) {
    level = 'senior';
  } else if (
    /\b(entry|junior|fresher|trainee|apprentice|graduate|0-1|0 to 1|no prior experience)\b/i.test(
      combined
    ) ||
    minYears === 0 ||
    minYears === 1
  ) {
    level = 'entry';
  }

  return { minYears, level };
}

function hasUniversityDegree(educations: ProfileInput['educations']): boolean {
  return educations.some((e) => e.educationCategory === 'bsc' || e.educationCategory === 'msc' || e.educationCategory === 'phd');
}

function hasCompletedOrActiveVocationalCredential(educations: ProfileInput['educations']): boolean {
  const vocationalCats = new Set<EducationCategory>([
    'tvet_level_1',
    'tvet_level_2',
    'tvet_level_3',
    'tvet_level_4',
    'tvet_level_5',
    'certificate',
    'diploma',
    'professional_certification',
    'short_course',
    'practical_experience',
  ]);
  return educations.some((e) => vocationalCats.has(e.educationCategory));
}

function detectExclusiveMandatoryDegree(
  mandatoryRequirements: string[],
  description: string
): 'phd' | 'msc' | 'bsc' | null {
  const mandatoryText = mandatoryRequirements.join(' | ').toLowerCase();
  const full = `${mandatoryText} ${description.slice(0, 800).toLowerCase()}`;

  // If the vacancy explicitly accepts diploma, TVET, certificate, or equivalent experience, do NOT treat as exclusive degree gate
  const hasVocationalEquivalence =
    /\b(or diploma|or tvet|or vocational|or equivalent|or trade|diploma\/degree|degree or diploma|bachelor'?s? or diploma|tvet|vocational certificate|high school)\b/i.test(
      full
    );
  if (hasVocationalEquivalence) {
    return null;
  }

  const isOptionalInMandatory = /\bdegree\b[^.|]{0,25}\b(preferred|advantage|desirable|optional|plus)\b/i.test(
    mandatoryText
  );

  if (
    /\b(?:must hold|requires?|mandatory)\b[^.]{0,40}\b(?:ph\.?d\.?|doctorate|doctoral degree)\b/i.test(
      mandatoryText
    ) ||
    /\b(?:ph\.?d\.?|doctorate)\b/i.test(mandatoryText)
  ) {
    return 'phd';
  }
  if (
    /\b(?:must hold|requires?|mandatory)\b[^.]{0,40}\b(?:master(?:'?s)?|m\.?sc\.?|m\.?b\.?a\.?)\b/i.test(
      mandatoryText
    ) ||
    /\b(?:master(?:'?s)?\s+degree|master\s+of\s+[a-z]+|m\.?sc\.?|m\.?b\.?a\.?)\b/i.test(
      mandatoryText
    )
  ) {
    return 'msc';
  }
  if (
    !isOptionalInMandatory &&
    (/\b(?:must hold|requires?|mandatory)\b[^.]{0,40}\b(?:bachelor(?:'?s)?|b\.?sc\.?|b\.?a\.?\s+degree|university degree|degree in\s+[a-z])\b/i.test(
      mandatoryText
    ) ||
      /\b(?:bachelor(?:'?s)?\s+degree|bachelor\s+of\s+[a-z]+|b\.?sc\.?|university\s+degree|degree\s+in\s+[a-z]{3,})\b/i.test(
        mandatoryText
      ))
  ) {
    return 'bsc';
  }

  return null;
}

interface MandatoryLicenseCheck {
  label: string;
  patterns: RegExp[];
  strictMandatory: boolean;
}

function extractMandatoryLicenses(vacancy: VacancyInput): Array<{ label: string; strictMandatory: boolean }> {
  const text = `${vacancy.mandatoryRequirements.join(' ')} ${vacancy.healthcareLicensingCheck || ''} ${vacancy.description}`;
  const catalog: MandatoryLicenseCheck[] = [
    {
      label: 'UAE DHA / MOHAP / DOH Healthcare License',
      patterns: [/\b(dha|mohap|haad|doh)\b[^.]{0,35}\b(license|licence|registration)\b/i],
      strictMandatory: /\b(must hold|active|valid|current)\s+(dha|mohap|haad|doh)\b/i.test(text),
    },
    {
      label: 'Valid UAE Driving License',
      patterns: [/\bvalid\s+uae\s+(?:manual\s+|heavy\s+|light\s+)?driving\s+licen[cs]e\b/i],
      strictMandatory: /\b(mandatory|required|must hold)\b/i.test(text),
    },
    {
      label: 'UAE Forklift Operator License',
      patterns: [/\b(uae\s+)?forklift\s+(?:operator\s+)?licen[cs]e\b/i],
      strictMandatory: /\b(mandatory|required|must hold)\b/i.test(text),
    },
    {
      label: 'SIRA Security License',
      patterns: [/\bsira\s+(?:certified|licen[cs]e|card)\b/i],
      strictMandatory: /\b(mandatory|required|must hold|valid sira)\b/i.test(text),
    },
    {
      label: 'CPA / ACCA / Chartered Accountancy Credential',
      patterns: [/\b(cpa|acca|cma)\s+(?:certified|qualification|required|mandatory)\b/i],
      strictMandatory: /\b(mandatory|required|must hold)\b/i.test(text),
    },
  ];

  const found: Array<{ label: string; strictMandatory: boolean }> = [];
  for (const item of catalog) {
    if (item.patterns.some((p) => p.test(text))) {
      found.push({ label: item.label, strictMandatory: item.strictMandatory });
    }
  }
  return found;
}

function isDateExpiredUtc(closingDate: string | undefined, nowIso: string): boolean {
  if (!closingDate) return false;
  const parsed = new Date(closingDate);
  if (Number.isNaN(parsed.getTime())) return false;
  return parsed.toISOString().slice(0, 10) < nowIso.slice(0, 10);
}

function parseAedNumbers(raw: string | undefined): number[] {
  if (!raw) return [];
  const matches = raw.replace(/,/g, '').match(/\b\d{3,6}\b/g);
  if (!matches) return [];
  return matches.map(Number).filter((n) => n >= 800 && n <= 150000);
}

function extractSkillPhrasesFromVacancy(vacancy: VacancyInput): string[] {
  const out: string[] = [...(vacancy.requiredSkills ?? [])];
  const combined = `${vacancy.mandatoryRequirements.join(' ')} ${vacancy.preferredQualifications.join(' ')} ${vacancy.description}`;

  for (const kw of KNOWN_DIGITAL_KEYWORDS) {
    if (combined.toLowerCase().includes(kw) && !out.some((s) => s.toLowerCase() === kw)) {
      out.push(kw);
    }
  }

  return Array.from(new Set(out.map((s) => s.trim()).filter(Boolean))).slice(0, 20);
}

export function evaluateCandidateAgainstVacancy(
  input: CareerMatchingSingleRequestInput,
  nowDate: Date = new Date()
): CareerMatchEvaluation {
  const { applicantProfile, vacancy, verification } = input;
  const nowIso = nowDate.toISOString();

  const applicantSkillText = [
    ...applicantProfile.skills.map((s) => `${s.name} ${s.issuingBody || ''}`),
    ...applicantProfile.experiences.flatMap((e) => e.toolsAndSystems ?? []),
    ...applicantProfile.educations.map((e) => `${e.qualification} ${e.fieldOfStudy} ${e.educationCategory}`),
  ].join(' | ');
  const applicantCorpusLower = applicantSkillText.toLowerCase();
  const applicantTokenSet = new Set(tokenizeMeaningful(applicantSkillText));

  const applicantYears = calculateApplicantExperienceYears(applicantProfile.experiences, nowDate);
  const { minYears: requiredMinYears, level: requiredExpLevel } = extractRequiredExperience(
    vacancy.experienceRequirements,
    vacancy.mandatoryRequirements
  );

  // =========================================================================
  // FIRST: HARD ELIGIBILITY RULES
  // =========================================================================
  const hardFailures: string[] = [];
  const missingRequirements: string[] = [];
  const potentialWeaknesses: string[] = [];
  const eligibilityUncertainties: string[] = [];

  // Rule A: Vacancy status / expiry / rejected verification
  if (vacancy.verificationStatus !== 'verified') {
    hardFailures.push(
      `Vacancy status is "${vacancy.verificationStatus}" rather than administrator-verified.`
    );
  }
  if (isDateExpiredUtc(vacancy.closingDate, nowIso)) {
    hardFailures.push(`Vacancy closing date (${vacancy.closingDate}) has expired.`);
  }
  if (verification?.overallVerdict === 'rejected' || verification?.listingActiveStatus === 'rejected') {
    hardFailures.push('Vacancy failed 12-point verification (inactive, invalid, or rejected listing).');
  }

  // Rule B: Nationality & Overseas & Visa Hard Restrictions (NEVER infer unknown as approved)
  const vacancyTextLower = `${vacancy.title} ${vacancy.description} ${vacancy.mandatoryRequirements.join(' ')}`.toLowerCase();
  const explicitUaeOnlyNationality =
    verification?.nationalityEligibilityStatus === 'rejected' ||
    verification?.ethiopianEligibilityStatus === 'rejected' ||
    /\b(uae nationals?(?:\s+only)?|emirati(?:\s+nationals?(?:\s+only)?)?|emiratisation|nafis|family\s+book|gcc nationals? only)\b/i.test(
      vacancyTextLower
    );
  if (explicitUaeOnlyNationality) {
    hardFailures.push('Vacancy explicitly restricts eligibility to UAE/GCC nationals.');
    missingRequirements.push('UAE/GCC nationality requirement');
  }

  const applicantInUae = /\b(uae|united arab emirates|dubai|abu dhabi|sharjah)\b/i.test(
    applicantProfile.currentCountry
  );
  const needsEmployerVisa = applicantProfile.workAuthorizationStatus === 'requires_uae_employer_visa';

  const explicitLocalOnly =
    verification?.overseasApplicationsStatus === 'rejected' ||
    /\b(uae residents only|must already be in (?:the )?uae|currently in (?:the )?uae|local candidates only)\b/i.test(
      vacancyTextLower
    );
  if (explicitLocalOnly && !applicantInUae) {
    hardFailures.push('Vacancy requires applicants already residing inside the UAE.');
    missingRequirements.push('UAE residency / in-country presence');
  }

  const explicitNoVisa =
    verification?.visaSponsorshipStatus === 'rejected' ||
    /\b(no visa sponsorship|no sponsorship|does not provide visa sponsorship|own visa required|with own visa)\b/i.test(
      vacancyTextLower
    );
  if (explicitNoVisa && needsEmployerVisa) {
    hardFailures.push(
      'Vacancy states no employment visa sponsorship is provided, while applicant requires UAE employer visa sponsorship.'
    );
    missingRequirements.push('Valid UAE own/residency visa');
  }

  // Rule C: Exclusive Mandatory University Degree Check (NEVER reject vocational candidates without exclusive degree mandate!)
  const exclusiveDegree = detectExclusiveMandatoryDegree(
    vacancy.mandatoryRequirements,
    vacancy.description
  );
  const applicantHasDegree = hasUniversityDegree(applicantProfile.educations);
  const applicantHasVocational = hasCompletedOrActiveVocationalCredential(applicantProfile.educations);
  let vocationalDegreeExemptionApplied = false;

  if (exclusiveDegree && !applicantHasDegree) {
    const labelMap = {
      phd: 'Doctoral (PhD)',
      msc: "Master's (MSc/MBA)",
      bsc: "Bachelor's (BSc/BA)",
    };
    hardFailures.push(
      `Vacancy explicitly mandates a ${labelMap[exclusiveDegree]} degree without diploma/vocational equivalence.`
    );
    missingRequirements.push(`${labelMap[exclusiveDegree]} degree`);
  } else if (!applicantHasDegree && (applicantHasVocational || applicantProfile.experiences.length > 0)) {
    vocationalDegreeExemptionApplied = true;
  }

  // Rule D: Demonstrable Mandatory Minimum Experience Shortfall
  if (requiredMinYears !== null && requiredMinYears >= 2 && applicantYears + 0.5 < requiredMinYears) {
    hardFailures.push(
      `Mandatory minimum experience is ${requiredMinYears} years; applicant profile records ${applicantYears} years.`
    );
    missingRequirements.push(`Minimum ${requiredMinYears} years relevant experience`);
  }

  // Rule E: Mandatory Regulated License Check
  const mandatoryLicenses = extractMandatoryLicenses(vacancy);
  for (const lic of mandatoryLicenses) {
    const licTokens = tokenizeMeaningful(lic.label).filter((t) => t !== 'uae' && t !== 'valid');
    const matchedLic = licTokens.some((t) => applicantTokenSet.has(t));
    if (!matchedLic) {
      if (lic.strictMandatory) {
        hardFailures.push(`Missing mandatory regulated credential: ${lic.label}.`);
        missingRequirements.push(lic.label);
      } else {
        eligibilityUncertainties.push(
          `Vacancy references ${lic.label}; licensing transfer or eligibility must be confirmed before applying.`
        );
      }
    }
  }

  // Eligibility Uncertainties (UNKNOWN clauses are NEVER labeled approved)
  if (!verification) {
    eligibilityUncertainties.push(
      'No saved 12-point verification audit exists for this listing; employer visa, overseas, and Ethiopian eligibility clauses are unconfirmed.'
    );
  } else {
    if (verification.overallVerdict === 'unknown') {
      eligibilityUncertainties.push(
        '12-point listing verification verdict is currently unknown; direct employer corroboration is pending.'
      );
    }
    if (verification.ethiopianEligibilityStatus === 'unknown') {
      eligibilityUncertainties.push(
        'Ethiopian applicant eligibility is silent/unknown in the vacancy text (never assumed).'
      );
    }
    if (needsEmployerVisa && verification.visaSponsorshipStatus === 'unknown') {
      eligibilityUncertainties.push(
        'UAE employment visa sponsorship is silent/unknown on the listing (never assumed).'
      );
    }
    if (!applicantInUae && verification.overseasApplicationsStatus === 'unknown') {
      eligibilityUncertainties.push(
        'Acceptance of overseas applicants outside the UAE is not explicitly confirmed.'
      );
    }
  }

  if (applicantProfile.passportStatus !== 'valid_passport') {
    eligibilityUncertainties.push(
      `Passport status is "${applicantProfile.passportStatus.replace(/_/g, ' ')}"; a valid passport is required for UAE employment visa issuance.`
    );
  }

  if (vacancy.healthcareLicensingCheck && !eligibilityUncertainties.some((u) => u.includes('DHA'))) {
    eligibilityUncertainties.push(`Healthcare compliance check: ${vacancy.healthcareLicensingCheck}`);
  }

  const hardEligibilityStatus: HardEligibilityStatus =
    hardFailures.length > 0
      ? 'rejected'
      : eligibilityUncertainties.length > 0
        ? 'eligible_with_uncertainties'
        : 'eligible_confirmed';

  const eligibilityLabel =
    hardEligibilityStatus === 'rejected'
      ? 'Rejected (Mandatory Requirement Not Met)'
      : hardEligibilityStatus === 'eligible_with_uncertainties'
        ? 'Unverified Eligibility — Not Approved'
        : 'Confirmed Eligible';

  // =========================================================================
  // SECOND: DETERMINISTIC MATCH SCORE (30 + 25 + 15 + 15 + 10 + 5 = 100)
  // =========================================================================

  // 1. Skills (0..30)
  const targetSkillPhrases = extractSkillPhrasesFromVacancy(vacancy);
  const matchingSkills: string[] = [];
  for (const skillReq of targetSkillPhrases) {
    if (termMatchesApplicantCorpus(skillReq, applicantCorpusLower, applicantTokenSet)) {
      matchingSkills.push(skillReq);
    } else if (!missingRequirements.includes(skillReq)) {
      missingRequirements.push(skillReq);
    }
  }

  let skillsScore = 0;
  if (targetSkillPhrases.length > 0) {
    skillsScore = Math.round((matchingSkills.length / targetSkillPhrases.length) * 30);
  } else {
    const descTokens = tokenizeMeaningful(`${vacancy.title} ${vacancy.description}`);
    const overlapCount = descTokens.filter((t) => applicantTokenSet.has(t)).length;
    const ratio = descTokens.length > 0 ? Math.min(1, overlapCount / Math.min(12, descTokens.length)) : 0;
    skillsScore = applicantProfile.skills.length > 0 ? Math.round(10 + ratio * 18) : 4;
  }
  skillsScore = Math.max(0, Math.min(30, skillsScore));

  // 2. Experience (0..25)
  const applicantRank = EXPERIENCE_RANK[applicantProfile.experienceLevel];
  const requiredRank = EXPERIENCE_RANK[requiredExpLevel];
  let yearsPoints = 0;
  if (requiredMinYears !== null && requiredMinYears > 0) {
    const ratio = Math.min(1, applicantYears / requiredMinYears);
    yearsPoints = Math.round(ratio * 15);
  } else {
    const delta = applicantRank - requiredRank;
    yearsPoints = delta >= 0 ? 15 : delta === -1 ? 10 : 5;
  }

  const jobExpTokens = tokenizeMeaningful(
    `${vacancy.title} ${vacancy.experienceRequirements} ${vacancy.description.slice(0, 1000)}`
  );
  const matchingExperience: string[] = [];
  let roleOverlapHits = 0;
  for (const exp of applicantProfile.experiences) {
    const expTokens = tokenizeMeaningful(`${exp.jobTitle} ${exp.industry} ${exp.responsibilitiesSummary}`);
    const hits = expTokens.filter((t) => jobExpTokens.includes(t));
    if (hits.length >= 2) {
      matchingExperience.push(`${exp.jobTitle} at ${exp.employer} (${exp.startDate}–${exp.isCurrent ? 'Present' : exp.endDate || 'Completed'})`);
      roleOverlapHits += hits.length;
    }
  }
  const relevancePoints =
    applicantProfile.experiences.length === 0
      ? 0
      : Math.min(10, Math.round(Math.min(1, roleOverlapHits / 6) * 10));
  const experienceScore = Math.max(0, Math.min(25, yearsPoints + relevancePoints));

  if (applicantProfile.experiences.length === 0) {
    potentialWeaknesses.push('No formal work experience entries recorded yet.');
  } else if (matchingExperience.length === 0) {
    potentialWeaknesses.push('Recorded work titles and duties have limited direct overlap with this role.');
  }

  // 3. Education and certifications (0..15)
  const relevantApplicantQualifications: string[] = [];
  const jobEduTokens = tokenizeMeaningful(
    `${vacancy.title} ${vacancy.sector.replace(/_/g, ' ')} ${vacancy.mandatoryRequirements.join(' ')} ${vacancy.preferredQualifications.join(' ')}`
  );

  for (const edu of applicantProfile.educations) {
    const catLabel =
      EDUCATION_CATEGORIES.find((c) => c.value === edu.educationCategory)?.label ?? edu.educationCategory;
    relevantApplicantQualifications.push(`${catLabel}: ${edu.qualification} (${edu.fieldOfStudy})`);
  }
  for (const sk of applicantProfile.skills.filter((s) => s.category === 'certification')) {
    relevantApplicantQualifications.push(`Certification: ${sk.name}${sk.issuingBody ? ` (${sk.issuingBody})` : ''}`);
  }

  let educationCertificationsScore = 0;
  if (exclusiveDegree && !applicantHasDegree) {
    educationCertificationsScore = 2;
  } else if (applicantProfile.educations.length > 0) {
    const completedEdu = applicantProfile.educations.some((e) => e.completionStatus === 'completed');
    const eduFieldMatches = applicantProfile.educations.some((e) =>
      tokenizeMeaningful(`${e.fieldOfStudy} ${e.qualification}`).some((t) => jobEduTokens.includes(t))
    );
    const certCount = applicantProfile.skills.filter((s) => s.category === 'certification').length;
    educationCertificationsScore =
      (completedEdu ? 7 : 4) + (eduFieldMatches ? 5 : 2) + Math.min(3, certCount * 2);
  } else if (applicantProfile.skills.some((s) => s.category === 'certification' || s.category === 'trade')) {
    educationCertificationsScore = 7;
  } else {
    potentialWeaknesses.push('No formal education, TVET level, or certification entries recorded.');
  }
  educationCertificationsScore = Math.max(0, Math.min(15, educationCertificationsScore));

  // 4. Industry and job duties (0..15)
  const sectorPoints = applicantProfile.targetDubaiSector === vacancy.sector ? 8 : 2;
  const desiredTokens = tokenizeMeaningful(applicantProfile.desiredJobCategories.join(' '));
  const dutiesCorpus = `${applicantProfile.experiences.map((e) => `${e.industry} ${e.responsibilitiesSummary}`).join(' ')} ${applicantProfile.desiredJobCategories.join(' ')}`;
  const dutiesTokens = tokenizeMeaningful(dutiesCorpus);
  const jobDutyTokens = tokenizeMeaningful(`${vacancy.title} ${vacancy.description} ${vacancy.mandatoryRequirements.join(' ')}`);
  const dutyOverlapCount = dutiesTokens.filter((t) => jobDutyTokens.includes(t)).length;
  const desiredMatch = desiredTokens.some((t) => jobDutyTokens.includes(t));
  const dutyPoints = Math.min(7, Math.round(Math.min(1, dutyOverlapCount / 7) * 6) + (desiredMatch ? 1 : 0));
  const industryDutiesScore = Math.max(0, Math.min(15, sectorPoints + dutyPoints));

  if (applicantProfile.targetDubaiSector !== vacancy.sector) {
    const jobSectorLabel = DUBAI_SECTORS.find((s) => s.value === vacancy.sector)?.label ?? vacancy.sector;
    potentialWeaknesses.push(`Role is in ${jobSectorLabel}, outside applicant's primary target sector.`);
  }

  // 5. Language and digital skills (0..10)
  const languageSkills = applicantProfile.skills.filter((s) => s.category === 'language');
  const hasEnglish = languageSkills.some((l) => l.name.toLowerCase().includes('english'));
  const englishFluencyBonus = languageSkills.some(
    (l) =>
      l.name.toLowerCase().includes('english') &&
      ['fluent', 'native', 'advanced', 'certified'].includes(l.proficiency)
  );
  const requiresArabic = /\barabic\b/i.test(`${vacancy.mandatoryRequirements.join(' ')} ${vacancy.description}`);
  const hasArabic = languageSkills.some((l) => l.name.toLowerCase().includes('arabic'));

  let languagePoints = 0;
  if (hasEnglish) languagePoints += englishFluencyBonus ? 4 : 2;
  if (requiresArabic) {
    if (hasArabic) languagePoints += 1;
    else potentialWeaknesses.push('Vacancy mentions Arabic language capability not listed on profile.');
  } else if (languageSkills.length >= 2) {
    languagePoints += 1;
  }
  languagePoints = Math.min(5, languagePoints);

  const digitalSkillNames = [
    ...applicantProfile.skills.filter((s) => s.category === 'software' || s.category === 'technical').map((s) => s.name),
    ...applicantProfile.experiences.flatMap((e) => e.toolsAndSystems ?? []),
  ];
  const jobDigitalMentions = KNOWN_DIGITAL_KEYWORDS.filter((kw) =>
    `${vacancy.description} ${vacancy.mandatoryRequirements.join(' ')} ${(vacancy.requiredSkills ?? []).join(' ')}`
      .toLowerCase()
      .includes(kw)
  );
  let digitalPoints = 0;
  if (jobDigitalMentions.length > 0) {
    const matchedDig = jobDigitalMentions.filter((kw) => applicantCorpusLower.includes(kw));
    digitalPoints = Math.round((matchedDig.length / jobDigitalMentions.length) * 5);
    if (matchedDig.length === 0) {
      potentialWeaknesses.push(`Missing listed digital/system skills (${jobDigitalMentions.slice(0, 3).join(', ')}).`);
    }
  } else {
    digitalPoints = digitalSkillNames.length >= 2 ? 4 : digitalSkillNames.length === 1 ? 3 : 1;
    if (applicantProfile.portfolioUrl) digitalPoints = Math.min(5, digitalPoints + 1);
  }
  const languageDigitalScore = Math.max(0, Math.min(10, languagePoints + digitalPoints));

  // 6. Salary and preferences (0..5)
  let salaryPoints = 1; // neutral when employer does not publish salary
  const applicantNums = parseAedNumbers(applicantProfile.salaryExpectationAed);
  const jobNums = parseAedNumbers(vacancy.salaryAedRange);
  if (applicantNums.length > 0 && jobNums.length > 0) {
    const appMin = Math.min(...applicantNums);
    const jobMax = Math.max(...jobNums);
    if (appMin <= jobMax) {
      salaryPoints = 2;
    } else {
      salaryPoints = 0;
      potentialWeaknesses.push(
        `Applicant salary expectation (${applicantProfile.salaryExpectationAed}) exceeds published offer (${vacancy.salaryAedRange}).`
      );
    }
  }

  let prefPoints = 0;
  const prefLocLower = applicantProfile.preferredLocation.toLowerCase();
  const jobLocLower = vacancy.location.toLowerCase();
  if (prefLocLower.includes('anywhere') || prefLocLower.includes('dubai') || jobLocLower.includes(prefLocLower)) {
    prefPoints += 1;
  }
  if (applicantProfile.relocationReadiness === 'immediate' || applicantProfile.relocationReadiness === 'within_1_month' || applicantProfile.relocationReadiness === 'flexible') {
    prefPoints += 1;
  }
  if (applicantProfile.passportStatus === 'valid_passport') {
    prefPoints += 1;
  }
  const salaryPreferencesScore = Math.max(0, Math.min(5, salaryPoints + prefPoints));

  const totalScore =
    skillsScore +
    experienceScore +
    educationCertificationsScore +
    industryDutiesScore +
    languageDigitalScore +
    salaryPreferencesScore;

  const scoreBreakdown: CareerMatchScoreBreakdown = {
    totalScore,
    skillsScore,
    experienceScore,
    educationCertificationsScore,
    industryDutiesScore,
    languageDigitalScore,
    salaryPreferencesScore,
  };

  // =========================================================================
  // THIRD: MATCH EXPLANATION & RECOMMENDATION
  // =========================================================================
  let recommendation = '';
  if (hardEligibilityStatus === 'rejected') {
    recommendation = `Not eligible: ${hardFailures[0]} Focus on verified roles matching your documented credentials and authorization.`;
  } else if (hardEligibilityStatus === 'eligible_with_uncertainties') {
    if (totalScore >= 70) {
      recommendation = `Strong skill/experience alignment (${totalScore}/100), but eligibility is NOT yet approved due to unconfirmed listing clauses. Confirm ${eligibilityUncertainties[0]} before preparing an application.`;
    } else {
      recommendation = `Moderate match (${totalScore}/100) with unverified eligibility clauses (${eligibilityUncertainties.length} uncertainty flag(s)). Address missing requirements and verify employer policy before applying.`;
    }
  } else if (totalScore >= 75) {
    recommendation = `High-priority verified match (${totalScore}/100) with confirmed eligibility. Proceed to tailor your truthful CV around ${matchingSkills.slice(0, 3).join(', ') || 'your core strengths'}.`;
  } else if (totalScore >= 55) {
    recommendation = `Solid match (${totalScore}/100) with confirmed eligibility. Highlight relevant experience and address missing preferred items where truthful.`;
  } else {
    recommendation = `Partial match (${totalScore}/100). Build the missing skills/credentials (${missingRequirements.slice(0, 3).join(', ') || 'listed requirements'}) before applying.`;
  }

  const explanation: CareerMatchExplanation = {
    compatibilityScore: totalScore,
    relevantApplicantQualifications: relevantApplicantQualifications.slice(0, 10),
    matchingExperience: matchingExperience.slice(0, 10),
    matchingSkills: matchingSkills.slice(0, 20),
    missingRequirements: Array.from(new Set(missingRequirements)).slice(0, 15),
    potentialWeaknesses: Array.from(new Set(potentialWeaknesses)).slice(0, 10),
    eligibilityUncertainties: Array.from(new Set(eligibilityUncertainties)).slice(0, 10),
    recommendation,
  };

  const salaryDisplay =
    vacancy.salaryAedRange && vacancy.salaryAedRange.trim().length >= 2
      ? vacancy.salaryAedRange.trim().slice(0, 80)
      : 'Undisclosed';

  const visaStatus: 'confirmed' | 'unknown' | 'rejected' =
    explicitNoVisa || verification?.visaSponsorshipStatus === 'rejected'
      ? 'rejected'
      : verification?.visaSponsorshipStatus === 'confirmed'
        ? 'confirmed'
        : 'unknown';

  const nationalityStatus: 'confirmed' | 'restricted' | 'unknown' =
    explicitUaeOnlyNationality ||
    verification?.nationalityEligibilityStatus === 'rejected' ||
    verification?.ethiopianEligibilityStatus === 'rejected'
      ? 'restricted'
      : verification?.ethiopianEligibilityStatus === 'confirmed'
        ? 'confirmed'
        : 'unknown';

  const vacancyVerificationStatus =
    verification?.overallVerdict === 'rejected' || verification?.listingActiveStatus === 'rejected'
      ? 'Rejected / Inactive'
      : vacancy.verificationStatus === 'verified'
        ? verification?.overallVerdict === 'confirmed'
          ? 'Verified Active (12-Point Confirmed)'
          : verification?.overallVerdict === 'unknown'
            ? 'Directory Verified (12-Point Unknown)'
            : 'Directory Verified (12-Point Audit Pending)'
        : vacancy.verificationStatus === 'under_review'
          ? 'Under Review'
          : 'Archived';

  return {
    jobId: vacancy.id,
    hardEligibilityStatus,
    eligibilityLabel,
    vocationalDegreeExemptionApplied,
    hardEligibilityReasons: hardFailures,
    scoreBreakdown,
    explanation,
    evidenceLinks: {
      jobId: vacancy.id,
      jobTitle: vacancy.title,
      employerName: vacancy.employerName,
      location: vacancy.location,
      sector: vacancy.sector,
      salaryDisplay,
      mandatoryRequirements: vacancy.mandatoryRequirements.slice(0, 20),
      requiredExperience: vacancy.experienceRequirements.slice(0, 300),
      visaStatus,
      nationalityStatus,
      vacancyVerificationStatus,
      sourceName: vacancy.sourceName,
      sourceUrl: vacancy.sourceUrl,
      officialApplicationUrl: vacancy.officialApplicationUrl,
      sourceEvidence: vacancy.sourceEvidence,
      lastCheckedAt: vacancy.lastCheckedAt,
      ...(verification
        ? {
            verificationVerdict: verification.overallVerdict,
            verificationRecordId: verification.id,
          }
        : {}),
    },
    evaluatedAt: nowIso,
  };
}

export function rankVerifiedDubaiJobs(
  input: CareerMatchingRankRequestInput,
  nowDate: Date = new Date()
): RankedCareerMatchesResult {
  const nowIso = nowDate.toISOString();

  // Map latest verification record per jobId
  const latestVerificationByJobId = new Map<string, VerificationContextInput>();
  for (const ver of input.verifications) {
    const existing = latestVerificationByJobId.get(ver.jobId);
    if (!existing || ver.lastVerifiedAt > existing.lastVerifiedAt) {
      latestVerificationByJobId.set(ver.jobId, ver);
    }
  }

  const excludedJobs: ExcludedRankedJobSummary[] = [];
  let duplicatesRemovedCount = 0;
  let excludedExpiredOrRejectedCount = 0;
  let excludedHardEligibilityCount = 0;

  // Step 4A: Deduplicate by canonical sourceUrl and normalized employer+title
  const seenUrlKeys = new Set<string>();
  const seenRoleEmployerKeys = new Set<string>();
  const uniqueVacancies: VacancyInput[] = [];

  // Sort deterministically so verified & most recently checked record wins on dedup
  const orderedVacancies = [...input.vacancies].sort((a, b) => {
    if (a.verificationStatus !== b.verificationStatus) {
      return a.verificationStatus === 'verified' ? -1 : 1;
    }
    return b.lastCheckedAt.localeCompare(a.lastCheckedAt);
  });

  for (const job of orderedVacancies) {
    const urlKey = job.sourceUrl.trim().toLowerCase().replace(/\/+$/, '');
    const roleEmployerKey = `${normalizeTerm(job.title)}|${normalizeTerm(job.employerName)}`;

    if (seenUrlKeys.has(urlKey) || seenRoleEmployerKeys.has(roleEmployerKey)) {
      duplicatesRemovedCount += 1;
      excludedJobs.push({
        jobId: job.id,
        jobTitle: job.title,
        employerName: job.employerName,
        exclusionReason: 'duplicate_listing',
        detail: 'Duplicate vacancy URL or employer/role listing removed.',
      });
      continue;
    }

    seenUrlKeys.add(urlKey);
    seenRoleEmployerKeys.add(roleEmployerKey);
    uniqueVacancies.push(job);
  }

  // Step 4B: Filter expired/rejected jobs & apply hard eligibility + deterministic scoring
  const eligibleEvaluations: CareerMatchEvaluation[] = [];

  for (const job of uniqueVacancies) {
    const verification = latestVerificationByJobId.get(job.id);

    if (job.verificationStatus !== 'verified') {
      excludedExpiredOrRejectedCount += 1;
      excludedJobs.push({
        jobId: job.id,
        jobTitle: job.title,
        employerName: job.employerName,
        exclusionReason: 'not_verified',
        detail: `Excluded because job verificationStatus is "${job.verificationStatus}".`,
      });
      continue;
    }

    if (isDateExpiredUtc(job.closingDate, nowIso)) {
      excludedExpiredOrRejectedCount += 1;
      excludedJobs.push({
        jobId: job.id,
        jobTitle: job.title,
        employerName: job.employerName,
        exclusionReason: 'expired_closing_date',
        detail: `Excluded because closing date (${job.closingDate}) has passed.`,
      });
      continue;
    }

    if (verification?.overallVerdict === 'rejected' || verification?.listingActiveStatus === 'rejected') {
      excludedExpiredOrRejectedCount += 1;
      excludedJobs.push({
        jobId: job.id,
        jobTitle: job.title,
        employerName: job.employerName,
        exclusionReason: 'verification_rejected',
        detail: 'Excluded because 12-point verification marked this listing rejected or inactive.',
      });
      continue;
    }

    const evaluation = evaluateCandidateAgainstVacancy(
      {
        applicantProfile: input.applicantProfile,
        vacancy: job,
        ...(verification ? { verification } : {}),
      },
      nowDate
    );

    if (evaluation.hardEligibilityStatus === 'rejected') {
      excludedHardEligibilityCount += 1;
      excludedJobs.push({
        jobId: job.id,
        jobTitle: job.title,
        employerName: job.employerName,
        exclusionReason: 'hard_eligibility_rejected',
        detail: evaluation.hardEligibilityReasons.join(' '),
      });
      continue;
    }

    eligibleEvaluations.push(evaluation);
  }

  // Step 4C: Deterministic ranking, capped at maximum 10 real jobs (never create artificial jobs)
  eligibleEvaluations.sort((a, b) => {
    if (b.scoreBreakdown.totalScore !== a.scoreBreakdown.totalScore) {
      return b.scoreBreakdown.totalScore - a.scoreBreakdown.totalScore;
    }
    if (a.hardEligibilityStatus !== b.hardEligibilityStatus) {
      return a.hardEligibilityStatus === 'eligible_confirmed' ? -1 : 1;
    }
    return a.jobId.localeCompare(b.jobId);
  });

  const top10 = eligibleEvaluations.slice(0, 10).map((evalItem, idx) => ({
    ...evalItem,
    rank: idx + 1,
  }));

  return {
    rankedAt: nowIso,
    totalCandidateJobsEvaluated: input.vacancies.length,
    duplicatesRemovedCount,
    excludedExpiredOrRejectedCount,
    excludedHardEligibilityCount,
    rankedMatches: top10,
    excludedJobs,
  };
}
