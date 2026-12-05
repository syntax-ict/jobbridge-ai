import { FileText } from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import type { NavModuleId } from '../shared/types.ts';
import {
  AdultEligibilityGateNotice,
  EmptyStatePanel,
  SectionCard,
} from '../components/common/StatePanels.tsx';

interface CvStudioPageProps {
  onNavigate: (module: NavModuleId) => void;
}

export function CvStudioPage({ onNavigate }: CvStudioPageProps) {
  const { user, summary, educations, experiences, skills, signInWithGoogle } = useAuth();

  if (!user || !summary?.isAdultConfirmed) {
    return (
      <AdultEligibilityGateNotice
        isSignedIn={Boolean(user)}
        onSignIn={signInWithGoogle}
        onGoToRegistration={() => onNavigate('registration')}
        moduleName="CV & Cover Letter Studio"
      />
    );
  }

  return (
    <div className="space-y-6">
      <SectionCard
        title="Truthful Tailoring Integrity Standard"
        subtitle="Generated CVs and cover letters strictly reference only verified credentials in your profile."
      >
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-sm">
          <div>
            <div className="text-xs text-slate-500">Academic Credentials</div>
            <div className="mt-1 font-semibold text-slate-900 tabular-nums">
              {educations.length} verified entries
            </div>
          </div>
          <div>
            <div className="text-xs text-slate-500">Work History</div>
            <div className="mt-1 font-semibold text-slate-900 tabular-nums">
              {experiences.length} verified entries
            </div>
          </div>
          <div>
            <div className="text-xs text-slate-500">Skills & Certificates</div>
            <div className="mt-1 font-semibold text-slate-900 tabular-nums">
              {skills.length} verified entries
            </div>
          </div>
        </div>
      </SectionCard>

      <EmptyStatePanel
        icon={FileText}
        title="Select a Verified Vacancy to Tailor Your CV"
        description="Job-specific CV and cover letter generation binds directly to a verified Dubai vacancy so your documents remain truthful and role-aligned."
        actionLabel="Update Profile Credentials"
        onAction={() => onNavigate('profile')}
      />
    </div>
  );
}
