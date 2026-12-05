import { z } from 'zod';
import { MINIMUM_ADULT_AGE } from './constants.ts';

export const dubaiSectorSchema = z.enum([
  'hospitality_tourism',
  'healthcare_nursing',
  'construction_engineering',
  'logistics_aviation',
  'retail_customer_service',
  'it_digital_services',
  'finance_accounting',
  'facilities_management',
]);

export const experienceLevelSchema = z.enum(['entry', 'mid', 'senior', 'executive']);
export const degreeLevelSchema = z.enum([
  'high_school',
  'diploma',
  'bachelor',
  'master',
  'doctorate',
  'vocational_tvet',
]);
export const skillCategorySchema = z.enum([
  'technical',
  'language',
  'certification',
  'trade',
  'soft_skill',
]);
export const skillProficiencySchema = z.enum([
  'foundational',
  'intermediate',
  'advanced',
  'certified',
]);
export const passportStatusSchema = z.enum([
  'valid_passport',
  'renewal_in_progress',
  'not_yet_issued',
]);

export function calculateAgeFromDob(dateOfBirth: string, referenceDate: Date = new Date()): number {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateOfBirth);
  if (!match) {
    return -1;
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);

  const parsed = new Date(Date.UTC(year, month - 1, day));
  if (
    parsed.getUTCFullYear() !== year ||
    parsed.getUTCMonth() !== month - 1 ||
    parsed.getUTCDate() !== day
  ) {
    return -1;
  }

  const refYear = referenceDate.getUTCFullYear();
  const refMonth = referenceDate.getUTCMonth() + 1;
  const refDay = referenceDate.getUTCDate();

  let age = refYear - year;
  if (refMonth < month || (refMonth === month && refDay < day)) {
    age -= 1;
  }
  return age;
}

export const applicantRegistrationSchema = z
  .object({
    fullName: z.string().trim().min(2, 'Full name must be at least 2 characters').max(120),
    displayName: z.string().trim().min(2, 'Display name must be at least 2 characters').max(100),
    email: z.string().trim().email('Valid email address is required').min(5).max(160),
    phoneNumber: z
      .string()
      .trim()
      .min(7, 'Phone number must be at least 7 characters')
      .max(24)
      .regex(/^\+?[0-9\s\-()]{7,24}$/, 'Enter a valid international or Ethiopian phone number'),
    dateOfBirth: z
      .string()
      .trim()
      .regex(/^\d{4}-\d{2}-\d{2}$/, 'Date of birth must be formatted YYYY-MM-DD'),
    nationality: z.string().trim().min(2).max(64),
    ethiopianRegion: z.string().trim().min(2).max(80),
    currentCity: z.string().trim().min(2).max(80),
    passportStatus: passportStatusSchema,
    targetDubaiSector: dubaiSectorSchema,
    experienceLevel: experienceLevelSchema,
    isAdultConfirmed: z.boolean(),
  })
  .superRefine((data, ctx) => {
    const age = calculateAgeFromDob(data.dateOfBirth);
    if (age < 0 || age > 100) {
      ctx.addIssue({
        code: 'custom',
        path: ['dateOfBirth'],
        message: 'Enter a valid calendar date of birth.',
      });
      return;
    }
    if (age < MINIMUM_ADULT_AGE) {
      ctx.addIssue({
        code: 'custom',
        path: ['dateOfBirth'],
        message: `Eligibility restricted: applicants must be at least ${MINIMUM_ADULT_AGE} years old to register or submit CVs.`,
      });
    }
    if (!data.isAdultConfirmed) {
      ctx.addIssue({
        code: 'custom',
        path: ['isAdultConfirmed'],
        message: 'You must explicitly confirm that you are 18 years of age or older.',
      });
    }
  });

export const educationInputSchema = z
  .object({
    institution: z.string().trim().min(2).max(140),
    degreeLevel: degreeLevelSchema,
    fieldOfStudy: z.string().trim().min(2).max(140),
    country: z.string().trim().min(2).max(80),
    startYear: z.number().int().min(1950).max(2035),
    endYear: z.number().int().min(1950).max(2040).optional(),
  })
  .superRefine((data, ctx) => {
    if (data.endYear !== undefined && data.endYear < data.startYear) {
      ctx.addIssue({
        code: 'custom',
        path: ['endYear'],
        message: 'Completion year cannot be earlier than start year.',
      });
    }
  });

export const experienceInputSchema = z.object({
  employer: z.string().trim().min(2).max(140),
  jobTitle: z.string().trim().min(2).max(120),
  location: z.string().trim().min(2).max(100),
  startDate: z.string().trim().regex(/^\d{4}-\d{2}(-\d{2})?$/, 'Use YYYY-MM format'),
  endDate: z
    .string()
    .trim()
    .regex(/^\d{4}-\d{2}(-\d{2})?$/, 'Use YYYY-MM format')
    .optional(),
  isCurrent: z.boolean(),
  responsibilitiesSummary: z.string().trim().min(10).max(1200),
});

export const skillInputSchema = z.object({
  name: z.string().trim().min(1).max(80),
  category: skillCategorySchema,
  proficiency: skillProficiencySchema,
  issuingBody: z.string().trim().max(120).optional(),
});

export const cvDocumentMetadataSchema = z.object({
  fileName: z.string().trim().min(3).max(180),
  mimeType: z.enum([
    'application/pdf',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'text/plain',
  ]),
  fileSizeBytes: z.number().int().positive().max(5242880),
  sourceType: z.enum(['uploaded', 'tailored_ai']),
  extractedTextExcerpt: z.string().trim().max(4000).optional(),
});

export const intelligenceReadinessRequestSchema = z.object({
  displayName: z.string().trim().min(2).max(100),
  currentCity: z.string().trim().min(2).max(80),
  targetDubaiSector: dubaiSectorSchema,
  experienceLevel: experienceLevelSchema,
  isAdultConfirmed: z.literal(true),
  educationCount: z.number().int().min(0).max(50),
  experienceCount: z.number().int().min(0).max(50),
  skills: z.array(z.string().trim().min(1).max(80)).max(40),
  passportStatus: passportStatusSchema,
});

export const deterministicScoreRequestSchema = z.object({
  applicantSector: dubaiSectorSchema,
  applicantExperienceLevel: experienceLevelSchema,
  applicantSkills: z.array(z.string().trim().min(1).max(80)).max(60),
  hasFormalEducation: z.boolean(),
  hasValidPassport: z.boolean(),
  jobSector: dubaiSectorSchema,
  jobRequiredSkills: z.array(z.string().trim().min(1).max(80)).max(30),
  jobExperienceLevel: experienceLevelSchema,
});

export type ApplicantRegistrationInput = z.infer<typeof applicantRegistrationSchema>;
export type EducationInput = z.infer<typeof educationInputSchema>;
export type ExperienceInput = z.infer<typeof experienceInputSchema>;
export type SkillInput = z.infer<typeof skillInputSchema>;
export type CvDocumentMetadataInput = z.infer<typeof cvDocumentMetadataSchema>;
