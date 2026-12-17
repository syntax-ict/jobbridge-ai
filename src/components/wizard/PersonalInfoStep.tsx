import { AlertCircle, Lock } from 'lucide-react';
import {
  ETHIOPIAN_REGIONS,
  MINIMUM_ADULT_AGE,
  PASSPORT_STATUSES,
} from '../../shared/constants.ts';
import { calculateAgeFromDob } from '../../shared/schemas.ts';
import type { PassportStatus } from '../../shared/types.ts';
import type { WizardProfileFormData } from './WizardTypes.ts';

interface PersonalInfoStepProps {
  formData: WizardProfileFormData;
  onChange: <K extends keyof WizardProfileFormData>(key: K, value: WizardProfileFormData[K]) => void;
  fieldErrors: Record<string, string>;
  isEditMode: boolean;
  verifiedAgeYears?: number;
}

export function PersonalInfoStep({
  formData,
  onChange,
  fieldErrors,
  isEditMode,
  verifiedAgeYears,
}: PersonalInfoStepProps) {
  const computedAge = formData.dateOfBirth ? calculateAgeFromDob(formData.dateOfBirth) : -1;
  const showAge = computedAge >= 0;
  const isUnderage = showAge && computedAge < MINIMUM_ADULT_AGE;

  return (
    <div className="space-y-6">
      <div className="bg-slate-50 border border-slate-200 rounded-md p-4 flex items-start gap-3">
        <Lock className="w-4 h-4 text-slate-700 shrink-0 mt-0.5" aria-hidden="true" />
        <p className="text-xs text-slate-600 leading-relaxed">
          JOBBRIDGE AI serves adults aged 18 and older. We never ask for or store passport numbers,
          national ID scans, or bank details.
        </p>
      </div>

      {isUnderage && !isEditMode && (
        <div
          role="alert"
          className="bg-red-50 border border-red-200 rounded-md p-4 flex items-start gap-3 text-sm text-red-900"
        >
          <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" aria-hidden="true" />
          <div>
            <div className="font-semibold">Underage Applicant Blocked</div>
            <p className="text-xs mt-0.5">
              Calculated age is {computedAge} years. Applicants must be at least 18 years old to
              register or submit CVs on JOBBRIDGE AI.
            </p>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        <div>
          <label htmlFor="wizard-fullName" className="block text-xs font-medium text-slate-700 mb-1.5">
            Full Legal Name
          </label>
          <input
            id="wizard-fullName"
            type="text"
            required
            value={formData.fullName}
            onChange={(e) => onChange('fullName', e.target.value)}
            placeholder="e.g. Selamawit Bekele Tadesse"
            className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-emerald-700"
          />
          {fieldErrors.fullName && (
            <p className="mt-1 text-xs text-red-700">{fieldErrors.fullName}</p>
          )}
        </div>

        <div>
          <label
            htmlFor="wizard-displayName"
            className="block text-xs font-medium text-slate-700 mb-1.5"
          >
            Preferred Display Name
          </label>
          <input
            id="wizard-displayName"
            type="text"
            required
            value={formData.displayName}
            onChange={(e) => onChange('displayName', e.target.value)}
            placeholder="e.g. Selamawit Tadesse"
            className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-emerald-700"
          />
          {fieldErrors.displayName && (
            <p className="mt-1 text-xs text-red-700">{fieldErrors.displayName}</p>
          )}
        </div>

        <div>
          <label htmlFor="wizard-email" className="block text-xs font-medium text-slate-700 mb-1.5">
            Contact Email
          </label>
          <input
            id="wizard-email"
            type="email"
            required
            value={formData.email}
            onChange={(e) => onChange('email', e.target.value)}
            className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-emerald-700"
          />
          {fieldErrors.email && <p className="mt-1 text-xs text-red-700">{fieldErrors.email}</p>}
        </div>

        <div>
          <label
            htmlFor="wizard-phoneNumber"
            className="block text-xs font-medium text-slate-700 mb-1.5"
          >
            Phone Number (Ethiopia / International)
          </label>
          <input
            id="wizard-phoneNumber"
            type="tel"
            required
            value={formData.phoneNumber}
            onChange={(e) => onChange('phoneNumber', e.target.value)}
            placeholder="+251 911 000 000"
            className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-emerald-700 tabular-nums"
          />
          {fieldErrors.phoneNumber && (
            <p className="mt-1 text-xs text-red-700">{fieldErrors.phoneNumber}</p>
          )}
        </div>

        <div>
          <label
            htmlFor="wizard-nationality"
            className="block text-xs font-medium text-slate-700 mb-1.5"
          >
            Nationality
          </label>
          <input
            id="wizard-nationality"
            type="text"
            required
            value={formData.nationality}
            onChange={(e) => onChange('nationality', e.target.value)}
            className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-emerald-700"
          />
          {fieldErrors.nationality && (
            <p className="mt-1 text-xs text-red-700">{fieldErrors.nationality}</p>
          )}
        </div>

        <div>
          <label
            htmlFor="wizard-currentCountry"
            className="block text-xs font-medium text-slate-700 mb-1.5"
          >
            Current Country of Residence
          </label>
          <input
            id="wizard-currentCountry"
            type="text"
            required
            value={formData.currentCountry}
            onChange={(e) => onChange('currentCountry', e.target.value)}
            placeholder="e.g. Ethiopia"
            className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-emerald-700"
          />
          {fieldErrors.currentCountry && (
            <p className="mt-1 text-xs text-red-700">{fieldErrors.currentCountry}</p>
          )}
        </div>

        <div>
          <label
            htmlFor="wizard-ethiopianRegion"
            className="block text-xs font-medium text-slate-700 mb-1.5"
          >
            Region / City Administration
          </label>
          <select
            id="wizard-ethiopianRegion"
            value={formData.ethiopianRegion}
            onChange={(e) => onChange('ethiopianRegion', e.target.value)}
            className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-emerald-700"
          >
            {ETHIOPIAN_REGIONS.map((region) => (
              <option key={region} value={region}>
                {region}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label
            htmlFor="wizard-currentCity"
            className="block text-xs font-medium text-slate-700 mb-1.5"
          >
            Current City
          </label>
          <input
            id="wizard-currentCity"
            type="text"
            required
            value={formData.currentCity}
            onChange={(e) => onChange('currentCity', e.target.value)}
            placeholder="e.g. Addis Ababa"
            className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-emerald-700"
          />
          {fieldErrors.currentCity && (
            <p className="mt-1 text-xs text-red-700">{fieldErrors.currentCity}</p>
          )}
        </div>

        <div>
          <label
            htmlFor="wizard-dateOfBirth"
            className="block text-xs font-medium text-slate-700 mb-1.5"
          >
            Date of Birth (18+ Verification)
          </label>
          <input
            id="wizard-dateOfBirth"
            type="date"
            required
            disabled={isEditMode}
            value={formData.dateOfBirth}
            onChange={(e) => onChange('dateOfBirth', e.target.value)}
            className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-emerald-700 tabular-nums disabled:bg-slate-100 disabled:text-slate-500"
          />
          {isEditMode ? (
            <p className="mt-1 text-xs text-emerald-800 tabular-nums">
              Verified adult age: {verifiedAgeYears ?? computedAge} years (locked after registration)
            </p>
          ) : (
            showAge &&
            !isUnderage && (
              <p className="mt-1 text-xs text-emerald-800 tabular-nums">
                Calculated age: {computedAge} years (Eligible 18+)
              </p>
            )
          )}
          {fieldErrors.dateOfBirth && (
            <p className="mt-1 text-xs text-red-700">{fieldErrors.dateOfBirth}</p>
          )}
        </div>

        <div>
          <label
            htmlFor="wizard-passportStatus"
            className="block text-xs font-medium text-slate-700 mb-1.5"
          >
            Passport Readiness (Status Only)
          </label>
          <select
            id="wizard-passportStatus"
            value={formData.passportStatus}
            onChange={(e) => onChange('passportStatus', e.target.value as PassportStatus)}
            className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-emerald-700"
          >
            {PASSPORT_STATUSES.map((item) => (
              <option key={item.value} value={item.value}>
                {item.label}
              </option>
            ))}
          </select>
        </div>
      </div>
    </div>
  );
}
