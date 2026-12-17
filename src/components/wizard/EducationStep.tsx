import { useState } from 'react';
import { GraduationCap, Plus, Trash2 } from 'lucide-react';
import { COMPLETION_STATUSES, EDUCATION_CATEGORIES } from '../../shared/constants.ts';
import { educationInputSchema } from '../../shared/schemas.ts';
import type { CompletionStatus, EducationCategory, EducationRecord } from '../../shared/types.ts';
import type { DraftEducationItem } from './WizardTypes.ts';

interface EducationStepProps {
  isEditMode: boolean;
  savedEducations: EducationRecord[];
  draftEducations: DraftEducationItem[];
  onAddEducation: (item: Omit<DraftEducationItem, 'localId'>) => Promise<void> | void;
  onRemoveEducation: (idOrLocalId: string, isSaved: boolean) => Promise<void> | void;
}

export function EducationStep({
  isEditMode,
  savedEducations,
  draftEducations,
  onAddEducation,
  onRemoveEducation,
}: EducationStepProps) {
  const [educationCategory, setEducationCategory] = useState<EducationCategory>('tvet_level_4');
  const [institution, setInstitution] = useState('');
  const [qualification, setQualification] = useState('');
  const [fieldOfStudy, setFieldOfStudy] = useState('');
  const [country, setCountry] = useState('Ethiopia');
  const [startDate, setStartDate] = useState('2020-09');
  const [graduationDate, setGraduationDate] = useState('');
  const [completionStatus, setCompletionStatus] = useState<CompletionStatus>('completed');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const items = isEditMode
    ? savedEducations.map((e) => ({ ...e, key: e.id, isSaved: true }))
    : draftEducations.map((e) => ({ ...e, key: e.localId, isSaved: false }));

  const handleAdd = async () => {
    setError(null);
    const parsed = educationInputSchema.safeParse({
      educationCategory,
      institution,
      qualification,
      fieldOfStudy,
      country,
      startDate,
      graduationDate: graduationDate.trim() || undefined,
      completionStatus,
    });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? 'Please check the education fields.');
      return;
    }

    setBusy(true);
    try {
      await onAddEducation(parsed.data);
      setInstitution('');
      setQualification('');
      setFieldOfStudy('');
      setGraduationDate('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to add education record.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="bg-emerald-50 border border-emerald-200 rounded-md p-4">
        <h3 className="text-xs font-semibold text-emerald-950">
          Inclusive Qualifications — University Education Not Required
        </h3>
        <p className="mt-1 text-xs text-emerald-900 leading-relaxed">
          JOBBRIDGE AI values all legitimate career pathways for Dubai roles: Ethiopian TVET Levels
          I–V, trade certificates, college diplomas, short technical courses, professional licenses,
          practical apprenticeships, and BSc/MSc/PhD degrees. If your strength is hands-on work
          experience, you may skip adding entries here and proceed to Step 3.
        </p>
      </div>

      <div className="border border-slate-200 rounded-lg p-4 space-y-4">
        <div className="text-xs font-semibold text-slate-900">
          Add Education, TVET Level, Certificate, or Short Course
        </div>

        {error && (
          <div role="alert" className="bg-red-50 border border-red-200 rounded-md p-3 text-xs text-red-900">
            {error}
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          <div>
            <label
              htmlFor="wiz-edu-cat"
              className="block text-xs font-medium text-slate-700 mb-1"
            >
              Education Category
            </label>
            <select
              id="wiz-edu-cat"
              value={educationCategory}
              onChange={(e) => setEducationCategory(e.target.value as EducationCategory)}
              className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-emerald-700"
            >
              {EDUCATION_CATEGORIES.map((cat) => (
                <option key={cat.value} value={cat.value}>
                  {cat.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="wiz-edu-inst"
              className="block text-xs font-medium text-slate-700 mb-1"
            >
              Institution / Training Center
            </label>
            <input
              id="wiz-edu-inst"
              type="text"
              value={institution}
              onChange={(e) => setInstitution(e.target.value)}
              placeholder="e.g. Entoto Polytechnic College"
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
            />
          </div>

          <div>
            <label
              htmlFor="wiz-edu-qual"
              className="block text-xs font-medium text-slate-700 mb-1"
            >
              Qualification / Certificate Name
            </label>
            <input
              id="wiz-edu-qual"
              type="text"
              value={qualification}
              onChange={(e) => setQualification(e.target.value)}
              placeholder="e.g. Level IV Industrial Electrical"
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
            />
          </div>

          <div>
            <label
              htmlFor="wiz-edu-field"
              className="block text-xs font-medium text-slate-700 mb-1"
            >
              Field of Study / Trade
            </label>
            <input
              id="wiz-edu-field"
              type="text"
              value={fieldOfStudy}
              onChange={(e) => setFieldOfStudy(e.target.value)}
              placeholder="e.g. Building Electrical Installation"
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
            />
          </div>

          <div>
            <label
              htmlFor="wiz-edu-country"
              className="block text-xs font-medium text-slate-700 mb-1"
            >
              Country
            </label>
            <input
              id="wiz-edu-country"
              type="text"
              value={country}
              onChange={(e) => setCountry(e.target.value)}
              placeholder="Ethiopia"
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
            />
          </div>

          <div>
            <label
              htmlFor="wiz-edu-status"
              className="block text-xs font-medium text-slate-700 mb-1"
            >
              Completion Status
            </label>
            <select
              id="wiz-edu-status"
              value={completionStatus}
              onChange={(e) => setCompletionStatus(e.target.value as CompletionStatus)}
              className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-emerald-700"
            >
              {COMPLETION_STATUSES.map((st) => (
                <option key={st.value} value={st.value}>
                  {st.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="wiz-edu-start"
              className="block text-xs font-medium text-slate-700 mb-1"
            >
              Start Date (YYYY or YYYY-MM)
            </label>
            <input
              id="wiz-edu-start"
              type="text"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              placeholder="2020-09"
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md tabular-nums"
            />
          </div>

          <div>
            <label
              htmlFor="wiz-edu-grad"
              className="block text-xs font-medium text-slate-700 mb-1"
            >
              Graduation / End Date (Optional)
            </label>
            <input
              id="wiz-edu-grad"
              type="text"
              value={graduationDate}
              onChange={(e) => setGraduationDate(e.target.value)}
              placeholder="2022-07"
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md tabular-nums"
            />
          </div>

          <div className="flex items-end">
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleAdd()}
              className="inline-flex items-center justify-center gap-1.5 w-full md:w-auto px-4 py-2 text-sm font-medium text-white bg-emerald-700 hover:bg-emerald-800 disabled:bg-slate-300 rounded-md whitespace-nowrap cursor-pointer"
            >
              <Plus className="w-4 h-4" aria-hidden="true" />
              <span>{busy ? 'Saving...' : 'Add Qualification'}</span>
            </button>
          </div>
        </div>
      </div>

      {items.length === 0 ? (
        <div className="border border-dashed border-slate-300 rounded-lg p-6 text-center text-xs text-slate-600 flex flex-col items-center gap-2">
          <GraduationCap className="w-5 h-5 text-slate-400" aria-hidden="true" />
          <span>
            No education entries added yet. Add TVET/certificates/degrees above, or continue to Step
            3 if your profile is experience-led.
          </span>
        </div>
      ) : (
        <div className="overflow-x-auto border border-slate-200 rounded-lg">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs text-slate-500">
                <th className="py-2.5 px-3 font-medium">Category</th>
                <th className="py-2.5 px-3 font-medium">Qualification & Field</th>
                <th className="py-2.5 px-3 font-medium">Institution</th>
                <th className="py-2.5 px-3 font-medium">Status & Dates</th>
                <th className="py-2.5 px-3 font-medium text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {items.map((item) => {
                const catLabel =
                  EDUCATION_CATEGORIES.find((c) => c.value === item.educationCategory)?.label ??
                  item.educationCategory;
                const statusLabel =
                  COMPLETION_STATUSES.find((s) => s.value === item.completionStatus)?.label ??
                  item.completionStatus;
                return (
                  <tr key={item.key}>
                    <td className="py-2.5 px-3 text-xs font-medium text-slate-700">{catLabel}</td>
                    <td className="py-2.5 px-3">
                      <div className="font-medium text-slate-900">{item.qualification}</div>
                      <div className="text-xs text-slate-500">{item.fieldOfStudy}</div>
                    </td>
                    <td className="py-2.5 px-3 text-slate-700">
                      {item.institution} · {item.country}
                    </td>
                    <td className="py-2.5 px-3 text-xs text-slate-600 tabular-nums">
                      <div>{statusLabel}</div>
                      <div className="text-slate-500">
                        {item.startDate} – {item.graduationDate ?? 'Ongoing'}
                      </div>
                    </td>
                    <td className="py-2.5 px-3 text-right">
                      <button
                        type="button"
                        onClick={() => void onRemoveEducation(item.key, item.isSaved)}
                        aria-label={`Remove ${item.qualification}`}
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-xs text-red-700 hover:bg-red-50 rounded cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Remove</span>
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
