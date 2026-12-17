import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Code2,
  ShieldCheck,
} from 'lucide-react';
import {
  COMPLETION_STATUSES,
  EDUCATION_CATEGORIES,
  SKILL_CATEGORIES,
  SKILL_PROFICIENCIES,
} from '../../shared/constants.ts';
import {
  educationInputSchema,
  experienceInputSchema,
  skillInputSchema,
} from '../../shared/schemas.ts';
import type {
  ApplicantProfile,
  CompletionStatus,
  CvIntelligenceReport,
  EducationCategory,
  SkillCategory,
  SkillProficiency,
} from '../../shared/types.ts';
import { SectionCard } from '../common/StatePanels.tsx';
import { ProvenanceBadge } from './ProvenanceBadge.tsx';

export interface ApprovedCvImportPayload {
  personalUpdates: Partial<{
    fullName: string;
    email: string;
    phoneNumber: string;
    nationality: string;
    currentCountry: string;
    currentCity: string;
    portfolioUrl: string;
  }>;
  educationsToAdd: Array<{
    educationCategory: EducationCategory;
    institution: string;
    qualification: string;
    fieldOfStudy: string;
    country: string;
    startDate: string;
    graduationDate?: string;
    completionStatus: CompletionStatus;
  }>;
  experiencesToAdd: Array<{
    employer: string;
    jobTitle: string;
    industry: string;
    location: string;
    startDate: string;
    endDate?: string;
    isCurrent: boolean;
    responsibilitiesSummary: string;
    achievements?: string;
    toolsAndSystems?: string[];
  }>;
  skillsToAdd: Array<{
    name: string;
    category: SkillCategory;
    proficiency: SkillProficiency;
    issuingBody?: string;
  }>;
  recordCvMetadata: boolean;
}

interface CvConfirmationReviewProps {
  report: CvIntelligenceReport;
  profile: ApplicantProfile;
  saving: boolean;
  onApplyToMasterProfile: (payload: ApprovedCvImportPayload) => Promise<void>;
  onDiscardReport: () => void;
}

export function CvConfirmationReview({
  report,
  profile,
  saving,
  onApplyToMasterProfile,
  onDiscardReport,
}: CvConfirmationReviewProps) {
  const std = report.standardizedApplicantProfile;

  // Personal field choices (apply CV value? Default: true ONLY if cv_extracted; false if conflicting/confirmed)
  const [personalApplyMap, setPersonalApplyMap] = useState<Record<string, boolean>>(() => {
    const init: Record<string, boolean> = {};
    for (const [key, field] of Object.entries(std.personalDetails)) {
      init[key] = field.status === 'cv_extracted' && Boolean(field.value);
    }
    return init;
  });

  // Editable drafts for Education items (so applicant can fill any missing dates/country before approval)
  const [eduDrafts, setEduDrafts] = useState(() =>
    std.education.map((e) => ({
      ...e,
      selected: e.status === 'cv_extracted',
      editCategory: (e.educationCategory ?? 'certificate') as EducationCategory,
      editInstitution: e.institution ?? '',
      editQualification: e.qualification ?? '',
      editField: e.fieldOfStudy ?? '',
      editCountry: e.country ?? '',
      editStartDate: e.startDate ?? '',
      editGraduationDate: e.graduationDate ?? '',
      editStatus: (e.completionStatus ?? 'completed') as CompletionStatus,
    }))
  );

  // Editable drafts for Experience items
  const [expDrafts, setExpDrafts] = useState(() =>
    std.employmentHistory.map((ex) => ({
      ...ex,
      selected: ex.status === 'cv_extracted',
      editEmployer: ex.employer ?? '',
      editJobTitle: ex.jobTitle ?? '',
      editIndustry: ex.industry ?? '',
      editLocation: ex.location ?? '',
      editStartDate: ex.startDate ?? '',
      editEndDate: ex.endDate ?? '',
      editIsCurrent: Boolean(ex.isCurrent),
      editSummary:
        ex.responsibilitiesSummary ??
        (ex.responsibilities.length > 0 ? ex.responsibilities.join('; ') : ''),
      editAchievements: ex.achievements ?? '',
    }))
  );

  // Editable drafts for Skills, Certificates, Languages
  const [skillDrafts, setSkillDrafts] = useState(() =>
    std.technicalAndProfessionalSkills.map((s) => ({
      ...s,
      selected: s.status === 'cv_extracted',
      editProficiency: (s.proficiency ?? 'intermediate') as SkillProficiency,
    }))
  );

  const [certDrafts, setCertDrafts] = useState(() =>
    std.professionalCertificates.map((c) => ({
      ...c,
      selected: c.status === 'cv_extracted',
      editIssuingBody: c.issuingBody ?? '',
    }))
  );

  const [langDrafts, setLangDrafts] = useState(() =>
    std.languageProficiencies.map((l) => ({
      ...l,
      selected: l.status === 'cv_extracted',
      editProficiency: (l.proficiency ?? 'conversational') as SkillProficiency,
    }))
  );

  const [recordCvMetadata, setRecordCvMetadata] = useState(true);
  const [applicantConfirmedTruthful, setApplicantConfirmedTruthful] = useState(false);
  const [showJsonSchema, setShowJsonSchema] = useState(false);
  const [validationError, setValidationError] = useState<string | null>(null);

  const personalEntries = useMemo(
    () => Object.entries(std.personalDetails),
    [std.personalDetails]
  );

  const handleConfirmAndSave = async () => {
    setValidationError(null);
    if (!applicantConfirmedTruthful) {
      setValidationError(
        'Please check the confirmation box affirming that all approved items are truthful before updating your master profile.'
      );
      return;
    }

    const personalUpdates: ApprovedCvImportPayload['personalUpdates'] = {};
    for (const [key, field] of personalEntries) {
      if (personalApplyMap[key] && field.value) {
        (personalUpdates as Record<string, string>)[key] = field.value;
      }
    }

    const educationsToAdd: ApprovedCvImportPayload['educationsToAdd'] = [];
    for (const edu of eduDrafts) {
      if (!edu.selected) continue;
      const parsed = educationInputSchema.safeParse({
        educationCategory: edu.editCategory,
        institution: edu.editInstitution,
        qualification: edu.editQualification,
        fieldOfStudy: edu.editField,
        country: edu.editCountry,
        startDate: edu.editStartDate,
        graduationDate: edu.editGraduationDate.trim() || undefined,
        completionStatus: edu.editStatus,
      });
      if (!parsed.success) {
        setValidationError(
          `Selected education "${edu.editQualification || edu.editInstitution}" is incomplete: ${parsed.error.issues[0]?.message}`
        );
        return;
      }
      educationsToAdd.push(parsed.data);
    }

    const experiencesToAdd: ApprovedCvImportPayload['experiencesToAdd'] = [];
    for (const exp of expDrafts) {
      if (!exp.selected) continue;
      const parsed = experienceInputSchema.safeParse({
        employer: exp.editEmployer,
        jobTitle: exp.editJobTitle,
        industry: exp.editIndustry,
        location: exp.editLocation,
        startDate: exp.editStartDate,
        endDate: exp.editIsCurrent || !exp.editEndDate.trim() ? undefined : exp.editEndDate.trim(),
        isCurrent: exp.editIsCurrent,
        responsibilitiesSummary: exp.editSummary,
        achievements: exp.editAchievements.trim() || undefined,
        toolsAndSystems: exp.toolsAndSystems.length > 0 ? exp.toolsAndSystems : undefined,
      });
      if (!parsed.success) {
        setValidationError(
          `Selected role "${exp.editJobTitle || exp.editEmployer}" needs review: ${parsed.error.issues[0]?.message}`
        );
        return;
      }
      experiencesToAdd.push(parsed.data);
    }

    const skillsToAdd: ApprovedCvImportPayload['skillsToAdd'] = [];
    for (const sk of skillDrafts) {
      if (!sk.selected) continue;
      const parsed = skillInputSchema.safeParse({
        name: sk.name,
        category: sk.category,
        proficiency: sk.editProficiency,
      });
      if (parsed.success) skillsToAdd.push(parsed.data);
    }
    for (const cert of certDrafts) {
      if (!cert.selected) continue;
      const parsed = skillInputSchema.safeParse({
        name: cert.name,
        category: 'certification',
        proficiency: 'certified',
        issuingBody: cert.editIssuingBody.trim() || undefined,
      });
      if (parsed.success) skillsToAdd.push(parsed.data);
    }
    for (const lang of langDrafts) {
      if (!lang.selected) continue;
      const parsed = skillInputSchema.safeParse({
        name: lang.language,
        category: 'language',
        proficiency: lang.editProficiency,
      });
      if (parsed.success) skillsToAdd.push(parsed.data);
    }

    await onApplyToMasterProfile({
      personalUpdates,
      educationsToAdd,
      experiencesToAdd,
      skillsToAdd,
      recordCvMetadata,
    });
  };

  return (
    <div className="space-y-6">
      {/* Truthfulness & Provenance Summary Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
        <div className="bg-emerald-50 border border-emerald-200 rounded-lg p-3.5">
          <div className="text-[11px] font-medium text-emerald-800">Confirmed</div>
          <div className="mt-1 text-lg font-semibold text-emerald-950 tabular-nums">
            {report.truthfulnessSummary.confirmedCount}
          </div>
        </div>
        <div className="bg-sky-50 border border-sky-200 rounded-lg p-3.5">
          <div className="text-[11px] font-medium text-sky-800">CV-Extracted</div>
          <div className="mt-1 text-lg font-semibold text-sky-950 tabular-nums">
            {report.truthfulnessSummary.cvExtractedCount}
          </div>
        </div>
        <div className="bg-amber-50 border border-amber-200 rounded-lg p-3.5">
          <div className="text-[11px] font-medium text-amber-900">Conflicting</div>
          <div className="mt-1 text-lg font-semibold text-amber-950 tabular-nums">
            {report.truthfulnessSummary.conflictingCount}
          </div>
        </div>
        <div className="bg-red-50 border border-red-200 rounded-lg p-3.5">
          <div className="text-[11px] font-medium text-red-800">Missing</div>
          <div className="mt-1 text-lg font-semibold text-red-950 tabular-nums">
            {report.truthfulnessSummary.missingCount}
          </div>
        </div>
        <div className="bg-slate-50 border border-slate-200 rounded-lg p-3.5">
          <div className="text-[11px] font-medium text-slate-600">Applicant-Provided</div>
          <div className="mt-1 text-lg font-semibold text-slate-900 tabular-nums">
            {report.truthfulnessSummary.applicantProvidedCount}
          </div>
        </div>
      </div>

      {/* Conflicts & Missing Notes */}
      {(report.truthfulnessSummary.conflictingInformationNotes.length > 0 ||
        report.truthfulnessSummary.missingInformationNotes.length > 0) && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {report.truthfulnessSummary.conflictingInformationNotes.length > 0 && (
            <div className="bg-amber-50 border border-amber-200 rounded-lg p-4 space-y-1.5">
              <div className="flex items-center gap-2 text-xs font-semibold text-amber-950">
                <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0" aria-hidden="true" />
                <span>Conflicting Information Detected</span>
              </div>
              <ul className="text-xs text-amber-900 space-y-1 list-disc list-inside">
                {report.truthfulnessSummary.conflictingInformationNotes.map((note, idx) => (
                  <li key={idx}>{note}</li>
                ))}
              </ul>
            </div>
          )}

          {report.truthfulnessSummary.missingInformationNotes.length > 0 && (
            <div className="bg-slate-50 border border-slate-200 rounded-lg p-4 space-y-1.5">
              <div className="text-xs font-semibold text-slate-900">
                Missing Information in CV (Never Invented)
              </div>
              <ul className="text-xs text-slate-600 space-y-1 list-disc list-inside">
                {report.truthfulnessSummary.missingInformationNotes.map((note, idx) => (
                  <li key={idx}>{note}</li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}

      {/* Personal Details Comparison */}
      <SectionCard
        title="1. Personal Details & Portfolio Provenance"
        subtitle={`Extracted from ${report.fileMeta.fileName} (${report.fileMeta.extractedCharCount.toLocaleString()} characters parsed). Choose whether to apply CV values to your master profile.`}
        action={
          <button
            type="button"
            onClick={() => setShowJsonSchema((prev) => !prev)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-md whitespace-nowrap cursor-pointer"
          >
            <Code2 className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{showJsonSchema ? 'Hide ApplicantProfile JSON' : 'Inspect ApplicantProfile JSON'}</span>
          </button>
        }
      >
        {showJsonSchema && (
          <pre className="mb-5 p-4 bg-slate-900 text-slate-100 text-xs rounded-md overflow-x-auto max-h-80">
            {JSON.stringify(std, null, 2)}
          </pre>
        )}

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="border-b border-slate-200 text-xs text-slate-500">
                <th className="py-2.5 pr-4 font-medium">Field</th>
                <th className="py-2.5 pr-4 font-medium">Applicant Profile</th>
                <th className="py-2.5 pr-4 font-medium">CV Extracted</th>
                <th className="py-2.5 pr-4 font-medium">Provenance & Confidence</th>
                <th className="py-2.5 font-medium text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {personalEntries.map(([key, field]) => (
                <tr key={key} className="align-top">
                  <td className="py-3 pr-4 font-medium text-slate-900">{field.label}</td>
                  <td className="py-3 pr-4 text-xs text-slate-700">
                    {field.applicantValue || <span className="text-slate-600">Not set</span>}
                  </td>
                  <td className="py-3 pr-4 text-xs text-slate-900">
                    <div>{field.value || <span className="text-slate-600">Not found in CV</span>}</div>
                    {field.cvEvidence && (
                      <div className="mt-1 text-[11px] text-slate-600 italic">
                        Evidence: &ldquo;{field.cvEvidence}&rdquo;
                      </div>
                    )}
                  </td>
                  <td className="py-3 pr-4">
                    <ProvenanceBadge
                      status={field.status}
                      source={field.source}
                      confidence={field.confidence}
                      confidenceScore={field.confidenceScore}
                    />
                  </td>
                  <td className="py-3 text-right">
                    {field.value && field.status !== 'confirmed' ? (
                      <label className="inline-flex items-center gap-1.5 text-xs text-slate-800 cursor-pointer whitespace-nowrap">
                        <input
                          type="checkbox"
                          checked={Boolean(personalApplyMap[key])}
                          onChange={(e) =>
                            setPersonalApplyMap((prev) => ({ ...prev, [key]: e.target.checked }))
                          }
                          className="h-3.5 w-3.5 rounded border-slate-300 text-emerald-700"
                        />
                        <span>Apply CV value</span>
                      </label>
                    ) : (
                      <span className="text-xs text-slate-600">
                        {field.status === 'confirmed' ? 'In sync' : 'Keep profile'}
                      </span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </SectionCard>

      {/* Education Extraction */}
      <SectionCard
        title={`2. Education & TVET Qualifications (${eduDrafts.length})`}
        subtitle="Missing dates or countries remain blank until you provide them—nothing is assumed or fabricated."
      >
        {eduDrafts.length === 0 ? (
          <p className="text-xs text-slate-500">No education entries detected in this CV.</p>
        ) : (
          <div className="space-y-4">
            {eduDrafts.map((edu, idx) => (
              <div key={edu.itemId} className="border border-slate-200 rounded-lg p-4 space-y-3">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <label className="flex items-start gap-2.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={edu.selected}
                      onChange={(e) =>
                        setEduDrafts((prev) =>
                          prev.map((item, i) =>
                            i === idx ? { ...item, selected: e.target.checked } : item
                          )
                        )
                      }
                      className="mt-0.5 h-4 w-4 rounded border-slate-300 text-emerald-700"
                    />
                    <div>
                      <div className="text-sm font-semibold text-slate-900">
                        {edu.editQualification || 'Qualification Missing'} ·{' '}
                        {edu.editInstitution || 'Institution Missing'}
                      </div>
                      {edu.cvEvidence && (
                        <div className="text-[11px] text-slate-500 italic mt-0.5">
                          Evidence: &ldquo;{edu.cvEvidence}&rdquo;
                        </div>
                      )}
                      {edu.conflictNote && (
                        <div className="text-xs text-amber-800 mt-1">{edu.conflictNote}</div>
                      )}
                    </div>
                  </label>

                  <ProvenanceBadge
                    status={edu.status}
                    source={edu.source}
                    confidence={edu.confidence}
                    confidenceScore={edu.confidenceScore}
                  />
                </div>

                {edu.selected && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 pt-2 border-t border-slate-100">
                    <div>
                      <label
                        htmlFor={`cv-edu-cat-${edu.itemId}`}
                        className="block text-[11px] font-medium text-slate-600 mb-1"
                      >
                        Category
                      </label>
                      <select
                        id={`cv-edu-cat-${edu.itemId}`}
                        value={edu.editCategory}
                        onChange={(e) =>
                          setEduDrafts((prev) =>
                            prev.map((item, i) =>
                              i === idx
                                ? { ...item, editCategory: e.target.value as EducationCategory }
                                : item
                            )
                          )
                        }
                        className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-md bg-white"
                      >
                        {EDUCATION_CATEGORIES.map((c) => (
                          <option key={c.value} value={c.value}>
                            {c.label}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label
                        htmlFor={`cv-edu-field-${edu.itemId}`}
                        className="block text-[11px] font-medium text-slate-600 mb-1"
                      >
                        Field of Study
                      </label>
                      <input
                        id={`cv-edu-field-${edu.itemId}`}
                        type="text"
                        value={edu.editField}
                        onChange={(e) =>
                          setEduDrafts((prev) =>
                            prev.map((item, i) =>
                              i === idx ? { ...item, editField: e.target.value } : item
                            )
                          )
                        }
                        placeholder="Field of study (required)"
                        className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-md"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor={`cv-edu-country-${edu.itemId}`}
                        className="block text-[11px] font-medium text-slate-600 mb-1"
                      >
                        Country
                      </label>
                      <input
                        id={`cv-edu-country-${edu.itemId}`}
                        type="text"
                        value={edu.editCountry}
                        onChange={(e) =>
                          setEduDrafts((prev) =>
                            prev.map((item, i) =>
                              i === idx ? { ...item, editCountry: e.target.value } : item
                            )
                          )
                        }
                        placeholder="Country (confirm if missing)"
                        className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-md"
                      />
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label
                          htmlFor={`cv-edu-start-${edu.itemId}`}
                          className="block text-[11px] font-medium text-slate-600 mb-1"
                        >
                          Start Date
                        </label>
                        <input
                          id={`cv-edu-start-${edu.itemId}`}
                          type="text"
                          value={edu.editStartDate}
                          onChange={(e) =>
                            setEduDrafts((prev) =>
                              prev.map((item, i) =>
                                i === idx ? { ...item, editStartDate: e.target.value } : item
                              )
                            )
                          }
                          placeholder="Start YYYY"
                          className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-md tabular-nums"
                        />
                      </div>
                      <div>
                        <label
                          htmlFor={`cv-edu-grad-${edu.itemId}`}
                          className="block text-[11px] font-medium text-slate-600 mb-1"
                        >
                          Graduation
                        </label>
                        <input
                          id={`cv-edu-grad-${edu.itemId}`}
                          type="text"
                          value={edu.editGraduationDate}
                          onChange={(e) =>
                            setEduDrafts((prev) =>
                              prev.map((item, i) =>
                                i === idx ? { ...item, editGraduationDate: e.target.value } : item
                              )
                            )
                          }
                          placeholder="Grad YYYY"
                          className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-md tabular-nums"
                        />
                      </div>
                    </div>
                    <div>
                      <label
                        htmlFor={`cv-edu-status-${edu.itemId}`}
                        className="block text-[11px] font-medium text-slate-600 mb-1"
                      >
                        Status
                      </label>
                      <select
                        id={`cv-edu-status-${edu.itemId}`}
                        value={edu.editStatus}
                        onChange={(e) =>
                          setEduDrafts((prev) =>
                            prev.map((item, i) =>
                              i === idx
                                ? { ...item, editStatus: e.target.value as CompletionStatus }
                                : item
                            )
                          )
                        }
                        className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-md bg-white"
                      >
                        {COMPLETION_STATUSES.map((st) => (
                          <option key={st.value} value={st.value}>
                            {st.label}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </SectionCard>

      {/* Employment, Responsibilities, Achievements, Tools */}
      <SectionCard
        title={`3. Employment History, Responsibilities & Achievements (${expDrafts.length})`}
        subtitle="Original employment dates and duties are preserved verbatim without exaggeration."
      >
        {expDrafts.length === 0 ? (
          <p className="text-xs text-slate-500">No employment roles detected in this CV.</p>
        ) : (
          <div className="space-y-4">
            {expDrafts.map((exp, idx) => (
              <div key={exp.itemId} className="border border-slate-200 rounded-lg p-4 space-y-3">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <label className="flex items-start gap-2.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={exp.selected}
                      onChange={(e) =>
                        setExpDrafts((prev) =>
                          prev.map((item, i) =>
                            i === idx ? { ...item, selected: e.target.checked } : item
                          )
                        )
                      }
                      className="mt-0.5 h-4 w-4 rounded border-slate-300 text-emerald-700"
                    />
                    <div>
                      <div className="text-sm font-semibold text-slate-900">
                        {exp.editJobTitle || 'Title Missing'} ·{' '}
                        {exp.editEmployer || 'Employer Missing'}
                      </div>
                      <div className="text-xs text-slate-500 tabular-nums">
                        {exp.editStartDate || 'Start missing'} –{' '}
                        {exp.editIsCurrent ? 'Present' : exp.editEndDate || 'End missing'}
                      </div>
                      {exp.cvEvidence && (
                        <div className="text-[11px] text-slate-500 italic mt-0.5">
                          Evidence: &ldquo;{exp.cvEvidence}&rdquo;
                        </div>
                      )}
                      {exp.conflictNote && (
                        <div className="text-xs text-amber-800 mt-1">{exp.conflictNote}</div>
                      )}
                    </div>
                  </label>

                  <ProvenanceBadge
                    status={exp.status}
                    source={exp.source}
                    confidence={exp.confidence}
                    confidenceScore={exp.confidenceScore}
                  />
                </div>

                {exp.toolsAndSystems.length > 0 && (
                  <div className="text-xs text-slate-600">
                    Tools & Systems: {exp.toolsAndSystems.join(' · ')}
                  </div>
                )}

                {exp.selected && (
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3 pt-2 border-t border-slate-100">
                    <div>
                      <label
                        htmlFor={`cv-exp-ind-${exp.itemId}`}
                        className="block text-[11px] font-medium text-slate-600 mb-1"
                      >
                        Industry
                      </label>
                      <input
                        id={`cv-exp-ind-${exp.itemId}`}
                        type="text"
                        value={exp.editIndustry}
                        onChange={(e) =>
                          setExpDrafts((prev) =>
                            prev.map((item, i) =>
                              i === idx ? { ...item, editIndustry: e.target.value } : item
                            )
                          )
                        }
                        placeholder="Industry (confirm if missing)"
                        className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-md"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor={`cv-exp-loc-${exp.itemId}`}
                        className="block text-[11px] font-medium text-slate-600 mb-1"
                      >
                        Work Location
                      </label>
                      <input
                        id={`cv-exp-loc-${exp.itemId}`}
                        type="text"
                        value={exp.editLocation}
                        onChange={(e) =>
                          setExpDrafts((prev) =>
                            prev.map((item, i) =>
                              i === idx ? { ...item, editLocation: e.target.value } : item
                            )
                          )
                        }
                        placeholder="Location (City, Country)"
                        className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-md"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor={`cv-exp-start-${exp.itemId}`}
                        className="block text-[11px] font-medium text-slate-600 mb-1"
                      >
                        Start Date
                      </label>
                      <input
                        id={`cv-exp-start-${exp.itemId}`}
                        type="text"
                        value={exp.editStartDate}
                        onChange={(e) =>
                          setExpDrafts((prev) =>
                            prev.map((item, i) =>
                              i === idx ? { ...item, editStartDate: e.target.value } : item
                            )
                          )
                        }
                        placeholder="Start (YYYY-MM)"
                        className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-md tabular-nums"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor={`cv-exp-end-${exp.itemId}`}
                        className="block text-[11px] font-medium text-slate-600 mb-1"
                      >
                        End Date
                      </label>
                      <input
                        id={`cv-exp-end-${exp.itemId}`}
                        type="text"
                        disabled={exp.editIsCurrent}
                        value={exp.editEndDate}
                        onChange={(e) =>
                          setExpDrafts((prev) =>
                            prev.map((item, i) =>
                              i === idx ? { ...item, editEndDate: e.target.value } : item
                            )
                          )
                        }
                        placeholder={exp.editIsCurrent ? 'Current role' : 'End (YYYY-MM)'}
                        className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-md tabular-nums disabled:bg-slate-100"
                      />
                    </div>
                    <div className="md:col-span-2">
                      <label
                        htmlFor={`cv-exp-summary-${exp.itemId}`}
                        className="block text-[11px] font-medium text-slate-600 mb-1"
                      >
                        Responsibilities Summary
                      </label>
                      <textarea
                        id={`cv-exp-summary-${exp.itemId}`}
                        rows={2}
                        value={exp.editSummary}
                        onChange={(e) =>
                          setExpDrafts((prev) =>
                            prev.map((item, i) =>
                              i === idx ? { ...item, editSummary: e.target.value } : item
                            )
                          )
                        }
                        placeholder="Responsibilities summary"
                        className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-md"
                      />
                    </div>
                    <div className="md:col-span-2">
                      <label
                        htmlFor={`cv-exp-ach-${exp.itemId}`}
                        className="block text-[11px] font-medium text-slate-600 mb-1"
                      >
                        Achievements (optional)
                      </label>
                      <textarea
                        id={`cv-exp-ach-${exp.itemId}`}
                        rows={2}
                        value={exp.editAchievements}
                        onChange={(e) =>
                          setExpDrafts((prev) =>
                            prev.map((item, i) =>
                              i === idx ? { ...item, editAchievements: e.target.value } : item
                            )
                          )
                        }
                        placeholder="Achievements (optional)"
                        className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-md"
                      />
                    </div>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </SectionCard>

      {/* Skills, Certificates, Languages & Projects */}
      <SectionCard
        title="4. Skills, Certificates, Languages & Projects"
        subtitle="Certificates are extracted strictly when named; unstated proficiencies require your selection before saving."
      >
        <div className="space-y-6">
          {skillDrafts.length > 0 && (
            <div className="space-y-2">
              <div className="text-xs font-semibold text-slate-900">
                Technical, Software & Professional Skills ({skillDrafts.length})
              </div>
              <div className="overflow-x-auto border border-slate-200 rounded-md">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-slate-500">
                      <th className="py-2 px-3 font-medium">Import</th>
                      <th className="py-2 px-3 font-medium">Skill</th>
                      <th className="py-2 px-3 font-medium">Category</th>
                      <th className="py-2 px-3 font-medium">Proficiency</th>
                      <th className="py-2 px-3 font-medium">Provenance</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {skillDrafts.map((sk, idx) => (
                      <tr key={sk.itemId}>
                        <td className="py-2 px-3">
                          <input
                            type="checkbox"
                            aria-label={`Import skill ${sk.name}`}
                            checked={sk.selected}
                            onChange={(e) =>
                              setSkillDrafts((prev) =>
                                prev.map((item, i) =>
                                  i === idx ? { ...item, selected: e.target.checked } : item
                                )
                              )
                            }
                            className="h-3.5 w-3.5 rounded border-slate-300 text-emerald-700"
                          />
                        </td>
                        <td className="py-2 px-3 font-medium text-slate-900">{sk.name}</td>
                        <td className="py-2 px-3 text-slate-600">
                          {SKILL_CATEGORIES.find((c) => c.value === sk.category)?.label ?? sk.category}
                        </td>
                        <td className="py-2 px-3">
                          <select
                            aria-label={`Proficiency for skill ${sk.name}`}
                            value={sk.editProficiency}
                            onChange={(e) =>
                              setSkillDrafts((prev) =>
                                prev.map((item, i) =>
                                  i === idx
                                    ? { ...item, editProficiency: e.target.value as SkillProficiency }
                                    : item
                                )
                              )
                            }
                            className="px-2 py-1 text-xs border border-slate-300 rounded bg-white"
                          >
                            {SKILL_PROFICIENCIES.map((p) => (
                              <option key={p.value} value={p.value}>
                                {p.label}
                              </option>
                            ))}
                          </select>
                          {!sk.proficiency && (
                            <span className="block text-[10px] text-amber-800 mt-0.5">
                              Proficiency not stated in CV
                            </span>
                          )}
                        </td>
                        <td className="py-2 px-3">
                          <ProvenanceBadge
                            status={sk.status}
                            source={sk.source}
                            confidence={sk.confidence}
                            confidenceScore={sk.confidenceScore}
                          />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {certDrafts.length > 0 && (
            <div className="space-y-2">
              <div className="text-xs font-semibold text-slate-900">
                Professional Certificates ({certDrafts.length})
              </div>
              <div className="overflow-x-auto border border-slate-200 rounded-md">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-slate-500">
                      <th className="py-2 px-3 font-medium">Import</th>
                      <th className="py-2 px-3 font-medium">Certificate</th>
                      <th className="py-2 px-3 font-medium">Issuing Body</th>
                      <th className="py-2 px-3 font-medium">Provenance</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {certDrafts.map((cert, idx) => (
                      <tr key={cert.itemId}>
                        <td className="py-2 px-3">
                          <input
                            type="checkbox"
                            aria-label={`Import certificate ${cert.name}`}
                            checked={cert.selected}
                            onChange={(e) =>
                              setCertDrafts((prev) =>
                                prev.map((item, i) =>
                                  i === idx ? { ...item, selected: e.target.checked } : item
                                )
                              )
                            }
                            className="h-3.5 w-3.5 rounded border-slate-300 text-emerald-700"
                          />
                        </td>
                        <td className="py-2 px-3 font-medium text-slate-900">
                          {cert.name}
                          {cert.issueDate && (
                            <span className="block text-[11px] text-slate-500 tabular-nums">
                              Issued: {cert.issueDate}
                            </span>
                          )}
                        </td>
                        <td className="py-2 px-3">
                          <input
                            type="text"
                            aria-label={`Issuing body for certificate ${cert.name}`}
                            value={cert.editIssuingBody}
                            onChange={(e) =>
                              setCertDrafts((prev) =>
                                prev.map((item, i) =>
                                  i === idx ? { ...item, editIssuingBody: e.target.value } : item
                                )
                              )
                            }
                            placeholder="Issuing body (optional)"
                            className="px-2 py-1 text-xs border border-slate-300 rounded w-full"
                          />
                        </td>
                        <td className="py-2 px-3">
                          <ProvenanceBadge
                            status={cert.status}
                            source={cert.source}
                            confidence={cert.confidence}
                            confidenceScore={cert.confidenceScore}
                          />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {langDrafts.length > 0 && (
            <div className="space-y-2">
              <div className="text-xs font-semibold text-slate-900">
                Language Proficiencies ({langDrafts.length})
              </div>
              <div className="overflow-x-auto border border-slate-200 rounded-md">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-slate-500">
                      <th className="py-2 px-3 font-medium">Import</th>
                      <th className="py-2 px-3 font-medium">Language</th>
                      <th className="py-2 px-3 font-medium">Stated in CV</th>
                      <th className="py-2 px-3 font-medium">Confirmed Proficiency</th>
                      <th className="py-2 px-3 font-medium">Provenance</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {langDrafts.map((lang, idx) => (
                      <tr key={lang.itemId}>
                        <td className="py-2 px-3">
                          <input
                            type="checkbox"
                            aria-label={`Import language ${lang.language}`}
                            checked={lang.selected}
                            onChange={(e) =>
                              setLangDrafts((prev) =>
                                prev.map((item, i) =>
                                  i === idx ? { ...item, selected: e.target.checked } : item
                                )
                              )
                            }
                            className="h-3.5 w-3.5 rounded border-slate-300 text-emerald-700"
                          />
                        </td>
                        <td className="py-2 px-3 font-medium text-slate-900">{lang.language}</td>
                        <td className="py-2 px-3 text-slate-600">
                          {lang.statedLevelText || 'Level not specified in CV'}
                        </td>
                        <td className="py-2 px-3">
                          <select
                            aria-label={`Confirmed proficiency for ${lang.language}`}
                            value={lang.editProficiency}
                            onChange={(e) =>
                              setLangDrafts((prev) =>
                                prev.map((item, i) =>
                                  i === idx
                                    ? { ...item, editProficiency: e.target.value as SkillProficiency }
                                    : item
                                )
                              )
                            }
                            className="px-2 py-1 text-xs border border-slate-300 rounded bg-white"
                          >
                            {SKILL_PROFICIENCIES.map((p) => (
                              <option key={p.value} value={p.value}>
                                {p.label}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className="py-2 px-3">
                          <ProvenanceBadge
                            status={lang.status}
                            source={lang.source}
                            confidence={lang.confidence}
                            confidenceScore={lang.confidenceScore}
                          />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {std.projectsAndPortfolios.length > 0 && (
            <div className="space-y-2">
              <div className="text-xs font-semibold text-slate-900">
                Projects & Portfolios Identified ({std.projectsAndPortfolios.length})
              </div>
              <div className="divide-y divide-slate-200 border border-slate-200 rounded-md">
                {std.projectsAndPortfolios.map((proj) => (
                  <div key={proj.itemId} className="p-3.5 flex flex-wrap items-start justify-between gap-3">
                    <div className="space-y-1">
                      <div className="text-xs font-semibold text-slate-900">
                        {proj.title}
                        {proj.role ? ` · ${proj.role}` : ''}
                      </div>
                      <p className="text-xs text-slate-600">{proj.description}</p>
                      {proj.technologies.length > 0 && (
                        <div className="text-[11px] text-slate-500">
                          Tools/Tech: {proj.technologies.join(' · ')}
                        </div>
                      )}
                      {proj.url && (
                        <a
                          href={proj.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-block text-[11px] text-emerald-800 hover:underline"
                        >
                          {proj.url}
                        </a>
                      )}
                    </div>
                    <ProvenanceBadge
                      status={proj.status}
                      source={proj.source}
                      confidence={proj.confidence}
                      confidenceScore={proj.confidenceScore}
                    />
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </SectionCard>

      {/* Final Applicant Confirmation Gate */}
      <SectionCard
        title="5. Confirm Extracted Information for Master Profile"
        subtitle={`Currently active profile: ${profile.fullName} (${profile.profileCompletionPercent}% complete). Nothing is saved until you confirm below.`}
      >
        <div className="space-y-4">
          {validationError && (
            <div
              role="alert"
              className="bg-red-50 border border-red-200 rounded-md p-3.5 text-xs text-red-900"
            >
              {validationError}
            </div>
          )}

          <label className="flex items-start gap-2.5 text-xs text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={recordCvMetadata}
              onChange={(e) => setRecordCvMetadata(e.target.checked)}
              className="mt-0.5 h-4 w-4 rounded border-slate-300 text-emerald-700"
            />
            <span>
              Save CV metadata & text excerpt to Firestore <code className="font-mono">/cv_documents</code>{' '}
              (without storing the raw PDF/DOCX file in Cloud Storage).
            </span>
          </label>

          <label className="flex items-start gap-2.5 text-sm text-slate-900 cursor-pointer">
            <input
              type="checkbox"
              checked={applicantConfirmedTruthful}
              onChange={(e) => setApplicantConfirmedTruthful(e.target.checked)}
              className="mt-1 h-4 w-4 rounded border-slate-300 text-emerald-700"
            />
            <span>
              I have reviewed the extracted CV fields, resolved any conflicts, and confirm that all
              selected details are truthful and approved to update my master profile.
            </span>
          </label>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-200">
            <button
              type="button"
              disabled={saving}
              onClick={onDiscardReport}
              className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 disabled:opacity-50 disabled:cursor-not-allowed rounded-md whitespace-nowrap cursor-pointer"
            >
              Discard Extraction
            </button>

            <button
              type="button"
              disabled={saving}
              onClick={() => void handleConfirmAndSave()}
              className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium text-white bg-emerald-700 hover:bg-emerald-800 disabled:bg-slate-300 disabled:cursor-not-allowed rounded-md whitespace-nowrap cursor-pointer"
            >
              {saving ? (
                <span>Applying Approved Updates...</span>
              ) : (
                <>
                  <ShieldCheck className="w-4 h-4" aria-hidden="true" />
                  <span>Confirm & Apply to Master Profile</span>
                </>
              )}
            </button>
          </div>
        </div>
      </SectionCard>
    </div>
  );
}
