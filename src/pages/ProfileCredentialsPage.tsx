import { useState, type FormEvent } from 'react';
import {
  Award,
  Briefcase,
  Edit3,
  FileUp,
  GraduationCap,
  Plus,
  ShieldAlert,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import {
  addCvMetadataEntry,
  addEducationEntry,
  addExperienceEntry,
  addSkillEntry,
  deleteAllMyApplicantData,
  deleteEducationEntry,
  deleteExperienceEntry,
  deleteSkillEntry,
  recalculateAndSaveCompletion,
  updateAiProcessingConsent,
} from '../services/applicantService.ts';
import {
  COMPLETION_STATUSES,
  EDUCATION_CATEGORIES,
  SKILL_CATEGORIES,
  SKILL_PROFICIENCIES,
} from '../shared/constants.ts';
import {
  cvDocumentMetadataSchema,
  educationInputSchema,
  experienceInputSchema,
  skillInputSchema,
} from '../shared/schemas.ts';
import type {
  CompletionStatus,
  EducationCategory,
  NavModuleId,
  SkillCategory,
  SkillProficiency,
} from '../shared/types.ts';
import {
  AdultEligibilityGateNotice,
  EmptyStatePanel,
  LoadingSkeletonPanel,
  SectionCard,
} from '../components/common/StatePanels.tsx';

type ProfileTab = 'education' | 'experience' | 'skills' | 'cv' | 'privacy';

interface ProfileCredentialsPageProps {
  onNavigate: (module: NavModuleId) => void;
}

export function ProfileCredentialsPage({ onNavigate }: ProfileCredentialsPageProps) {
  const {
    user,
    loadingData,
    profile,
    educations,
    experiences,
    skills,
    cvDocuments,
    signInWithGoogle,
    signOutUser,
    refreshWorkspaceData,
  } = useAuth();

  const [activeTab, setActiveTab] = useState<ProfileTab>('education');
  const [formError, setFormError] = useState<string | null>(null);
  const [privacySuccess, setPrivacySuccess] = useState<string | null>(null);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [deleteConfirmPhrase, setDeleteConfirmPhrase] = useState('');
  const [saving, setSaving] = useState(false);

  // Education form state
  const [educationCategory, setEducationCategory] = useState<EducationCategory>('tvet_level_4');
  const [institution, setInstitution] = useState('');
  const [qualification, setQualification] = useState('');
  const [fieldOfStudy, setFieldOfStudy] = useState('');
  const [country, setCountry] = useState('Ethiopia');
  const [startDate, setStartDate] = useState('2020-09');
  const [graduationDate, setGraduationDate] = useState('');
  const [completionStatus, setCompletionStatus] = useState<CompletionStatus>('completed');

  // Experience form state
  const [employer, setEmployer] = useState('');
  const [jobTitle, setJobTitle] = useState('');
  const [industry, setIndustry] = useState('');
  const [location, setLocation] = useState('Addis Ababa, Ethiopia');
  const [expStartDate, setExpStartDate] = useState('2022-01');
  const [expEndDate, setExpEndDate] = useState('');
  const [isCurrent, setIsCurrent] = useState(true);
  const [responsibilitiesSummary, setResponsibilitiesSummary] = useState('');
  const [achievements, setAchievements] = useState('');
  const [toolsRaw, setToolsRaw] = useState('');

  // Skill form state
  const [skillName, setSkillName] = useState('');
  const [skillCategory, setSkillCategory] = useState<SkillCategory>('technical');
  const [skillProficiency, setSkillProficiency] = useState<SkillProficiency>('intermediate');
  const [issuingBody, setIssuingBody] = useState('');

  // CV metadata state
  const [cvFileName, setCvFileName] = useState('');
  const [cvMimeType, setCvMimeType] = useState<
    'application/pdf' | 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
  >('application/pdf');
  const [cvExcerpt, setCvExcerpt] = useState('');

  if (user && loadingData && !profile) {
    return <LoadingSkeletonPanel rows={4} />;
  }

  if (!user || !profile?.isAdultConfirmed) {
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
      setFormError(parsed.error.issues[0]?.message ?? 'Invalid education details.');
      return;
    }

    setSaving(true);
    try {
      await addEducationEntry(user.uid, parsed.data);
      await recalculateAndSaveCompletion(user.uid, profile, {
        educationCount: educations.length + 1,
        experienceCount: experiences.length,
        skillCount: skills.length,
      });
      setInstitution('');
      setQualification('');
      setFieldOfStudy('');
      setGraduationDate('');
      await refreshWorkspaceData('credentials');
    } catch (error) {
      setFormError(error instanceof Error ? error.message : 'Could not save education.');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteEducation = async (id: string) => {
    setFormError(null);
    try {
      await deleteEducationEntry(user.uid, id);
      await recalculateAndSaveCompletion(user.uid, profile, {
        educationCount: Math.max(0, educations.length - 1),
        experienceCount: experiences.length,
        skillCount: skills.length,
      });
      await refreshWorkspaceData('credentials');
    } catch (error) {
      setFormError(error instanceof Error ? error.message : 'Could not remove education.');
    }
  };

  const handleAddExperience = async (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);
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
      startDate: expStartDate,
      endDate: isCurrent || !expEndDate.trim() ? undefined : expEndDate.trim(),
      isCurrent,
      responsibilitiesSummary,
      achievements: achievements.trim() || undefined,
      toolsAndSystems: toolsAndSystems.length > 0 ? toolsAndSystems : undefined,
    });
    if (!parsed.success) {
      setFormError(parsed.error.issues[0]?.message ?? 'Invalid work experience details.');
      return;
    }

    setSaving(true);
    try {
      await addExperienceEntry(user.uid, parsed.data);
      await recalculateAndSaveCompletion(user.uid, profile, {
        educationCount: educations.length,
        experienceCount: experiences.length + 1,
        skillCount: skills.length,
      });
      setEmployer('');
      setJobTitle('');
      setIndustry('');
      setExpEndDate('');
      setResponsibilitiesSummary('');
      setAchievements('');
      setToolsRaw('');
      await refreshWorkspaceData('credentials');
    } catch (error) {
      setFormError(error instanceof Error ? error.message : 'Could not save work experience.');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteExperience = async (id: string) => {
    setFormError(null);
    try {
      await deleteExperienceEntry(user.uid, id);
      await recalculateAndSaveCompletion(user.uid, profile, {
        educationCount: educations.length,
        experienceCount: Math.max(0, experiences.length - 1),
        skillCount: skills.length,
      });
      await refreshWorkspaceData('credentials');
    } catch (error) {
      setFormError(error instanceof Error ? error.message : 'Could not remove work experience.');
    }
  };

  const handleAddSkill = async (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);
    const parsed = skillInputSchema.safeParse({
      name: skillName,
      category: skillCategory,
      proficiency: skillProficiency,
      issuingBody: issuingBody.trim() || undefined,
    });
    if (!parsed.success) {
      setFormError(parsed.error.issues[0]?.message ?? 'Invalid skill details.');
      return;
    }

    setSaving(true);
    try {
      await addSkillEntry(user.uid, parsed.data);
      await recalculateAndSaveCompletion(user.uid, profile, {
        educationCount: educations.length,
        experienceCount: experiences.length,
        skillCount: skills.length + 1,
      });
      setSkillName('');
      setIssuingBody('');
      await refreshWorkspaceData('credentials');
    } catch (error) {
      setFormError(error instanceof Error ? error.message : 'Could not save skill.');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteSkill = async (id: string) => {
    setFormError(null);
    try {
      await deleteSkillEntry(user.uid, id);
      await recalculateAndSaveCompletion(user.uid, profile, {
        educationCount: educations.length,
        experienceCount: experiences.length,
        skillCount: Math.max(0, skills.length - 1),
      });
      await refreshWorkspaceData('credentials');
    } catch (error) {
      setFormError(error instanceof Error ? error.message : 'Could not remove skill.');
    }
  };

  const handleAddCvMetadata = async (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);
    const parsed = cvDocumentMetadataSchema.safeParse({
      fileName: cvFileName,
      mimeType: cvMimeType,
      fileSizeBytes: Math.max(1024, cvExcerpt.length * 4 || 4096),
      sourceType: 'uploaded_metadata',
      extractedTextExcerpt: cvExcerpt.trim() || undefined,
    });
    if (!parsed.success) {
      setFormError(parsed.error.issues[0]?.message ?? 'Invalid CV metadata.');
      return;
    }

    setSaving(true);
    try {
      await addCvMetadataEntry(user.uid, parsed.data);
      setCvFileName('');
      setCvExcerpt('');
      await refreshWorkspaceData('credentials');
    } catch (error) {
      setFormError(error instanceof Error ? error.message : 'Could not save CV metadata.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="bg-white border border-slate-200 rounded-lg p-4 flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="text-sm font-semibold text-slate-900">
            {profile.fullName} · {profile.profileCompletionPercent}% Complete
          </div>
          <div className="text-xs text-slate-500">
            {profile.currentCity}, {profile.currentCountry} ·{' '}
            {profile.portfolioUrl ? (
              <a
                href={profile.portfolioUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="text-emerald-800 hover:underline"
              >
                Portfolio Linked
              </a>
            ) : (
              'No portfolio URL added'
            )}
          </div>
        </div>

        <button
          type="button"
          onClick={() => onNavigate('registration')}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-md whitespace-nowrap cursor-pointer"
        >
          <Edit3 className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Open 6-Step Profile Wizard</span>
        </button>
      </div>

      <div
        role="tablist"
        aria-label="Profile Credential Sections"
        onKeyDown={(e) => {
          const tabs: ProfileTab[] = ['education', 'experience', 'skills', 'cv', 'privacy'];
          const idx = tabs.indexOf(activeTab);
          if (e.key === 'ArrowRight') {
            e.preventDefault();
            setActiveTab(tabs[(idx + 1) % tabs.length]);
            setFormError(null);
            setPrivacySuccess(null);
          } else if (e.key === 'ArrowLeft') {
            e.preventDefault();
            setActiveTab(tabs[(idx - 1 + tabs.length) % tabs.length]);
            setFormError(null);
            setPrivacySuccess(null);
          }
        }}
        className="inline-flex flex-wrap items-center gap-1 p-1 bg-slate-100 border border-slate-200 rounded-lg max-w-full"
      >
        {(
          [
            { id: 'education', label: `Education & TVET (${educations.length})` },
            { id: 'experience', label: `Experience (${experiences.length})` },
            { id: 'skills', label: `Skills & Languages (${skills.length})` },
            { id: 'cv', label: `CV Metadata (${cvDocuments.length})` },
            { id: 'privacy', label: 'Privacy, Consent & Retention' },
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            id={`cred-tab-${tab.id}`}
            role="tab"
            type="button"
            aria-selected={activeTab === tab.id}
            aria-controls={`cred-panel-${tab.id}`}
            onClick={() => {
              setActiveTab(tab.id);
              setFormError(null);
              setPrivacySuccess(null);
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
        <div
          id="cred-panel-education"
          role="tabpanel"
          aria-labelledby="cred-tab-education"
          className="space-y-6"
        >
          <SectionCard
            title="Add Education, TVET Level I–V, or Certification"
            subtitle="University degrees are optional. TVET, short courses, certificates, and apprenticeships are equally recognized."
          >
            <form onSubmit={(e) => void handleAddEducation(e)} className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div>
                <label htmlFor="cred-edu-cat" className="block text-xs font-medium text-slate-700 mb-1">
                  Education Category
                </label>
                <select
                  id="cred-edu-cat"
                  value={educationCategory}
                  onChange={(e) => setEducationCategory(e.target.value as EducationCategory)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white"
                >
                  {EDUCATION_CATEGORIES.map((d) => (
                    <option key={d.value} value={d.value}>
                      {d.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="cred-edu-inst" className="block text-xs font-medium text-slate-700 mb-1">
                  Institution / Training Provider
                </label>
                <input
                  id="cred-edu-inst"
                  type="text"
                  required
                  value={institution}
                  onChange={(e) => setInstitution(e.target.value)}
                  placeholder="Institution / Training Provider"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
                />
              </div>
              <div>
                <label htmlFor="cred-edu-qual" className="block text-xs font-medium text-slate-700 mb-1">
                  Qualification / Certificate Title
                </label>
                <input
                  id="cred-edu-qual"
                  type="text"
                  required
                  value={qualification}
                  onChange={(e) => setQualification(e.target.value)}
                  placeholder="Qualification / Certificate Title"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
                />
              </div>
              <div>
                <label htmlFor="cred-edu-field" className="block text-xs font-medium text-slate-700 mb-1">
                  Field of Study / Trade
                </label>
                <input
                  id="cred-edu-field"
                  type="text"
                  required
                  value={fieldOfStudy}
                  onChange={(e) => setFieldOfStudy(e.target.value)}
                  placeholder="Field of Study / Trade"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
                />
              </div>
              <div>
                <label htmlFor="cred-edu-country" className="block text-xs font-medium text-slate-700 mb-1">
                  Country of Study
                </label>
                <input
                  id="cred-edu-country"
                  type="text"
                  required
                  value={country}
                  onChange={(e) => setCountry(e.target.value)}
                  placeholder="Country"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
                />
              </div>
              <div>
                <label htmlFor="cred-edu-status" className="block text-xs font-medium text-slate-700 mb-1">
                  Completion Status
                </label>
                <select
                  id="cred-edu-status"
                  value={completionStatus}
                  onChange={(e) => setCompletionStatus(e.target.value as CompletionStatus)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white"
                >
                  {COMPLETION_STATUSES.map((st) => (
                    <option key={st.value} value={st.value}>
                      {st.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="cred-edu-start" className="block text-xs font-medium text-slate-700 mb-1">
                  Start Date (YYYY or YYYY-MM)
                </label>
                <input
                  id="cred-edu-start"
                  type="text"
                  required
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                  placeholder="Start Date (YYYY or YYYY-MM)"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md tabular-nums"
                />
              </div>
              <div>
                <label htmlFor="cred-edu-grad" className="block text-xs font-medium text-slate-700 mb-1">
                  Graduation Date (Optional)
                </label>
                <input
                  id="cred-edu-grad"
                  type="text"
                  value={graduationDate}
                  onChange={(e) => setGraduationDate(e.target.value)}
                  placeholder="Graduation Date (Optional)"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md tabular-nums"
                />
              </div>
              <div className="flex items-end justify-end">
                <button
                  type="submit"
                  disabled={saving}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-white bg-emerald-700 hover:bg-emerald-800 rounded-md whitespace-nowrap cursor-pointer"
                >
                  <Plus className="w-4 h-4" aria-hidden="true" />
                  <span>Add Qualification</span>
                </button>
              </div>
            </form>
          </SectionCard>

          {educations.length === 0 ? (
            <EmptyStatePanel
              icon={GraduationCap}
              title="No Education Records Added Yet"
              description="Add TVET Levels I–V, certificates, diplomas, short courses, or degrees—or build your profile primarily around practical work experience."
            />
          ) : (
            <SectionCard title="Recorded Qualifications & Training">
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 text-xs text-slate-500">
                      <th className="py-2.5 pr-4 font-medium">Category</th>
                      <th className="py-2.5 pr-4 font-medium">Qualification & Field</th>
                      <th className="py-2.5 pr-4 font-medium">Institution</th>
                      <th className="py-2.5 pr-4 font-medium">Dates & Status</th>
                      <th className="py-2.5 font-medium text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {educations.map((edu) => (
                      <tr key={edu.id} className="hover:bg-slate-50">
                        <td className="py-3 pr-4 text-xs text-slate-700">
                          {EDUCATION_CATEGORIES.find((d) => d.value === edu.educationCategory)
                            ?.label ?? edu.educationCategory}
                        </td>
                        <td className="py-3 pr-4">
                          <div className="font-medium text-slate-900">{edu.qualification}</div>
                          <div className="text-xs text-slate-500">{edu.fieldOfStudy}</div>
                        </td>
                        <td className="py-3 pr-4 text-slate-600">
                          {edu.institution} · {edu.country}
                        </td>
                        <td className="py-3 pr-4 text-xs text-slate-600 tabular-nums">
                          <div>
                            {COMPLETION_STATUSES.find((s) => s.value === edu.completionStatus)
                              ?.label ?? edu.completionStatus}
                          </div>
                          <div className="text-slate-500">
                            {edu.startDate} – {edu.graduationDate ?? 'Ongoing'}
                          </div>
                        </td>
                        <td className="py-3 text-right">
                          <button
                            type="button"
                            onClick={() => void handleDeleteEducation(edu.id)}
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
            </SectionCard>
          )}
        </div>
      )}

      {activeTab === 'experience' && (
        <div
          id="cred-panel-experience"
          role="tabpanel"
          aria-labelledby="cred-tab-experience"
          className="space-y-6"
        >
          <SectionCard
            title="Add Work Experience"
            subtitle="Record employer, industry, dates, responsibilities, achievements, and tools/systems used."
          >
            <form onSubmit={(e) => void handleAddExperience(e)} className="space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div>
                  <label htmlFor="cred-exp-employer" className="block text-xs font-medium text-slate-700 mb-1">
                    Employer Name
                  </label>
                  <input
                    id="cred-exp-employer"
                    type="text"
                    required
                    value={employer}
                    onChange={(e) => setEmployer(e.target.value)}
                    placeholder="Employer Name"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
                  />
                </div>
                <div>
                  <label htmlFor="cred-exp-title" className="block text-xs font-medium text-slate-700 mb-1">
                    Position / Job Title
                  </label>
                  <input
                    id="cred-exp-title"
                    type="text"
                    required
                    value={jobTitle}
                    onChange={(e) => setJobTitle(e.target.value)}
                    placeholder="Position / Job Title"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
                  />
                </div>
                <div>
                  <label htmlFor="cred-exp-ind" className="block text-xs font-medium text-slate-700 mb-1">
                    Industry
                  </label>
                  <input
                    id="cred-exp-ind"
                    type="text"
                    required
                    value={industry}
                    onChange={(e) => setIndustry(e.target.value)}
                    placeholder="Industry (e.g. Logistics, Hospitality)"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
                  />
                </div>
                <div>
                  <label htmlFor="cred-exp-loc" className="block text-xs font-medium text-slate-700 mb-1">
                    Work Location
                  </label>
                  <input
                    id="cred-exp-loc"
                    type="text"
                    required
                    value={location}
                    onChange={(e) => setLocation(e.target.value)}
                    placeholder="City, Country"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
                  />
                </div>
                <div>
                  <label htmlFor="cred-exp-start" className="block text-xs font-medium text-slate-700 mb-1">
                    Start Date (YYYY-MM)
                  </label>
                  <input
                    id="cred-exp-start"
                    type="text"
                    required
                    value={expStartDate}
                    onChange={(e) => setExpStartDate(e.target.value)}
                    placeholder="Start (YYYY-MM)"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md tabular-nums"
                  />
                </div>
                <div className="space-y-1.5">
                  <label htmlFor="cred-exp-end" className="block text-xs font-medium text-slate-700 mb-1">
                    End Date (YYYY-MM)
                  </label>
                  <input
                    id="cred-exp-end"
                    type="text"
                    disabled={isCurrent}
                    value={expEndDate}
                    onChange={(e) => setExpEndDate(e.target.value)}
                    placeholder="End (YYYY-MM)"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md tabular-nums disabled:bg-slate-100"
                  />
                  <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={isCurrent}
                      onChange={(e) => setIsCurrent(e.target.checked)}
                      className="h-3.5 w-3.5 rounded border-slate-300 text-emerald-700"
                    />
                    <span>Currently working here</span>
                  </label>
                </div>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="cred-exp-resp" className="block text-xs font-medium text-slate-700 mb-1">
                    Job Responsibilities Summary
                  </label>
                  <textarea
                    id="cred-exp-resp"
                    rows={3}
                    required
                    value={responsibilitiesSummary}
                    onChange={(e) => setResponsibilitiesSummary(e.target.value)}
                    placeholder="Job responsibilities (min 10 characters)"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
                  />
                </div>
                <div>
                  <label htmlFor="cred-exp-ach" className="block text-xs font-medium text-slate-700 mb-1">
                    Professional Achievements (Optional)
                  </label>
                  <textarea
                    id="cred-exp-ach"
                    rows={3}
                    value={achievements}
                    onChange={(e) => setAchievements(e.target.value)}
                    placeholder="Professional achievements (optional)"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
                  />
                </div>
              </div>
              <div className="flex flex-col md:flex-row md:items-end gap-3">
                <div className="flex-1">
                  <label htmlFor="cred-exp-tools" className="block text-xs font-medium text-slate-700 mb-1">
                    Tools &amp; Systems Used (Optional)
                  </label>
                  <input
                    id="cred-exp-tools"
                    type="text"
                    value={toolsRaw}
                    onChange={(e) => setToolsRaw(e.target.value)}
                    placeholder="Tools & systems used (comma-separated, optional)"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
                  />
                </div>
                <button
                  type="submit"
                  disabled={saving}
                  className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-sm font-medium text-white bg-emerald-700 hover:bg-emerald-800 rounded-md whitespace-nowrap cursor-pointer"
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
              description="Add your previous or current roles so our compatibility engine and AI readiness evaluation reflect your real work history."
            />
          ) : (
            <SectionCard title="Verified Work History">
              <div className="divide-y divide-slate-200">
                {experiences.map((exp) => (
                  <div key={exp.id} className="py-4 first:pt-0 last:pb-0 flex items-start justify-between gap-4">
                    <div className="space-y-1 min-w-0">
                      <div className="font-semibold text-sm text-slate-900">
                        {exp.jobTitle} — {exp.employer}
                      </div>
                      <div className="text-xs text-slate-500 tabular-nums">
                        {exp.industry} · {exp.location} · {exp.startDate} –{' '}
                        {exp.isCurrent ? 'Present' : exp.endDate ?? 'Completed'}
                      </div>
                      <p className="text-sm text-slate-600 pt-1">{exp.responsibilitiesSummary}</p>
                      {exp.achievements && (
                        <p className="text-xs text-emerald-900">Achievements: {exp.achievements}</p>
                      )}
                      {exp.toolsAndSystems && exp.toolsAndSystems.length > 0 && (
                        <p className="text-xs text-slate-500">
                          Tools & Systems: {exp.toolsAndSystems.join(' · ')}
                        </p>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleDeleteExperience(exp.id)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 text-xs text-red-700 hover:bg-red-50 rounded shrink-0 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Remove</span>
                    </button>
                  </div>
                ))}
              </div>
            </SectionCard>
          )}
        </div>
      )}

      {activeTab === 'skills' && (
        <div
          id="cred-panel-skills"
          role="tabpanel"
          aria-labelledby="cred-tab-skills"
          className="space-y-6"
        >
          <SectionCard
            title="Add Skill, Language, or Certification"
            subtitle="Covers technical, software, professional, trade, language proficiencies, and licenses."
          >
            <form onSubmit={(e) => void handleAddSkill(e)} className="grid grid-cols-1 md:grid-cols-4 gap-4">
              <div>
                <label htmlFor="cred-skill-name" className="block text-xs font-medium text-slate-700 mb-1">
                  Skill, Language, or License
                </label>
                <input
                  id="cred-skill-name"
                  type="text"
                  required
                  value={skillName}
                  onChange={(e) => setSkillName(e.target.value)}
                  placeholder="Skill, Software, Language, or License"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
                />
              </div>
              <div>
                <label htmlFor="cred-skill-cat" className="block text-xs font-medium text-slate-700 mb-1">
                  Category
                </label>
                <select
                  id="cred-skill-cat"
                  value={skillCategory}
                  onChange={(e) => setSkillCategory(e.target.value as SkillCategory)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white"
                >
                  {SKILL_CATEGORIES.map((c) => (
                    <option key={c.value} value={c.value}>
                      {c.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="cred-skill-prof" className="block text-xs font-medium text-slate-700 mb-1">
                  Proficiency
                </label>
                <select
                  id="cred-skill-prof"
                  value={skillProficiency}
                  onChange={(e) => setSkillProficiency(e.target.value as SkillProficiency)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white"
                >
                  {SKILL_PROFICIENCIES.map((p) => (
                    <option key={p.value} value={p.value}>
                      {p.label}
                    </option>
                  ))}
                </select>
              </div>
              <div className="flex flex-col sm:flex-row sm:items-end gap-3">
                <div className="flex-1">
                  <label htmlFor="cred-skill-issuer" className="block text-xs font-medium text-slate-700 mb-1">
                    Issuing Body (Optional)
                  </label>
                  <input
                    id="cred-skill-issuer"
                    type="text"
                    value={issuingBody}
                    onChange={(e) => setIssuingBody(e.target.value)}
                    placeholder="Issuing Body (Optional)"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
                  />
                </div>
                <button
                  type="submit"
                  disabled={saving}
                  className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-sm font-medium text-white bg-emerald-700 hover:bg-emerald-800 rounded-md whitespace-nowrap cursor-pointer"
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
              description="Add technical, software, professional, language proficiencies, or certifications to enable accurate job compatibility matching."
            />
          ) : (
            <SectionCard title="Recorded Skills, Languages & Credentials">
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 text-xs text-slate-500">
                      <th className="py-2.5 pr-4 font-medium">Skill / Certificate</th>
                      <th className="py-2.5 pr-4 font-medium">Category</th>
                      <th className="py-2.5 pr-4 font-medium">Proficiency</th>
                      <th className="py-2.5 pr-4 font-medium">Issuing Body</th>
                      <th className="py-2.5 font-medium text-right">Action</th>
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
                        <td className="py-3 pr-4 text-slate-600">
                          {s.issuingBody || 'Self-reported'}
                        </td>
                        <td className="py-3 text-right">
                          <button
                            type="button"
                            onClick={() => void handleDeleteSkill(s.id)}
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
            </SectionCard>
          )}
        </div>
      )}

      {activeTab === 'cv' && (
        <div
          id="cred-panel-cv"
          role="tabpanel"
          aria-labelledby="cred-tab-cv"
          className="space-y-6"
        >
          <SectionCard
            title="Register CV Metadata (No Cloud Storage Required)"
            subtitle="Stores structured CV metadata and text summary in /cv_documents without binary file uploads."
          >
            <form onSubmit={(e) => void handleAddCvMetadata(e)} className="space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="cred-cv-name" className="block text-xs font-medium text-slate-700 mb-1">
                    CV Document Title
                  </label>
                  <input
                    id="cred-cv-name"
                    type="text"
                    required
                    value={cvFileName}
                    onChange={(e) => setCvFileName(e.target.value)}
                    placeholder="Document Title (e.g. hospitality_cv_2026.pdf)"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
                  />
                </div>
                <div>
                  <label htmlFor="cred-cv-mime" className="block text-xs font-medium text-slate-700 mb-1">
                    Document Format
                  </label>
                  <select
                    id="cred-cv-mime"
                    value={cvMimeType}
                    onChange={(e) =>
                      setCvMimeType(
                        e.target.value as
                          | 'application/pdf'
                          | 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
                      )
                    }
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white"
                  >
                    <option value="application/pdf">PDF Document (.pdf)</option>
                    <option value="application/vnd.openxmlformats-officedocument.wordprocessingml.document">
                      Word Document (.docx)
                    </option>
                  </select>
                </div>
              </div>
              <div>
                <label htmlFor="cred-cv-excerpt" className="block text-xs font-medium text-slate-700 mb-1">
                  Optional CV Text Summary Excerpt
                </label>
                <textarea
                  id="cred-cv-excerpt"
                  rows={3}
                  value={cvExcerpt}
                  onChange={(e) => setCvExcerpt(e.target.value)}
                  placeholder="Optional plain-text CV summary excerpt (strictly no passport numbers or bank info)"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
                />
              </div>
              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={saving}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-white bg-emerald-700 hover:bg-emerald-800 rounded-md whitespace-nowrap cursor-pointer"
                >
                  <Plus className="w-4 h-4" aria-hidden="true" />
                  <span>Save CV Metadata</span>
                </button>
              </div>
            </form>
          </SectionCard>

          {cvDocuments.length === 0 ? (
            <EmptyStatePanel
              icon={FileUp}
              title="No CV Metadata Records Saved"
              description="Register your CV metadata above to track tailored versions without requiring Cloud Storage or paid Firebase billing."
            />
          ) : (
            <SectionCard title="Registered CV Metadata">
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 text-xs text-slate-500">
                      <th className="py-2.5 pr-4 font-medium">Document Name</th>
                      <th className="py-2.5 pr-4 font-medium">Format</th>
                      <th className="py-2.5 pr-4 font-medium">Source</th>
                      <th className="py-2.5 font-medium text-right">Recorded</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {cvDocuments.map((docItem) => (
                      <tr key={docItem.id} className="hover:bg-slate-50">
                        <td className="py-3 pr-4 font-medium text-slate-900">{docItem.fileName}</td>
                        <td className="py-3 pr-4 font-mono text-xs text-slate-600">
                          {docItem.mimeType}
                        </td>
                        <td className="py-3 pr-4 text-slate-600">{docItem.sourceType}</td>
                        <td className="py-3 text-right text-xs text-slate-500 tabular-nums">
                          {new Date(docItem.createdAt).toLocaleDateString()}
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

      {activeTab === 'privacy' && (
        <div
          id="cred-panel-privacy"
          role="tabpanel"
          aria-labelledby="cred-tab-privacy"
          className="space-y-6"
        >
          {privacySuccess && (
            <div
              role="status"
              aria-live="polite"
              className="bg-emerald-50 border border-emerald-200 rounded-md p-3.5 text-sm text-emerald-900"
            >
              {privacySuccess}
            </div>
          )}

          <SectionCard
            title="AI Processing Consent Control"
            subtitle="Manage explicit consent for server-side Gemini CV analysis, job discovery, and document tailoring."
          >
            <div className="space-y-4">
              <div
                className={`border rounded-md p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 ${
                  profile.aiProcessingConsent
                    ? 'border-emerald-200 bg-emerald-50/60'
                    : 'border-amber-200 bg-amber-50/70'
                }`}
              >
                <div className="flex items-start gap-3">
                  {profile.aiProcessingConsent ? (
                    <ShieldCheck className="w-5 h-5 text-emerald-700 shrink-0 mt-0.5" aria-hidden="true" />
                  ) : (
                    <ShieldAlert className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" aria-hidden="true" />
                  )}
                  <div className="text-xs space-y-1">
                    <div className="text-sm font-semibold text-slate-900">
                      {profile.aiProcessingConsent
                        ? 'AI Processing Consent Active'
                        : 'AI Processing Consent Withdrawn'}
                    </div>
                    <p className="text-slate-600 leading-relaxed">
                      {profile.aiProcessingConsent
                        ? `Granted on ${new Date(profile.aiConsentAcceptedAt).toLocaleDateString()}. Withdrawing consent immediately stops AI CV parsing, career matching/tailoring, and discovery API requests on the server.`
                        : `Withdrawn${profile.aiConsentRevokedAt ? ` on ${new Date(profile.aiConsentRevokedAt).toLocaleDateString()}` : ''}. Your existing credentials remain preserved for inspection or deletion, while all AI intelligence routes reject requests until re-enabled.`}
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  disabled={saving}
                  onClick={async () => {
                    setFormError(null);
                    setPrivacySuccess(null);
                    setSaving(true);
                    try {
                      const nextConsent = !profile.aiProcessingConsent;
                      await updateAiProcessingConsent(user.uid, nextConsent);
                      await refreshWorkspaceData('credentials');
                      setPrivacySuccess(
                        nextConsent
                          ? 'Explicit AI processing consent re-enabled.'
                          : 'AI processing consent withdrawn. Server-side AI calls are now blocked.'
                      );
                    } catch (error) {
                      setFormError(
                        error instanceof Error ? error.message : 'Unable to update consent setting.'
                      );
                    } finally {
                      setSaving(false);
                    }
                  }}
                  className={`px-4 py-2 text-xs font-medium rounded-md whitespace-nowrap cursor-pointer disabled:opacity-60 ${
                    profile.aiProcessingConsent
                      ? 'text-amber-900 bg-white border border-amber-300 hover:bg-amber-100'
                      : 'text-white bg-emerald-700 hover:bg-emerald-800'
                  }`}
                >
                  {profile.aiProcessingConsent
                    ? 'Withdraw AI Consent'
                    : 'Re-Enable AI Processing Consent'}
                </button>
              </div>
            </div>
          </SectionCard>

          <SectionCard
            title="Data Minimization & Retention Policy"
            subtitle="What JOBBRIDGE AI stores, what is strictly excluded, and how long records are retained."
          >
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs text-slate-700">
              <div className="border border-slate-200 rounded-md p-3.5 bg-slate-50/70 space-y-1">
                <div className="font-semibold text-slate-900">Zero Binary & Secret Storage</div>
                <p>
                  Uploaded PDF/DOCX CV files are processed in memory and discarded immediately without
                  saving temp files or Cloud Storage URLs. Passport numbers, government IDs, and portal
                  passwords are never stored.
                </p>
              </div>
              <div className="border border-slate-200 rounded-md p-3.5 bg-slate-50/70 space-y-1">
                <div className="font-semibold text-slate-900">Applicant-Controlled Retention</div>
                <p>
                  Your profile, education, experience, skills, matches, CV metadata, and application
                  records remain under your private UID until you edit or erase them.
                </p>
              </div>
              <div className="border border-slate-200 rounded-md p-3.5 bg-slate-50/70 space-y-1">
                <div className="font-semibold text-slate-900">Immutable Compliance Audit</div>
                <p>
                  Approval timestamps, consent changes, and anonymized erasure confirmations are logged
                  without passwords or binary CV files to preserve integrity and accountability.
                </p>
              </div>
            </div>
          </SectionCard>

          <SectionCard
            title="Self-Service Data Erasure"
            subtitle="Permanently delete your applicant profile, education, experience, skills, CV metadata, matches, and application history."
          >
            {!confirmDeleteOpen ? (
              <div className="flex flex-wrap items-center justify-between gap-4 text-xs text-slate-700">
                <p className="max-w-2xl leading-relaxed">
                  You can exercise full data erasure at any time. This permanently deletes all
                  applicant-owned Firestore records for your UID and signs you out.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setConfirmDeleteOpen(true);
                    setDeleteConfirmPhrase('');
                    setFormError(null);
                  }}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-red-700 bg-white border border-red-300 hover:bg-red-50 rounded-md whitespace-nowrap cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                  Delete All My Applicant Data
                </button>
              </div>
            ) : (
              <div className="border border-red-200 bg-red-50/70 rounded-md p-4 space-y-3 text-xs text-red-950">
                <div className="font-semibold text-sm">Confirm Permanent Data Erasure</div>
                <p>
                  Type <strong>DELETE MY DATA</strong> below to permanently delete your profile,
                  education, experience, skills, CV metadata, job matches, and application records.
                </p>
                <div className="flex flex-wrap items-center gap-3">
                  <input
                    type="text"
                    aria-label="Type DELETE MY DATA to confirm erasure"
                    value={deleteConfirmPhrase}
                    onChange={(e) => setDeleteConfirmPhrase(e.target.value)}
                    placeholder="DELETE MY DATA"
                    className="px-3 py-2 text-xs border border-red-300 rounded-md bg-white text-slate-900 min-w-[220px]"
                  />
                  <button
                    type="button"
                    disabled={saving || deleteConfirmPhrase.trim() !== 'DELETE MY DATA'}
                    onClick={async () => {
                      setFormError(null);
                      setSaving(true);
                      try {
                        await deleteAllMyApplicantData(user.uid);
                        await signOutUser();
                      } catch (error) {
                        setFormError(
                          error instanceof Error
                            ? error.message
                            : 'Unable to delete applicant data.'
                        );
                        setSaving(false);
                      }
                    }}
                    className="px-4 py-2 text-xs font-medium text-white bg-red-700 hover:bg-red-800 disabled:bg-slate-300 disabled:cursor-not-allowed rounded-md cursor-pointer"
                  >
                    {saving ? 'Deleting Records...' : 'Permanently Delete Everything & Sign Out'}
                  </button>
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => {
                      setConfirmDeleteOpen(false);
                      setDeleteConfirmPhrase('');
                    }}
                    className="px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-md cursor-pointer"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            )}
          </SectionCard>
        </div>
      )}
    </div>
  );
}
