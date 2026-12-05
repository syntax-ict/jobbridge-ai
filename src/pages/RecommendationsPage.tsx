import { Target } from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import type { NavModuleId } from '../shared/types.ts';
import {
  AdultEligibilityGateNotice,
  EmptyStatePanel,
  SectionCard,
} from '../components/common/StatePanels.tsx';

interface RecommendationsPageProps {
  onNavigate: (module: NavModuleId) => void;
}

export function RecommendationsPage({ onNavigate }: RecommendationsPageProps) {
  const { user, summary, verifiedJobs, signInWithGoogle } = useAuth();

  if (!user || !summary?.isAdultConfirmed) {
    return (
      <AdultEligibilityGateNotice
        isSignedIn={Boolean(user)}
        onSignIn={signInWithGoogle}
        onGoToRegistration={() => onNavigate('registration')}
        moduleName="Job Compatibility & Top 10 Matches"
      />
    );
  }

  return (
    <div className="space-y-6">
      <SectionCard
        title="Deterministic Compatibility Rubric (100 Points)"
        subtitle="Transparent scoring rules executed on the server without stochastic AI guesswork."
      >
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 text-sm">
          <div className="border border-slate-200 rounded-md p-4">
            <div className="text-xs text-slate-500">Sector Alignment</div>
            <div className="mt-1 font-semibold text-slate-900 tabular-nums">Up to 30 pts</div>
          </div>
          <div className="border border-slate-200 rounded-md p-4">
            <div className="text-xs text-slate-500">Skill & Trade Overlap</div>
            <div className="mt-1 font-semibold text-slate-900 tabular-nums">Up to 35 pts</div>
          </div>
          <div className="border border-slate-200 rounded-md p-4">
            <div className="text-xs text-slate-500">Experience Depth</div>
            <div className="mt-1 font-semibold text-slate-900 tabular-nums">Up to 25 pts</div>
          </div>
          <div className="border border-slate-200 rounded-md p-4">
            <div className="text-xs text-slate-500">Education & Passport</div>
            <div className="mt-1 font-semibold text-slate-900 tabular-nums">Up to 10 pts</div>
          </div>
        </div>
      </SectionCard>

      {verifiedJobs.length === 0 ? (
        <EmptyStatePanel
          icon={Target}
          title="Top 10 Recommendations Awaiting Verified Vacancies"
          description="Once verified Dubai employers publish roles into the directory, our deterministic engine will rank your top 10 compatible matches based on your recorded profile."
          actionLabel="View Profile & Credentials"
          onAction={() => onNavigate('profile')}
        />
      ) : (
        <SectionCard title="Top 10 Compatible Roles">
          <p className="text-sm text-slate-600">
            Verified vacancies available: {verifiedJobs.length}. Compatibility ranking ready.
          </p>
        </SectionCard>
      )}
    </div>
  );
}
