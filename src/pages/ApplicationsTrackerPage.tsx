import { Briefcase, ShieldCheck } from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { APPLICATION_STATUS_LABELS } from '../shared/constants.ts';
import type { NavModuleId } from '../shared/types.ts';
import {
  AdultEligibilityGateNotice,
  EmptyStatePanel,
  SectionCard,
} from '../components/common/StatePanels.tsx';

interface ApplicationsTrackerPageProps {
  onNavigate: (module: NavModuleId) => void;
}

export function ApplicationsTrackerPage({ onNavigate }: ApplicationsTrackerPageProps) {
  const { user, summary, applications, signInWithGoogle } = useAuth();

  if (!user || !summary?.isAdultConfirmed) {
    return (
      <AdultEligibilityGateNotice
        isSignedIn={Boolean(user)}
        onSignIn={signInWithGoogle}
        onGoToRegistration={() => onNavigate('registration')}
        moduleName="Application Tracker"
      />
    );
  }

  return (
    <div className="space-y-6">
      <div className="bg-white border border-slate-200 rounded-lg p-5 flex items-start gap-3">
        <ShieldCheck className="w-5 h-5 text-emerald-700 shrink-0 mt-0.5" aria-hidden="true" />
        <div className="space-y-1">
          <h2 className="text-sm font-semibold text-slate-900">
            Explicit Applicant Authorization Required
          </h2>
          <p className="text-xs text-slate-600 leading-relaxed">
            JOBBRIDGE AI strictly prohibits automated or silent job submissions. Every application
            must remain in draft or awaiting-approval state until you explicitly inspect and
            authorize submission.
          </p>
        </div>
      </div>

      {applications.length === 0 ? (
        <EmptyStatePanel
          icon={Briefcase}
          title="No Authorized Applications Yet"
          description="When you prepare and approve an application for a verified Dubai vacancy, its approval timestamp and progression stages will appear here."
          actionLabel="Explore Job Discovery"
          onAction={() => onNavigate('discovery')}
        />
      ) : (
        <SectionCard title="Application Pipeline">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-xs text-slate-500">
                  <th className="py-2.5 pr-4 font-medium">Role Title</th>
                  <th className="py-2.5 pr-4 font-medium">Employer</th>
                  <th className="py-2.5 pr-4 font-medium text-right">Score</th>
                  <th className="py-2.5 pr-4 font-medium">Approval</th>
                  <th className="py-2.5 font-medium">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {applications.map((app) => (
                  <tr key={app.id} className="hover:bg-slate-50">
                    <td className="py-3 pr-4 font-medium text-slate-900">{app.jobTitle}</td>
                    <td className="py-3 pr-4 text-slate-700">{app.employerName}</td>
                    <td className="py-3 pr-4 text-right font-mono text-xs tabular-nums text-slate-700">
                      {app.compatibilityScore}%
                    </td>
                    <td className="py-3 pr-4 text-slate-600">
                      {app.applicantApproved ? 'Approved' : 'Pending Review'}
                    </td>
                    <td className="py-3 text-slate-700">
                      {APPLICATION_STATUS_LABELS[app.status] ?? app.status}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </SectionCard>
      )}
    </div>
  );
}
