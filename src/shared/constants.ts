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

export const EDUCATION_CATEGORIES = [
  { value: 'tvet_level_1', label: 'TVET Level I' },
  { value: 'tvet_level_2', label: 'TVET Level II' },
  { value: 'tvet_level_3', label: 'TVET Level III' },
  { value: 'tvet_level_4', label: 'TVET Level IV' },
  { value: 'tvet_level_5', label: 'TVET Level V' },
  { value: 'certificate', label: 'Vocational / Technical Certificate' },
  { value: 'diploma', label: 'College / Higher Diploma' },
  { value: 'bsc', label: "Bachelor's Degree (BSc / BA)" },
  { value: 'msc', label: "Master's Degree (MSc / MA)" },
  { value: 'phd', label: 'Doctorate (PhD / MD)' },
  { value: 'professional_certification', label: 'Professional Certification / License' },
  { value: 'short_course', label: 'Short Course / Bootcamp' },
  { value: 'high_school', label: 'Secondary / High School' },
  { value: 'practical_experience', label: 'Practical Apprenticeship / Trade Mastery' },
] as const;

export const COMPLETION_STATUSES = [
  { value: 'completed', label: 'Completed / Graduated' },
  { value: 'in_progress', label: 'In Progress' },
  { value: 'partial', label: 'Partial Credits / Ongoing Training' },
] as const;

export const SKILL_CATEGORIES = [
  { value: 'technical', label: 'Technical Skill' },
  { value: 'software', label: 'Software & Digital Tool' },
  { value: 'professional', label: 'Professional / Domain Skill' },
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
  { value: 'conversational', label: 'Conversational (Language)' },
  { value: 'fluent', label: 'Fluent / Working Proficiency' },
  { value: 'native', label: 'Native / Bilingual' },
] as const;

export const PASSPORT_STATUSES = [
  { value: 'valid_passport', label: 'Valid Ethiopian Passport (6+ months)' },
  { value: 'renewal_in_progress', label: 'Renewal / Issuance in Progress' },
  { value: 'not_yet_issued', label: 'Not Yet Issued' },
] as const;

export const RELOCATION_READINESS_OPTIONS = [
  { value: 'immediate', label: 'Immediate Relocation Ready' },
  { value: 'within_1_month', label: 'Ready Within 1 Month' },
  { value: 'within_3_months', label: 'Ready Within 3 Months' },
  { value: 'flexible', label: 'Flexible / Based on Visa Timeline' },
] as const;

export const AVAILABILITY_OPTIONS = [
  { value: 'immediate', label: 'Available Immediately' },
  { value: 'two_weeks', label: '2 Weeks Notice' },
  { value: 'one_month', label: '1 Month Notice' },
  { value: 'negotiable', label: 'Negotiable' },
] as const;

export const WORK_AUTHORIZATION_OPTIONS = [
  { value: 'requires_uae_employer_visa', label: 'Requires UAE Employer Visa Sponsorship' },
  { value: 'valid_uae_residency', label: 'Currently Hold Valid UAE Residency' },
  { value: 'gcc_transfer_eligible', label: 'GCC Experience / Transfer Eligible' },
] as const;

export const DUBAI_PREFERRED_LOCATIONS = [
  'Dubai (Anywhere in Emirate)',
  'Downtown Dubai & Business Bay',
  'Dubai Marina & JBR',
  'Jebel Ali Free Zone (JAFZA) & Dubai South',
  'Deira & Al Qusais',
  'Dubai Healthcare City',
  'Dubai Internet City & Media City',
  'Al Quoz Industrial Area',
] as const;

export const SALARY_EXPECTATION_RANGES_AED = [
  '2,000 – 3,500 AED / month',
  '3,500 – 5,500 AED / month',
  '5,500 – 8,500 AED / month',
  '8,500 – 12,000 AED / month',
  '12,000 – 18,000 AED / month',
  '18,000+ AED / month',
  'Negotiable per MOHRE contract',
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
  'Living Outside Ethiopia',
] as const;

export const APPLICATION_STATUS_LABELS: Record<string, string> = {
  prepared: 'Prepared (Ready for Review)',
  awaiting_approval: 'Awaiting Applicant Approval',
  approved: 'Approved by Applicant',
  submitted: 'Submitted (Confirmed)',
  submission_failed: 'Submission Failed',
  interview_invited: 'Interview Invited',
  rejected: 'Not Selected',
  withdrawn: 'Withdrawn',
};

export const EMPLOYER_RESPONSE_TYPE_LABELS: Record<string, string> = {
  acknowledgement: 'Application Acknowledged',
  screening_request: 'Screening / Assessment Request',
  interview_invited: 'Interview Invitation',
  offer: 'Job Offer / Contract Discussion',
  rejected: 'Application Declined',
  other: 'Other Employer Update',
};

export const SUBMISSION_CHANNEL_LABELS: Record<string, string> = {
  official_integration: 'Official Employer ATS Integration',
  official_portal_manual: 'Official Employer Portal (Applicant Submitted)',
  unsubmitted: 'Not Yet Submitted',
};

export const MAX_CV_UPLOAD_BYTES = 5 * 1024 * 1024; // 5 MB strict memory processing cap

export const ALLOWED_CV_EXTENSIONS = ['.pdf', '.docx'] as const;

export const ALLOWED_CV_MIME_TYPES = [
  'application/pdf',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
] as const;

export type SupportedCvMimeType = (typeof ALLOWED_CV_MIME_TYPES)[number];

export const DISCOVERY_ADAPTER_MODES = [
  {
    value: 'google_search_grounding',
    label: 'Google Search Grounding',
    description: 'Uses Gemini Google Search grounding only when the active model & quota support it.',
  },
  {
    value: 'official_employer_career_page',
    label: 'Official Employer Career Pages',
    description: 'Scans active registered Dubai employer career domains and JSON-LD JobPosting feeds.',
  },
  {
    value: 'permitted_public_feed',
    label: 'Permitted RSS & Public Feeds',
    description: 'Ingests authorized RSS, Atom, and JSON vacancy feeds on active verified sources.',
  },
  {
    value: 'admin_imported_url',
    label: 'Administrator-Imported Vacancy URLs',
    description: 'Extracts and verifies direct HTTPS vacancy postings curated by administrators.',
  },
] as const;

export const OCCUPATIONAL_DISCOVERY_CATEGORIES = [
  {
    id: 'professional',
    label: 'Professional Roles',
    sector: 'it_digital_services',
    inclusiveNotes: 'Operations, project coordination, compliance, and specialized roles across skill levels.',
  },
  {
    id: 'technical',
    label: 'Technical Roles',
    sector: 'construction_engineering',
    inclusiveNotes: 'HVAC, electrical, MEP, instrumentation, maintenance, and TVET Levels III-V technicians.',
  },
  {
    id: 'vocational',
    label: 'Vocational & Skilled Trades',
    sector: 'facilities_management',
    inclusiveNotes: 'TVET Levels I-V, plumbing, welding, carpentry, culinary arts, and practical trade mastery.',
  },
  {
    id: 'administrative',
    label: 'Administrative & Office Support',
    sector: 'retail_customer_service',
    inclusiveNotes: 'Document control, reception, coordination, data entry, and executive office support.',
  },
  {
    id: 'hospitality',
    label: 'Hospitality & Tourism',
    sector: 'hospitality_tourism',
    inclusiveNotes: 'Hotels, front office, F&B service, culinary, housekeeping, concierge, and event staffing.',
  },
  {
    id: 'customer_service',
    label: 'Customer Service & Contact Center',
    sector: 'retail_customer_service',
    inclusiveNotes: 'Guest relations, call center support, multilingual service desks, and retail service.',
  },
  {
    id: 'sales',
    label: 'Sales & Commercial',
    sector: 'retail_customer_service',
    inclusiveNotes: 'Retail sales associates, showroom advisors, B2B coordinators, and account executives.',
  },
  {
    id: 'logistics',
    label: 'Logistics, Supply Chain & Aviation',
    sector: 'logistics_aviation',
    inclusiveNotes: 'Warehouse operations, forklift, inventory control, cargo handling, and ground services.',
  },
  {
    id: 'construction',
    label: 'Construction & Engineering',
    sector: 'construction_engineering',
    inclusiveNotes: 'Site technicians, civil supervisors, safety officers, CAD, and skilled building trades.',
  },
  {
    id: 'it',
    label: 'IT & Digital Services',
    sector: 'it_digital_services',
    inclusiveNotes: 'IT support, networking, QA, software engineering, and digital systems administration.',
  },
  {
    id: 'finance',
    label: 'Finance & Accounting',
    sector: 'finance_accounting',
    inclusiveNotes: 'Bookkeeping, accounts payable/receivable, audit support, payroll, and financial analysis.',
  },
  {
    id: 'healthcare',
    label: 'Healthcare (Licensing Checked)',
    sector: 'healthcare_nursing',
    inclusiveNotes: 'Nurses, allied health, pharmacy, and care assistants with DHA / MOHAP / DOH license checks.',
  },
] as const;


