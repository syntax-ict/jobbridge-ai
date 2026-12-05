import { useEffect, useState } from 'react';
import { ShieldCheck } from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { fetchServerHealth } from '../services/apiClient.ts';
import { EmptyStatePanel, SectionCard } from '../components/common/StatePanels.tsx';

export function AdminDashboardPage() {
  const { isAdmin, verifiedJobs } = useAuth();
  const [health, setHealth] = useState<{
    status: string;
    geminiConfigured: boolean;
    minimumApplicantAge: number;
    autoSubmissionAllowed: boolean;
  } | null>(null);

  useEffect(() => {
    void fetchServerHealth()
      .then(setHealth)
      .catch(() => setHealth(null));
  }, []);

  if (!isAdmin) {
    return (
      <EmptyStatePanel
        icon={ShieldCheck}
        title="Administrator Access Required"
        description="This governance workspace is restricted to verified JOBBRIDGE AI administrators."
      />
    );
  }

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-lg p-5">
          <div className="text-xs font-medium text-slate-500">Minimum Applicant Age</div>
          <div className="mt-2 text-lg font-semibold text-slate-900 tabular-nums">
            {health?.minimumApplicantAge ?? 18}+ Years
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-5">
          <div className="text-xs font-medium text-slate-500">Auto-Submission Policy</div>
          <div className="mt-2 text-lg font-semibold text-slate-900">
            {health?.autoSubmissionAllowed ? 'Enabled' : 'Strictly Disabled'}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-5">
          <div className="text-xs font-medium text-slate-500">Server Gemini Client</div>
          <div className="mt-2 text-lg font-semibold text-slate-900">
            {health?.geminiConfigured ? 'Configured' : 'Awaiting Key'}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-5">
          <div className="text-xs font-medium text-slate-500">Verified Dubai Vacancies</div>
          <div className="mt-2 text-lg font-semibold text-slate-900 tabular-nums">
            {verifiedJobs.length}
          </div>
        </div>
      </div>

      <SectionCard
        title="Vacancy Verification & Governance Controls"
        subtitle="Only verified administrators may publish or audit MOHRE-referenced Dubai vacancies."
      >
        <p className="text-sm text-slate-600 leading-relaxed">
          All Firestore write rules enforce strict adult-only eligibility (`isAdultConfirmed ==
          true`, `ageYearsAtVerification &gt;= 18`), PII isolation under `/private/identity`, and
          explicit applicant approval before any application transitions out of draft.
        </p>
      </SectionCard>
    </div>
  );
}
