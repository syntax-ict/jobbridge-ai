import { MINIMUM_ADULT_AGE } from '../../src/shared/constants.ts';
import {
  applicantRegistrationSchema,
  calculateAgeFromDob,
  type ApplicantRegistrationInput,
} from '../../src/shared/schemas.ts';
import type { RegistrationValidationResponse } from '../../src/shared/types.ts';

export function validateAdultRegistration(
  rawPayload: unknown
): { ok: true; data: RegistrationValidationResponse } | { ok: false; errors: Record<string, string> } {
  const parsed = applicantRegistrationSchema.safeParse(rawPayload);
  if (!parsed.success) {
    const errors: Record<string, string> = {};
    for (const issue of parsed.error.issues) {
      const key = issue.path.join('.') || 'form';
      if (!errors[key]) {
        errors[key] = issue.message;
      }
    }
    return { ok: false, errors };
  }

  const input: ApplicantRegistrationInput = parsed.data;
  const ageYears = calculateAgeFromDob(input.dateOfBirth);

  if (ageYears < MINIMUM_ADULT_AGE || !input.isAdultConfirmed) {
    return {
      ok: false,
      errors: {
        dateOfBirth: `Applicants must be ${MINIMUM_ADULT_AGE} years or older to register on JOBBRIDGE AI.`,
      },
    };
  }

  // Initial completion score on registration (identity + eligibility verified = 35%)
  const profileCompletionPercent = input.passportStatus === 'valid_passport' ? 40 : 35;

  return {
    ok: true,
    data: {
      eligible: true,
      ageYears,
      sanitizedSummary: {
        displayName: input.displayName,
        nationality: input.nationality,
        currentCity: input.currentCity,
        targetDubaiSector: input.targetDubaiSector,
        experienceLevel: input.experienceLevel,
        profileCompletionPercent,
      },
      sanitizedIdentity: {
        fullName: input.fullName,
        email: input.email,
        phoneNumber: input.phoneNumber,
        dateOfBirth: input.dateOfBirth,
        passportStatus: input.passportStatus,
        ethiopianRegion: input.ethiopianRegion,
        ageYearsAtVerification: ageYears,
      },
    },
  };
}
