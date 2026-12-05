export const MINIMUM_ADULT_AGE = 18;

export const ADMIN_BOOTSTRAP_EMAIL = 'syntaxict01@gmail.com';

export const DUBAI_SECTORS = [
  { value: 'hospitality_tourism', label: 'Hospitality & Tourism' },
  { value: 'healthcare_nursing', label: 'Healthcare & Nursing' },
  { value: 'construction_engineering', label: 'Construction & Engineering' },
  { value: 'logistics_aviation', label: 'Logistics & Aviation' },
  { value: 'retail_customer_service', label: 'Retail & Customer Service' },
  { value: 'it_digital_services', label: 'IT & Digital Services' },
  { value: 'finance_accounting', label: 'Finance & Accounting' },
  { value: 'facilities_management', label: 'Facilities Management' },
] as const;

export const EXPERIENCE_LEVELS = [
  { value: 'entry', label: 'Entry Level (0–2 years)' },
  { value: 'mid', label: 'Mid-Career (3–6 years)' },
  { value: 'senior', label: 'Senior Specialist (7–11 years)' },
  { value: 'executive', label: 'Lead / Management (12+ years)' },
] as const;

export const DEGREE_LEVELS = [
  { value: 'high_school', label: 'Secondary / High School' },
  { value: 'vocational_tvet', label: 'TVET / Vocational Certificate' },
  { value: 'diploma', label: 'College Diploma' },
  { value: 'bachelor', label: "Bachelor's Degree" },
  { value: 'master', label: "Master's Degree" },
  { value: 'doctorate', label: 'Doctorate (PhD / MD)' },
] as const;

export const SKILL_CATEGORIES = [
  { value: 'technical', label: 'Technical Skill' },
  { value: 'language', label: 'Language Proficiency' },
  { value: 'certification', label: 'License / Certificate' },
  { value: 'trade', label: 'Trade & Craft' },
  { value: 'soft_skill', label: 'Workplace Competency' },
] as const;

export const SKILL_PROFICIENCIES = [
  { value: 'foundational', label: 'Foundational' },
  { value: 'intermediate', label: 'Intermediate' },
  { value: 'advanced', label: 'Advanced' },
  { value: 'certified', label: 'Formally Certified' },
] as const;

export const PASSPORT_STATUSES = [
  { value: 'valid_passport', label: 'Valid Ethiopian Passport (6+ months)' },
  { value: 'renewal_in_progress', label: 'Renewal / Issuance in Progress' },
  { value: 'not_yet_issued', label: 'Not Yet Issued' },
] as const;

export const ETHIOPIAN_REGIONS = [
  'Addis Ababa',
  'Dire Dawa',
  'Oromia',
  'Amhara',
  'Tigray',
  'Sidama',
  'Somali',
  'Afar',
  'Benishangul-Gumuz',
  'Gambela',
  'Harari',
  'South Ethiopia',
  'Central Ethiopia',
  'South West Ethiopia Peoples',
] as const;

export const APPLICATION_STATUS_LABELS: Record<string, string> = {
  draft: 'Draft Prepared',
  awaiting_approval: 'Awaiting Applicant Approval',
  approved_by_applicant: 'Approved by Applicant',
  submitted: 'Submitted to Employer',
  interview: 'Interview Stage',
  withdrawn: 'Withdrawn',
  rejected: 'Not Selected',
};
