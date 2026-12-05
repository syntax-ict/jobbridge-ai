import { useState } from 'react';
import { Sparkles } from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { requestIntelligenceReadiness } from '../services/apiClient.ts';
import type { ApplicantIntelligenceBrief, NavModuleId } from '../shared/types.ts';
import {
  AdultEligibilityGateNotice,
  EmptyStatePanel,
  SectionCard,
} from '../components/common/StatePanels.tsx';

interface IntelligencePageProps {
  onNavigate: (module: NavModuleId) => void;
}

export function IntelligencePage({ onNavigate }: IntelligencePageProps) {
  const { user, summary, identity, educations, experiences, skills, signInWithGoogle } = useAuth();
  const [brief, setBrief] = useState<ApplicantIntelligenceBrief | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!user || !summary?.isAdultConfirmed || !identity) {
    return (
      <AdultEligibilityGateNotice
        isSignedIn={Boolean(user)}
        onSignIn={signInWithGoogle}
        onGoToRegistration={() => onNavigate('registration')}
        moduleName="AI Career Intelligence"
      />
    );
  }

  const handleRunIntelligence = async () => {
    setLoading(true);
    setError(null);
    try {
      const result = await requestIntelligenceReadiness({
        displayName: summary.displayName,
        currentCity: summary.currentCity,
        targetDubaiSector: summary.targetDubaiSector,
        experienceLevel: summary.experienceLevel,
        isAdultConfirmed: true,
        educationCount: educations.length,
        experienceCount: experiences.length,
        skills: skills.map((s) => s.name),
        passportStatus: identity.passportStatus,
      });
      setBrief(result);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to generate readiness brief.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      <SectionCard
        title="Centralized Agent Orchestrator"
        subtitle="Server-side Gemini reasoning grounded strictly in your verified profile and credentials."
        action={
          <button
            type="button"
            disabled={loading}
            onClick={() => void handleRunIntelligence()}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-emerald-700 hover:bg-emerald-800 disabled:bg-slate-300 rounded-md transition-colors whitespace-nowrap cursor-pointer"
          >
            <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{loading ? 'Analyzing Profile...' : 'Run Readiness Analysis'}</span>
          </button>
        }
      >
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-sm">
          <div>
            <div className="text-xs text-slate-500">Education Records</div>
            <div className="mt-1 font-semibold text-slate-900 tabular-nums">
              {educations.length}
            </div>
          </div>
          <div>
            <div className="text-xs text-slate-500">Experience Records</div>
            <div className="mt-1 font-semibold text-slate-900 tabular-nums">
              {experiences.length}
            </div>
          </div>
          <div>
            <div className="text-xs text-slate-500">Recorded Skills</div>
            <div className="mt-1 font-semibold text-slate-900 tabular-nums">{skills.length}</div>
          </div>
        </div>
      </SectionCard>

      {error && (
        <div
          role="alert"
          className="bg-red-50 border border-red-200 rounded-lg p-4 text-sm text-red-900"
        >
          {error}
        </div>
      )}

      {!brief && !loading ? (
        <EmptyStatePanel
          icon={Sparkles}
          title="No Career Intelligence Brief Generated Yet"
          description="Click Run Readiness Analysis to evaluate your current Ethiopia-to-Dubai readiness, qualification strengths, and compliance preparation steps."
          actionLabel="Run Readiness Analysis"
          onAction={() => void handleRunIntelligence()}
        />
      ) : null}

      {brief && (
        <SectionCard
          title="Career Readiness Intelligence Brief"
          subtitle={`Generated ${new Date(brief.generatedAt).toLocaleString()}`}
        >
          <div className="space-y-6 text-sm">
            <div>
              <h3 className="text-xs font-medium text-slate-500">Executive Assessment</h3>
              <p className="mt-1.5 text-slate-800 leading-relaxed">{brief.readinessSummary}</p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-6 pt-2 border-t border-slate-200">
              <div>
                <h3 className="text-xs font-semibold text-slate-900 mb-2">Verified Strengths</h3>
                <ul className="space-y-1.5 text-slate-700 list-disc list-inside">
                  {brief.verifiedStrengths.map((item, idx) => (
                    <li key={idx}>{item}</li>
                  ))}
                </ul>
              </div>
              <div>
                <h3 className="text-xs font-semibold text-slate-900 mb-2">Qualification Gaps</h3>
                <ul className="space-y-1.5 text-slate-700 list-disc list-inside">
                  {brief.qualificationGaps.map((item, idx) => (
                    <li key={idx}>{item}</li>
                  ))}
                </ul>
              </div>
              <div>
                <h3 className="text-xs font-semibold text-slate-900 mb-2">
                  Dubai Mobility Checklist
                </h3>
                <ul className="space-y-1.5 text-slate-700 list-disc list-inside">
                  {brief.dubaiMobilityChecklist.map((item, idx) => (
                    <li key={idx}>{item}</li>
                  ))}
                </ul>
              </div>
            </div>
          </div>
        </SectionCard>
      )}
    </div>
  );
}
