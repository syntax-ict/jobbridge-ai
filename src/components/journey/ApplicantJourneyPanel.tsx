import { ArrowRight, CheckCircle2, Circle } from 'lucide-react';
import type {
  ApplicantProfile,
  CvDocumentRecord,
  EducationRecord,
  ExperienceRecord,
  JobApplicationRecord,
  JobMatchRecord,
  JobVerificationRecord,
  NavModuleId,
  SkillCredential,
  VerifiedJob,
} from '../../shared/types.ts';
import { SectionCard } from '../common/StatePanels.tsx';

export interface ApplicantJourneyStepState {
  stepNumber: number;
  title: string;
  subtitle: string;
  targetModule: NavModuleId;
  actionLabel: string;
  completed: boolean;
  isCurrent: boolean;
  liveSummary: string;
}

export interface ApplicantJourneySnapshotInput {
  isAuthenticated: boolean;
  isEmailVerified: boolean;
  profile: ApplicantProfile | null;
  educations: EducationRecord[];
  experiences: ExperienceRecord[];
  skills: SkillCredential[];
  cvDocuments: CvDocumentRecord[];
  verifiedJobs: VerifiedJob[];
  underReviewJobs: VerifiedJob[];
  jobVerifications: JobVerificationRecord[];
  jobMatches: JobMatchRecord[];
  applications: JobApplicationRecord[];
}

export function buildApplicantJourneySteps(
  input: ApplicantJourneySnapshotInput
): ApplicantJourneyStepState[] {
  const registeredDone = Boolean(
    input.isAuthenticated &&
      input.isEmailVerified &&
      input.profile?.isAdultConfirmed &&
      input.profile?.aiProcessingConsent
  );
  const analysisDone =
    (input.educations.length > 0 || input.experiences.length > 0) &&
    input.skills.length > 0 &&
    (input.cvDocuments.length > 0 || (input.profile?.profileCompletionPercent ?? 0) >= 75);
  const discoveryDone = input.verifiedJobs.length > 0 || input.underReviewJobs.length > 0;
  const verificationDone = input.verifiedJobs.length > 0 || input.jobVerifications.length > 0;
  const rankingDone = input.jobMatches.length > 0;
  const cvGenerationDone = input.applications.some(
    (app) => Boolean(app.cvSummarySnapshot || app.coverLetterSummary)
  );
  const approvalDone = input.applications.some((app) => app.applicantApproved);
  const authorizedAppDone = input.applications.some(
    (app) =>
      app.status === 'submitted' ||
      app.status === 'interview_invited' ||
      app.status === 'rejected' ||
      app.submissionChannel === 'official_portal_manual' ||
      app.submissionChannel === 'official_integration'
  );
  const trackingDone = input.applications.length > 0;

  const rawSteps: Array<Omit<ApplicantJourneyStepState, 'isCurrent'>> = [
    {
      stepNumber: 1,
      title: 'Applicant registers',
      subtitle: 'Adult eligibility and informed consent',
      targetModule: 'registration',
      actionLabel: registeredDone ? 'View Registration' : 'Register Now',
      completed: registeredDone,
      liveSummary: !input.isAuthenticated
        ? 'Requires verified account'
        : registeredDone
          ? `18+ verified · Consent recorded`
          : 'Pending 18+ eligibility & consent',
    },
    {
      stepNumber: 2,
      title: 'CV and qualification analysis',
      subtitle: 'Education, TVET, skills and experience',
      targetModule: 'profile',
      actionLabel: analysisDone ? 'Manage Credentials' : 'Analyze Profile & CV',
      completed: analysisDone,
      liveSummary:
        input.educations.length > 0 || input.experiences.length > 0 || input.skills.length > 0
          ? `${input.educations.length} education · ${input.experiences.length} roles · ${input.skills.length} skills`
          : 'Upload CV or add credentials',
    },
    {
      stepNumber: 3,
      title: 'Dubai vacancy discovery',
      subtitle: 'Live sources and official employer pages',
      targetModule: 'discovery',
      actionLabel: 'Discover Jobs',
      completed: discoveryDone,
      liveSummary: discoveryDone
        ? `${input.verifiedJobs.length + input.underReviewJobs.length} discovered vacancies`
        : 'Search permitted sources',
    },
    {
      stepNumber: 4,
      title: 'Authenticity verification',
      subtitle: 'Real employer, active vacancy and evidence',
      targetModule: 'discovery',
      actionLabel: 'Review Verification',
      completed: verificationDone,
      liveSummary: verificationDone
        ? `${input.verifiedJobs.length} verified · ${input.jobVerifications.length} audits`
        : '12-point employer check',
    },
    {
      stepNumber: 5,
      title: 'Compatibility ranking',
      subtitle: 'Top 10 or fewer genuinely suitable jobs',
      targetModule: 'recommendations',
      actionLabel: 'View Top 10',
      completed: rankingDone,
      liveSummary: rankingDone
        ? `${Math.min(10, input.jobMatches.length)} ranked match(es)`
        : 'Score against verified jobs',
    },
    {
      stepNumber: 6,
      title: 'CV and cover letter generation',
      subtitle: 'Humanized and vacancy-specific',
      targetModule: 'cv_studio',
      actionLabel: 'Open CV Studio',
      completed: cvGenerationDone,
      liveSummary: cvGenerationDone
        ? 'Tailored DOCX & PDF prepared'
        : 'Generate from confirmed profile',
    },
    {
      stepNumber: 7,
      title: 'Applicant approval',
      subtitle: 'Review and authorize each application',
      targetModule: 'applications',
      actionLabel: 'Review & Approve',
      completed: approvalDone,
      liveSummary: approvalDone
        ? `${input.applications.filter((a) => a.applicantApproved).length} authorized`
        : 'Explicit approval required',
    },
    {
      stepNumber: 8,
      title: 'Authorized application',
      subtitle: 'Official employer channel',
      targetModule: 'applications',
      actionLabel: 'Submit via Channel',
      completed: authorizedAppDone,
      liveSummary: authorizedAppDone
        ? `${input.applications.filter((a) => a.status === 'submitted' || a.status === 'interview_invited').length} submitted`
        : 'Official portal or permitted ATS',
    },
    {
      stepNumber: 9,
      title: 'Application tracking',
      subtitle: 'Submission, interviews and employer responses',
      targetModule: 'applications',
      actionLabel: 'Open Tracker',
      completed: trackingDone,
      liveSummary: trackingDone
        ? `${input.applications.length} tracked · ${input.applications.filter((a) => a.status === 'interview_invited').length} interviews`
        : 'Notes & employer outcomes',
    },
  ];

  const firstIncompleteIdx = rawSteps.findIndex((s) => !s.completed);
  return rawSteps.map((step, idx) => ({
    ...step,
    isCurrent: input.isAuthenticated && idx === (firstIncompleteIdx === -1 ? rawSteps.length - 1 : firstIncompleteIdx),
  }));
}

interface ApplicantJourneyPanelProps {
  snapshot: ApplicantJourneySnapshotInput;
  onNavigate?: (module: NavModuleId) => void;
}

export function ApplicantJourneyPanel({
  snapshot,
  onNavigate,
}: ApplicantJourneyPanelProps) {
  const steps = buildApplicantJourneySteps(snapshot);
  const completedCount = steps.filter((s) => s.completed).length;

  return (
    <SectionCard
      title="JOBBRIDGE AI – Applicant Journey"
      subtitle="Nine structured, human-authorized stages from verified registration to Dubai employer outcomes."
      action={
        <div className="text-xs text-slate-600 font-mono tabular-nums whitespace-nowrap">
          {snapshot.isAuthenticated ? `${completedCount} / 9 completed` : '9 stages'}
        </div>
      }
    >
      <ol className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-px bg-slate-200 border border-slate-200 rounded-md overflow-hidden">
        {steps.map((step) => {
          const stepIndexLabel = String(step.stepNumber).padStart(2, '0');
          return (
            <li
              key={step.stepNumber}
              className={`p-4 flex flex-col justify-between gap-3 ${
                step.isCurrent ? 'bg-emerald-50/40' : 'bg-white'
              }`}
            >
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-xs text-slate-500 tabular-nums">
                    {stepIndexLabel}.
                  </span>
                  {snapshot.isAuthenticated && (
                    <span className="inline-flex items-center gap-1 text-xs font-medium whitespace-nowrap">
                      {step.completed ? (
                        <>
                          <CheckCircle2
                            className="w-3.5 h-3.5 text-emerald-700 shrink-0"
                            aria-hidden="true"
                          />
                          <span className="text-emerald-800">Completed</span>
                        </>
                      ) : (
                        <>
                          <Circle
                            className={`w-3.5 h-3.5 shrink-0 ${
                              step.isCurrent ? 'text-emerald-700' : 'text-slate-300'
                            }`}
                            aria-hidden="true"
                          />
                          <span className={step.isCurrent ? 'text-emerald-900' : 'text-slate-500'}>
                            {step.isCurrent ? 'Next step' : 'Pending'}
                          </span>
                        </>
                      )}
                    </span>
                  )}
                </div>

                <h3 className="text-sm font-semibold text-slate-900 leading-snug">
                  {step.title}
                </h3>
                <p className="text-xs text-slate-600 leading-relaxed">{step.subtitle}</p>
              </div>

              <div className="pt-2 border-t border-slate-100 flex items-center justify-between gap-3 text-xs">
                <span className="text-slate-500 truncate">{step.liveSummary}</span>
                {onNavigate && snapshot.isAuthenticated && (
                  <button
                    type="button"
                    onClick={() => onNavigate(step.targetModule)}
                    className="inline-flex items-center gap-1 font-medium text-emerald-800 hover:text-emerald-900 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <span>{step.actionLabel}</span>
                    <ArrowRight className="w-3 h-3" aria-hidden="true" />
                  </button>
                )}
              </div>
            </li>
          );
        })}
      </ol>
    </SectionCard>
  );
}
