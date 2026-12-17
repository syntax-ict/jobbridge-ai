import { CheckCircle2, Info, ShieldCheck } from 'lucide-react';
import {
  AVAILABILITY_OPTIONS,
  DUBAI_SECTORS,
  RELOCATION_READINESS_OPTIONS,
  WORK_AUTHORIZATION_OPTIONS,
} from '../../shared/constants.ts';
import type { WizardProfileFormData } from './WizardTypes.ts';

interface ConsentReviewStepProps {
  formData: WizardProfileFormData;
  onChange: <K extends keyof WizardProfileFormData>(key: K, value: WizardProfileFormData[K]) => void;
  fieldErrors: Record<string, string>;
  educationCount: number;
  experienceCount: number;
  skillCount: number;
  isEditMode: boolean;
  consentTimestamp?: string;
}

export function ConsentReviewStep({
  formData,
  onChange,
  fieldErrors,
  educationCount,
  experienceCount,
  skillCount,
  isEditMode,
  consentTimestamp,
}: ConsentReviewStepProps) {
  const sectorLabel =
    DUBAI_SECTORS.find((s) => s.value === formData.targetDubaiSector)?.label ??
    formData.targetDubaiSector;
  const relocLabel =
    RELOCATION_READINESS_OPTIONS.find((r) => r.value === formData.relocationReadiness)?.label ??
    formData.relocationReadiness;
  const availLabel =
    AVAILABILITY_OPTIONS.find((a) => a.value === formData.availability)?.label ??
    formData.availability;
  const authLabel =
    WORK_AUTHORIZATION_OPTIONS.find((w) => w.value === formData.workAuthorizationStatus)?.label ??
    formData.workAuthorizationStatus;

  return (
    <div className="space-y-6">
      <div className="border border-slate-200 rounded-lg p-5 bg-slate-50 space-y-4">
        <div className="text-xs font-semibold text-slate-900">Profile Summary Before Saving</div>
        <dl className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-x-6 gap-y-4 text-xs">
          <div>
            <dt className="text-slate-500">Full Legal Name</dt>
            <dd className="mt-0.5 font-medium text-slate-900">{formData.fullName || '—'}</dd>
          </div>
          <div>
            <dt className="text-slate-500">Location & Nationality</dt>
            <dd className="mt-0.5 font-medium text-slate-900">
              {formData.currentCity}, {formData.currentCountry} ({formData.nationality})
            </dd>
          </div>
          <div>
            <dt className="text-slate-500">Target Sector & Categories</dt>
            <dd className="mt-0.5 font-medium text-slate-900">
              {sectorLabel} · {formData.desiredJobCategories.join(', ')}
            </dd>
          </div>
          <div>
            <dt className="text-slate-500">Salary & Preferred Location</dt>
            <dd className="mt-0.5 font-medium text-slate-900">
              {formData.salaryExpectationAed} · {formData.preferredLocation}
            </dd>
          </div>
          <div>
            <dt className="text-slate-500">Mobility & Authorization</dt>
            <dd className="mt-0.5 font-medium text-slate-900">
              {relocLabel} · {availLabel} · {authLabel}
            </dd>
          </div>
          <div>
            <dt className="text-slate-500">Recorded Credentials</dt>
            <dd className="mt-0.5 font-medium text-slate-900 tabular-nums">
              {educationCount} education · {experienceCount} experience · {skillCount} skills
            </dd>
          </div>
        </dl>
      </div>

      <div className="border border-slate-200 rounded-lg p-5 space-y-3 bg-white">
        <div className="flex items-start gap-2.5">
          <Info className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" aria-hidden="true" />
          <div className="space-y-1.5">
            <h3 className="text-xs font-semibold text-slate-900">
              How JOBBRIDGE AI Processes Your Profile Information
            </h3>
            <p className="text-xs text-slate-600 leading-relaxed">
              With your explicit consent, our server-side Gemini Career Intelligence engine reviews
              only your verified career readiness details: your display name, city/country,
              passport readiness status, education and TVET qualifications, employment history,
              tools/systems, skills/languages, portfolio URL, and Dubai work preferences.
            </p>
            <ul className="text-xs text-slate-600 space-y-1 list-disc list-inside">
              <li>
                We evaluate vocational, TVET Levels I–V, certificate, and hands-on trade paths on
                equal footing with university degrees.
              </li>
              <li>
                We never collect or send passport numbers, ID scans, or bank details to AI models.
              </li>
              <li>
                No CV is altered to invent qualifications, and no job application is ever submitted
                automatically without your explicit authorization.
              </li>
            </ul>
          </div>
        </div>
      </div>

      <div className="space-y-4 pt-2 border-t border-slate-200">
        {isEditMode ? (
          <div className="bg-emerald-50 border border-emerald-200 rounded-md p-4 space-y-2 text-xs text-emerald-950">
            <div className="flex items-center gap-2 font-semibold">
              <CheckCircle2 className="w-4 h-4 text-emerald-700" aria-hidden="true" />
              <span>18+ Adult Eligibility & AI Processing Consent Active</span>
            </div>
            <p className="text-emerald-900">
              Consent recorded on{' '}
              {consentTimestamp ? new Date(consentTimestamp).toLocaleDateString() : 'registration'}.
              You may edit any personal, credential, or preference fields at any time.
            </p>
          </div>
        ) : (
          <>
            <label className="flex items-start gap-3 cursor-pointer">
              <input
                type="checkbox"
                checked={formData.isAdultConfirmed}
                onChange={(e) => onChange('isAdultConfirmed', e.target.checked)}
                className="mt-0.5 h-4 w-4 rounded border-slate-300 text-emerald-700 focus:ring-emerald-700"
              />
              <span className="text-sm text-slate-800 leading-relaxed">
                <strong className="font-semibold">Adult Eligibility Attestation (18+):</strong> I
                confirm that I am at least 18 years old, that all personal, education, work, and
                skill information entered is truthful, and that no minors are represented.
              </span>
            </label>
            {fieldErrors.isAdultConfirmed && (
              <p className="text-xs text-red-700">{fieldErrors.isAdultConfirmed}</p>
            )}

            <label className="flex items-start gap-3 cursor-pointer">
              <input
                type="checkbox"
                checked={formData.aiProcessingConsent}
                onChange={(e) => onChange('aiProcessingConsent', e.target.checked)}
                className="mt-0.5 h-4 w-4 rounded border-slate-300 text-emerald-700 focus:ring-emerald-700"
              />
              <span className="text-sm text-slate-800 leading-relaxed">
                <strong className="font-semibold">Explicit AI Processing Consent:</strong> I consent
                to JOBBRIDGE AI analyzing my profile, qualifications, experience, skills, and Dubai
                preferences server-side to generate career intelligence, deterministic compatibility
                scores, and truthful job-specific CV drafts. I understand applications require my
                explicit approval before submission.
              </span>
            </label>
            {fieldErrors.aiProcessingConsent && (
              <p className="text-xs text-red-700">{fieldErrors.aiProcessingConsent}</p>
            )}
          </>
        )}
      </div>

      <div className="flex items-center gap-2 text-xs text-slate-500">
        <ShieldCheck className="w-4 h-4 text-emerald-700 shrink-0" aria-hidden="true" />
        <span>
          Validated by Zod on both client and server before persisting to your private Firestore
          profile.
        </span>
      </div>
    </div>
  );
}
