import { useState } from 'react';
import { Briefcase, Plus, Trash2 } from 'lucide-react';
import { experienceInputSchema } from '../../shared/schemas.ts';
import type { ExperienceRecord } from '../../shared/types.ts';
import type { DraftExperienceItem } from './WizardTypes.ts';

interface ExperienceStepProps {
  isEditMode: boolean;
  savedExperiences: ExperienceRecord[];
  draftExperiences: DraftExperienceItem[];
  onAddExperience: (item: Omit<DraftExperienceItem, 'localId'>) => Promise<void> | void;
  onRemoveExperience: (idOrLocalId: string, isSaved: boolean) => Promise<void> | void;
}

export function ExperienceStep({
  isEditMode,
  savedExperiences,
  draftExperiences,
  onAddExperience,
  onRemoveExperience,
}: ExperienceStepProps) {
  const [employer, setEmployer] = useState('');
  const [jobTitle, setJobTitle] = useState('');
  const [industry, setIndustry] = useState('');
  const [location, setLocation] = useState('Addis Ababa, Ethiopia');
  const [startDate, setStartDate] = useState('2022-01');
  const [endDate, setEndDate] = useState('');
  const [isCurrent, setIsCurrent] = useState(true);
  const [responsibilitiesSummary, setResponsibilitiesSummary] = useState('');
  const [achievements, setAchievements] = useState('');
  const [toolsRaw, setToolsRaw] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const items = isEditMode
    ? savedExperiences.map((e) => ({ ...e, key: e.id, isSaved: true }))
    : draftExperiences.map((e) => ({ ...e, key: e.localId, isSaved: false }));

  const handleAdd = async () => {
    setError(null);
    const toolsAndSystems = toolsRaw
      .split(',')
      .map((t) => t.trim())
      .filter((t) => t.length > 0)
      .slice(0, 20);

    const parsed = experienceInputSchema.safeParse({
      employer,
      jobTitle,
      industry,
      location,
      startDate,
      endDate: isCurrent || !endDate.trim() ? undefined : endDate.trim(),
      isCurrent,
      responsibilitiesSummary,
      achievements: achievements.trim() || undefined,
      toolsAndSystems: toolsAndSystems.length > 0 ? toolsAndSystems : undefined,
    });

    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? 'Please check the employment fields.');
      return;
    }

    setBusy(true);
    try {
      await onAddExperience(parsed.data);
      setEmployer('');
      setJobTitle('');
      setIndustry('');
      setEndDate('');
      setResponsibilitiesSummary('');
      setAchievements('');
      setToolsRaw('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to add employment record.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="border border-slate-200 rounded-lg p-4 space-y-4">
        <div className="text-xs font-semibold text-slate-900">
          Add Employment, Apprenticeship, or Practical Work History
        </div>

        {error && (
          <div role="alert" className="bg-red-50 border border-red-200 rounded-md p-3 text-xs text-red-900">
            {error}
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div>
            <label htmlFor="wiz-exp-emp" className="block text-xs font-medium text-slate-700 mb-1">
              Employer / Organization
            </label>
            <input
              id="wiz-exp-emp"
              type="text"
              value={employer}
              onChange={(e) => setEmployer(e.target.value)}
              placeholder="e.g. Skylight Hotel Addis"
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
            />
          </div>

          <div>
            <label htmlFor="wiz-exp-title" className="block text-xs font-medium text-slate-700 mb-1">
              Position / Job Title
            </label>
            <input
              id="wiz-exp-title"
              type="text"
              value={jobTitle}
              onChange={(e) => setJobTitle(e.target.value)}
              placeholder="e.g. Front Office Supervisor"
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
            />
          </div>

          <div>
            <label htmlFor="wiz-exp-ind" className="block text-xs font-medium text-slate-700 mb-1">
              Industry
            </label>
            <input
              id="wiz-exp-ind"
              type="text"
              value={industry}
              onChange={(e) => setIndustry(e.target.value)}
              placeholder="e.g. Hospitality & Hotel Operations"
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
            />
          </div>

          <div>
            <label htmlFor="wiz-exp-loc" className="block text-xs font-medium text-slate-700 mb-1">
              City, Country
            </label>
            <input
              id="wiz-exp-loc"
              type="text"
              value={location}
              onChange={(e) => setLocation(e.target.value)}
              placeholder="Addis Ababa, Ethiopia"
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
            />
          </div>

          <div>
            <label htmlFor="wiz-exp-start" className="block text-xs font-medium text-slate-700 mb-1">
              Start Date (YYYY-MM)
            </label>
            <input
              id="wiz-exp-start"
              type="text"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              placeholder="2022-01"
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md tabular-nums"
            />
          </div>

          <div>
            <label htmlFor="wiz-exp-end" className="block text-xs font-medium text-slate-700 mb-1">
              End Date (YYYY-MM)
            </label>
            <input
              id="wiz-exp-end"
              type="text"
              disabled={isCurrent}
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
              placeholder={isCurrent ? 'Current role' : '2024-08'}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md tabular-nums disabled:bg-slate-100"
            />
            <label className="mt-2 inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={isCurrent}
                onChange={(e) => setIsCurrent(e.target.checked)}
                className="h-4 w-4 rounded border-slate-300 text-emerald-700"
              />
              <span>Currently working here</span>
            </label>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label htmlFor="wiz-exp-resp" className="block text-xs font-medium text-slate-700 mb-1">
              Job Responsibilities (min 10 chars)
            </label>
            <textarea
              id="wiz-exp-resp"
              rows={3}
              value={responsibilitiesSummary}
              onChange={(e) => setResponsibilitiesSummary(e.target.value)}
              placeholder="Describe daily duties, team coordination, safety protocols, or client interactions."
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
            />
          </div>

          <div>
            <label htmlFor="wiz-exp-ach" className="block text-xs font-medium text-slate-700 mb-1">
              Professional Achievements (Optional)
            </label>
            <textarea
              id="wiz-exp-ach"
              rows={3}
              value={achievements}
              onChange={(e) => setAchievements(e.target.value)}
              placeholder="Measurable outcomes, zero-incident safety record, awards, or efficiency gains."
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
            />
          </div>
        </div>

        <div className="flex flex-col md:flex-row md:items-end gap-4">
          <div className="flex-1">
            <label htmlFor="wiz-exp-tools" className="block text-xs font-medium text-slate-700 mb-1">
              Tools, Equipment & Software Systems Used (Comma-separated, optional)
            </label>
            <input
              id="wiz-exp-tools"
              type="text"
              value={toolsRaw}
              onChange={(e) => setToolsRaw(e.target.value)}
              placeholder="e.g. Opera PMS, Excel, Forklift, AutoCAD, OSHA Safety Inspection"
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
            />
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={() => void handleAdd()}
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-sm font-medium text-white bg-emerald-700 hover:bg-emerald-800 disabled:bg-slate-300 rounded-md whitespace-nowrap cursor-pointer"
          >
            <Plus className="w-4 h-4" aria-hidden="true" />
            <span>{busy ? 'Saving...' : 'Add Role'}</span>
          </button>
        </div>
      </div>

      {items.length === 0 ? (
        <div className="border border-dashed border-slate-300 rounded-lg p-6 text-center text-xs text-slate-600 flex flex-col items-center gap-2">
          <Briefcase className="w-5 h-5 text-slate-400" aria-hidden="true" />
          <span>No employment entries added yet. Add roles above or proceed to Step 4.</span>
        </div>
      ) : (
        <div className="divide-y divide-slate-200 border border-slate-200 rounded-lg bg-white">
          {items.map((item) => (
            <div key={item.key} className="p-4 flex items-start justify-between gap-4">
              <div className="space-y-1 min-w-0">
                <div className="text-sm font-semibold text-slate-900">
                  {item.jobTitle} · {item.employer}
                </div>
                <div className="text-xs text-slate-500 tabular-nums">
                  {item.industry} · {item.location} · {item.startDate} –{' '}
                  {item.isCurrent ? 'Present' : item.endDate ?? 'Completed'}
                </div>
                <p className="text-xs text-slate-700 leading-relaxed pt-1">
                  {item.responsibilitiesSummary}
                </p>
                {item.achievements && (
                  <p className="text-xs text-emerald-900 pt-0.5">
                    Achievements: {item.achievements}
                  </p>
                )}
                {item.toolsAndSystems && item.toolsAndSystems.length > 0 && (
                  <p className="text-xs text-slate-600 pt-0.5">
                    Tools & Systems: {item.toolsAndSystems.join(' · ')}
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={() => void onRemoveExperience(item.key, item.isSaved)}
                aria-label={`Remove ${item.jobTitle} at ${item.employer}`}
                className="inline-flex items-center gap-1 px-2.5 py-1 text-xs text-red-700 hover:bg-red-50 rounded shrink-0 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Remove</span>
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
