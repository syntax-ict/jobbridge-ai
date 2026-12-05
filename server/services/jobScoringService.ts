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
 * Pure deterministic job compatibility engine.
 * Evaluates applicant readiness against a verified vacancy without stochastic AI variance.
 */
export function computeDeterministicJobScore(input: ScoringInput): DeterministicScoreBreakdown {
  // 1. Sector alignment (0 - 30 points)
  const sectorAlignment = input.applicantSector === input.jobSector ? 30 : 8;

  // 2. Experience alignment (0 - 25 points)
  const applicantRank = EXPERIENCE_RANK[input.applicantExperienceLevel];
  const requiredRank = EXPERIENCE_RANK[input.jobExperienceLevel];
  const rankDelta = applicantRank - requiredRank;
  let experienceAlignment = 25;
  if (rankDelta === -1) {
    experienceAlignment = 15;
  } else if (rankDelta <= -2) {
    experienceAlignment = 6;
  } else if (rankDelta >= 1) {
    experienceAlignment = 25;
  }

  // 3. Skill overlap (0 - 35 points)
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

  const skillMatch =
    input.jobRequiredSkills.length === 0
      ? 20
      : Math.round((matchedSkills.length / input.jobRequiredSkills.length) * 35);

  // 4. Credential & Passport Readiness (0 - 10 points)
  let credentialReadiness = 0;
  if (input.hasFormalEducation) credentialReadiness += 5;
  if (input.hasValidPassport) credentialReadiness += 5;

  const totalScore = Math.min(
    100,
    sectorAlignment + experienceAlignment + skillMatch + credentialReadiness
  );

  return {
    totalScore,
    sectorAlignment,
    skillMatch,
    experienceAlignment,
    credentialReadiness,
    matchedSkills,
    missingSkills,
  };
}
