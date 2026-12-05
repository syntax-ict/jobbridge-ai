import { ArrowRight, CheckCircle2, Circle, FileCheck2, ShieldCheck } from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { DUBAI_SECTORS } from '../shared/constants.ts';
import type { NavModuleId } from '../shared/types.ts';
import { LoadingSkeletonPanel, SectionCard } from '../components/common/StatePanels.tsx';

interface OverviewDashboardPageProps {
  onNavigate: (module: NavModuleId) => void;
}

export function OverviewDashboardPage({ onNavigate }: OverviewDashboardPageProps) {
  const {
    user,
    loadingData,
    summary,
    identity,
    educations,
    experiences,
    skills,
    verifiedJobs,
    applications,
    signInWithGoogle,
  } = useAuth();

  if (loadingData) {
    return <LoadingSkeletonPanel rows={5} />;
  }

  const sectorLabel = summary
    ? DUBAI_SECTORS.find((s) => s.value === summary.targetDubaiSector)?.label ??
      summary.targetDubaiSector
    : 'Not Selected';

  const checklist = [
    {
      label: 'Sign in with verified Google account',
      completed: Boolean(user && user.emailVerified),
      actionLabel: user ? 'Completed' : 'Sign In',
      onClick: () => void signInWithGoogle(),
    },
    {
      label: 'Complete 18+ adult eligibility & identity registration',
      completed: Boolean(summary?.isAdultConfirmed),
      actionLabel: summary?.isAdultConfirmed ? 'Verified' : 'Register Now',
      onClick: () => onNavigate('registration'),
    },
    {
      label: 'Add education, work experience, and skills',
      completed: educations.length > 0 && experiences.length > 0 && skills.length > 0,
      actionLabel: 'Manage Profile',
      onClick: () => onNavigate('profile'),
    },
    {
      label: 'Run AI career readiness brief',
      completed: false,
      actionLabel: 'Open Intelligence',
      onClick: () => onNavigate('intelligence'),
    },
    {
      label: 'Review verified Dubai vacancies & authorize applications',
      completed: applications.some((app) => app.applicantApproved),
      actionLabel: 'Job Discovery',
      onClick: () => onNavigate('discovery'),
    },
  ];

  return (
    <div className="space-y-6">
      {/* 4-Column KPI Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-lg p-5">
          <div className="text-xs font-medium text-slate-500">Adult Eligibility Status</div>
          <div className="mt-2 text-lg font-semibold text-slate-900">
            {summary?.isAdultConfirmed ? 'Verified (18+)' : 'Unverified'}
          </div>
          <div className="mt-1 text-xs text-slate-500 tabular-nums">
            {identity ? `Age at verification: ${identity.ageYearsAtVerification}` : 'Minors strictly blocked'}
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-5">
          <div className="text-xs font-medium text-slate-500">Profile Readiness</div>
          <div className="mt-2 text-lg font-semibold text-slate-900 tabular-nums">
            {summary ? `${summary.profileCompletionPercent}%` : '0%'}
          </div>
          <div className="mt-1 text-xs text-slate-500 truncate">
            {summary ? `Target: ${sectorLabel}` : 'Awaiting registration'}
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-5">
          <div className="text-xs font-medium text-slate-500">Verified Dubai Vacancies</div>
          <div className="mt-2 text-lg font-semibold text-slate-900 tabular-nums">
            {verifiedJobs.length}
          </div>
          <div className="mt-1 text-xs text-slate-500">
            Zero synthetic or unverified roles
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-5">
          <div className="text-xs font-medium text-slate-500">Authorized Applications</div>
          <div className="mt-2 text-lg font-semibold text-slate-900 tabular-nums">
            {applications.length}
          </div>
          <div className="mt-1 text-xs text-slate-500">
            Applicant approval required
          </div>
        </div>
      </div>

      {/* Onboarding & Governance Checklist */}
      <SectionCard
        title="Platform Onboarding & Compliance Checklist"
        subtitle="Complete each verified milestone before preparing tailored Dubai applications."
      >
        <div className="divide-y divide-slate-200">
          {checklist.map((step) => (
            <div
              key={step.label}
              className="py-3.5 first:pt-0 last:pb-0 flex flex-wrap items-center justify-between gap-4"
            >
              <div className="flex items-center gap-3 min-w-0">
                {step.completed ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" aria-hidden="true" />
                ) : (
                  <Circle className="w-4 h-4 text-slate-300 shrink-0" aria-hidden="true" />
                )}
                <span
                  className={`text-sm ${
                    step.completed ? 'text-slate-900 font-medium' : 'text-slate-700'
                  }`}
                >
                  {step.label}
                </span>
              </div>

              <button
                type="button"
                onClick={step.onClick}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-800 hover:text-emerald-900 whitespace-nowrap cursor-pointer"
              >
                <span>{step.actionLabel}</span>
                <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </div>
          ))}
        </div>
      </SectionCard>

      {/* Architecture Safeguards Summary */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="bg-white border border-slate-200 rounded-lg p-5 flex items-start gap-3.5">
          <ShieldCheck className="w-5 h-5 text-emerald-700 shrink-0 mt-0.5" aria-hidden="true" />
          <div className="space-y-1">
            <h3 className="text-sm font-semibold text-slate-900">Adult-Only Eligibility Gate</h3>
            <p className="text-xs text-slate-600 leading-relaxed">
              Registration, credential storage, and CV uploads enforce a strict minimum age of 18
              across browser validation, server-side Zod checks, and Firestore security rules.
            </p>
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-5 flex items-start gap-3.5">
          <FileCheck2 className="w-5 h-5 text-emerald-700 shrink-0 mt-0.5" aria-hidden="true" />
          <div className="space-y-1">
            <h3 className="text-sm font-semibold text-slate-900">
              Applicant-Authorized Submissions
            </h3>
            <p className="text-xs text-slate-600 leading-relaxed">
              No vacancy application can ever be submitted automatically. Every submission requires
              your explicit review, approval timestamp, and truthful credential verification.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
