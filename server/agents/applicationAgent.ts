import type {
  ApplicationPreparationResult,
  ApplicationSubmissionResult,
  ApplicationValidationReport,
} from '../../src/shared/types.ts';
import type {
  PrepareApplicationRequestInput,
  SubmitApplicationRequestInput,
  ValidateApplicationRequestInput,
} from '../schemas/application.schema.ts';
import {
  prepareApplicationForApprovedMatch,
  submitAuthorizedApplication,
  validateApplicationPackage,
} from '../services/applicationService.ts';

export class ApplicationAgent {
  async prepareJobApplicationPackage(
    input: PrepareApplicationRequestInput,
    options?: { callerUid?: string }
  ): Promise<ApplicationPreparationResult> {
    return prepareApplicationForApprovedMatch(input, options);
  }

  validateJobApplicationPackage(
    input: ValidateApplicationRequestInput
  ): ApplicationValidationReport {
    return validateApplicationPackage(input);
  }

  async submitAuthorizedJobApplication(
    requestingUid: string,
    input: SubmitApplicationRequestInput
  ): Promise<ApplicationSubmissionResult> {
    return submitAuthorizedApplication({ requestingUid, input });
  }
}

export const applicationAgent = new ApplicationAgent();
