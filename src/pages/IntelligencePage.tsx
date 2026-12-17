import { useState } from 'react';
import { ShieldAlert, Sparkles } from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { requestIntelligenceReadiness } from '../services/apiClient.ts';
import type { ApplicantIntelligenceBrief, NavModuleId } from '../shared/types.ts';
import {
  AdultEligibilityGateNotice,
  EmptyStatePanel,
  LoadingSkeletonPanel,
  SectionCard,
} from '../components/common/StatePanels.tsx';

interface IntelligencePageProps {
  onNavigate: (module: NavModuleId) => void;
}

export function IntelligencePage({ onNavigate }: IntelligencePageProps) {
  const { user, loadingData, profile, educations, experiences, skills, signInWithGoogle } =
    useAuth();
  const [brief, setBrief] = useState<ApplicantIntelligenceBrief | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (user && loadingData && !profile) {
    return <LoadingSkeletonPanel rows={4} />;
  }

  if (!user || !profile?.isAdultConfirmed) {
    return (
      <AdultEligibilityGateNotice
        isSignedIn={Boolean(user)}
        onSignIn={signInWithGoogle}
        onGoToRegistration={() => onNavigate('registration')}
        moduleName="AI Career Intelligence"
      />
    );
  }

  const hasConsent = profile.aiProcessingConsent === true;

  const handleRunIntelligence = async () => {
    if (!hasConsent) {
      setError('Explicit AI processing consent is required before running intelligence analysis.');
      return;
    }

    setLoading(true);
    setError(null);
    try {
      const result = await requestIntelligenceReadiness({
        displayName: profile.displayName,
        nationality: profile.nationality,
        currentCountry: profile.currentCountry,
        currentCity: profile.currentCity,
        targetDubaiSector: profile.targetDubaiSector,
        desiredJobCategories:
          profile.desiredJobCategories.length > 0
            ? profile.desiredJobCategories
            : ['General Sector Support'],
        salaryExpectationAed: profile.salaryExpectationAed,
        preferredLocation: profile.preferredLocation,
        relocationReadiness: profile.relocationReadiness,
        availability: profile.availability,
        workAuthorizationStatus: profile.workAuthorizationStatus,
        experienceLevel: profile.experienceLevel,
        passportStatus: profile.passportStatus,
        ...(profile.portfolioUrl ? { portfolioUrl: profile.portfolioUrl } : {}),
        isAdultConfirmed: Boolean(profile.isAdultConfirmed),
        aiProcessingConsent: Boolean(profile.aiProcessingConsent),
        educations: educations.map((edu) => ({
          educationCategory: edu.educationCategory,
          institution: edu.institution,
          qualification: edu.qualification,
          fieldOfStudy: edu.fieldOfStudy,
          completionStatus: edu.completionStatus,
        })),
        experiences: experiences.map((exp) => ({
          employer: exp.employer,
          jobTitle: exp.jobTitle,
          industry: exp.industry,
          isCurrent: exp.isCurrent,
          ...(exp.achievements ? { achievements: exp.achievements.slice(0, 500) } : {}),
          ...(exp.toolsAndSystems ? { toolsAndSystems: exp.toolsAndSystems } : {}),
        })),
        skills: skills.map((sk) => ({
          name: sk.name,
          category: sk.category,
          proficiency: sk.proficiency,
        })),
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
      {!hasConsent && (
        <div
          role="alert"
          className="bg-amber-50 border border-amber-200 rounded-lg p-4 flex items-start gap-3 text-sm text-amber-950"
        >
          <ShieldAlert className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" aria-hidden="true" />
          <div>
            <div className="font-semibold">AI Processing Consent Required</div>
            <p className="text-xs mt-0.5">
              Please review and accept AI processing consent in the Applicant Profile Wizard before
              running career intelligence.
            </p>
          </div>
        </div>
      )}

      <SectionCard
        title="Centralized Agent Orchestrator"
        subtitle="Inclusive server-side Gemini reasoning across TVET, vocational, trade, practical experience, and academic pathways."
        action={
          <button
            type="button"
            disabled={loading || !hasConsent}
            onClick={() => void handleRunIntelligence()}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-emerald-700 hover:bg-emerald-800 disabled:bg-slate-300 rounded-md transition-colors whitespace-nowrap cursor-pointer"
          >
            <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{loading ? 'Analyzing Profile...' : 'Run Readiness Analysis'}</span>
          </button>
        }
      >
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 text-sm">
          <div>
            <div className="text-xs text-slate-500">Education & TVET</div>
            <div className="mt-1 font-semibold text-slate-900 tabular-nums">
              {educations.length}
            </div>
          </div>
          <div>
            <div className="text-xs text-slate-500">Work History</div>
            <div className="mt-1 font-semibold text-slate-900 tabular-nums">
              {experiences.length}
            </div>
          </div>
          <div>
            <div className="text-xs text-slate-500">Skills & Languages</div>
            <div className="mt-1 font-semibold text-slate-900 tabular-nums">{skills.length}</div>
          </div>
          <div>
            <div className="text-xs text-slate-500">Target Categories</div>
            <div className="mt-1 font-semibold text-slate-900 tabular-nums">
              {profile.desiredJobCategories.length}
            </div>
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
          description="Click Run Readiness Analysis to evaluate your Ethiopia-to-Dubai pathway fit, TVET or academic recognition, verified strengths, and mobility checklist."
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
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              <div>
                <h3 className="text-xs font-medium text-slate-500">Executive Assessment</h3>
                <p className="mt-1.5 text-slate-800 leading-relaxed">{brief.readinessSummary}</p>
              </div>
              <div>
                <h3 className="text-xs font-medium text-slate-500">Dubai Career Pathway Fit</h3>
                <p className="mt-1.5 text-slate-800 leading-relaxed">{brief.careerPathwayFit}</p>
              </div>
              <div>
                <h3 className="text-xs font-medium text-slate-500">
                  Qualification & TVET Recognition
                </h3>
                <p className="mt-1.5 text-slate-800 leading-relaxed">
                  {brief.qualificationRecognitionNotes}
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-6 pt-4 border-t border-slate-200">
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
