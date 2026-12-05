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
export type DegreeLevel = 'high_school' | 'diploma' | 'bachelor' | 'master' | 'doctorate' | 'vocational_tvet';
export type SkillCategory = 'technical' | 'language' | 'certification' | 'trade' | 'soft_skill';
export type SkillProficiency = 'foundational' | 'intermediate' | 'advanced' | 'certified';
export type PassportStatus = 'valid_passport' | 'renewal_in_progress' | 'not_yet_issued';
export type ApplicationStatus =
  | 'draft'
  | 'awaiting_approval'
  | 'approved_by_applicant'
  | 'submitted'
  | 'interview'
  | 'withdrawn'
  | 'rejected';

export type NavModuleId =
  | 'overview'
  | 'registration'
  | 'profile'
  | 'intelligence'
  | 'discovery'
  | 'recommendations'
  | 'cv_studio'
  | 'applications'
  | 'admin';

export interface ApplicantSummary {
  uid: string;
  displayName: string;
  nationality: string;
  currentCity: string;
  targetDubaiSector: DubaiSector;
  experienceLevel: ExperienceLevel;
  isAdultConfirmed: boolean;
  adultEligibilityStatus: 'verified_adult' | 'pending';
  profileCompletionPercent: number;
  createdAt: string;
  updatedAt: string;
}

export interface ApplicantIdentity {
  uid: string;
  fullName: string;
  email: string;
  phoneNumber: string;
  dateOfBirth: string;
  passportStatus: PassportStatus;
  ethiopianRegion: string;
  isAdultConfirmed: boolean;
  ageYearsAtVerification: number;
  eligibilityAttestedAt: string;
  createdAt: string;
  updatedAt: string;
}

export interface EducationRecord {
  id: string;
  uid: string;
  institution: string;
  degreeLevel: DegreeLevel;
  fieldOfStudy: string;
  country: string;
  startYear: number;
  endYear?: number;
  createdAt: string;
  updatedAt: string;
}

export interface ExperienceRecord {
  id: string;
  uid: string;
  employer: string;
  jobTitle: string;
  location: string;
  startDate: string;
  endDate?: string;
  isCurrent: boolean;
  responsibilitiesSummary: string;
  createdAt: string;
  updatedAt: string;
}

export interface SkillCredential {
  id: string;
  uid: string;
  name: string;
  category: SkillCategory;
  proficiency: SkillProficiency;
  issuingBody?: string;
  createdAt: string;
  updatedAt: string;
}

export interface CvDocumentRecord {
  id: string;
  uid: string;
  fileName: string;
  mimeType: 'application/pdf' | 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' | 'text/plain';
  fileSizeBytes: number;
  sourceType: 'uploaded' | 'tailored_ai';
  extractedTextExcerpt?: string;
  createdAt: string;
  updatedAt: string;
}

export interface VerifiedJob {
  id: string;
  title: string;
  employerName: string;
  emirate: 'Dubai';
  sector: DubaiSector;
  verificationStatus: 'verified' | 'under_review' | 'archived';
  mohreLicenseRef: string;
  sourceUrl: string;
  salaryAedRange?: string;
  requiredSkills?: string[];
  createdByUid: string;
  createdAt: string;
  updatedAt: string;
}

export interface JobApplicationRecord {
  id: string;
  applicantUid: string;
  jobId: string;
  jobTitle: string;
  employerName: string;
  status: ApplicationStatus;
  applicantApproved: boolean;
  applicantApprovedAt?: string;
  compatibilityScore: number;
  coverLetterSummary?: string;
  createdAt: string;
  updatedAt: string;
}

export interface DeterministicScoreBreakdown {
  totalScore: number;
  sectorAlignment: number;
  skillMatch: number;
  experienceAlignment: number;
  credentialReadiness: number;
  matchedSkills: string[];
  missingSkills: string[];
}

export interface ApplicantIntelligenceBrief {
  generatedAt: string;
  readinessSummary: string;
  verifiedStrengths: string[];
  qualificationGaps: string[];
  dubaiMobilityChecklist: string[];
}

export interface RegistrationValidationResponse {
  eligible: boolean;
  ageYears: number;
  sanitizedSummary: {
    displayName: string;
    nationality: string;
    currentCity: string;
    targetDubaiSector: DubaiSector;
    experienceLevel: ExperienceLevel;
    profileCompletionPercent: number;
  };
  sanitizedIdentity: {
    fullName: string;
    email: string;
    phoneNumber: string;
    dateOfBirth: string;
    passportStatus: PassportStatus;
    ethiopianRegion: string;
    ageYearsAtVerification: number;
  };
}
