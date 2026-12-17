import {
  DUBAI_SECTORS,
  OCCUPATIONAL_DISCOVERY_CATEGORIES,
} from '../../src/shared/constants.ts';
import type {
  DiscoverySearchStrategy,
  DubaiSector,
} from '../../src/shared/types.ts';

export interface SearchStrategyInput {
  targetDubaiSector: DubaiSector;
  desiredJobCategories: string[];
  preferredLocation: string;
  experienceLevel: string;
  educations: Array<{
    educationCategory: string;
    qualification: string;
    fieldOfStudy: string;
  }>;
  experiences: Array<{
    jobTitle: string;
    industry: string;
    toolsAndSystems?: string[];
  }>;
  skills: Array<{
    name: string;
    category: string;
  }>;
  preferredCategories?: string[];
}

const SECTOR_TO_OCCUPATIONAL_CATEGORIES: Record<DubaiSector, string[]> = {
  hospitality_tourism: ['hospitality', 'customer_service', 'vocational', 'administrative'],
  healthcare_nursing: ['healthcare', 'technical', 'professional'],
  construction_engineering: ['construction', 'technical', 'vocational', 'professional'],
  logistics_aviation: ['logistics', 'technical', 'vocational', 'administrative'],
  retail_customer_service: ['customer_service', 'sales', 'administrative', 'hospitality'],
  it_digital_services: ['it', 'professional', 'technical', 'administrative'],
  finance_accounting: ['finance', 'professional', 'administrative'],
  facilities_management: ['vocational', 'technical', 'construction', 'administrative'],
};

const STOP_WORDS = new Set([
  'and',
  'the',
  'for',
  'with',
  'dubai',
  'uae',
  'work',
  'role',
  'jobs',
  'job',
  'experience',
  'level',
  'services',
  'general',
  'none',
]);

function normalizeToken(value: string): string {
  return value.trim().replace(/\s+/g, ' ');
}

function summarizeCredentialPathways(
  educations: SearchStrategyInput['educations']
): { pathways: string[]; inclusiveLevel: string } {
  const categories = new Set(educations.map((e) => e.educationCategory));
  const pathways: string[] = [];

  const hasTvet = Array.from(categories).some((c) => c.startsWith('tvet_level_'));
  if (hasTvet) {
    pathways.push('TVET Levels I–V Technical & Vocational');
  }
  if (categories.has('certificate') || categories.has('short_course') || categories.has('practical_experience')) {
    pathways.push('Vocational Certificates, Short Courses & Trade Apprenticeship');
  }
  if (categories.has('professional_certification')) {
    pathways.push('Professional & Industry Licensing');
  }
  if (categories.has('diploma')) {
    pathways.push('College / Higher Diploma');
  }
  if (categories.has('bsc') || categories.has('msc') || categories.has('phd')) {
    pathways.push('Academic Degree (BSc / MSc / PhD)');
  }
  if (categories.has('high_school') || pathways.length === 0) {
    pathways.push('Skills-First & Experience-Backed Pathways (No Degree Required)');
  }

  let inclusiveLevel = 'Skills-First & Practical Experience';
  if (hasTvet || categories.has('certificate')) {
    inclusiveLevel = 'Vocational / TVET & Technical Trades Inclusive';
  } else if (categories.has('diploma')) {
    inclusiveLevel = 'Diploma & Applied Technical Inclusive';
  } else if (categories.has('bsc') || categories.has('msc') || categories.has('phd')) {
    inclusiveLevel = 'Mixed Academic, Technical & Experience Pathways';
  }

  return { pathways, inclusiveLevel };
}

export function buildApplicantDiscoveryStrategy(
  input: SearchStrategyInput
): DiscoverySearchStrategy {
  const generatedAt = new Date().toISOString();

  // Derive inclusive occupational categories across all 12 domains
  const categoryIds = new Set<string>();
  const validCategorySet = new Set(OCCUPATIONAL_DISCOVERY_CATEGORIES.map((c) => c.id as string));

  for (const cat of input.preferredCategories ?? []) {
    if (validCategorySet.has(cat)) {
      categoryIds.add(cat);
    }
  }

  if (categoryIds.size === 0) {
    for (const mapped of SECTOR_TO_OCCUPATIONAL_CATEGORIES[input.targetDubaiSector] ?? []) {
      categoryIds.add(mapped);
    }
  }

  // Also infer additional categories from applicant's actual skills, roles, and vocational history
  const corpus = [
    ...input.desiredJobCategories,
    ...input.experiences.flatMap((e) => [e.jobTitle, e.industry, ...(e.toolsAndSystems ?? [])]),
    ...input.educations.flatMap((ed) => [ed.qualification, ed.fieldOfStudy]),
    ...input.skills.map((s) => s.name),
  ]
    .join(' ')
    .toLowerCase();

  const inferenceRules: Array<{ id: string; pattern: RegExp }> = [
    { id: 'hospitality', pattern: /\b(hotel|hospitality|chef|cook|barista|steward|housekeep|front desk|concierge|f&b|waiter|waitress|tour)\b/ },
    { id: 'customer_service', pattern: /\b(customer|support|reception|guest|call center|contact center|service desk|helpdesk)\b/ },
    { id: 'sales', pattern: /\b(sales|retail|cashier|merchandising|store|showroom|account executive|commercial)\b/ },
    { id: 'logistics', pattern: /\b(logistics|warehouse|supply chain|forklift|driver|cargo|inventory|aviation|dispatch|courier)\b/ },
    { id: 'construction', pattern: /\b(construction|civil|site|carpenter|mason|welder|steel|scaffold|safety|mep|cad)\b/ },
    { id: 'technical', pattern: /\b(technician|hvac|electrician|mechanic|plumb|maintenance|solar|instrumentation|cnc)\b/ },
    { id: 'vocational', pattern: /\b(tvet|vocational|trade|artisan|tailor|housekeeping|laundry|cleaner|janitor|security)\b/ },
    { id: 'administrative', pattern: /\b(admin|office|clerk|coordinator|secretary|document|data entry|assistant)\b/ },
    { id: 'it', pattern: /\b(software|developer|network|sysadmin|cloud|it support|qa|cyber|database|react|typescript|python)\b/ },
    { id: 'finance', pattern: /\b(accountant|finance|bookkeep|audit|payroll|tax|tally|quickbooks|treasury)\b/ },
    { id: 'healthcare', pattern: /\b(nurse|nursing|healthcare|medical|pharmacy|clinic|caregiver|lab|dha|mohap|radiology|dental)\b/ },
  ];

  for (const rule of inferenceRules) {
    if (rule.pattern.test(corpus)) {
      categoryIds.add(rule.id);
    }
  }

  // Always preserve at least 2 inclusive pathways so discovery never excludes non-degree roles
  if (categoryIds.size < 2) {
    categoryIds.add('vocational');
    categoryIds.add('customer_service');
  }

  const occupationalCategories = Array.from(categoryIds).slice(0, 12);

  // Build ordered keyword list from real applicant data (never inventing missing skills)
  const keywordSet = new Set<string>();
  const pushKeyword = (raw: string | undefined) => {
    if (!raw) return;
    const clean = normalizeToken(raw);
    if (clean.length >= 2 && clean.length <= 60 && !STOP_WORDS.has(clean.toLowerCase())) {
      keywordSet.add(clean);
    }
  };

  for (const exp of input.experiences) {
    pushKeyword(exp.jobTitle);
    for (const tool of exp.toolsAndSystems ?? []) {
      pushKeyword(tool);
    }
  }
  for (const skill of input.skills) {
    if (skill.category !== 'soft_skill') {
      pushKeyword(skill.name);
    }
  }
  for (const ed of input.educations) {
    pushKeyword(ed.fieldOfStudy);
  }
  for (const desired of input.desiredJobCategories) {
    pushKeyword(desired);
  }
  for (const skill of input.skills) {
    if (skill.category === 'soft_skill') {
      pushKeyword(skill.name);
    }
  }

  const searchKeywords = Array.from(keywordSet).slice(0, 18);
  const { pathways, inclusiveLevel } = summarizeCredentialPathways(input.educations);

  const sectorLabel =
    DUBAI_SECTORS.find((s) => s.value === input.targetDubaiSector)?.label ?? 'Dubai Employment';

  const queries: string[] = [];
  const topRoles = input.experiences.map((e) => e.jobTitle).filter(Boolean).slice(0, 2);
  const topSkills = input.skills
    .filter((s) => s.category !== 'language' && s.category !== 'soft_skill')
    .map((s) => s.name)
    .slice(0, 4);
  const topDesired = input.desiredJobCategories.slice(0, 2);

  if (topRoles.length > 0 || topDesired.length > 0) {
    const roleTerms = [...topRoles, ...topDesired].slice(0, 3).join(' OR ');
    queries.push(`Dubai UAE (${roleTerms}) ${topSkills.slice(0, 2).join(' ')} official careers`.trim());
  }

  for (const catId of occupationalCategories.slice(0, 4)) {
    const catMeta = OCCUPATIONAL_DISCOVERY_CATEGORIES.find((c) => c.id === catId);
    if (!catMeta) continue;
    if (catId === 'healthcare') {
      queries.push(
        `Dubai UAE ${catMeta.label} DHA MOHAP licensed vacancies ${topSkills.slice(0, 2).join(' ')}`.trim()
      );
    } else if (catId === 'vocational' || catId === 'technical') {
      queries.push(
        `Dubai UAE ${catMeta.label} skilled technician trade diploma certificate jobs ${topSkills.slice(0, 2).join(' ')}`.trim()
      );
    } else {
      queries.push(
        `Dubai UAE ${catMeta.label} jobs ${topDesired[0] || sectorLabel} official employer careers`.trim()
      );
    }
  }

  if (queries.length === 0) {
    queries.push(`Dubai UAE ${sectorLabel} official employer careers`);
  }

  const healthcareLicenseCheckRequired =
    occupationalCategories.includes('healthcare') ||
    input.targetDubaiSector === 'healthcare_nursing' ||
    /\b(nurse|nursing|medical|clinic|pharmacy|dha|mohap|healthcare|doctor|dentist|physiotherap)\b/.test(
      corpus
    );

  return {
    generatedAt,
    primarySector: input.targetDubaiSector,
    occupationalCategories,
    credentialPathways: pathways,
    inclusiveQualificationLevel: inclusiveLevel,
    searchKeywords,
    queries: Array.from(new Set(queries)).slice(0, 6),
    healthcareLicenseCheckRequired,
  };
}
