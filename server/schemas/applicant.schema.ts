import { z } from 'zod';
import { MAX_CV_UPLOAD_BYTES } from '../../src/shared/constants.ts';
import {
  adminAccountGovernanceValidateSchema,
  applicantProfileUpdateSchema,
  applicantRegistrationSchema,
  calculateAgeFromDob,
  cvComparisonContextSchema,
  cvDocumentMetadataSchema,
  educationInputSchema,
  experienceInputSchema,
  intelligenceReadinessRequestSchema,
  skillInputSchema,
  type AdminAccountGovernanceValidateInput,
  type ApplicantProfileUpdateInput,
  type ApplicantRegistrationInput,
  type CvComparisonContextInput,
  type CvDocumentMetadataInput,
  type EducationInput,
  type ExperienceInput,
  type SkillInput,
} from '../../src/shared/schemas.ts';

export const cvAnalyzeRequestSchema = z.object({
  fileName: z.string().trim().min(1).max(200),
  mimeType: z.string().trim().max(150).default(''),
  fileBase64: z.string().min(1).max(Math.ceil((MAX_CV_UPLOAD_BYTES * 4) / 3) + 256),
  comparisonContext: cvComparisonContextSchema,
});

export type CvAnalyzeRequestInput = z.infer<typeof cvAnalyzeRequestSchema>;
export type IntelligenceReadinessInput = z.infer<typeof intelligenceReadinessRequestSchema>;

export {
  adminAccountGovernanceValidateSchema,
  applicantProfileUpdateSchema,
  applicantRegistrationSchema,
  calculateAgeFromDob,
  cvComparisonContextSchema,
  cvDocumentMetadataSchema,
  educationInputSchema,
  experienceInputSchema,
  intelligenceReadinessRequestSchema,
  skillInputSchema,
  type AdminAccountGovernanceValidateInput,
  type ApplicantProfileUpdateInput,
  type ApplicantRegistrationInput,
  type CvComparisonContextInput,
  type CvDocumentMetadataInput,
  type EducationInput,
  type ExperienceInput,
  type SkillInput,
};
