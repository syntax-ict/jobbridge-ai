import { useState } from 'react';
import { Plus, X } from 'lucide-react';
import {
  AVAILABILITY_OPTIONS,
  DUBAI_PREFERRED_LOCATIONS,
  DUBAI_SECTORS,
  EXPERIENCE_LEVELS,
  RELOCATION_READINESS_OPTIONS,
  SALARY_EXPECTATION_RANGES_AED,
  WORK_AUTHORIZATION_OPTIONS,
} from '../../shared/constants.ts';
import type {
  AvailabilityStatus,
  DubaiSector,
  ExperienceLevel,
  RelocationReadiness,
  WorkAuthorizationStatus,
} from '../../shared/types.ts';
import type { WizardProfileFormData } from './WizardTypes.ts';

interface PreferencesStepProps {
  formData: WizardProfileFormData;
  onChange: <K extends keyof WizardProfileFormData>(key: K, value: WizardProfileFormData[K]) => void;
  fieldErrors: Record<string, string>;
}

const SUGGESTED_CATEGORIES = [
  'Hotel & Front Office',
  'Food & Beverage Service',
  'Electrical & HVAC Technician',
  'Facility Maintenance',
  'Warehouse & Forklift Operations',
  'Aviation Ground Handling',
  'Registered Nurse / Caregiver',
  'Retail & Customer Care',
  'Civil & Site Supervision',
  'Accounting & Bookkeeping',
  'IT Support & Software',
  'Safety & HSE Officer',
];

export function PreferencesStep({
  formData,
  onChange,
  fieldErrors,
}: PreferencesStepProps) {
  const [customCategory, setCustomCategory] = useState('');

  const toggleCategory = (cat: string) => {
    const exists = formData.desiredJobCategories.includes(cat);
    if (exists) {
      if (formData.desiredJobCategories.length <= 1) {
        onChange('desiredJobCategories', []);
        return;
      }
      onChange(
        'desiredJobCategories',
        formData.desiredJobCategories.filter((c) => c !== cat)
      );
      return;
    }
    if (formData.desiredJobCategories.length >= 8) {
      return;
    }
    onChange('desiredJobCategories', [...formData.desiredJobCategories, cat]);
  };

  const addCustomCategory = () => {
    const trimmed = customCategory.trim().slice(0, 64);
    if (!trimmed) return;
    if (formData.desiredJobCategories.includes(trimmed) || formData.desiredJobCategories.length >= 8) {
      setCustomCategory('');
      return;
    }
    onChange('desiredJobCategories', [...formData.desiredJobCategories, trimmed]);
    setCustomCategory('');
  };

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        <div>
          <label
            htmlFor="wiz-pref-sector"
            className="block text-xs font-medium text-slate-700 mb-1.5"
          >
            Primary Target Dubai Sector
          </label>
          <select
            id="wiz-pref-sector"
            value={formData.targetDubaiSector}
            onChange={(e) => onChange('targetDubaiSector', e.target.value as DubaiSector)}
            className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-emerald-700"
          >
            {DUBAI_SECTORS.map((s) => (
              <option key={s.value} value={s.value}>
                {s.label}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label
            htmlFor="wiz-pref-expLevel"
            className="block text-xs font-medium text-slate-700 mb-1.5"
          >
            Overall Experience Level
          </label>
          <select
            id="wiz-pref-expLevel"
            value={formData.experienceLevel}
            onChange={(e) => onChange('experienceLevel', e.target.value as ExperienceLevel)}
            className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-emerald-700"
          >
            {EXPERIENCE_LEVELS.map((l) => (
              <option key={l.value} value={l.value}>
                {l.label}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="space-y-3 border border-slate-200 rounded-lg p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="text-xs font-semibold text-slate-900">
              Desired Job Categories (Select 1 to 8)
            </div>
            <p className="text-[11px] text-slate-500">
              Selected: {formData.desiredJobCategories.length} / 8
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="text"
              aria-label="Custom desired job category"
              value={customCategory}
              onChange={(e) => setCustomCategory(e.target.value)}
              placeholder="Add custom role category"
              className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-md"
            />
            <button
              type="button"
              onClick={addCustomCategory}
              disabled={formData.desiredJobCategories.length >= 8}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 border border-slate-300 rounded-md cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Add</span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
          {SUGGESTED_CATEGORIES.map((cat) => {
            const checked = formData.desiredJobCategories.includes(cat);
            return (
              <label
                key={cat}
                className={`flex items-center gap-2 px-3 py-2 rounded-md border text-xs cursor-pointer transition-colors ${
                  checked
                    ? 'bg-emerald-50 border-emerald-700 text-emerald-950 font-medium'
                    : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                }`}
              >
                <input
                  type="checkbox"
                  checked={checked}
                  onChange={() => toggleCategory(cat)}
                  className="h-3.5 w-3.5 rounded border-slate-300 text-emerald-700"
                />
                <span className="truncate">{cat}</span>
              </label>
            );
          })}
        </div>

        {formData.desiredJobCategories.some((c) => !SUGGESTED_CATEGORIES.includes(c)) && (
          <div className="flex flex-wrap gap-2 pt-1">
            {formData.desiredJobCategories
              .filter((c) => !SUGGESTED_CATEGORIES.includes(c))
              .map((custom) => (
                <button
                  key={custom}
                  type="button"
                  onClick={() => toggleCategory(custom)}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium bg-emerald-50 border border-emerald-700 text-emerald-950 rounded-md cursor-pointer"
                >
                  <span>{custom}</span>
                  <X className="w-3 h-3" aria-hidden="true" />
                </button>
              ))}
          </div>
        )}

        {fieldErrors.desiredJobCategories && (
          <p className="text-xs text-red-700">{fieldErrors.desiredJobCategories}</p>
        )}
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        <div>
          <label
            htmlFor="wiz-pref-salary"
            className="block text-xs font-medium text-slate-700 mb-1.5"
          >
            Monthly Salary Expectation (AED)
          </label>
          <select
            id="wiz-pref-salary"
            value={formData.salaryExpectationAed}
            onChange={(e) => onChange('salaryExpectationAed', e.target.value)}
            className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-emerald-700"
          >
            {SALARY_EXPECTATION_RANGES_AED.map((range) => (
              <option key={range} value={range}>
                {range}
              </option>
            ))}
          </select>
          {fieldErrors.salaryExpectationAed && (
            <p className="mt-1 text-xs text-red-700">{fieldErrors.salaryExpectationAed}</p>
          )}
        </div>

        <div>
          <label
            htmlFor="wiz-pref-location"
            className="block text-xs font-medium text-slate-700 mb-1.5"
          >
            Preferred Dubai Work Location
          </label>
          <select
            id="wiz-pref-location"
            value={formData.preferredLocation}
            onChange={(e) => onChange('preferredLocation', e.target.value)}
            className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-emerald-700"
          >
            {DUBAI_PREFERRED_LOCATIONS.map((loc) => (
              <option key={loc} value={loc}>
                {loc}
              </option>
            ))}
          </select>
          {fieldErrors.preferredLocation && (
            <p className="mt-1 text-xs text-red-700">{fieldErrors.preferredLocation}</p>
          )}
        </div>

        <div>
          <label
            htmlFor="wiz-pref-reloc"
            className="block text-xs font-medium text-slate-700 mb-1.5"
          >
            Relocation Readiness
          </label>
          <select
            id="wiz-pref-reloc"
            value={formData.relocationReadiness}
            onChange={(e) => onChange('relocationReadiness', e.target.value as RelocationReadiness)}
            className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-emerald-700"
          >
            {RELOCATION_READINESS_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label
            htmlFor="wiz-pref-avail"
            className="block text-xs font-medium text-slate-700 mb-1.5"
          >
            Availability / Notice Period
          </label>
          <select
            id="wiz-pref-avail"
            value={formData.availability}
            onChange={(e) => onChange('availability', e.target.value as AvailabilityStatus)}
            className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-emerald-700"
          >
            {AVAILABILITY_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        </div>

        <div className="md:col-span-2">
          <label
            htmlFor="wiz-pref-auth"
            className="block text-xs font-medium text-slate-700 mb-1.5"
          >
            UAE Work Authorization Status
          </label>
          <select
            id="wiz-pref-auth"
            value={formData.workAuthorizationStatus}
            onChange={(e) =>
              onChange('workAuthorizationStatus', e.target.value as WorkAuthorizationStatus)
            }
            className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-emerald-700"
          >
            {WORK_AUTHORIZATION_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        </div>
      </div>
    </div>
  );
}
