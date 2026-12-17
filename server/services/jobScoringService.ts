import type { z } from 'zod';
import type { deterministicScoreRequestSchema } from '../../src/shared/schemas.ts';
import type { DeterministicScoreBreakdown, ExperienceLevel } from '../../src/shared/types.ts';

type ScoringInput = z.infer<typeof deterministicScoreRequestSchema>;

const EXPERIENCE_RANK: Record<ExperienceLevel, number> = {
  entry: 1,
  mid: 2,
  senior: 3,
  executive: 4,
};

/**
 * Pure deterministic quick compatibility breakdown (30/25/15/15/10/5 = 100 pts).
 * Kept aligned with the full Career Matching Engine rubric.
 */
export function computeDeterministicJobScore(input: ScoringInput): DeterministicScoreBreakdown {
  // 1. Skills (0 - 30 points)
  const normalizedApplicantSkills = new Set(
    input.applicantSkills.map((skill) => skill.trim().toLowerCase())
  );

  const matchedSkills: string[] = [];
  const missingSkills: string[] = [];

  for (const requiredSkill of input.jobRequiredSkills) {
    const normalized = requiredSkill.trim().toLowerCase();
    if (normalizedApplicantSkills.has(normalized)) {
      matchedSkills.push(requiredSkill);
    } else {
      missingSkills.push(requiredSkill);
    }
  }

  const skillsScore =
    input.jobRequiredSkills.length === 0
      ? 15
      : Math.round((matchedSkills.length / input.jobRequiredSkills.length) * 30);

  // 2. Experience (0 - 25 points)
  const applicantRank = EXPERIENCE_RANK[input.applicantExperienceLevel];
  const requiredRank = EXPERIENCE_RANK[input.jobExperienceLevel];
  const rankDelta = applicantRank - requiredRank;
  let experienceScore = 25;
  if (rankDelta === -1) {
    experienceScore = 15;
  } else if (rankDelta <= -2) {
    experienceScore = 6;
  }

  // 3. Education & Certifications (0 - 15 points; non-degree vocational candidates still earn baseline credit)
  const educationCertificationsScore = input.hasFormalEducation ? 13 : 9;

  // 4. Industry & Job Duties (0 - 15 points)
  const industryDutiesScore = input.applicantSector === input.jobSector ? 15 : 4;

  // 5. Language & Digital Skills (0 - 10 points)
  const hasDigitalOrLang = input.applicantSkills.some((s) =>
    /english|arabic|office|excel|erp|pos|software|computer|cad/i.test(s)
  );
  const languageDigitalScore = hasDigitalOrLang ? 8 : 4;

  // 6. Salary & Preferences (0 - 5 points)
  const salaryPreferencesScore = input.hasValidPassport ? 5 : 3;

  const totalScore = Math.min(
    100,
    skillsScore +
      experienceScore +
      educationCertificationsScore +
      industryDutiesScore +
      languageDigitalScore +
      salaryPreferencesScore
  );

  return {
    totalScore,
    skillsScore,
    experienceScore,
    educationCertificationsScore,
    industryDutiesScore,
    languageDigitalScore,
    salaryPreferencesScore,
    matchedSkills,
    missingSkills,
  };
}
