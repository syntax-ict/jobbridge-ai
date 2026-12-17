export type UserRole = 'applicant' | 'admin';
export type UserAccountStatus = 'active' | 'suspended';

export type DubaiSector =
  | 'hospitality_tourism'
  | 'healthcare_nursing'
  | 'construction_engineering'
  | 'logistics_aviation'
  | 'retail_customer_service'
  | 'it_digital_services'
  | 'finance_accounting'
  | 'facilities_management';

export type ExperienceLevel = 'entry' | 'mid' | 'senior' | 'executive';

export type EducationCategory =
  | 'tvet_level_1'
  | 'tvet_level_2'
  | 'tvet_level_3'
  | 'tvet_level_4'
  | 'tvet_level_5'
  | 'certificate'
  | 'diploma'
  | 'bsc'
  | 'msc'
  | 'phd'
  | 'professional_certification'
  | 'short_course'
  | 'high_school'
  | 'practical_experience';

export type CompletionStatus = 'completed' | 'in_progress' | 'partial';

export type SkillCategory =
  | 'technical'
  | 'software'
  | 'professional'
  | 'language'
  | 'certification'
  | 'trade'
  | 'soft_skill';

export type SkillProficiency =
  | 'foundational'
  | 'intermediate'
  | 'advanced'
  | 'certified'
  | 'conversational'
  | 'fluent'
  | 'native';

export type PassportStatus = 'valid_passport' | 'renewal_in_progress' | 'not_yet_issued';
export type RelocationReadiness = 'immediate' | 'within_1_month' | 'within_3_months' | 'flexible';
export type AvailabilityStatus = 'immediate' | 'two_weeks' | 'one_month' | 'negotiable';
export type WorkAuthorizationStatus =
  | 'requires_uae_employer_visa'
  | 'valid_uae_residency'
  | 'gcc_transfer_eligible';

export type JobSourceStatus = 'active' | 'paused' | 'revoked';
export type ApplicationStatus =
  | 'prepared'
  | 'awaiting_approval'
  | 'approved'
  | 'submitted'
  | 'submission_failed'
  | 'interview_invited'
  | 'rejected'
  | 'withdrawn';

export type ApplicationSubmissionChannel =
  | 'official_integration'
  | 'official_portal_manual'
  | 'unsubmitted';

export type EmployerResponseType =
  | 'acknowledgement'
  | 'screening_request'
  | 'interview_invited'
  | 'offer'
  | 'rejected'
  | 'other';

export type NavModuleId =
  | 'overview'
  | 'registration'
  | 'profile'
  | 'intelligence'
  | 'discovery'
  | 'recommendations'
  | 'cv_studio'
  | 'applications'
  | 'qa_evaluator'
  | 'admin';

export interface UserAccount {
  uid: string;
  email: string;
  displayName: string;
  role: UserRole;
  accountStatus?: UserAccountStatus;
  emailVerified: boolean;
  authProvider: 'password' | 'google.com';
  createdAt: string;
  updatedAt: string;
}

export interface ApplicantProfile {
  uid: string;
  fullName: string;
  displayName: string;
  email: string;
  phoneNumber: string;
  dateOfBirth: string;
  nationality: string;
  currentCountry: string;
  ethiopianRegion: string;
  currentCity: string;
  passportStatus: PassportStatus;
  portfolioUrl?: string;
  targetDubaiSector: DubaiSector;
  desiredJobCategories: string[];
  salaryExpectationAed: string;
  preferredLocation: string;
  relocationReadiness: RelocationReadiness;
  availability: AvailabilityStatus;
  workAuthorizationStatus: WorkAuthorizationStatus;
  experienceLevel: ExperienceLevel;
  isAdultConfirmed: boolean;
  ageYearsAtVerification: number;
  adultEligibilityStatus: 'verified_adult';
  aiProcessingConsent: boolean;
  aiConsentAcceptedAt: string;
  aiConsentRevokedAt?: string;
  profileCompletionPercent: number;
  createdAt: string;
  updatedAt: string;
}

export interface EducationRecord {
  id: string;
  applicantUid: string;
  educationCategory: EducationCategory;
  institution: string;
  qualification: string;
  fieldOfStudy: string;
  country: string;
  startDate: string;
  graduationDate?: string;
  completionStatus: CompletionStatus;
  createdAt: string;
  updatedAt: string;
}

export interface ExperienceRecord {
  id: string;
  applicantUid: string;
  employer: string;
  jobTitle: string;
  industry: string;
  location: string;
  startDate: string;
  endDate?: string;
  isCurrent: boolean;
  responsibilitiesSummary: string;
  achievements?: string;
  toolsAndSystems?: string[];
  createdAt: string;
  updatedAt: string;
}

export interface SkillCredential {
  id: string;
  applicantUid: string;
  name: string;
  category: SkillCategory;
  proficiency: SkillProficiency;
  issuingBody?: string;
  createdAt: string;
  updatedAt: string;
}

export type JobSourceAdapterType =
  | 'official_employer_career_page'
  | 'permitted_public_feed'
  | 'admin_imported_url';

export type DiscoveryAdapterType =
  | 'google_search_grounding'
  | JobSourceAdapterType;

export interface JobSource {
  id: string;
  name: string;
  domain: string;
  licensingAuthority: string;
  status: JobSourceStatus;
  adapterType?: JobSourceAdapterType;
  feedOrCareerUrl?: string;
  createdByUid: string;
  createdAt: string;
  updatedAt: string;
}

export interface VerifiedJob {
  id: string;
  title: string;
  employerName: string;
  emirate: 'Dubai';
  location: string;
  sector: DubaiSector;
  sourceId: string;
  sourceName: string;
  discoveryAdapter: DiscoveryAdapterType;
  verificationStatus: 'verified' | 'under_review' | 'archived';
  mohreLicenseRef: string;
  sourceUrl: string;
  officialApplicationUrl: string;
  description: string;
  mandatoryRequirements: string[];
  preferredQualifications: string[];
  experienceRequirements: string;
  salaryAedRange?: string;
  postingDate?: string;
  closingDate?: string;
  requiredSkills?: string[];
  sourceEvidence: string;
  healthcareLicensingCheck?: string;
  lastCheckedAt: string;
  createdByUid: string;
  createdAt: string;
  updatedAt: string;
}

export type HardEligibilityStatus =
  | 'eligible_confirmed'
  | 'eligible_with_uncertainties'
  | 'rejected';

export interface CareerMatchScoreBreakdown {
  totalScore: number; // 0..100
  skillsScore: number; // 0..30
  experienceScore: number; // 0..25
  educationCertificationsScore: number; // 0..15
  industryDutiesScore: number; // 0..15
  languageDigitalScore: number; // 0..10
  salaryPreferencesScore: number; // 0..5
}

export interface CareerMatchExplanation {
  compatibilityScore: number;
  relevantApplicantQualifications: string[];
  matchingExperience: string[];
  matchingSkills: string[];
  missingRequirements: string[];
  potentialWeaknesses: string[];
  eligibilityUncertainties: string[];
  recommendation: string;
}

export type VisaMatchStatus = 'confirmed' | 'unknown' | 'rejected';
export type NationalityMatchStatus = 'confirmed' | 'restricted' | 'unknown';

export interface CareerMatchEvidenceLinks {
  jobId: string;
  jobTitle: string;
  employerName: string;
  location: string;
  sector: DubaiSector;
  salaryDisplay: string;
  mandatoryRequirements: string[];
  requiredExperience: string;
  visaStatus: VisaMatchStatus;
  nationalityStatus: NationalityMatchStatus;
  vacancyVerificationStatus: string;
  sourceName: string;
  sourceUrl: string;
  officialApplicationUrl: string;
  sourceEvidence: string;
  lastCheckedAt: string;
  verificationVerdict?: VerificationTriState;
  verificationRecordId?: string;
}

export interface CareerMatchEvaluation {
  jobId: string;
  hardEligibilityStatus: HardEligibilityStatus;
  eligibilityLabel: string;
  vocationalDegreeExemptionApplied: boolean;
  hardEligibilityReasons: string[];
  scoreBreakdown: CareerMatchScoreBreakdown;
  explanation: CareerMatchExplanation;
  evidenceLinks: CareerMatchEvidenceLinks;
  evaluatedAt: string;
}

export interface ExcludedRankedJobSummary {
  jobId: string;
  jobTitle: string;
  employerName: string;
  exclusionReason:
    | 'duplicate_listing'
    | 'not_verified'
    | 'expired_closing_date'
    | 'verification_rejected'
    | 'hard_eligibility_rejected';
  detail: string;
}

export interface RankedCareerMatchesResult {
  rankedAt: string;
  totalCandidateJobsEvaluated: number;
  duplicatesRemovedCount: number;
  excludedExpiredOrRejectedCount: number;
  excludedHardEligibilityCount: number;
  rankedMatches: Array<CareerMatchEvaluation & { rank: number }>;
  excludedJobs: ExcludedRankedJobSummary[];
}

export interface JobMatchRecord {
  id: string;
  applicantUid: string;
  jobId: string;
  jobTitle: string;
  employerName: string;
  salaryDisplay: string;
  mandatoryRequirements: string[];
  requiredExperience: string;
  visaStatus: VisaMatchStatus;
  nationalityStatus: NationalityMatchStatus;
  vacancyVerificationStatus: string;
  sourceUrl: string;
  officialApplicationUrl: string;
  sourceEvidence: string;
  lastCheckedAt: string;
  totalScore: number;
  skillsScore: number;
  experienceScore: number;
  educationCertificationsScore: number;
  industryDutiesScore: number;
  languageDigitalScore: number;
  salaryPreferencesScore: number;
  hardEligibilityStatus: HardEligibilityStatus;
  eligibilityLabel: string;
  vocationalDegreeExemptionApplied: boolean;
  rankPosition?: number;
  relevantApplicantQualifications: string[];
  matchingExperience: string[];
  matchingSkills: string[];
  missingRequirements: string[];
  potentialWeaknesses: string[];
  eligibilityUncertainties: string[];
  recommendation: string;
  matchedAt: string;
  createdAt: string;
  updatedAt: string;
}

export interface CvDocumentRecord {
  id: string;
  applicantUid: string;
  fileName: string;
  mimeType:
    | 'application/pdf'
    | 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
    | 'text/plain';
  fileSizeBytes: number;
  sourceType: 'uploaded_metadata' | 'tailored_ai';
  extractedTextExcerpt?: string;
  createdAt: string;
  updatedAt: string;
}

export interface ApplicationSharedAnswer {
  question: string;
  answer: string;
  requiresApplicantVerification: boolean;
}

export interface ApplicationSharedApplicantField {
  label: string;
  value: string;
}

export interface ApplicationDocumentCheckResult {
  cvAttached: boolean;
  cvFileName: string;
  cvMimeType: string;
  cvReadyForExport: boolean;
  coverLetterAttached: boolean;
  coverLetterWordCount: number;
  issues: string[];
  allDocumentsValid: boolean;
}

export interface EmployerResponseEntry {
  id: string;
  recordedAt: string;
  responseType: EmployerResponseType;
  summary: string;
  employerContactChannel?: string;
  nextStepDate?: string;
}

export interface JobApplicationRecord {
  id: string;
  applicantUid: string;
  jobId: string;
  jobTitle: string;
  employerName: string;
  jobSector?: DubaiSector;
  officialApplicationUrl?: string;
  status: ApplicationStatus;
  applicantApproved: boolean;
  applicantApprovedAt?: string;
  compatibilityScore: number;
  cvDocumentId?: string;
  cvDocumentTitle?: string;
  cvSummarySnapshot?: string;
  coverLetterSummary?: string;
  sharedAnswersText?: string;
  sharedApplicantSummary?: string;
  attachedDocumentsSummary?: string;
  requiredFieldsValidated?: boolean;
  submissionChannel?: ApplicationSubmissionChannel;
  applicationReferenceNumber?: string;
  confirmedSubmittedAt?: string;
  submissionOutcomeNote?: string;
  applicantNotes?: string;
  employerResponseNotes?: string[];
  createdAt: string;
  updatedAt: string;
}

export interface AuditLogRecord {
  id: string;
  actorUid: string;
  actorRole: UserRole;
  action: string;
  targetCollection: string;
  targetId: string;
  summary: string;
  createdAt: string;
}

export interface DeterministicScoreBreakdown extends CareerMatchScoreBreakdown {
  matchedSkills: string[];
  missingSkills: string[];
}

export interface ApplicantIntelligenceBrief {
  generatedAt: string;
  readinessSummary: string;
  careerPathwayFit: string;
  qualificationRecognitionNotes: string;
  verifiedStrengths: string[];
  qualificationGaps: string[];
  dubaiMobilityChecklist: string[];
}

export interface SanitizedApplicantProfilePayload {
  fullName: string;
  displayName: string;
  email: string;
  phoneNumber: string;
  dateOfBirth?: string;
  nationality: string;
  currentCountry: string;
  ethiopianRegion: string;
  currentCity: string;
  passportStatus: PassportStatus;
  portfolioUrl?: string;
  targetDubaiSector: DubaiSector;
  desiredJobCategories: string[];
  salaryExpectationAed: string;
  preferredLocation: string;
  relocationReadiness: RelocationReadiness;
  availability: AvailabilityStatus;
  workAuthorizationStatus: WorkAuthorizationStatus;
  experienceLevel: ExperienceLevel;
  ageYearsAtVerification?: number;
  aiProcessingConsent: boolean;
  profileCompletionPercent: number;
}

export interface RegistrationValidationResponse {
  eligible: boolean;
  ageYears: number;
  sanitizedProfile: SanitizedApplicantProfilePayload & {
    dateOfBirth: string;
    ageYearsAtVerification: number;
  };
}

export interface ProfileUpdateValidationResponse {
  valid: boolean;
  sanitizedProfile: SanitizedApplicantProfilePayload;
}

export interface ServerSessionInfo {
  uid: string;
  email: string | null;
  emailVerified: boolean;
  role: UserRole;
}

export type InformationStatus =
  | 'confirmed'
  | 'missing'
  | 'conflicting'
  | 'applicant_provided'
  | 'cv_extracted';

export type ConfidenceLevel = 'high' | 'medium' | 'low' | 'none';

export type ProvenanceSource =
  | 'cv_document'
  | 'applicant_profile'
  | 'both_matched'
  | 'not_found';

export interface ProvenanceField<T = string> {
  fieldKey: string;
  label: string;
  value: T | null;
  applicantValue: T | null;
  status: InformationStatus;
  source: ProvenanceSource;
  confidence: ConfidenceLevel;
  confidenceScore: number;
  cvEvidence?: string;
  conflictDetails?: string;
}

export interface ExtractedItemProvenance {
  status: InformationStatus;
  source: ProvenanceSource;
  confidence: ConfidenceLevel;
  confidenceScore: number;
  cvEvidence?: string;
  missingFields: string[];
  conflictNote?: string;
}

export interface ExtractedEducationItem extends ExtractedItemProvenance {
  itemId: string;
  educationCategory: EducationCategory | null;
  institution: string | null;
  qualification: string | null;
  fieldOfStudy: string | null;
  country: string | null;
  startDate: string | null;
  graduationDate: string | null;
  completionStatus: CompletionStatus | null;
}

export interface ExtractedEmploymentItem extends ExtractedItemProvenance {
  itemId: string;
  employer: string | null;
  jobTitle: string | null;
  industry: string | null;
  location: string | null;
  startDate: string | null;
  endDate: string | null;
  isCurrent: boolean | null;
  responsibilitiesSummary: string | null;
  responsibilities: string[];
  achievements: string | null;
  toolsAndSystems: string[];
}

export interface ExtractedSkillItem extends ExtractedItemProvenance {
  itemId: string;
  name: string;
  category: SkillCategory;
  proficiency: SkillProficiency | null;
}

export interface ExtractedCertificateItem extends ExtractedItemProvenance {
  itemId: string;
  name: string;
  issuingBody: string | null;
  issueDate: string | null;
}

export interface ExtractedLanguageItem extends ExtractedItemProvenance {
  itemId: string;
  language: string;
  proficiency: SkillProficiency | null;
  statedLevelText: string | null;
}

export interface ExtractedProjectItem extends ExtractedItemProvenance {
  itemId: string;
  title: string;
  role: string | null;
  description: string;
  technologies: string[];
  url: string | null;
}

export interface CvIntelligenceReport {
  analyzedAt: string;
  fileMeta: {
    fileName: string;
    mimeType:
      | 'application/pdf'
      | 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
    fileSizeBytes: number;
    extractedCharCount: number;
    persistedToStorage: false;
  };
  extractedTextExcerpt: string;
  standardizedApplicantProfile: {
    personalDetails: {
      fullName: ProvenanceField<string>;
      email: ProvenanceField<string>;
      phoneNumber: ProvenanceField<string>;
      nationality: ProvenanceField<string>;
      currentCountry: ProvenanceField<string>;
      currentCity: ProvenanceField<string>;
      portfolioUrl: ProvenanceField<string>;
    };
    education: ExtractedEducationItem[];
    employmentHistory: ExtractedEmploymentItem[];
    technicalAndProfessionalSkills: ExtractedSkillItem[];
    professionalCertificates: ExtractedCertificateItem[];
    languageProficiencies: ExtractedLanguageItem[];
    projectsAndPortfolios: ExtractedProjectItem[];
  };
  truthfulnessSummary: {
    confirmedCount: number;
    cvExtractedCount: number;
    conflictingCount: number;
    missingCount: number;
    applicantProvidedCount: number;
    missingInformationNotes: string[];
    conflictingInformationNotes: string[];
  };
}

export interface GeminiModelInfo {
  name: string;
  displayName?: string;
  description?: string;
  supportedActions: string[];
}

export interface GroundedSourceLink {
  title: string;
  url: string;
  resolvedUrl: string;
  domain: string;
  sourceDate: string | null;
  dateSource: 'html_meta' | 'http_last_modified' | 'http_date_header' | 'not_provided';
}

export interface CapabilityProbeResult<TData = Record<string, unknown>> {
  capability:
    | 'model_list'
    | 'gemini_2_5_flash'
    | 'structured_json'
    | 'function_calling'
    | 'google_search_grounding';
  modelTested: string;
  supported: boolean;
  statusCode: number | null;
  latencyMs: number;
  summary: string;
  errorMessage?: string;
  data?: TData;
}

export interface GeminiCapabilityReport {
  generatedAt: string;
  configuredModel: string;
  modelConfigSource: 'env:GEMINI_MODEL' | 'default_fallback';
  geminiConfigured: boolean;
  availableModelsCount: number;
  availableModels: GeminiModelInfo[];
  probes: {
    modelList: CapabilityProbeResult<{ modelNames: string[] }>;
    gemini25Flash: CapabilityProbeResult<{ responseText?: string }>;
    structuredJson: CapabilityProbeResult<{
      parsedPayload?: Record<string, unknown>;
      gemini25FlashJsonStatusCode?: number | null;
    }>;
    functionCalling: CapabilityProbeResult<{
      invokedFunctionName?: string;
      invokedArgs?: Record<string, unknown>;
      roundTripReply?: string;
    }>;
    googleSearchGrounding: CapabilityProbeResult<{
      webSearchQueries: string[];
      groundedSources: GroundedSourceLink[];
      groundingSupportsCount: number;
      answerExcerpt?: string;
    }>;
  };
  errorsByStatusCode: {
    http403: string[];
    http404: string[];
    http429: string[];
    other: string[];
  };
  recommendedDiscoveryArchitecture: {
    primaryLiveSearchAvailable: boolean;
    activeAdapters: JobDiscoverySourceMode[];
    fallbackReason?: string;
    notes: string[];
  };
}

export type JobDiscoverySourceMode =
  | 'google_search_grounding'
  | 'official_employer_career_page'
  | 'permitted_public_feed'
  | 'admin_imported_url'
  | 'admin_curated_urls';

export interface DiscoveredJobCandidate {
  title: string;
  employerName: string;
  sourceUrl: string;
  sourceName: string;
  sourceDate: string | null;
  discoveryMode: JobDiscoverySourceMode;
  verificationStatus: 'pending_admin_review' | 'verified_source_match';
  excerpt?: string;
}

export interface ModularJobDiscoveryResponse {
  checkedAt: string;
  adapterUsed: JobDiscoverySourceMode;
  fallbackTriggered: boolean;
  fallbackReason?: string;
  candidates: DiscoveredJobCandidate[];
  warnings: string[];
}

export interface DiscoverySearchStrategy {
  generatedAt: string;
  primarySector: DubaiSector;
  occupationalCategories: string[];
  credentialPathways: string[];
  inclusiveQualificationLevel: string;
  searchKeywords: string[];
  queries: string[];
  healthcareLicenseCheckRequired: boolean;
}

export interface AdapterExecutionStatus {
  adapter: DiscoveryAdapterType;
  label: string;
  enabled: boolean;
  status: 'success' | 'unavailable' | 'skipped' | 'error';
  httpStatus?: number | null;
  sourcesChecked: number;
  vacanciesExtracted: number;
  message: string;
}

export interface ExtractedDubaiVacancy {
  employerName: string;
  title: string;
  location: string;
  emirate: 'Dubai';
  sector: DubaiSector;
  description: string;
  mandatoryRequirements: string[];
  preferredQualifications: string[];
  experienceRequirements: string;
  salaryAedRange: string | null;
  postingDate: string | null;
  closingDate: string | null;
  sourceUrl: string;
  officialApplicationUrl: string;
  sourceId: string;
  sourceName: string;
  discoveryAdapter: DiscoveryAdapterType;
  lastCheckedAt: string;
  sourceEvidence: string;
  healthcareLicensingCheck: string | null;
  matchedProfileSignals: string[];
  requiredSkills: string[];
}

export interface DubaiJobDiscoveryRunResult {
  runAt: string;
  strategy: DiscoverySearchStrategy;
  adapterStatuses: AdapterExecutionStatus[];
  vacancies: ExtractedDubaiVacancy[];
  warnings: string[];
}

export type VerificationTriState = 'confirmed' | 'unknown' | 'rejected';

export type VerificationEvidenceTier =
  | 'direct_employer_page'
  | 'registered_official_source'
  | 'third_party_portal'
  | 'search_result_only';

export type PageFetchOutcome =
  | 'fetched_ok'
  | 'http_not_found'
  | 'http_gone'
  | 'blocked_by_website_policy'
  | 'unreachable_or_timeout'
  | 'search_result_only';

export interface JobVerificationCheckItem {
  status: VerificationTriState;
  detail: string;
  evidenceQuote: string | null;
}

export interface JobVerificationReport {
  jobId?: string;
  vacancyTitle: string;
  statedEmployerName: string;
  originalSourceUrl: string;
  resolvedPageUrl: string | null;
  officialApplicationUrl: string | null;
  evidenceSourceTier: VerificationEvidenceTier;
  directEmployerEvidence: boolean;
  preferredEvidenceUsed: boolean;
  pageFetchOutcome: PageFetchOutcome;
  httpStatus: number | null;
  websiteRestrictionEncountered: boolean;
  overallVerdict: VerificationTriState;
  verdictSummary: string;
  employerCheck: JobVerificationCheckItem & {
    verifiedEmployerName: string | null;
    employerDomain: string | null;
    nameImpersonationWarning: string | null;
  };
  jobTitleCheck: JobVerificationCheckItem & {
    confirmedTitle: string | null;
  };
  locationCheck: JobVerificationCheckItem & {
    confirmedLocation: string | null;
  };
  listingActiveCheck: JobVerificationCheckItem;
  postingDate: string | null;
  closingDate: string | null;
  officialApplicationUrlCheck: JobVerificationCheckItem;
  educationRequirementCheck: JobVerificationCheckItem & {
    statedEducationRequirements: string[];
  };
  experienceRequirementCheck: JobVerificationCheckItem & {
    statedExperienceRequirement: string | null;
  };
  overseasApplicationsCheck: JobVerificationCheckItem;
  nationalityEligibilityCheck: JobVerificationCheckItem & {
    statedNationalityClause: string | null;
    ethiopianApplicantEligibilityStatus: VerificationTriState;
  };
  visaSponsorshipCheck: JobVerificationCheckItem;
  lastVerifiedAt: string;
  policyAssertions: {
    searchResultAloneSufficient: false;
    genuineEmployerNameNotAutoProof: true;
    visaSponsorshipInferred: false;
    ethiopianEligibilityInferred: false;
    websiteRestrictionsBypassed: false;
  };
}

export interface JobVerificationRecord {
  id: string;
  jobId: string;
  verifiedByUid: string;
  verifiedByRole: UserRole;
  statedEmployerName: string;
  vacancyTitle: string;
  originalSourceUrl: string;
  officialApplicationUrl: string;
  evidenceSourceTier: VerificationEvidenceTier;
  directEmployerEvidence: boolean;
  pageFetchOutcome: PageFetchOutcome;
  websiteRestrictionEncountered: boolean;
  overallVerdict: VerificationTriState;
  employerStatus: VerificationTriState;
  titleStatus: VerificationTriState;
  locationStatus: VerificationTriState;
  listingActiveStatus: VerificationTriState;
  overseasApplicationsStatus: VerificationTriState;
  nationalityEligibilityStatus: VerificationTriState;
  ethiopianEligibilityStatus: VerificationTriState;
  visaSponsorshipStatus: VerificationTriState;
  postingDate?: string;
  closingDate?: string;
  educationSummary: string;
  experienceSummary: string;
  verdictSummary: string;
  evidenceHighlights: string[];
  lastVerifiedAt: string;
  createdAt: string;
}

export interface TailoredCvWorkExperienceItem {
  sourceRecordId?: string;
  employer: string;
  jobTitle: string;
  location: string;
  startDate: string;
  endDate?: string;
  isCurrent: boolean;
  bulletPoints: string[];
}

export interface TailoredCvEducationItem {
  educationCategory: EducationCategory;
  institution: string;
  qualification: string;
  fieldOfStudy: string;
  startDate: string;
  graduationDate?: string;
  completionStatus: CompletionStatus;
}

export interface TailoredCvCertificationItem {
  name: string;
  issuingBody?: string;
}

export interface TailoredCvLanguageItem {
  language: string;
  proficiency: string;
}

export interface TailoredCvProjectItem {
  title: string;
  role?: string;
  description: string;
  technologies: string[];
  url?: string;
}

export interface TailoredCvDocument {
  header: {
    fullName: string;
    targetTitle: string;
    email: string;
    phoneNumber: string;
    location: string;
    nationality: string;
    workAuthorizationLabel: string;
    portfolioUrl?: string;
  };
  professionalSummary: string;
  coreCompetencies: string[];
  workExperience: TailoredCvWorkExperienceItem[];
  professionalAchievements: string[];
  education: TailoredCvEducationItem[];
  technicalSkills: string[];
  certifications: TailoredCvCertificationItem[];
  languages: TailoredCvLanguageItem[];
  projects: TailoredCvProjectItem[];
}

export interface TailoredCoverLetter {
  recipientLine: string;
  subjectLine: string;
  salutation: string;
  openingParagraph: string;
  bodyParagraphs: string[];
  closingParagraph: string;
  signOff: string;
  signatureName: string;
}

export interface AtsKeywordAlignmentReport {
  atsMatchRatePercent: number;
  targetJobKeywords: string[];
  matchedKeywordsIntegrated: string[];
  missingKeywordsNotFabricated: string[];
  naturalIntegrationNotes: string[];
}

export interface ApplicationAnswerSuggestion {
  question: string;
  suggestedAnswer: string;
  groundedFactsUsed: string[];
  requiresApplicantVerification: boolean;
}

export interface MissingRequirementReportItem {
  requirement: string;
  severity: 'mandatory' | 'preferred';
  status: 'missing_from_profile' | 'partially_evidenced';
  honestGuidance: string;
}

export interface FactualAuditSummary {
  datesPreservedExactly: boolean;
  ungroundedClaimsBlockedCount: number;
  referencesFabricated: false;
  auditNotes: string[];
}

export interface TailoredApplicationPackage {
  generatedAt: string;
  jobId: string;
  jobTitle: string;
  employerName: string;
  officialApplicationUrl: string;
  cv: TailoredCvDocument;
  coverLetter: TailoredCoverLetter;
  atsReport: AtsKeywordAlignmentReport;
  applicationAnswers: ApplicationAnswerSuggestion[];
  missingRequirementsReport: MissingRequirementReportItem[];
  factualAudit: FactualAuditSummary;
}

export interface ApplicationValidationReport {
  validatedAt: string;
  requiredFieldsValid: boolean;
  missingRequiredFields: string[];
  attachedDocumentsCheck: ApplicationDocumentCheckResult;
  securityComplianceChecks: {
    noThirdPartyPasswordsStored: true;
    noCaptchaOrLoginBypass: true;
    noFabricatedReferenceNumbers: true;
    individualAuthorizationRequired: true;
  };
  readyForApplicantApproval: boolean;
  blockingIssues: string[];
  warnings: string[];
}

export interface ApplicationPreparationResult {
  preparedAt: string;
  jobId: string;
  employerName: string;
  jobTitle: string;
  officialApplicationUrl: string;
  compatibilityScore: number;
  status: 'prepared' | 'awaiting_approval';
  tailoredPackage: TailoredApplicationPackage;
  preparedAnswers: ApplicationSharedAnswer[];
  availableApplicantFields: ApplicationSharedApplicantField[];
  validationReport: ApplicationValidationReport;
  directIntegrationPermitted: boolean;
  directIntegrationProviderName?: string;
}

export interface ApplicationSubmissionResult {
  attemptedAt: string;
  jobId: string;
  employerName: string;
  jobTitle: string;
  officialApplicationUrl: string;
  outcome: 'submitted' | 'submission_failed' | 'portal_handoff_required';
  resultingStatus: ApplicationStatus;
  directIntegrationPermitted: boolean;
  submissionChannel: ApplicationSubmissionChannel;
  applicationReferenceNumber?: string;
  confirmedSubmittedAt?: string;
  outcomeMessage: string;
  policyAssertions: {
    applicantApprovalVerified: true;
    noThirdPartyPasswordsStored: true;
    noCaptchaOrLoginBypass: true;
    noReferenceNumberFabricated: true;
  };
}

export interface GeminiTelemetryEvent {
  id: string;
  timestamp: string;
  operation: string;
  model: string;
  latencyMs: number;
  statusCode: number | null;
  outcome: 'success' | 'quota_limited' | 'error';
  errorMessage?: string;
}

export interface FailedExtractionEvent {
  id: string;
  timestamp: string;
  adapter: DiscoveryAdapterType | 'job_verification' | 'feed_inspect';
  sourceName: string;
  sourceUrl: string;
  httpStatus: number | null;
  reason: string;
}

export interface AdminMonitoringSnapshot {
  generatedAt: string;
  serverStartedAt: string;
  geminiConfigured: boolean;
  configuredModel: string;
  quotaHealthStatus: 'healthy' | 'quota_warning' | 'degraded' | 'idle';
  totals: {
    totalGeminiRequests: number;
    succeededGeminiRequests: number;
    failedGeminiRequests: number;
    quotaLimitedCount: number;
    averageLatencyMs: number;
    totalFailedExtractions: number;
  };
  httpErrorCounts: {
    http403: number;
    http404: number;
    http429: number;
    http5xx: number;
    other: number;
  };
  recentGeminiRequests: GeminiTelemetryEvent[];
  recentFailedExtractions: FailedExtractionEvent[];
}

export interface AdminApplicantSummary {
  uid: string;
  email: string;
  displayName: string;
  role: UserRole;
  accountStatus: UserAccountStatus;
  emailVerified: boolean;
  authProvider: 'password' | 'google.com';
  adultEligibilityStatus: 'verified_adult' | 'unverified';
  targetDubaiSector?: DubaiSector;
  experienceLevel?: ExperienceLevel;
  profileCompletionPercent?: number;
  locationSummary?: string;
  createdAt: string;
  updatedAt: string;
}

export interface AdminApplicationMonitorRecord {
  id: string;
  applicantUid: string;
  jobId: string;
  jobTitle: string;
  employerName: string;
  jobSector?: DubaiSector;
  status: ApplicationStatus;
  applicantApproved: boolean;
  applicantApprovedAt?: string;
  compatibilityScore: number;
  submissionChannel?: ApplicationSubmissionChannel;
  applicationReferenceNumber?: string;
  confirmedSubmittedAt?: string;
  requiredFieldsValidated?: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface DuplicateVacancyGroup {
  groupKey: string;
  matchBasis: 'same_source_url' | 'same_application_url' | 'same_title_and_employer';
  canonicalJob: VerifiedJob;
  duplicateJobs: VerifiedJob[];
}

export type QaEvaluationDimensionId =
  | 'vacancy_evidence_traceability'
  | 'job_status_freshness'
  | 'applicant_qualification_accuracy'
  | 'mandatory_requirement_compliance'
  | 'match_scoring_accuracy'
  | 'cv_factual_accuracy'
  | 'cover_letter_accuracy'
  | 'application_authorization'
  | 'application_submission_evidence';

export type QaCheckOutcome = 'pass' | 'fail' | 'warning';

export interface QaCheckItem {
  id: string;
  dimensionNumber: 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9;
  dimensionId: QaEvaluationDimensionId;
  dimensionLabel: string;
  title: string;
  status: QaCheckOutcome;
  detail: string;
  evidenceReferences: string[];
  recommendedCorrection?: string;
}

export interface QaDimensionSummary {
  dimensionNumber: 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9;
  dimensionId: QaEvaluationDimensionId;
  dimensionLabel: string;
  status: QaCheckOutcome;
  passedCount: number;
  failedCount: number;
  warningCount: number;
}

export interface QaEvaluationReport {
  evaluatedAt: string;
  targetJobId: string;
  targetJobTitle: string;
  targetEmployerName: string;
  evaluatorMode: 'deterministic_read_only';
  overallStatus: QaCheckOutcome;
  passedChecks: QaCheckItem[];
  failedChecks: QaCheckItem[];
  warnings: QaCheckItem[];
  evidenceReferences: string[];
  recommendedCorrections: string[];
  recommendedCorrection: string;
  dimensionSummaries: QaDimensionSummary[];
  safetyInvariants: {
    readOnlyMode: true;
    vacanciesCreated: 0;
    applicantQualificationsModified: false;
    failedResultsAutoApproved: false;
    canApproveFailedResult: false;
  };
}



