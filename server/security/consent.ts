import { MINIMUM_ADULT_AGE } from '../../src/shared/constants.ts';
import { calculateAgeFromDob } from '../../src/shared/schemas.ts';

export interface AdultAndConsentCheckInput {
  isAdultConfirmed: boolean;
  aiProcessingConsent: boolean;
  dateOfBirth?: string;
}

export function assertAdultAndAiConsent(
  input: AdultAndConsentCheckInput,
  operationLabel: string
): void {
  if (!input.isAdultConfirmed) {
    throw new Error(
      `Adult eligibility confirmation (${MINIMUM_ADULT_AGE}+) is required before ${operationLabel}.`
    );
  }
  if (input.dateOfBirth) {
    const age = calculateAgeFromDob(input.dateOfBirth);
    if (age < MINIMUM_ADULT_AGE) {
      throw new Error(
        `Applicants must be ${MINIMUM_ADULT_AGE} years or older before ${operationLabel}.`
      );
    }
  }
  if (!input.aiProcessingConsent) {
    throw new Error(
      `Explicit AI processing consent is required before ${operationLabel}.`
    );
  }
}

export function assertAdultEligibilityOnly(
  isAdultConfirmed: boolean,
  operationLabel: string,
  dateOfBirth?: string
): void {
  if (!isAdultConfirmed) {
    throw new Error(
      `Adult eligibility confirmation (${MINIMUM_ADULT_AGE}+) is required before ${operationLabel}.`
    );
  }
  if (dateOfBirth && calculateAgeFromDob(dateOfBirth) < MINIMUM_ADULT_AGE) {
    throw new Error(
      `Applicants must be ${MINIMUM_ADULT_AGE} years or older before ${operationLabel}.`
    );
  }
}
