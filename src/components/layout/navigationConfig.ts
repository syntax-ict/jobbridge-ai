import {
  Briefcase,
  CheckCircle2,
  ClipboardCheck,
  Compass,
  FileText,
  LayoutDashboard,
  ShieldCheck,
  Sparkles,
  Target,
  UserCheck,
  UserCircle,
  type LucideIcon,
} from 'lucide-react';
import type { NavModuleId } from '../../shared/types.ts';

export interface NavItemConfig {
  id: NavModuleId;
  label: string;
  section: 'Workspace' | 'Career Intelligence' | 'Applications' | 'Governance';
  icon: LucideIcon;
  adminOnly?: boolean;
}

export const NAV_ITEMS: NavItemConfig[] = [
  {
    id: 'overview',
    label: 'Dashboard Overview',
    section: 'Workspace',
    icon: LayoutDashboard,
  },
  {
    id: 'registration',
    label: 'Applicant Registration',
    section: 'Workspace',
    icon: UserCheck,
  },
  {
    id: 'profile',
    label: 'Profile & Credentials',
    section: 'Workspace',
    icon: UserCircle,
  },
  {
    id: 'intelligence',
    label: 'AI Career Intelligence',
    section: 'Career Intelligence',
    icon: Sparkles,
  },
  {
    id: 'discovery',
    label: 'Job Discovery & Audit',
    section: 'Career Intelligence',
    icon: Compass,
  },
  {
    id: 'recommendations',
    label: 'Compatibility & Top 10',
    section: 'Career Intelligence',
    icon: Target,
  },
  {
    id: 'cv_studio',
    label: 'CV & Cover Letter Studio',
    section: 'Applications',
    icon: FileText,
  },
  {
    id: 'applications',
    label: 'Application Tracking',
    section: 'Applications',
    icon: Briefcase,
  },
  {
    id: 'qa_evaluator',
    label: 'QA Evaluator',
    section: 'Governance',
    icon: ClipboardCheck,
  },
  {
    id: 'admin',
    label: 'Admin Governance',
    section: 'Governance',
    icon: ShieldCheck,
    adminOnly: true,
  },
];

export const MODULE_TITLES: Record<NavModuleId, { title: string; subtitle: string }> = {
  overview: {
    title: 'Career Operations Overview',
    subtitle: 'Verified Ethiopia-to-Dubai eligibility, credential readiness, and authorized applications.',
  },
  registration: {
    title: 'Adult Applicant Registration',
    subtitle: 'Mandatory 18+ eligibility verification and isolated personal identity onboarding.',
  },
  profile: {
    title: 'Applicant Profile & Credentials',
    subtitle: 'Structured education history, work experience, skills, certificates, and CV records.',
  },
  intelligence: {
    title: 'AI Career Intelligence',
    subtitle: 'Centralized Gemini readiness evaluation grounded strictly in your verified profile.',
  },
  discovery: {
    title: 'Dubai Job Discovery & Verification',
    subtitle: 'Authentic, MOHRE-referenced Dubai vacancies reviewed before matching.',
  },
  recommendations: {
    title: 'Compatibility & Top 10 Matches',
    subtitle: 'Deterministic compatibility scoring across sector, skills, experience, and credentials.',
  },
  cv_studio: {
    title: 'Truthful CV & Cover Letter Studio',
    subtitle: 'Role-specific document preparation based strictly on verified qualifications.',
  },
  applications: {
    title: 'Application Tracking Dashboard',
    subtitle: 'Real-time Cloud Firestore tracking for applications, notes, and employer responses.',
  },
  qa_evaluator: {
    title: 'Quality Assurance Evaluator',
    subtitle: 'Read-only deterministic audit of vacancy evidence, eligibility, scoring, CV/letter accuracy, and submission proof.',
  },
  admin: {
    title: 'Administration & Compliance',
    subtitle: 'Vacancy verification governance, 18+ eligibility enforcement, and audit controls.',
  },
};

export { CheckCircle2 };
