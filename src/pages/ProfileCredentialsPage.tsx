import { useState, type FormEvent } from 'react';
import { Award, Briefcase, FileUp, GraduationCap, Plus } from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import {
  addEducationEntry,
  addExperienceEntry,
  addSkillEntry,
} from '../services/applicantService.ts';
import {
  DEGREE_LEVELS,
  SKILL_CATEGORIES,
  SKILL_PROFICIENCIES,
} from '../shared/constants.ts';
import {
  educationInputSchema,
  experienceInputSchema,
  skillInputSchema,
} from '../shared/schemas.ts';
import type {
  DegreeLevel,
  NavModuleId,
  SkillCategory,
  SkillProficiency,
} from '../shared/types.ts';
import {
  AdultEligibilityGateNotice,
  EmptyStatePanel,
  SectionCard,
} from '../components/common/StatePanels.tsx';

type ProfileTab = 'education' | 'experience' | 'skills' | 'cv';

interface ProfileCredentialsPageProps {
  onNavigate: (module: NavModuleId) => void;
}

export function ProfileCredentialsPage({ onNavigate }: ProfileCredentialsPageProps) {
  const {
    user,
    summary,
    educations,
    experiences,
    skills,
    cvDocuments,
    signInWithGoogle,
    refreshWorkspaceData,
  } = useAuth();

  const [activeTab, setActiveTab] = useState<ProfileTab>('education');
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  // Education form state
  const [institution, setInstitution] = useState('');
  const [degreeLevel, setDegreeLevel] = useState<DegreeLevel>('bachelor');
  const [fieldOfStudy, setFieldOfStudy] = useState('');
  const [country, setCountry] = useState('Ethiopia');
  const [startYear, setStartYear] = useState('2018');
  const [endYear, setEndYear] = useState('2022');

  // Experience form state
  const [employer, setEmployer] = useState('');
  const [jobTitle, setJobTitle] = useState('');
  const [location, setLocation] = useState('Addis Ababa, Ethiopia');
  const [startDate, setStartDate] = useState('2022-01');
  const [endDate, setEndDate] = useState('');
  const [isCurrent, setIsCurrent] = useState(true);
  const [responsibilitiesSummary, setResponsibilitiesSummary] = useState('');

  // Skill form state
  const [skillName, setSkillName] = useState('');
  const [skillCategory, setSkillCategory] = useState<SkillCategory>('technical');
  const [skillProficiency, setSkillProficiency] = useState<SkillProficiency>('intermediate');
  const [issuingBody, setIssuingBody] = useState('');

  if (!user || !summary?.isAdultConfirmed) {
    return (
      <AdultEligibilityGateNotice
        isSignedIn={Boolean(user)}
        onSignIn={signInWithGoogle}
        onGoToRegistration={() => onNavigate('registration')}
        moduleName="Profile, Credentials & CV Vault"
      />
    );
  }

  const handleAddEducation = async (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);
    const parsed = educationInputSchema.safeParse({
      institution,
      degreeLevel,
      fieldOfStudy,
      country,
      startYear: Number(startYear),
      endYear: endYear ? Number(endYear) : undefined,
    });
    if (!parsed.success) {
      setFormError(parsed.error.issues[0]?.message ?? 'Invalid education details.');
      return;
    }

    setSaving(true);
    try {
      await addEducationEntry(user.uid, parsed.data);
      setInstitution('');
      setFieldOfStudy('');
      await refreshWorkspaceData();
    } catch (error) {
      setFormError(error instanceof Error ? error.message : 'Could not save education.');
    } finally {
      setSaving(false);
    }
  };

  const handleAddExperience = async (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);
    const parsed = experienceInputSchema.safeParse({
      employer,
      jobTitle,
      location,
      startDate,
      endDate: isCurrent || !endDate ? undefined : endDate,
      isCurrent,
      responsibilitiesSummary,
    });
    if (!parsed.success) {
      setFormError(parsed.error.issues[0]?.message ?? 'Invalid work experience details.');
      return;
    }

    setSaving(true);
    try {
      await addExperienceEntry(user.uid, parsed.data);
      setEmployer('');
      setJobTitle('');
      setResponsibilitiesSummary('');
      await refreshWorkspaceData();
    } catch (error) {
      setFormError(error instanceof Error ? error.message : 'Could not save work experience.');
    } finally {
      setSaving(false);
    }
  };

  const handleAddSkill = async (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);
    const parsed = skillInputSchema.safeParse({
      name: skillName,
      category: skillCategory,
      proficiency: skillProficiency,
      issuingBody: issuingBody.trim() ? issuingBody.trim() : undefined,
    });
    if (!parsed.success) {
      setFormError(parsed.error.issues[0]?.message ?? 'Invalid skill details.');
      return;
    }

    setSaving(true);
    try {
      await addSkillEntry(user.uid, parsed.data);
      setSkillName('');
      setIssuingBody('');
      await refreshWorkspaceData();
    } catch (error) {
      setFormError(error instanceof Error ? error.message : 'Could not save skill.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Segmented Navigation Tabs */}
      <div
        role="tablist"
        aria-label="Profile Credential Sections"
        className="inline-flex flex-wrap items-center gap-1 p-1 bg-slate-100 border border-slate-200 rounded-lg"
      >
        {(
          [
            { id: 'education', label: `Education (${educations.length})` },
            { id: 'experience', label: `Experience (${experiences.length})` },
            { id: 'skills', label: `Skills & Certificates (${skills.length})` },
            { id: 'cv', label: `CV Documents (${cvDocuments.length})` },
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            role="tab"
            type="button"
            aria-selected={activeTab === tab.id}
            onClick={() => {
              setActiveTab(tab.id);
              setFormError(null);
            }}
            className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
              activeTab === tab.id
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {formError && (
        <div
          role="alert"
          className="bg-red-50 border border-red-200 rounded-md p-3.5 text-sm text-red-900"
        >
          {formError}
        </div>
      )}

      {activeTab === 'education' && (
        <div className="space-y-6">
          <SectionCard
            title="Add Education or Vocational Qualification"
            subtitle="Record verified university degrees, TVET diplomas, or secondary credentials."
          >
            <form onSubmit={(e) => void handleAddEducation(e)} className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <input
                type="text"
                required
                value={institution}
                onChange={(e) => setInstitution(e.target.value)}
                placeholder="Institution (e.g. Addis Ababa University)"
                className="px-3 py-2 text-sm border border-slate-300 rounded-md"
              />
              <select
                value={degreeLevel}
                onChange={(e) => setDegreeLevel(e.target.value as DegreeLevel)}
                className="px-3 py-2 text-sm border border-slate-300 rounded-md bg-white"
              >
                {DEGREE_LEVELS.map((d) => (
                  <option key={d.value} value={d.value}>
                    {d.label}
                  </option>
                ))}
              </select>
              <input
                type="text"
                required
                value={fieldOfStudy}
                onChange={(e) => setFieldOfStudy(e.target.value)}
                placeholder="Field of Study"
                className="px-3 py-2 text-sm border border-slate-300 rounded-md"
              />
              <input
                type="text"
                required
                value={country}
                onChange={(e) => setCountry(e.target.value)}
                placeholder="Country"
                className="px-3 py-2 text-sm border border-slate-300 rounded-md"
              />
              <input
                type="number"
                required
                value={startYear}
                onChange={(e) => setStartYear(e.target.value)}
                placeholder="Start Year"
                className="px-3 py-2 text-sm border border-slate-300 rounded-md tabular-nums"
              />
              <div className="flex items-center gap-3">
                <input
                  type="number"
                  value={endYear}
                  onChange={(e) => setEndYear(e.target.value)}
                  placeholder="End Year"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md tabular-nums"
                />
                <button
                  type="submit"
                  disabled={saving}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-white bg-emerald-700 hover:bg-emerald-800 rounded-md whitespace-nowrap cursor-pointer"
                >
                  <Plus className="w-4 h-4" aria-hidden="true" />
                  <span>Add</span>
                </button>
              </div>
            </form>
          </SectionCard>

          {educations.length === 0 ? (
            <EmptyStatePanel
              icon={GraduationCap}
              title="No Education Records Added Yet"
              description="Add your university, college diploma, or TVET qualifications so deterministic scoring and truthful CV tailoring reflect your real academic history."
            />
          ) : (
            <SectionCard title="Recorded Academic Qualifications">
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 text-xs text-slate-500">
                      <th className="py-2.5 pr-4 font-medium">Institution</th>
                      <th className="py-2.5 pr-4 font-medium">Qualification</th>
                      <th className="py-2.5 pr-4 font-medium">Field of Study</th>
                      <th className="py-2.5 font-medium text-right">Years</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {educations.map((edu) => (
                      <tr key={edu.id} className="hover:bg-slate-50">
                        <td className="py-3 pr-4 font-medium text-slate-900">{edu.institution}</td>
                        <td className="py-3 pr-4 text-slate-600">
                          {DEGREE_LEVELS.find((d) => d.value === edu.degreeLevel)?.label ??
                            edu.degreeLevel}
                        </td>
                        <td className="py-3 pr-4 text-slate-600">{edu.fieldOfStudy}</td>
                        <td className="py-3 text-right text-slate-600 tabular-nums">
                          {edu.startYear} – {edu.endYear ?? 'Present'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </SectionCard>
          )}
        </div>
      )}

      {activeTab === 'experience' && (
        <div className="space-y-6">
          <SectionCard
            title="Add Work Experience"
            subtitle="Document verified employment history in Ethiopia, GCC, or internationally."
          >
            <form onSubmit={(e) => void handleAddExperience(e)} className="space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <input
                  type="text"
                  required
                  value={employer}
                  onChange={(e) => setEmployer(e.target.value)}
                  placeholder="Employer Name"
                  className="px-3 py-2 text-sm border border-slate-300 rounded-md"
                />
                <input
                  type="text"
                  required
                  value={jobTitle}
                  onChange={(e) => setJobTitle(e.target.value)}
                  placeholder="Role / Job Title"
                  className="px-3 py-2 text-sm border border-slate-300 rounded-md"
                />
                <input
                  type="text"
                  required
                  value={location}
                  onChange={(e) => setLocation(e.target.value)}
                  placeholder="City, Country"
                  className="px-3 py-2 text-sm border border-slate-300 rounded-md"
                />
                <input
                  type="text"
                  required
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                  placeholder="Start (YYYY-MM)"
                  className="px-3 py-2 text-sm border border-slate-300 rounded-md tabular-nums"
                />
                <input
                  type="text"
                  disabled={isCurrent}
                  value={endDate}
                  onChange={(e) => setEndDate(e.target.value)}
                  placeholder="End (YYYY-MM)"
                  className="px-3 py-2 text-sm border border-slate-300 rounded-md tabular-nums disabled:bg-slate-100"
                />
                <label className="flex items-center gap-2 text-sm text-slate-700">
                  <input
                    type="checkbox"
                    checked={isCurrent}
                    onChange={(e) => setIsCurrent(e.target.checked)}
                    className="h-4 w-4 rounded border-slate-300 text-emerald-700"
                  />
                  <span>Currently working here</span>
                </label>
              </div>
              <textarea
                rows={3}
                required
                value={responsibilitiesSummary}
                onChange={(e) => setResponsibilitiesSummary(e.target.value)}
                placeholder="Summarize factual duties, systems operated, or team responsibilities (min 10 characters)"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
              />
              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={saving}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-white bg-emerald-700 hover:bg-emerald-800 rounded-md whitespace-nowrap cursor-pointer"
                >
                  <Plus className="w-4 h-4" aria-hidden="true" />
                  <span>Add Experience</span>
                </button>
              </div>
            </form>
          </SectionCard>

          {experiences.length === 0 ? (
            <EmptyStatePanel
              icon={Briefcase}
              title="No Work Experience Recorded"
              description="Add your previous or current roles so our compatibility engine can verify experience depth accurately."
            />
          ) : (
            <SectionCard title="Verified Work History">
              <div className="divide-y divide-slate-200">
                {experiences.map((exp) => (
                  <div key={exp.id} className="py-4 first:pt-0 last:pb-0 space-y-1">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="font-semibold text-sm text-slate-900">
                        {exp.jobTitle} — {exp.employer}
                      </div>
                      <div className="text-xs text-slate-500 tabular-nums">
                        {exp.startDate} – {exp.isCurrent ? 'Present' : exp.endDate ?? 'Completed'}
                      </div>
                    </div>
                    <div className="text-xs text-slate-500">{exp.location}</div>
                    <p className="text-sm text-slate-600 pt-1">{exp.responsibilitiesSummary}</p>
                  </div>
                ))}
              </div>
            </SectionCard>
          )}
        </div>
      )}

      {activeTab === 'skills' && (
        <div className="space-y-6">
          <SectionCard
            title="Add Skill or Certificate"
            subtitle="Record language proficiencies (English, Arabic, Amharic), trade licenses, or technical tools."
          >
            <form onSubmit={(e) => void handleAddSkill(e)} className="grid grid-cols-1 md:grid-cols-4 gap-4">
              <input
                type="text"
                required
                value={skillName}
                onChange={(e) => setSkillName(e.target.value)}
                placeholder="Skill or Certificate Name"
                className="px-3 py-2 text-sm border border-slate-300 rounded-md"
              />
              <select
                value={skillCategory}
                onChange={(e) => setSkillCategory(e.target.value as SkillCategory)}
                className="px-3 py-2 text-sm border border-slate-300 rounded-md bg-white"
              >
                {SKILL_CATEGORIES.map((c) => (
                  <option key={c.value} value={c.value}>
                    {c.label}
                  </option>
                ))}
              </select>
              <select
                value={skillProficiency}
                onChange={(e) => setSkillProficiency(e.target.value as SkillProficiency)}
                className="px-3 py-2 text-sm border border-slate-300 rounded-md bg-white"
              >
                {SKILL_PROFICIENCIES.map((p) => (
                  <option key={p.value} value={p.value}>
                    {p.label}
                  </option>
                ))}
              </select>
              <div className="flex items-center gap-3">
                <input
                  type="text"
                  value={issuingBody}
                  onChange={(e) => setIssuingBody(e.target.value)}
                  placeholder="Issuing Body (Optional)"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
                />
                <button
                  type="submit"
                  disabled={saving}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-white bg-emerald-700 hover:bg-emerald-800 rounded-md whitespace-nowrap cursor-pointer"
                >
                  <Plus className="w-4 h-4" aria-hidden="true" />
                  <span>Add</span>
                </button>
              </div>
            </form>
          </SectionCard>

          {skills.length === 0 ? (
            <EmptyStatePanel
              icon={Award}
              title="No Skills or Certificates Recorded"
              description="Add verified languages, trade skills, or professional certifications to enable accurate skill matching."
            />
          ) : (
            <SectionCard title="Recorded Skills & Credentials">
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 text-xs text-slate-500">
                      <th className="py-2.5 pr-4 font-medium">Skill / Certificate</th>
                      <th className="py-2.5 pr-4 font-medium">Category</th>
                      <th className="py-2.5 pr-4 font-medium">Proficiency</th>
                      <th className="py-2.5 font-medium">Issuing Body</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {skills.map((s) => (
                      <tr key={s.id} className="hover:bg-slate-50">
                        <td className="py-3 pr-4 font-medium text-slate-900">{s.name}</td>
                        <td className="py-3 pr-4 text-slate-600">
                          {SKILL_CATEGORIES.find((c) => c.value === s.category)?.label ?? s.category}
                        </td>
                        <td className="py-3 pr-4 text-slate-600">
                          {SKILL_PROFICIENCIES.find((p) => p.value === s.proficiency)?.label ??
                            s.proficiency}
                        </td>
                        <td className="py-3 text-slate-600">{s.issuingBody || 'Self-reported'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </SectionCard>
          )}
        </div>
      )}

      {activeTab === 'cv' && (
        <EmptyStatePanel
          icon={FileUp}
          title="CV Vault Unlocked for Confirmed Adult Profile"
          description="Your 18+ eligibility gate is verified. Document upload parsing and secure file extraction will connect here in the next module milestone while keeping all personal data isolated."
          footnote="Accepted formats: PDF, DOCX, TXT (max 5 MB). Zero minor CVs permitted."
        />
      )}
    </div>
  );
}
