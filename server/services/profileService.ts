export {
  computeProfileCompletion,
  validateAdultRegistration,
  validateProfileUpdate,
} from './eligibilityService.ts';
export {
  CvValidationError,
  validateAndExtractCvDocument,
  type ExtractedCvDocument,
} from './cvExtractionService.ts';
export {
  reconcileCvWithApplicantProfile,
  type RawGeminiCvExtraction,
  type RawGeminiPersonalField,
} from './cvReconciliationService.ts';
