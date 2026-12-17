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

export const educationCategorySchema = z.enum([
  'tvet_level_1',
  'tvet_level_2',
  'tvet_level_3',
  'tvet_level_4',
  'tvet_level_5',
  'certificate',
  'diploma',
  'bsc',
  'msc',
  'phd',
  'professional_certification',
  'short_course',
  'high_school',
  'practical_experience',
]);

export const completionStatusSchema = z.enum(['completed', 'in_progress', 'partial']);

export const skillCategorySchema = z.enum([
  'technical',
  'software',
  'professional',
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
  'conversational',
  'fluent',
  'native',
]);

export const passportStatusSchema = z.enum([
  'valid_passport',
  'renewal_in_progress',
  'not_yet_issued',
]);

export const relocationReadinessSchema = z.enum([
  'immediate',
  'within_1_month',
  'within_3_months',
  'flexible',
]);

export const availabilityStatusSchema = z.enum([
  'immediate',
  'two_weeks',
  'one_month',
  'negotiable',
]);

export const workAuthorizationStatusSchema = z.enum([
  'requires_uae_employer_visa',
  'valid_uae_residency',
  'gcc_transfer_eligible',
]);

const optionalHttpUrlSchema = z
  .string()
  .trim()
  .max(300, 'Portfolio URL must be 300 characters or fewer')
  .transform((val) => (val === '' ? undefined : val))
  .refine((val) => val === undefined || /^https?:\/\/.+$/i.test(val), {
    message: 'Portfolio URL must begin with http:// or https://',
  })
  .optional();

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

const baseApplicantProfileFields = {
  fullName: z.string().trim().min(2, 'Full name must be at least 2 characters').max(120),
  displayName: z.string().trim().min(2, 'Display name must be at least 2 characters').max(100),
  email: z.string().trim().email('Valid email address is required').min(5).max(160),
  phoneNumber: z
    .string()
    .trim()
    .min(7, 'Phone number must be at least 7 characters')
    .max(24)
    .regex(/^\+?[0-9\s\-()]{7,24}$/, 'Enter a valid international or Ethiopian phone number'),
  nationality: z.string().trim().min(2, 'Nationality is required').max(64),
  currentCountry: z.string().trim().min(2, 'Current country is required').max(80),
  ethiopianRegion: z.string().trim().min(2, 'Region is required').max(80),
  currentCity: z.string().trim().min(2, 'Current city is required').max(80),
  passportStatus: passportStatusSchema,
  portfolioUrl: optionalHttpUrlSchema,
  targetDubaiSector: dubaiSectorSchema,
  desiredJobCategories: z
    .array(z.string().trim().min(1).max(64))
    .min(1, 'Select at least one desired job category')
    .max(8, 'Select up to 8 desired job categories'),
  salaryExpectationAed: z.string().trim().min(2, 'Salary expectation is required').max(60),
  preferredLocation: z.string().trim().min(2, 'Preferred work location is required').max(100),
  relocationReadiness: relocationReadinessSchema,
  availability: availabilityStatusSchema,
  workAuthorizationStatus: workAuthorizationStatusSchema,
  experienceLevel: experienceLevelSchema,
  aiProcessingConsent: z.boolean(),
};

export const applicantRegistrationSchema = z
  .object({
    ...baseApplicantProfileFields,
    dateOfBirth: z
      .string()
      .trim()
      .regex(/^\d{4}-\d{2}-\d{2}$/, 'Date of birth must be formatted YYYY-MM-DD'),
    isAdultConfirmed: z.boolean(),
  })
  .strict()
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
    if (!data.aiProcessingConsent) {
      ctx.addIssue({
        code: 'custom',
        path: ['aiProcessingConsent'],
        message: 'Explicit consent for AI profile processing is required to continue.',
      });
    }
  });

export const applicantProfileUpdateSchema = z
  .object({
    ...baseApplicantProfileFields,
  })
  .strict();

export const educationInputSchema = z
  .object({
    educationCategory: educationCategorySchema,
    institution: z.string().trim().min(2, 'Institution or training provider is required').max(140),
    qualification: z.string().trim().min(2, 'Qualification or certificate title is required').max(140),
    fieldOfStudy: z.string().trim().min(2, 'Field of study or trade is required').max(140),
    country: z.string().trim().min(2, 'Country is required').max(80),
    startDate: z
      .string()
      .trim()
      .regex(/^\d{4}(-\d{2}(-\d{2})?)?$/, 'Use YYYY or YYYY-MM format'),
    graduationDate: z
      .string()
      .trim()
      .transform((val) => (val === '' ? undefined : val))
      .refine((val) => val === undefined || /^\d{4}(-\d{2}(-\d{2})?)?$/.test(val), {
        message: 'Graduation date must use YYYY or YYYY-MM format',
      })
      .optional(),
    completionStatus: completionStatusSchema,
  })
  .superRefine((data, ctx) => {
    if (data.graduationDate && data.graduationDate < data.startDate) {
      ctx.addIssue({
        code: 'custom',
        path: ['graduationDate'],
        message: 'Graduation date cannot be earlier than start date.',
      });
    }
  });

export const experienceInputSchema = z
  .object({
    employer: z.string().trim().min(2, 'Employer or business name is required').max(140),
    jobTitle: z.string().trim().min(2, 'Position / job title is required').max(120),
    industry: z.string().trim().min(2, 'Industry is required').max(100),
    location: z.string().trim().min(2, 'Work location is required').max(100),
    startDate: z.string().trim().regex(/^\d{4}-\d{2}(-\d{2})?$/, 'Use YYYY-MM format'),
    endDate: z
      .string()
      .trim()
      .transform((val) => (val === '' ? undefined : val))
      .refine((val) => val === undefined || /^\d{4}-\d{2}(-\d{2})?$/.test(val), {
        message: 'End date must use YYYY-MM format',
      })
      .optional(),
    isCurrent: z.boolean(),
    responsibilitiesSummary: z
      .string()
      .trim()
      .min(10, 'Summarize key responsibilities (at least 10 characters)')
      .max(1200),
    achievements: z
      .string()
      .trim()
      .max(1200)
      .transform((val) => (val === '' ? undefined : val))
      .optional(),
    toolsAndSystems: z.array(z.string().trim().min(1).max(60)).max(20).optional(),
  })
  .superRefine((data, ctx) => {
    if (!data.isCurrent && data.endDate && data.endDate < data.startDate) {
      ctx.addIssue({
        code: 'custom',
        path: ['endDate'],
        message: 'End date cannot be earlier than start date.',
      });
    }
  });

export const skillInputSchema = z.object({
  name: z.string().trim().min(1, 'Skill or language name is required').max(80),
  category: skillCategorySchema,
  proficiency: skillProficiencySchema,
  issuingBody: z
    .string()
    .trim()
    .max(120)
    .transform((val) => (val === '' ? undefined : val))
    .optional(),
});

export const cvDocumentMetadataSchema = z.object({
  fileName: z.string().trim().min(3).max(180),
  mimeType: z.enum([
    'application/pdf',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'text/plain',
  ]),
  fileSizeBytes: z.number().int().positive().max(5242880),
  sourceType: z.enum(['uploaded_metadata', 'tailored_ai']),
  extractedTextExcerpt: z.string().trim().max(4000).optional(),
});

export const jobSourceAdapterTypeSchema = z.enum([
  'official_employer_career_page',
  'permitted_public_feed',
  'admin_imported_url',
]);

export const discoveryAdapterTypeSchema = z.enum([
  'google_search_grounding',
  'official_employer_career_page',
  'permitted_public_feed',
  'admin_imported_url',
]);

export const jobSourceInputSchema = z.object({
  name: z.string().trim().min(2).max(120),
  domain: z.string().trim().min(4).max(160),
  licensingAuthority: z.string().trim().min(2).max(120),
  status: z.enum(['active', 'paused', 'revoked']),
  adapterType: jobSourceAdapterTypeSchema.optional(),
  feedOrCareerUrl: z
    .string()
    .trim()
    .max(400)
    .transform((val) => (val === '' ? undefined : val))
    .refine((val) => val === undefined || /^https:\/\/.+$/i.test(val), {
      message: 'Feed or career URL must begin with https://',
    })
    .optional(),
});

export const verifiedJobInputSchema = z.object({
  title: z.string().trim().min(3).max(140),
  employerName: z.string().trim().min(2).max(140),
  emirate: z.literal('Dubai'),
  location: z.string().trim().min(2).max(120),
  sector: dubaiSectorSchema,
  sourceId: z.string().trim().min(1).max(128).regex(/^[a-zA-Z0-9_\-]+$/),
  sourceName: z.string().trim().min(2).max(140),
  discoveryAdapter: discoveryAdapterTypeSchema,
  verificationStatus: z.enum(['verified', 'under_review', 'archived']),
  mohreLicenseRef: z.string().trim().min(3).max(80),
  sourceUrl: z
    .string()
    .trim()
    .min(10)
    .max(400)
    .refine((val) => /^https:\/\/.+$/i.test(val), {
      message: 'Source URL must begin with https://',
    }),
  officialApplicationUrl: z
    .string()
    .trim()
    .min(10)
    .max(400)
    .refine((val) => /^https:\/\/.+$/i.test(val), {
      message: 'Official application URL must begin with https://',
    }),
  description: z.string().trim().min(10).max(4000),
  mandatoryRequirements: z.array(z.string().trim().min(1).max(240)).max(20),
  preferredQualifications: z.array(z.string().trim().min(1).max(240)).max(20),
  experienceRequirements: z.string().trim().min(2).max(300),
  salaryAedRange: z
    .string()
    .trim()
    .max(80)
    .transform((val) => (val === '' ? undefined : val))
    .optional(),
  postingDate: z
    .string()
    .trim()
    .max(40)
    .transform((val) => (val === '' ? undefined : val))
    .optional(),
  closingDate: z
    .string()
    .trim()
    .max(40)
    .transform((val) => (val === '' ? undefined : val))
    .optional(),
  requiredSkills: z.array(z.string().trim().min(1).max(80)).max(20).optional(),
  sourceEvidence: z.string().trim().min(10).max(600),
  healthcareLicensingCheck: z
    .string()
    .trim()
    .max(300)
    .transform((val) => (val === '' ? undefined : val))
    .optional(),
  lastCheckedAt: z.string().trim().min(10).max(40),
});

export const intelligenceReadinessRequestSchema = z.object({
  displayName: z.string().trim().min(2).max(100),
  nationality: z.string().trim().min(2).max(64),
  currentCountry: z.string().trim().min(2).max(80),
  currentCity: z.string().trim().min(2).max(80),
  targetDubaiSector: dubaiSectorSchema,
  desiredJobCategories: z.array(z.string().trim().min(1).max(64)).min(1).max(8),
  salaryExpectationAed: z.string().trim().min(2).max(60),
  preferredLocation: z.string().trim().min(2).max(100),
  relocationReadiness: relocationReadinessSchema,
  availability: availabilityStatusSchema,
  workAuthorizationStatus: workAuthorizationStatusSchema,
  experienceLevel: experienceLevelSchema,
  passportStatus: passportStatusSchema,
  portfolioUrl: optionalHttpUrlSchema,
  isAdultConfirmed: z.boolean().refine((v) => v === true, 'Adult confirmation is required.'),
  aiProcessingConsent: z.boolean().refine((v) => v === true, 'AI processing consent is required.'),
  educations: z
    .array(
      z.object({
        educationCategory: educationCategorySchema,
        institution: z.string().trim().min(1).max(140),
        qualification: z.string().trim().min(1).max(140),
        fieldOfStudy: z.string().trim().min(1).max(140),
        completionStatus: completionStatusSchema,
      })
    )
    .max(25),
  experiences: z
    .array(
      z.object({
        employer: z.string().trim().min(1).max(140),
        jobTitle: z.string().trim().min(1).max(120),
        industry: z.string().trim().min(1).max(100),
        isCurrent: z.boolean(),
        achievements: z.string().trim().max(500).optional(),
        toolsAndSystems: z.array(z.string().trim().min(1).max(60)).max(20).optional(),
      })
    )
    .max(25),
  skills: z
    .array(
      z.object({
        name: z.string().trim().min(1).max(80),
        category: skillCategorySchema,
        proficiency: skillProficiencySchema,
      })
    )
    .max(50),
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

export const hardEligibilityStatusSchema = z.enum([
  'eligible_confirmed',
  'eligible_with_uncertainties',
  'rejected',
]);

export const matchingApplicantProfileSchema = z.object({
  uid: z.string().trim().min(1).max(128).regex(/^[a-zA-Z0-9_\-]+$/),
  displayName: z.string().trim().min(2).max(100),
  nationality: z.string().trim().min(2).max(64),
  currentCountry: z.string().trim().min(2).max(80),
  currentCity: z.string().trim().min(2).max(80),
  targetDubaiSector: dubaiSectorSchema,
  desiredJobCategories: z.array(z.string().trim().min(1).max(64)).min(1).max(8),
  salaryExpectationAed: z.string().trim().min(2).max(60),
  preferredLocation: z.string().trim().min(2).max(100),
  relocationReadiness: relocationReadinessSchema,
  availability: availabilityStatusSchema,
  workAuthorizationStatus: workAuthorizationStatusSchema,
  experienceLevel: experienceLevelSchema,
  passportStatus: passportStatusSchema,
  portfolioUrl: optionalHttpUrlSchema,
  isAdultConfirmed: z.boolean().refine((v) => v === true, 'Adult confirmation is required.'),
  educations: z
    .array(
      z.object({
        educationCategory: educationCategorySchema,
        institution: z.string().trim().min(1).max(140),
        qualification: z.string().trim().min(1).max(140),
        fieldOfStudy: z.string().trim().min(1).max(140),
        startDate: z.string().trim().max(20),
        graduationDate: z.string().trim().max(20).optional(),
        completionStatus: completionStatusSchema,
      })
    )
    .max(25),
  experiences: z
    .array(
      z.object({
        employer: z.string().trim().min(1).max(140),
        jobTitle: z.string().trim().min(1).max(120),
        industry: z.string().trim().min(1).max(100),
        location: z.string().trim().min(1).max(100),
        startDate: z.string().trim().max(20),
        endDate: z.string().trim().max(20).optional(),
        isCurrent: z.boolean(),
        responsibilitiesSummary: z.string().trim().max(1200),
        achievements: z.string().trim().max(1200).optional(),
        toolsAndSystems: z.array(z.string().trim().min(1).max(60)).max(20).optional(),
      })
    )
    .max(25),
  skills: z
    .array(
      z.object({
        name: z.string().trim().min(1).max(80),
        category: skillCategorySchema,
        proficiency: skillProficiencySchema,
        issuingBody: z.string().trim().max(120).optional(),
      })
    )
    .max(50),
});

export const matchingVacancyInputSchema = z.object({
  id: z.string().trim().min(1).max(128).regex(/^[a-zA-Z0-9_\-]+$/),
  title: z.string().trim().min(2).max(140),
  employerName: z.string().trim().min(2).max(140),
  location: z.string().trim().min(2).max(120),
  sector: dubaiSectorSchema,
  sourceName: z.string().trim().min(2).max(140),
  verificationStatus: z.enum(['verified', 'under_review', 'archived']),
  sourceUrl: z
    .string()
    .trim()
    .min(10)
    .max(400)
    .refine((val) => /^https:\/\/.+$/i.test(val), {
      message: 'Vacancy sourceUrl must use https://',
    }),
  officialApplicationUrl: z
    .string()
    .trim()
    .min(10)
    .max(400)
    .refine((val) => /^https:\/\/.+$/i.test(val), {
      message: 'Vacancy officialApplicationUrl must use https://',
    }),
  description: z.string().trim().min(10).max(4000),
  mandatoryRequirements: z.array(z.string().trim().min(1).max(240)).max(20),
  preferredQualifications: z.array(z.string().trim().min(1).max(240)).max(20),
  experienceRequirements: z.string().trim().min(2).max(300),
  salaryAedRange: z.string().trim().max(80).optional(),
  postingDate: z.string().trim().max(40).optional(),
  closingDate: z.string().trim().max(40).optional(),
  requiredSkills: z.array(z.string().trim().min(1).max(80)).max(20).optional(),
  sourceEvidence: z.string().trim().min(10).max(600),
  healthcareLicensingCheck: z.string().trim().max(300).optional(),
  lastCheckedAt: z.string().trim().min(10).max(40),
});

export const matchingVerificationContextSchema = z.object({
  id: z.string().trim().min(1).max(128).regex(/^[a-zA-Z0-9_\-]+$/),
  jobId: z.string().trim().min(1).max(128).regex(/^[a-zA-Z0-9_\-]+$/),
  overallVerdict: z.enum(['confirmed', 'unknown', 'rejected']),
  listingActiveStatus: z.enum(['confirmed', 'unknown', 'rejected']),
  overseasApplicationsStatus: z.enum(['confirmed', 'unknown', 'rejected']),
  nationalityEligibilityStatus: z.enum(['confirmed', 'unknown', 'rejected']),
  ethiopianEligibilityStatus: z.enum(['confirmed', 'unknown', 'rejected']),
  visaSponsorshipStatus: z.enum(['confirmed', 'unknown', 'rejected']),
  lastVerifiedAt: z.string().trim().min(10).max(40),
});

export const careerMatchingRankRequestSchema = z.object({
  applicantProfile: matchingApplicantProfileSchema,
  vacancies: z.array(matchingVacancyInputSchema).max(60),
  verifications: z.array(matchingVerificationContextSchema).max(80).default([]),
});

export const careerMatchingSingleRequestSchema = z.object({
  applicantProfile: matchingApplicantProfileSchema,
  vacancy: matchingVacancyInputSchema,
  verification: matchingVerificationContextSchema.optional(),
});

export const jobMatchRecordInputSchema = z.object({
  jobId: z.string().trim().min(1).max(128).regex(/^[a-zA-Z0-9_\-]+$/),
  jobTitle: z.string().trim().min(2).max(140),
  employerName: z.string().trim().min(2).max(140),
  salaryDisplay: z.string().trim().min(2).max(80),
  mandatoryRequirements: z.array(z.string().trim().min(1).max(240)).max(20),
  requiredExperience: z.string().trim().min(2).max(300),
  visaStatus: z.enum(['confirmed', 'unknown', 'rejected']),
  nationalityStatus: z.enum(['confirmed', 'restricted', 'unknown']),
  vacancyVerificationStatus: z.string().trim().min(2).max(120),
  sourceUrl: z
    .string()
    .trim()
    .min(10)
    .max(400)
    .refine((val) => /^https:\/\/.+$/i.test(val)),
  officialApplicationUrl: z
    .string()
    .trim()
    .min(10)
    .max(400)
    .refine((val) => /^https:\/\/.+$/i.test(val)),
  sourceEvidence: z.string().trim().min(10).max(600),
  lastCheckedAt: z.string().trim().min(10).max(40),
  totalScore: z.number().int().min(0).max(100),
  skillsScore: z.number().int().min(0).max(30),
  experienceScore: z.number().int().min(0).max(25),
  educationCertificationsScore: z.number().int().min(0).max(15),
  industryDutiesScore: z.number().int().min(0).max(15),
  languageDigitalScore: z.number().int().min(0).max(10),
  salaryPreferencesScore: z.number().int().min(0).max(5),
  hardEligibilityStatus: hardEligibilityStatusSchema,
  eligibilityLabel: z.string().trim().min(3).max(120),
  vocationalDegreeExemptionApplied: z.boolean(),
  rankPosition: z.number().int().min(1).max(10).optional(),
  relevantApplicantQualifications: z.array(z.string().trim().min(1).max(200)).max(10),
  matchingExperience: z.array(z.string().trim().min(1).max(200)).max(10),
  matchingSkills: z.array(z.string().trim().min(1).max(120)).max(20),
  missingRequirements: z.array(z.string().trim().min(1).max(200)).max(15),
  potentialWeaknesses: z.array(z.string().trim().min(1).max(240)).max(10),
  eligibilityUncertainties: z.array(z.string().trim().min(1).max(240)).max(10),
  recommendation: z.string().trim().min(5).max(500),
  matchedAt: z.string().trim().min(10).max(40),
});

export const cvComparisonContextSchema = z.object({
  fullName: z.string().trim().max(120).optional(),
  email: z.string().trim().max(160).optional(),
  phoneNumber: z.string().trim().max(24).optional(),
  nationality: z.string().trim().max(64).optional(),
  currentCountry: z.string().trim().max(80).optional(),
  currentCity: z.string().trim().max(80).optional(),
  portfolioUrl: optionalHttpUrlSchema,
  isAdultConfirmed: z.boolean().refine((v) => v === true, 'Adult confirmation is required.'),
  aiProcessingConsent: z.boolean().refine((v) => v === true, 'AI processing consent is required.'),
  existingEducations: z
    .array(
      z.object({
        institution: z.string().trim().max(140),
        qualification: z.string().trim().max(140),
        startDate: z.string().trim().max(20),
        graduationDate: z.string().trim().max(20).optional(),
      })
    )
    .max(25)
    .default([]),
  existingExperiences: z
    .array(
      z.object({
        employer: z.string().trim().max(140),
        jobTitle: z.string().trim().max(120),
        startDate: z.string().trim().max(20),
        endDate: z.string().trim().max(20).optional(),
      })
    )
    .max(25)
    .default([]),
  existingSkills: z.array(z.string().trim().max(80)).max(50).default([]),
});

export const adminFeedInspectSchema = z.object({
  mode: z.enum(['permitted_public_feed', 'admin_curated_urls']),
  url: z
    .string()
    .trim()
    .min(10)
    .max(400)
    .refine((val) => /^https:\/\/.+$/i.test(val), {
      message: 'Discovery feed and curated job URLs must use https://',
    }),
  sourceName: z.string().trim().min(2).max(120),
  allowedDomains: z.array(z.string().trim().min(3).max(160)).min(1).max(30),
});

export const discoverySourceInputSchema = z.object({
  id: z.string().trim().min(1).max(128).regex(/^[a-zA-Z0-9_\-]+$/),
  name: z.string().trim().min(2).max(120),
  domain: z.string().trim().min(4).max(160),
  status: z.enum(['active', 'paused', 'revoked']),
  adapterType: jobSourceAdapterTypeSchema.optional(),
  feedOrCareerUrl: z
    .string()
    .trim()
    .max(400)
    .refine((val) => /^https:\/\/.+$/i.test(val), {
      message: 'Feed or career URL must begin with https://',
    })
    .optional(),
});

export const discoveryRunRequestSchema = z.object({
  applicantProfile: intelligenceReadinessRequestSchema,
  adapters: z
    .array(discoveryAdapterTypeSchema)
    .min(1, 'Select at least one discovery adapter')
    .max(4),
  sources: z.array(discoverySourceInputSchema).max(30).default([]),
  adminImportedUrls: z
    .array(
      z
        .string()
        .trim()
        .min(10)
        .max(400)
        .refine((val) => /^https:\/\/.+$/i.test(val), {
          message: 'Imported vacancy URLs must begin with https://',
        })
    )
    .max(10)
    .default([]),
  preferredCategories: z.array(z.string().trim().min(1).max(40)).max(12).default([]),
});

export const adminImportVacancyUrlSchema = z.object({
  url: z
    .string()
    .trim()
    .min(10)
    .max(400)
    .refine((val) => /^https:\/\/.+$/i.test(val), {
      message: 'Vacancy URL must begin with https://',
    }),
  sourceId: z.string().trim().min(1).max(128).regex(/^[a-zA-Z0-9_\-]+$/).optional(),
  sourceName: z.string().trim().min(2).max(140).optional(),
  sectorHint: dubaiSectorSchema.optional(),
});

export const verificationTriStateSchema = z.enum(['confirmed', 'unknown', 'rejected']);

export const verificationEvidenceTierSchema = z.enum([
  'direct_employer_page',
  'registered_official_source',
  'third_party_portal',
  'search_result_only',
]);

export const pageFetchOutcomeSchema = z.enum([
  'fetched_ok',
  'http_not_found',
  'http_gone',
  'blocked_by_website_policy',
  'unreachable_or_timeout',
  'search_result_only',
]);

export const jobVerificationRequestSchema = z.object({
  jobId: z.string().trim().min(1).max(128).regex(/^[a-zA-Z0-9_\-]+$/).optional(),
  vacancyTitle: z.string().trim().min(2).max(140),
  statedEmployerName: z.string().trim().min(2).max(140),
  statedLocation: z.string().trim().min(2).max(120).default('Dubai, UAE'),
  originalSourceUrl: z
    .string()
    .trim()
    .min(10)
    .max(400)
    .refine((val) => /^https:\/\/.+$/i.test(val), {
      message: 'Original vacancy URL must begin with https://',
    }),
  officialApplicationUrl: z
    .string()
    .trim()
    .max(400)
    .transform((val) => (val === '' ? undefined : val))
    .refine((val) => val === undefined || /^https:\/\/.+$/i.test(val), {
      message: 'Official application URL must begin with https://',
    })
    .optional(),
  discoveryAdapter: discoveryAdapterTypeSchema.optional(),
  registeredSourceDomain: z.string().trim().max(160).optional(),
});

export const jobVerificationRecordInputSchema = z.object({
  jobId: z.string().trim().min(1).max(128).regex(/^[a-zA-Z0-9_\-]+$/),
  statedEmployerName: z.string().trim().min(2).max(140),
  vacancyTitle: z.string().trim().min(2).max(140),
  originalSourceUrl: z
    .string()
    .trim()
    .min(10)
    .max(400)
    .refine((val) => /^https:\/\/.+$/i.test(val), {
      message: 'Original source URL must begin with https://',
    }),
  officialApplicationUrl: z
    .string()
    .trim()
    .min(10)
    .max(400)
    .refine((val) => /^https:\/\/.+$/i.test(val), {
      message: 'Official application URL must begin with https://',
    }),
  evidenceSourceTier: verificationEvidenceTierSchema,
  directEmployerEvidence: z.boolean(),
  pageFetchOutcome: pageFetchOutcomeSchema,
  websiteRestrictionEncountered: z.boolean(),
  overallVerdict: verificationTriStateSchema,
  employerStatus: verificationTriStateSchema,
  titleStatus: verificationTriStateSchema,
  locationStatus: verificationTriStateSchema,
  listingActiveStatus: verificationTriStateSchema,
  overseasApplicationsStatus: verificationTriStateSchema,
  nationalityEligibilityStatus: verificationTriStateSchema,
  ethiopianEligibilityStatus: verificationTriStateSchema,
  visaSponsorshipStatus: verificationTriStateSchema,
  postingDate: z
    .string()
    .trim()
    .max(40)
    .transform((val) => (val === '' ? undefined : val))
    .optional(),
  closingDate: z
    .string()
    .trim()
    .max(40)
    .transform((val) => (val === '' ? undefined : val))
    .optional(),
  educationSummary: z.string().trim().min(3).max(400),
  experienceSummary: z.string().trim().min(3).max(400),
  verdictSummary: z.string().trim().min(5).max(500),
  evidenceHighlights: z.array(z.string().trim().min(2).max(240)).max(8),
  lastVerifiedAt: z.string().trim().min(10).max(40),
});

export const tailoredCvGenerateRequestSchema = z.object({
  applicantProfile: matchingApplicantProfileSchema.extend({
    fullName: z.string().trim().min(2).max(120),
    email: z.string().trim().email().max(160),
    phoneNumber: z.string().trim().min(6).max(24),
    aiProcessingConsent: z.boolean().refine((v) => v === true, 'AI processing consent is required.'),
    projects: z
      .array(
        z.object({
          title: z.string().trim().min(1).max(140),
          role: z.string().trim().max(100).optional(),
          description: z.string().trim().min(1).max(600),
          technologies: z.array(z.string().trim().min(1).max(60)).max(15).default([]),
          url: optionalHttpUrlSchema,
        })
      )
      .max(10)
      .default([]),
  }),
  originalCvExcerpt: z.string().trim().max(16000).optional().default(''),
  selectedJob: matchingVacancyInputSchema,
  extraEmployerRequirements: z.array(z.string().trim().min(2).max(240)).max(10).default([]),
  customScreeningQuestions: z.array(z.string().trim().min(4).max(240)).max(6).default([]),
});

export const tailoredCvDocumentSchema = z.object({
  header: z.object({
    fullName: z.string().trim().min(2).max(120),
    targetTitle: z.string().trim().min(2).max(140),
    email: z.string().trim().email().max(160),
    phoneNumber: z.string().trim().min(4).max(32),
    location: z.string().trim().min(2).max(140),
    nationality: z.string().trim().min(2).max(64),
    workAuthorizationLabel: z.string().trim().min(2).max(120),
    portfolioUrl: optionalHttpUrlSchema,
  }),
  professionalSummary: z.string().trim().min(20).max(1500),
  coreCompetencies: z.array(z.string().trim().min(1).max(100)).max(24),
  workExperience: z
    .array(
      z.object({
        sourceRecordId: z.string().trim().max(128).optional(),
        employer: z.string().trim().min(1).max(140),
        jobTitle: z.string().trim().min(1).max(120),
        location: z.string().trim().min(1).max(120),
        startDate: z.string().trim().max(30),
        endDate: z.string().trim().max(30).optional(),
        isCurrent: z.boolean(),
        bulletPoints: z.array(z.string().trim().min(3).max(400)).max(10),
      })
    )
    .max(25),
  professionalAchievements: z.array(z.string().trim().min(3).max(400)).max(12),
  education: z
    .array(
      z.object({
        educationCategory: educationCategorySchema,
        institution: z.string().trim().min(1).max(140),
        qualification: z.string().trim().min(1).max(140),
        fieldOfStudy: z.string().trim().min(1).max(140),
        startDate: z.string().trim().max(30),
        graduationDate: z.string().trim().max(30).optional(),
        completionStatus: completionStatusSchema,
      })
    )
    .max(25),
  technicalSkills: z.array(z.string().trim().min(1).max(100)).max(40),
  certifications: z
    .array(
      z.object({
        name: z.string().trim().min(1).max(140),
        issuingBody: z.string().trim().max(140).optional(),
      })
    )
    .max(20),
  languages: z
    .array(
      z.object({
        language: z.string().trim().min(1).max(60),
        proficiency: z.string().trim().min(1).max(60),
      })
    )
    .max(15),
  projects: z
    .array(
      z.object({
        title: z.string().trim().min(1).max(140),
        role: z.string().trim().max(100).optional(),
        description: z.string().trim().min(1).max(600),
        technologies: z.array(z.string().trim().min(1).max(60)).max(15),
        url: optionalHttpUrlSchema,
      })
    )
    .max(10),
});

export const tailoredCoverLetterSchema = z.object({
  recipientLine: z.string().trim().min(2).max(180),
  subjectLine: z.string().trim().min(3).max(180),
  salutation: z.string().trim().min(2).max(100),
  openingParagraph: z.string().trim().min(15).max(1200),
  bodyParagraphs: z.array(z.string().trim().min(15).max(1400)).min(1).max(5),
  closingParagraph: z.string().trim().min(15).max(1200),
  signOff: z.string().trim().min(2).max(80),
  signatureName: z.string().trim().min(2).max(120),
});

export const tailoredDocumentExportRequestSchema = z.object({
  format: z.enum(['docx', 'pdf']),
  documentKind: z.enum(['cv', 'cover_letter', 'combined']),
  applicantApproved: z.boolean().default(false),
  employerName: z.string().trim().min(2).max(140),
  jobTitle: z.string().trim().min(2).max(140),
  cv: tailoredCvDocumentSchema,
  coverLetter: tailoredCoverLetterSchema,
});

export const applicationStatusSchema = z.enum([
  'prepared',
  'awaiting_approval',
  'approved',
  'submitted',
  'submission_failed',
  'interview_invited',
  'rejected',
  'withdrawn',
]);

export const employerResponseTypeSchema = z.enum([
  'acknowledgement',
  'screening_request',
  'interview_invited',
  'offer',
  'rejected',
  'other',
]);

const FORBIDDEN_CREDENTIAL_KEYS = new Set([
  'password',
  'portalpassword',
  'loginpassword',
  'loginsecret',
  'portalsecret',
  'sessioncookie',
  'cookies',
  'captchabypass',
  'bypasscaptcha',
  'bypasslogin',
  'autologin',
]);

function containsForbiddenCredentialKey(input: unknown, depth = 0): string | null {
  if (depth > 5 || !input || typeof input !== 'object') {
    return null;
  }
  if (Array.isArray(input)) {
    for (const item of input) {
      const hit = containsForbiddenCredentialKey(item, depth + 1);
      if (hit) return hit;
    }
    return null;
  }
  for (const [key, value] of Object.entries(input as Record<string, unknown>)) {
    if (FORBIDDEN_CREDENTIAL_KEYS.has(key.toLowerCase())) {
      return key;
    }
    const nested = containsForbiddenCredentialKey(value, depth + 1);
    if (nested) return nested;
  }
  return null;
}

export const applicationSharedAnswerSchema = z.object({
  question: z.string().trim().min(3).max(240),
  answer: z.string().trim().min(2).max(1200),
  requiresApplicantVerification: z.boolean().default(false),
});

export const applicationSharedApplicantFieldSchema = z.object({
  label: z.string().trim().min(2).max(80),
  value: z.string().trim().min(1).max(300),
});

function guardAgainstForbiddenCredentials<T extends z.ZodTypeAny>(schema: T) {
  return z
    .unknown()
    .superRefine((raw, ctx) => {
      const forbiddenKey = containsForbiddenCredentialKey(raw);
      if (forbiddenKey) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `Forbidden portal credential or bypass field detected (${forbiddenKey}). Third-party passwords and login/CAPTCHA bypasses are strictly prohibited.`,
        });
      }
    })
    .pipe(schema);
}

export const prepareApplicationRequestSchema = guardAgainstForbiddenCredentials(
  z.object({
    applicantProfile: tailoredCvGenerateRequestSchema.shape.applicantProfile,
    originalCvExcerpt: z.string().trim().max(16000).optional().default(''),
    selectedJob: matchingVacancyInputSchema,
    sourceId: z.string().trim().max(128).optional().default(''),
    compatibilityScore: z.number().int().min(0).max(100),
    existingTailoredPackage: z
      .object({
        cv: tailoredCvDocumentSchema,
        coverLetter: tailoredCoverLetterSchema,
        applicationAnswers: z.array(applicationSharedAnswerSchema).max(10).optional(),
      })
      .optional(),
    customScreeningQuestions: z.array(z.string().trim().min(4).max(240)).max(6).default([]),
    extraEmployerRequirements: z.array(z.string().trim().min(2).max(240)).max(10).default([]),
  })
);

export const validateApplicationRequestSchema = guardAgainstForbiddenCredentials(
  z.object({
    applicantProfile: z.object({
      fullName: z.string().trim().min(2).max(120),
      email: z.string().trim().email().max(160),
      phoneNumber: z.string().trim().min(6).max(24),
      nationality: z.string().trim().min(2).max(64),
      passportStatus: passportStatusSchema,
      workAuthorizationStatus: workAuthorizationStatusSchema,
      isAdultConfirmed: z.boolean().refine((v) => v === true, 'Adult confirmation is required.'),
      aiProcessingConsent: z.boolean().refine((v) => v === true, 'AI processing consent is required.'),
    }),
    jobId: z.string().trim().min(1).max(128),
    employerName: z.string().trim().min(2).max(140),
    jobTitle: z.string().trim().min(2).max(140),
    officialApplicationUrl: z
      .string()
      .trim()
      .url()
      .refine((u) => u.startsWith('https://'), 'Official application URL must use HTTPS.'),
    cvDocumentTitle: z.string().trim().min(2).max(180),
    cv: tailoredCvDocumentSchema,
    coverLetter: tailoredCoverLetterSchema,
    sharedAnswers: z.array(applicationSharedAnswerSchema).max(12),
  })
);

export const submitApplicationRequestSchema = guardAgainstForbiddenCredentials(
  z.object({
    applicationId: z.string().trim().min(1).max(128),
    applicantUid: z.string().trim().min(1).max(128),
    jobId: z.string().trim().min(1).max(128),
    sourceId: z.string().trim().max(128).optional().default(''),
    employerName: z.string().trim().min(2).max(140),
    jobTitle: z.string().trim().min(2).max(140),
    officialApplicationUrl: z
      .string()
      .trim()
      .url()
      .refine((u) => u.startsWith('https://'), 'Official application URL must use HTTPS.'),
    applicantApproved: z.boolean(),
    applicantApprovedAt: z.string().trim().max(64).optional(),
    applicantSummary: z.object({
      fullName: z.string().trim().min(2).max(120),
      email: z.string().trim().email().max(160),
      phoneNumber: z.string().trim().min(6).max(24),
      nationality: z.string().trim().min(2).max(64),
      workAuthorizationStatus: workAuthorizationStatusSchema,
    }),
    cv: tailoredCvDocumentSchema,
    coverLetter: tailoredCoverLetterSchema,
    sharedAnswers: z.array(applicationSharedAnswerSchema).max(12),
  })
);

export const adminJobModerationValidateSchema = z.object({
  action: z.enum(['moderate_status', 'archive_duplicates']),
  jobId: z.string().trim().min(1).max(128).regex(/^[a-zA-Z0-9_\-]+$/).optional(),
  nextStatus: z.enum(['verified', 'under_review', 'archived']).optional(),
  canonicalJobId: z.string().trim().min(1).max(128).regex(/^[a-zA-Z0-9_\-]+$/).optional(),
  duplicateJobIds: z
    .array(z.string().trim().min(1).max(128).regex(/^[a-zA-Z0-9_\-]+$/))
    .max(40)
    .optional(),
});

export const adminAccountGovernanceValidateSchema = z.object({
  targetUid: z.string().trim().min(1).max(128).regex(/^[a-zA-Z0-9_\-]+$/),
  accountStatus: z.enum(['active', 'suspended']),
});

export const qaEvaluationRequestSchema = z.object({
  job: z.object({
    id: z.string().trim().min(1).max(128),
    title: z.string().trim().min(1).max(200),
    employerName: z.string().trim().min(1).max(200),
    emirate: z.string().trim().min(1).max(80),
    location: z.string().trim().min(1).max(160),
    sector: dubaiSectorSchema,
    sourceId: z.string().trim().max(128),
    sourceName: z.string().trim().max(160),
    discoveryAdapter: discoveryAdapterTypeSchema,
    verificationStatus: z.enum(['verified', 'under_review', 'archived']),
    sourceUrl: z.string().trim().max(500),
    officialApplicationUrl: z.string().trim().max(500),
    description: z.string().trim().max(6000),
    mandatoryRequirements: z.array(z.string().trim().max(300)).max(25),
    preferredQualifications: z.array(z.string().trim().max(300)).max(25),
    experienceRequirements: z.string().trim().max(400),
    salaryAedRange: z.string().trim().max(100).optional(),
    postingDate: z.string().trim().max(50).optional(),
    closingDate: z.string().trim().max(50).optional(),
    requiredSkills: z.array(z.string().trim().max(100)).max(25).optional(),
    sourceEvidence: z.string().trim().max(800),
    healthcareLicensingCheck: z.string().trim().max(400).optional(),
    lastCheckedAt: z.string().trim().max(60),
  }),
  jobSource: z
    .object({
      id: z.string().trim().min(1).max(128),
      name: z.string().trim().min(1).max(160),
      domain: z.string().trim().min(1).max(200),
      status: z.enum(['active', 'paused', 'revoked']),
      adapterType: jobSourceAdapterTypeSchema.optional(),
      feedOrCareerUrl: z.string().trim().max(500).optional(),
    })
    .optional(),
  verification: matchingVerificationContextSchema
    .extend({
      employerStatus: verificationTriStateSchema.optional(),
      titleStatus: verificationTriStateSchema.optional(),
      locationStatus: verificationTriStateSchema.optional(),
      evidenceSourceTier: verificationEvidenceTierSchema.optional(),
      directEmployerEvidence: z.boolean().optional(),
      pageFetchOutcome: pageFetchOutcomeSchema.optional(),
      postingDate: z.string().trim().max(50).optional(),
      closingDate: z.string().trim().max(50).optional(),
    })
    .optional(),
  applicantProfile: tailoredCvGenerateRequestSchema.shape.applicantProfile
    .extend({
      isAdultConfirmed: z.boolean(),
      aiProcessingConsent: z.boolean().optional(),
      dateOfBirth: z.string().trim().max(24).optional(),
      ageYearsAtVerification: z.number().int().min(0).max(120).optional(),
      adultEligibilityStatus: z.string().trim().max(40).optional(),
      profileCompletionPercent: z.number().min(0).max(100).optional(),
    })
    .optional(),
  cvDocuments: z
    .array(
      z.object({
        id: z.string().trim().min(1).max(128),
        fileName: z.string().trim().min(1).max(200),
        mimeType: z.string().trim().max(140),
        sourceType: z.enum(['uploaded_metadata', 'tailored_ai']),
        extractedTextExcerpt: z.string().trim().max(5000).optional(),
      })
    )
    .max(20)
    .optional(),
  originalCvExcerpt: z.string().trim().max(16000).optional().default(''),
  savedMatch: z
    .object({
      id: z.string().trim().min(1).max(128),
      jobId: z.string().trim().min(1).max(128),
      totalScore: z.number(),
      skillsScore: z.number(),
      experienceScore: z.number(),
      educationCertificationsScore: z.number(),
      industryDutiesScore: z.number(),
      languageDigitalScore: z.number(),
      salaryPreferencesScore: z.number(),
      hardEligibilityStatus: hardEligibilityStatusSchema,
      eligibilityLabel: z.string().trim().max(160),
      vocationalDegreeExemptionApplied: z.boolean(),
      rankPosition: z.number().int().optional(),
      eligibilityUncertainties: z.array(z.string().trim().max(260)).max(15),
      sourceUrl: z.string().trim().max(500),
      officialApplicationUrl: z.string().trim().max(500),
      matchedAt: z.string().trim().max(60),
    })
    .optional(),
  tailoredCv: tailoredCvDocumentSchema.optional(),
  coverLetter: tailoredCoverLetterSchema.optional(),
  application: z
    .object({
      id: z.string().trim().min(1).max(128),
      applicantUid: z.string().trim().min(1).max(128),
      jobId: z.string().trim().min(1).max(128),
      jobTitle: z.string().trim().min(1).max(180),
      employerName: z.string().trim().min(1).max(180),
      officialApplicationUrl: z.string().trim().max(500).optional(),
      status: applicationStatusSchema,
      applicantApproved: z.boolean(),
      applicantApprovedAt: z.string().trim().max(64).optional(),
      compatibilityScore: z.number().optional(),
      cvDocumentId: z.string().trim().max(128).optional(),
      cvDocumentTitle: z.string().trim().max(200).optional(),
      cvSummarySnapshot: z.string().trim().max(4000).optional(),
      coverLetterSummary: z.string().trim().max(4000).optional(),
      sharedAnswersText: z.string().trim().max(4500).optional(),
      sharedApplicantSummary: z.string().trim().max(2500).optional(),
      attachedDocumentsSummary: z.string().trim().max(600).optional(),
      requiredFieldsValidated: z.boolean().optional(),
      submissionChannel: z
        .enum(['official_integration', 'official_portal_manual', 'unsubmitted'])
        .optional(),
      applicationReferenceNumber: z.string().trim().max(160).optional(),
      confirmedSubmittedAt: z.string().trim().max(64).optional(),
      submissionOutcomeNote: z.string().trim().max(800).optional(),
      hasForbiddenCredentialKeys: z.boolean().optional(),
    })
    .optional(),
});

export type ApplicantRegistrationInput = z.infer<typeof applicantRegistrationSchema>;
export type ApplicantProfileUpdateInput = z.infer<typeof applicantProfileUpdateSchema>;
export type EducationInput = z.infer<typeof educationInputSchema>;
export type ExperienceInput = z.infer<typeof experienceInputSchema>;
export type SkillInput = z.infer<typeof skillInputSchema>;
export type CvDocumentMetadataInput = z.infer<typeof cvDocumentMetadataSchema>;
export type JobSourceInput = z.infer<typeof jobSourceInputSchema>;
export type VerifiedJobInput = z.infer<typeof verifiedJobInputSchema>;
export type CvComparisonContextInput = z.infer<typeof cvComparisonContextSchema>;
export type AdminFeedInspectInput = z.infer<typeof adminFeedInspectSchema>;
export type DiscoveryRunRequestInput = z.infer<typeof discoveryRunRequestSchema>;
export type AdminImportVacancyUrlInput = z.infer<typeof adminImportVacancyUrlSchema>;
export type JobVerificationRequestInput = z.infer<typeof jobVerificationRequestSchema>;
export type JobVerificationRecordInput = z.infer<typeof jobVerificationRecordInputSchema>;
export type CareerMatchingRankRequestInput = z.infer<typeof careerMatchingRankRequestSchema>;
export type CareerMatchingSingleRequestInput = z.infer<typeof careerMatchingSingleRequestSchema>;
export type JobMatchRecordInput = z.infer<typeof jobMatchRecordInputSchema>;
export type TailoredCvGenerateRequestInput = z.infer<typeof tailoredCvGenerateRequestSchema>;
export type TailoredDocumentExportRequestInput = z.infer<typeof tailoredDocumentExportRequestSchema>;
export type PrepareApplicationRequestInput = z.infer<typeof prepareApplicationRequestSchema>;
export type ValidateApplicationRequestInput = z.infer<typeof validateApplicationRequestSchema>;
export type SubmitApplicationRequestInput = z.infer<typeof submitApplicationRequestSchema>;
export type AdminJobModerationValidateInput = z.infer<typeof adminJobModerationValidateSchema>;
export type AdminAccountGovernanceValidateInput = z.infer<typeof adminAccountGovernanceValidateSchema>;
export type QaEvaluationRequestInput = z.infer<typeof qaEvaluationRequestSchema>;




