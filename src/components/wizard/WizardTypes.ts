import type {
  AvailabilityStatus,
  CompletionStatus,
  DubaiSector,
  EducationCategory,
  ExperienceLevel,
  PassportStatus,
  RelocationReadiness,
  SkillCategory,
  SkillProficiency,
  WorkAuthorizationStatus,
} from '../../shared/types.ts';

export type WizardStepIndex = 0 | 1 | 2 | 3 | 4 | 5;

export interface WizardStepMeta {
  index: WizardStepIndex;
  shortLabel: string;
  title: string;
  description: string;
}

export const WIZARD_STEPS: WizardStepMeta[] = [
  {
    index: 0,
    shortLabel: 'Personal',
    title: 'Personal & Eligibility',
    description: 'Contact details, location, passport readiness, and 18+ age check.',
  },
  {
    index: 1,
    shortLabel: 'Education',
    title: 'Education & TVET',
    description: 'TVET Levels I–V, certificates, diplomas, degrees, or short courses.',
  },
  {
    index: 2,
    shortLabel: 'Employment',
    title: 'Work Experience',
    description: 'Employers, roles, industry, achievements, and tools used.',
  },
  {
    index: 3,
    shortLabel: 'Skills',
    title: 'Skills & Portfolio',
    description: 'Technical, software, professional, languages, and portfolio URL.',
  },
  {
    index: 4,
    shortLabel: 'Preferences',
    title: 'Dubai Preferences',
    description: 'Desired categories, AED salary range, relocation, and visa readiness.',
  },
  {
    index: 5,
    shortLabel: 'Consent',
    title: 'Consent & Review',
    description: 'AI processing transparency, 18+ confirmation, and profile save.',
  },
];

export interface DraftEducationItem {
  localId: string;
  educationCategory: EducationCategory;
  institution: string;
  qualification: string;
  fieldOfStudy: string;
  country: string;
  startDate: string;
  graduationDate?: string;
  completionStatus: CompletionStatus;
}

export interface DraftExperienceItem {
  localId: string;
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
}

export interface DraftSkillItem {
  localId: string;
  name: string;
  category: SkillCategory;
  proficiency: SkillProficiency;
  issuingBody?: string;
}

export interface WizardProfileFormData {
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
  portfolioUrl: string;
  targetDubaiSector: DubaiSector;
  desiredJobCategories: string[];
  salaryExpectationAed: string;
  preferredLocation: string;
  relocationReadiness: RelocationReadiness;
  availability: AvailabilityStatus;
  workAuthorizationStatus: WorkAuthorizationStatus;
  experienceLevel: ExperienceLevel;
  isAdultConfirmed: boolean;
  aiProcessingConsent: boolean;
}
