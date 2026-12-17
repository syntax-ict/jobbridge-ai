import { MINIMUM_ADULT_AGE } from '../../src/shared/constants.ts';
import {
  applicantProfileUpdateSchema,
  applicantRegistrationSchema,
  calculateAgeFromDob,
  type ApplicantProfileUpdateInput,
  type ApplicantRegistrationInput,
} from '../../src/shared/schemas.ts';
import type {
  ProfileUpdateValidationResponse,
  RegistrationValidationResponse,
  SanitizedApplicantProfilePayload,
} from '../../src/shared/types.ts';

function collectZodErrors(issues: Array<{ path: PropertyKey[]; message: string }>): Record<string, string> {
  const errors: Record<string, string> = {};
  for (const issue of issues) {
    const key = issue.path.map((p) => String(p)).join('.') || 'form';
    if (!errors[key]) {
      errors[key] = issue.message;
    }
  }
  return errors;
}

export function computeProfileCompletion(
  input: Pick<
    SanitizedApplicantProfilePayload,
    'passportStatus' | 'portfolioUrl' | 'desiredJobCategories' | 'salaryExpectationAed'
  >,
  counts: { educationCount?: number; experienceCount?: number; skillCount?: number } = {}
): number {
  let score = 35; // Verified adult identity + contact + AI consent + preferences
  if (input.desiredJobCategories.length > 0 && input.salaryExpectationAed.trim().length > 0) {
    score += 10;
  }
  if (input.passportStatus === 'valid_passport') {
    score += 5;
  }
  if (input.portfolioUrl) {
    score += 5;
  }
  if ((counts.educationCount ?? 0) > 0) {
    score += 15;
  }
  if ((counts.experienceCount ?? 0) > 0) {
    score += 15;
  }
  if ((counts.skillCount ?? 0) > 0) {
    score += 15;
  }
  return Math.min(100, score);
}

function toSanitizedProfile(
  input: ApplicantRegistrationInput | ApplicantProfileUpdateInput,
  counts?: { educationCount?: number; experienceCount?: number; skillCount?: number }
): SanitizedApplicantProfilePayload {
  const base: SanitizedApplicantProfilePayload = {
    fullName: input.fullName,
    displayName: input.displayName,
    email: input.email,
    phoneNumber: input.phoneNumber,
    nationality: input.nationality,
    currentCountry: input.currentCountry,
    ethiopianRegion: input.ethiopianRegion,
    currentCity: input.currentCity,
    passportStatus: input.passportStatus,
    ...(input.portfolioUrl ? { portfolioUrl: input.portfolioUrl } : {}),
    targetDubaiSector: input.targetDubaiSector,
    desiredJobCategories: input.desiredJobCategories,
    salaryExpectationAed: input.salaryExpectationAed,
    preferredLocation: input.preferredLocation,
    relocationReadiness: input.relocationReadiness,
    availability: input.availability,
    workAuthorizationStatus: input.workAuthorizationStatus,
    experienceLevel: input.experienceLevel,
    aiProcessingConsent: Boolean(input.aiProcessingConsent),
    profileCompletionPercent: 0,
  };

  base.profileCompletionPercent = computeProfileCompletion(base, counts);
  return base;
}

export function validateAdultRegistration(
  rawPayload: unknown
): { ok: true; data: RegistrationValidationResponse } | { ok: false; errors: Record<string, string> } {
  const parsed = applicantRegistrationSchema.safeParse(rawPayload);
  if (!parsed.success) {
    return { ok: false, errors: collectZodErrors(parsed.error.issues) };
  }

  const input = parsed.data;
  const ageYears = calculateAgeFromDob(input.dateOfBirth);

  if (ageYears < MINIMUM_ADULT_AGE || !input.isAdultConfirmed) {
    return {
      ok: false,
      errors: {
        dateOfBirth: `Applicants must be ${MINIMUM_ADULT_AGE} years or older to register on JOBBRIDGE AI.`,
      },
    };
  }

  if (!input.aiProcessingConsent) {
    return {
      ok: false,
      errors: {
        aiProcessingConsent: 'Explicit AI processing consent is required.',
      },
    };
  }

  const sanitized = toSanitizedProfile(input);

  return {
    ok: true,
    data: {
      eligible: true,
      ageYears,
      sanitizedProfile: {
        ...sanitized,
        dateOfBirth: input.dateOfBirth,
        ageYearsAtVerification: ageYears,
      },
    },
  };
}

export function validateProfileUpdate(
  rawPayload: unknown,
  counts?: { educationCount?: number; experienceCount?: number; skillCount?: number }
): { ok: true; data: ProfileUpdateValidationResponse } | { ok: false; errors: Record<string, string> } {
  const parsed = applicantProfileUpdateSchema.safeParse(rawPayload);
  if (!parsed.success) {
    return { ok: false, errors: collectZodErrors(parsed.error.issues) };
  }

  const sanitized = toSanitizedProfile(parsed.data, counts);
  return {
    ok: true,
    data: {
      valid: true,
      sanitizedProfile: sanitized,
    },
  };
}
