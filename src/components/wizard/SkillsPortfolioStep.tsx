import { useState } from 'react';
import { Award, Link as LinkIcon, Plus, Trash2 } from 'lucide-react';
import { SKILL_CATEGORIES, SKILL_PROFICIENCIES } from '../../shared/constants.ts';
import { skillInputSchema } from '../../shared/schemas.ts';
import type { SkillCategory, SkillCredential, SkillProficiency } from '../../shared/types.ts';
import type { DraftSkillItem, WizardProfileFormData } from './WizardTypes.ts';

interface SkillsPortfolioStepProps {
  formData: WizardProfileFormData;
  onChange: <K extends keyof WizardProfileFormData>(key: K, value: WizardProfileFormData[K]) => void;
  fieldErrors: Record<string, string>;
  isEditMode: boolean;
  savedSkills: SkillCredential[];
  draftSkills: DraftSkillItem[];
  onAddSkill: (item: Omit<DraftSkillItem, 'localId'>) => Promise<void> | void;
  onRemoveSkill: (idOrLocalId: string, isSaved: boolean) => Promise<void> | void;
}

export function SkillsPortfolioStep({
  formData,
  onChange,
  fieldErrors,
  isEditMode,
  savedSkills,
  draftSkills,
  onAddSkill,
  onRemoveSkill,
}: SkillsPortfolioStepProps) {
  const [name, setName] = useState('');
  const [category, setCategory] = useState<SkillCategory>('technical');
  const [proficiency, setProficiency] = useState<SkillProficiency>('intermediate');
  const [issuingBody, setIssuingBody] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const items = isEditMode
    ? savedSkills.map((s) => ({ ...s, key: s.id, isSaved: true }))
    : draftSkills.map((s) => ({ ...s, key: s.localId, isSaved: false }));

  const handleCategoryChange = (nextCategory: SkillCategory) => {
    setCategory(nextCategory);
    if (nextCategory === 'language') {
      setProficiency('fluent');
    } else if (nextCategory === 'certification') {
      setProficiency('certified');
    } else {
      setProficiency('intermediate');
    }
  };

  const handleAdd = async () => {
    setError(null);
    const parsed = skillInputSchema.safeParse({
      name,
      category,
      proficiency,
      issuingBody: issuingBody.trim() || undefined,
    });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? 'Please verify the skill fields.');
      return;
    }

    setBusy(true);
    try {
      await onAddSkill(parsed.data);
      setName('');
      setIssuingBody('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save skill.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="border border-slate-200 rounded-lg p-4 space-y-4">
        <div className="text-xs font-semibold text-slate-900">
          Add Technical, Software, Professional Skills, Languages & Certifications
        </div>

        {error && (
          <div role="alert" className="bg-red-50 border border-red-200 rounded-md p-3 text-xs text-red-900">
            {error}
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
          <div>
            <label htmlFor="wiz-sk-cat" className="block text-xs font-medium text-slate-700 mb-1">
              Category
            </label>
            <select
              id="wiz-sk-cat"
              value={category}
              onChange={(e) => handleCategoryChange(e.target.value as SkillCategory)}
              className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md"
            >
              {SKILL_CATEGORIES.map((c) => (
                <option key={c.value} value={c.value}>
                  {c.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="wiz-sk-name" className="block text-xs font-medium text-slate-700 mb-1">
              Skill, Software, Language, or License
            </label>
            <input
              id="wiz-sk-name"
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={
                category === 'language'
                  ? 'e.g. English, Amharic, Arabic'
                  : category === 'software'
                    ? 'e.g. AutoCAD, SAP, Microsoft Excel'
                    : 'e.g. HVAC Maintenance, Guest Relations'
              }
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
            />
          </div>

          <div>
            <label htmlFor="wiz-sk-prof" className="block text-xs font-medium text-slate-700 mb-1">
              Proficiency Level
            </label>
            <select
              id="wiz-sk-prof"
              value={proficiency}
              onChange={(e) => setProficiency(e.target.value as SkillProficiency)}
              className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md"
            >
              {SKILL_PROFICIENCIES.map((p) => (
                <option key={p.value} value={p.value}>
                  {p.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="wiz-sk-body" className="block text-xs font-medium text-slate-700 mb-1">
              Issuing Body / Authority (Optional)
            </label>
            <div className="flex flex-col sm:flex-row sm:items-center gap-2">
              <input
                id="wiz-sk-body"
                type="text"
                value={issuingBody}
                onChange={(e) => setIssuingBody(e.target.value)}
                placeholder="e.g. Ethiopian COC, NEBOSH"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
              />
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleAdd()}
                className="inline-flex items-center justify-center gap-1 px-3.5 py-2 text-sm font-medium text-white bg-emerald-700 hover:bg-emerald-800 disabled:bg-slate-300 rounded-md whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Plus className="w-4 h-4" aria-hidden="true" />
                <span>Add</span>
              </button>
            </div>
          </div>
        </div>
      </div>

      {items.length === 0 ? (
        <div className="border border-dashed border-slate-300 rounded-lg p-6 text-center text-xs text-slate-600 flex flex-col items-center gap-2">
          <Award className="w-5 h-5 text-slate-400" aria-hidden="true" />
          <span>
            No skills, languages, or certifications added yet. Adding technical, software, and
            language proficiencies improves Dubai matching accuracy.
          </span>
        </div>
      ) : (
        <div className="overflow-x-auto border border-slate-200 rounded-lg">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs text-slate-500">
                <th className="py-2.5 px-3 font-medium">Skill / Language / License</th>
                <th className="py-2.5 px-3 font-medium">Category</th>
                <th className="py-2.5 px-3 font-medium">Proficiency</th>
                <th className="py-2.5 px-3 font-medium">Issuing Body</th>
                <th className="py-2.5 px-3 font-medium text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {items.map((s) => (
                <tr key={s.key}>
                  <td className="py-2.5 px-3 font-medium text-slate-900">{s.name}</td>
                  <td className="py-2.5 px-3 text-slate-600">
                    {SKILL_CATEGORIES.find((c) => c.value === s.category)?.label ?? s.category}
                  </td>
                  <td className="py-2.5 px-3 text-slate-600">
                    {SKILL_PROFICIENCIES.find((p) => p.value === s.proficiency)?.label ??
                      s.proficiency}
                  </td>
                  <td className="py-2.5 px-3 text-slate-600">{s.issuingBody || 'Self-reported'}</td>
                  <td className="py-2.5 px-3 text-right">
                    <button
                      type="button"
                      onClick={() => void onRemoveSkill(s.key, s.isSaved)}
                      aria-label={`Remove ${s.name}`}
                      className="inline-flex items-center gap-1 px-2.5 py-1 text-xs text-red-700 hover:bg-red-50 rounded cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Remove</span>
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <div className="border border-slate-200 rounded-lg p-4 space-y-2 bg-slate-50">
        <label
          htmlFor="wizard-portfolioUrl"
          className="flex items-center gap-1.5 text-xs font-semibold text-slate-800"
        >
          <LinkIcon className="w-3.5 h-3.5 text-slate-600" aria-hidden="true" />
          <span>Work Samples / Portfolio URL (Optional)</span>
        </label>
        <input
          id="wizard-portfolioUrl"
          type="url"
          value={formData.portfolioUrl}
          onChange={(e) => onChange('portfolioUrl', e.target.value)}
          placeholder="https://linkedin.com/in/your-profile or https://portfolio.example.com"
          className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-emerald-700"
        />
        <p className="text-[11px] text-slate-500">
          Must start with https:// or http://. Never link private identity documents or bank records.
        </p>
        {fieldErrors.portfolioUrl && (
          <p className="text-xs text-red-700">{fieldErrors.portfolioUrl}</p>
        )}
      </div>
    </div>
  );
}
