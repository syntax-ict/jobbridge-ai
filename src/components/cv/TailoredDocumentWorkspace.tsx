import { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Download,
  ExternalLink,
  FileCheck2,
  FileSpreadsheet,
  FileText,
  HelpCircle,
  Loader2,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { EDUCATION_CATEGORIES } from '../../shared/constants.ts';
import type {
  ApplicantProfile,
  CvDocumentRecord,
  EducationRecord,
  ExperienceRecord,
  JobMatchRecord,
  NavModuleId,
  SkillCredential,
  TailoredApplicationPackage,
  TailoredCoverLetter,
  TailoredCvDocument,
  VerifiedJob,
} from '../../shared/types.ts';
import type { TailoredCvGenerateRequestInput } from '../../shared/schemas.ts';
import {
  exportTailoredDocumentOnServer,
  generateTailoredApplicationPackageOnServer,
} from '../../services/apiClient.ts';
import { saveApprovedTailoredApplication } from '../../services/applicantService.ts';
import { SectionCard } from '../common/StatePanels.tsx';

interface TailoredDocumentWorkspaceProps {
  uid: string;
  profile: ApplicantProfile;
  educations: EducationRecord[];
  experiences: ExperienceRecord[];
  skills: SkillCredential[];
  cvDocuments: CvDocumentRecord[];
  latestExtractedCvExcerpt?: string;
  jobs: VerifiedJob[];
  jobMatches: JobMatchRecord[];
  onNavigate: (module: NavModuleId) => void;
  onRefreshWorkspace: () => Promise<void>;
}

type StudioTab = 'cv' | 'cover_letter' | 'ats_gaps' | 'answers';
type ExportScope = 'cv' | 'cover_letter' | 'combined';

function safeHttpsUrl(rawUrl: string): string | null {
  try {
    const parsed = new URL(rawUrl);
    return parsed.protocol === 'https:' ? parsed.toString() : null;
  } catch {
    return null;
  }
}

function eduLabel(cat: string): string {
  return EDUCATION_CATEGORIES.find((c) => c.value === cat)?.label ?? cat;
}

export function TailoredDocumentWorkspace({
  uid,
  profile,
  educations,
  experiences,
  skills,
  cvDocuments,
  latestExtractedCvExcerpt,
  jobs,
  jobMatches,
  onNavigate,
  onRefreshWorkspace,
}: TailoredDocumentWorkspaceProps) {
  const defaultCvExcerpt = useMemo(() => {
    if (latestExtractedCvExcerpt && latestExtractedCvExcerpt.trim().length > 0) {
      return latestExtractedCvExcerpt;
    }
    const uploaded = cvDocuments.find(
      (d) => d.sourceType === 'uploaded_metadata' && d.extractedTextExcerpt
    );
    return uploaded?.extractedTextExcerpt ?? '';
  }, [latestExtractedCvExcerpt, cvDocuments]);

  const defaultJobId = useMemo(
    () => (jobs.find((j) => j.verificationStatus === 'verified') ?? jobs[0])?.id ?? '',
    [jobs]
  );
  const [selectedJobId, setSelectedJobId] = useState<string>(defaultJobId);
  const [originalCvText, setOriginalCvText] = useState<string>(defaultCvExcerpt);
  const [extraRequirementsInput, setExtraRequirementsInput] = useState('');
  const [customQuestionsInput, setCustomQuestionsInput] = useState('');

  useEffect(() => {
    if ((!selectedJobId || !jobs.some((j) => j.id === selectedJobId)) && defaultJobId) {
      setSelectedJobId(defaultJobId);
    }
  }, [jobs, selectedJobId, defaultJobId]);

  useEffect(() => {
    if (!originalCvText && defaultCvExcerpt) {
      setOriginalCvText(defaultCvExcerpt);
    }
  }, [defaultCvExcerpt, originalCvText]);

  const [generating, setGenerating] = useState(false);
  const [exportingFormat, setExportingFormat] = useState<'docx' | 'pdf' | null>(null);
  const [approving, setApproving] = useState(false);

  const [pkg, setPkg] = useState<TailoredApplicationPackage | null>(null);
  const [editedCv, setEditedCv] = useState<TailoredCvDocument | null>(null);
  const [editedLetter, setEditedLetter] = useState<TailoredCoverLetter | null>(null);
  const [editedAnswers, setEditedAnswers] = useState<
    TailoredApplicationPackage['applicationAnswers']
  >([]);

  const [activeTab, setActiveTab] = useState<StudioTab>('cv');
  const [exportScope, setExportScope] = useState<ExportScope>('combined');
  const [applicantApproved, setApplicantApproved] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const selectedJob = useMemo(
    () => jobs.find((j) => j.id === selectedJobId) ?? jobs[0] ?? null,
    [jobs, selectedJobId]
  );
  const isSelectedJobVerified = selectedJob?.verificationStatus === 'verified';

  const handleGenerate = async () => {
    setErrorMsg(null);
    setStatusMsg(null);

    if (!selectedJob) {
      setErrorMsg('Please select a verified Dubai vacancy first.');
      return;
    }
    if (selectedJob.verificationStatus !== 'verified') {
      setErrorMsg(
        'Only verified Dubai vacancies can be used to generate tailored CVs and cover letters. Please select a verified vacancy or complete verification first.'
      );
      return;
    }
    if (!profile.aiProcessingConsent) {
      setErrorMsg('Explicit AI processing consent is required before tailoring documents.');
      return;
    }

    setGenerating(true);
    setApplicantApproved(false);

    try {
      const payload: TailoredCvGenerateRequestInput = {
        applicantProfile: {
          uid,
          fullName: profile.fullName,
          displayName: profile.displayName || profile.fullName,
          email: profile.email,
          phoneNumber: profile.phoneNumber,
          nationality: profile.nationality,
          currentCountry: profile.currentCountry,
          currentCity: profile.currentCity,
          targetDubaiSector: profile.targetDubaiSector,
          desiredJobCategories:
            profile.desiredJobCategories.length > 0
              ? profile.desiredJobCategories.slice(0, 8)
              : ['General Dubai Employment'],
          salaryExpectationAed: profile.salaryExpectationAed,
          preferredLocation: profile.preferredLocation,
          relocationReadiness: profile.relocationReadiness,
          availability: profile.availability,
          workAuthorizationStatus: profile.workAuthorizationStatus,
          experienceLevel: profile.experienceLevel,
          passportStatus: profile.passportStatus,
          portfolioUrl: profile.portfolioUrl || '',
          isAdultConfirmed: Boolean(profile.isAdultConfirmed),
          aiProcessingConsent: Boolean(profile.aiProcessingConsent),
          educations: educations.slice(0, 25).map((e) => ({
            educationCategory: e.educationCategory,
            institution: e.institution,
            qualification: e.qualification,
            fieldOfStudy: e.fieldOfStudy,
            startDate: e.startDate,
            ...(e.graduationDate ? { graduationDate: e.graduationDate } : {}),
            completionStatus: e.completionStatus,
          })),
          experiences: experiences.slice(0, 25).map((ex) => ({
            employer: ex.employer,
            jobTitle: ex.jobTitle,
            industry: ex.industry,
            location: ex.location,
            startDate: ex.startDate,
            ...(ex.endDate ? { endDate: ex.endDate } : {}),
            isCurrent: ex.isCurrent,
            responsibilitiesSummary: ex.responsibilitiesSummary,
            ...(ex.achievements ? { achievements: ex.achievements } : {}),
            ...(ex.toolsAndSystems ? { toolsAndSystems: ex.toolsAndSystems } : {}),
          })),
          skills: skills.slice(0, 50).map((sk) => ({
            name: sk.name,
            category: sk.category,
            proficiency: sk.proficiency,
            ...(sk.issuingBody ? { issuingBody: sk.issuingBody } : {}),
          })),
          projects: [],
        },
        originalCvExcerpt: originalCvText.slice(0, 15000),
        selectedJob: {
          id: selectedJob.id,
          title: selectedJob.title,
          employerName: selectedJob.employerName,
          location: selectedJob.location,
          sector: selectedJob.sector,
          sourceName: selectedJob.sourceName,
          verificationStatus: selectedJob.verificationStatus,
          sourceUrl: selectedJob.sourceUrl,
          officialApplicationUrl: selectedJob.officialApplicationUrl,
          description: selectedJob.description,
          mandatoryRequirements: selectedJob.mandatoryRequirements.slice(0, 20),
          preferredQualifications: selectedJob.preferredQualifications.slice(0, 20),
          experienceRequirements: selectedJob.experienceRequirements,
          ...(selectedJob.salaryAedRange ? { salaryAedRange: selectedJob.salaryAedRange } : {}),
          ...(selectedJob.postingDate ? { postingDate: selectedJob.postingDate } : {}),
          ...(selectedJob.closingDate ? { closingDate: selectedJob.closingDate } : {}),
          ...(selectedJob.requiredSkills && selectedJob.requiredSkills.length > 0
            ? { requiredSkills: selectedJob.requiredSkills.slice(0, 20) }
            : {}),
          sourceEvidence:
            selectedJob.sourceEvidence.length >= 10
              ? selectedJob.sourceEvidence.slice(0, 600)
              : selectedJob.description.slice(0, 200),
          ...(selectedJob.healthcareLicensingCheck
            ? { healthcareLicensingCheck: selectedJob.healthcareLicensingCheck }
            : {}),
          lastCheckedAt: selectedJob.lastCheckedAt,
        },
        extraEmployerRequirements: extraRequirementsInput
          .split(/\n|;/)
          .map((s) => s.trim())
          .filter((s) => s.length >= 2)
          .slice(0, 10),
        customScreeningQuestions: customQuestionsInput
          .split('\n')
          .map((s) => s.trim())
          .filter((s) => s.length >= 4)
          .slice(0, 6),
      };

      const generated = await generateTailoredApplicationPackageOnServer(payload);
      setPkg(generated);
      setEditedCv(generated.cv);
      setEditedLetter(generated.coverLetter);
      setEditedAnswers(generated.applicationAnswers);
      setActiveTab('cv');
      setStatusMsg(
        `Tailored CV, cover letter, ATS alignment report (${generated.atsReport.atsMatchRatePercent}%), and application answers generated. Review and edit freely before export or approval.`
      );
    } catch (error) {
      setErrorMsg(
        error instanceof Error ? error.message : 'Unable to generate tailored CV and cover letter.'
      );
    } finally {
      setGenerating(false);
    }
  };

  const handleExport = async (format: 'docx' | 'pdf') => {
    if (!pkg || !editedCv || !editedLetter) return;
    setErrorMsg(null);
    setStatusMsg(null);
    setExportingFormat(format);
    try {
      const result = await exportTailoredDocumentOnServer({
        format,
        documentKind: exportScope,
        applicantApproved,
        employerName: pkg.employerName,
        jobTitle: pkg.jobTitle,
        cv: editedCv,
        coverLetter: editedLetter,
      });
      setStatusMsg(
        `Exported ATS-friendly ${format.toUpperCase()} (${result.fileName}, ${(result.sizeBytes / 1024).toFixed(1)} KB).`
      );
    } catch (error) {
      setErrorMsg(error instanceof Error ? error.message : 'Document export failed.');
    } finally {
      setExportingFormat(null);
    }
  };

  const handleApprovePackage = async () => {
    if (!pkg || !editedCv || !editedLetter) return;
    if (!applicantApproved) {
      setErrorMsg(
        'Please confirm the review checkbox attesting that your edited CV and cover letter are truthful before approving.'
      );
      return;
    }

    setErrorMsg(null);
    setStatusMsg(null);
    setApproving(true);

    try {
      const matchedRecord = jobMatches.find((m) => m.jobId === pkg.jobId);
      const compatibilityScore = matchedRecord?.totalScore ?? pkg.atsReport.atsMatchRatePercent;
      const fullCoverLetterText = [
        editedLetter.subjectLine,
        editedLetter.salutation,
        editedLetter.openingParagraph,
        ...editedLetter.bodyParagraphs,
        editedLetter.closingParagraph,
        `${editedLetter.signOff} ${editedLetter.signatureName}`,
      ].join('\n\n');

      const sharedAnswersText = editedAnswers
        .map((item, idx) => `${idx + 1}. Q: ${item.question}\nA: ${item.suggestedAnswer}`)
        .join('\n\n');
      const sharedApplicantSummary = [
        `Full Name: ${profile.fullName}`,
        `Email: ${profile.email}`,
        `Phone: ${profile.phoneNumber}`,
        `Location: ${profile.currentCity}, ${profile.currentCountry}`,
        `Nationality: ${profile.nationality}`,
        `Work Authorization: ${profile.workAuthorizationStatus}`,
      ].join('\n');

      const saved = await saveApprovedTailoredApplication({
        uid,
        jobId: pkg.jobId,
        jobTitle: pkg.jobTitle,
        employerName: pkg.employerName,
        jobSector: selectedJob?.sector,
        compatibilityScore,
        tailoredCvTitle: `${editedCv.header.fullName} — ${editedCv.header.targetTitle}`,
        summaryExcerpt: editedCv.professionalSummary,
        coverLetterText: fullCoverLetterText,
        officialApplicationUrl: pkg.officialApplicationUrl,
        sharedAnswersText,
        sharedApplicantSummary,
      });

      await onRefreshWorkspace();
      setStatusMsg(
        `Approved and recorded in /cv_documents (${saved.cvDocId}) and /applications (${saved.applicationId}). Proceed to the Applications workspace when ready to dispatch or complete submission on the official portal.`
      );
    } catch (error) {
      setErrorMsg(error instanceof Error ? error.message : 'Unable to save approved package.');
    } finally {
      setApproving(false);
    }
  };

  const applyHref = pkg ? safeHttpsUrl(pkg.officialApplicationUrl) : null;

  return (
    <div className="space-y-6">
      <SectionCard
        title="Professional CV & Cover Letter Agent"
        subtitle="Tailors a humanized, ATS-aligned CV, employer-specific cover letter, keyword report, screening answers, and gap report strictly from your confirmed profile and original CV."
      >
        <div className="space-y-4">
          {jobs.length === 0 ? (
            <div className="border border-amber-200 bg-amber-50 rounded-md p-4 text-sm text-amber-900 flex flex-wrap items-center justify-between gap-3">
              <span>
                No verified Dubai vacancies are currently in your directory. Discover or verify a
                Dubai vacancy first to tailor your CV and cover letter for a specific employer.
              </span>
              <button
                type="button"
                onClick={() => onNavigate('discovery')}
                className="px-3 py-1.5 text-xs font-medium text-white bg-emerald-700 hover:bg-emerald-800 rounded-md cursor-pointer"
              >
                Open Job Discovery
              </button>
            </div>
          ) : (
            <>
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                <div>
                  <label
                    htmlFor="tailor-job-select"
                    className="block text-xs font-semibold uppercase tracking-wide text-slate-600 mb-1.5"
                  >
                    Target Dubai Vacancy (Verified Required)
                  </label>
                  <select
                    id="tailor-job-select"
                    value={selectedJob?.id ?? ''}
                    onChange={(e) => setSelectedJobId(e.target.value)}
                    className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-emerald-600 focus:outline-none"
                  >
                    {jobs.map((job) => (
                      <option key={job.id} value={job.id}>
                        {job.title} — {job.employerName} ({job.verificationStatus})
                      </option>
                    ))}
                  </select>
                  {selectedJob && (
                    <p className="mt-1.5 text-xs text-slate-500">
                      Location: {selectedJob.location} · Experience:{' '}
                      {selectedJob.experienceRequirements}
                    </p>
                  )}
                  {selectedJob && !isSelectedJobVerified && (
                    <div className="mt-2 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900 flex flex-wrap items-center justify-between gap-2">
                      <span>
                        Status is <strong>{selectedJob.verificationStatus.replace(/_/g, ' ')}</strong>. Tailoring unlocks once this vacancy is verified.
                      </span>
                      <button
                        type="button"
                        onClick={() => onNavigate('discovery')}
                        className="font-semibold underline hover:text-amber-950 cursor-pointer"
                      >
                        Review in Job Discovery
                      </button>
                    </div>
                  )}
                </div>

                <div>
                  <label
                    htmlFor="extra-req-input"
                    className="block text-xs font-semibold uppercase tracking-wide text-slate-600 mb-1.5"
                  >
                    Additional Employer Requirements (Optional, one per line)
                  </label>
                  <textarea
                    id="extra-req-input"
                    rows={2}
                    value={extraRequirementsInput}
                    onChange={(e) => setExtraRequirementsInput(e.target.value)}
                    placeholder="e.g. Shift flexibility; Dubai Municipality food hygiene certificate"
                    className="w-full rounded-md border border-slate-300 px-3 py-2 text-xs text-slate-900 focus:border-emerald-600 focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                <div>
                  <label
                    htmlFor="orig-cv-excerpt"
                    className="block text-xs font-semibold uppercase tracking-wide text-slate-600 mb-1.5"
                  >
                    Original CV Content Reference (Pre-loaded from uploaded CV metadata if available)
                  </label>
                  <textarea
                    id="orig-cv-excerpt"
                    rows={3}
                    value={originalCvText}
                    onChange={(e) => setOriginalCvText(e.target.value)}
                    placeholder="Optional extracted text from your uploaded CV for factual reference..."
                    className="w-full rounded-md border border-slate-300 px-3 py-2 text-xs text-slate-900 focus:border-emerald-600 focus:outline-none"
                  />
                </div>

                <div>
                  <label
                    htmlFor="custom-questions-input"
                    className="block text-xs font-semibold uppercase tracking-wide text-slate-600 mb-1.5"
                  >
                    Employer Application Questions to Draft (Optional, one per line)
                  </label>
                  <textarea
                    id="custom-questions-input"
                    rows={3}
                    value={customQuestionsInput}
                    onChange={(e) => setCustomQuestionsInput(e.target.value)}
                    placeholder="e.g. Describe a time you handled a high-volume shift in hospitality."
                    className="w-full rounded-md border border-slate-300 px-3 py-2 text-xs text-slate-900 focus:border-emerald-600 focus:outline-none"
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                <span className="inline-flex items-center gap-1.5 text-xs text-slate-600">
                  <ShieldCheck className="w-4 h-4 text-emerald-700" aria-hidden="true" />
                  Zero fabrication guardrails: employers, dates, education, certifications, and references are locked to confirmed facts.
                </span>
                <button
                  type="button"
                  disabled={generating || !selectedJob || !isSelectedJobVerified}
                  onClick={() => void handleGenerate()}
                  className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-emerald-700 hover:bg-emerald-800 disabled:bg-slate-300 disabled:cursor-not-allowed rounded-md transition-colors cursor-pointer"
                >
                  {generating ? (
                    <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                  ) : (
                    <Sparkles className="w-4 h-4" aria-hidden="true" />
                  )}
                  Generate Tailored CV &amp; Cover Letter
                </button>
              </div>
            </>
          )}

          {errorMsg && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
            >
              <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" aria-hidden="true" />
              <span>{errorMsg}</span>
            </div>
          )}

          {statusMsg && (
            <div className="flex items-start gap-2 rounded-md border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900">
              <CheckCircle2 className="w-4 h-4 mt-0.5 shrink-0" aria-hidden="true" />
              <span>{statusMsg}</span>
            </div>
          )}
        </div>
      </SectionCard>

      {pkg && editedCv && editedLetter && (
        <div className="space-y-6">
          {/* Factual Audit Summary */}
          <div className="bg-slate-50 border border-slate-200 rounded-lg p-4 flex flex-wrap items-center justify-between gap-4 text-xs">
            <div className="space-y-1">
              <div className="font-semibold text-slate-900 flex items-center gap-1.5">
                <ShieldCheck className="w-4 h-4 text-emerald-700" aria-hidden="true" />
                Factual Truthfulness Audit — {pkg.jobTitle} at {pkg.employerName}
              </div>
              <ul className="list-disc pl-5 text-slate-600 space-y-0.5">
                {pkg.factualAudit.auditNotes.map((note, idx) => (
                  <li key={idx}>{note}</li>
                ))}
              </ul>
            </div>
            <div className="text-right tabular-nums shrink-0">
              <div className="text-slate-500 uppercase font-semibold">ATS Keyword Match</div>
              <div className="text-xl font-bold text-emerald-800">
                {pkg.atsReport.atsMatchRatePercent}%
              </div>
            </div>
          </div>

          {/* Navigation Tabs */}
          <div
            role="tablist"
            aria-label="Tailored document workspace tabs"
            onKeyDown={(e) => {
              const tabs = ['cv', 'cover_letter', 'ats_gaps', 'answers'] as const;
              const idx = tabs.indexOf(activeTab);
              if (e.key === 'ArrowRight') {
                e.preventDefault();
                setActiveTab(tabs[(idx + 1) % tabs.length]);
              } else if (e.key === 'ArrowLeft') {
                e.preventDefault();
                setActiveTab(tabs[(idx - 1 + tabs.length) % tabs.length]);
              }
            }}
            className="flex flex-wrap gap-2 border-b border-slate-200 pb-2"
          >
            {(
              [
                { id: 'cv', label: '1. Editable CV & Preview', icon: FileText },
                { id: 'cover_letter', label: '2. Editable Cover Letter', icon: FileSpreadsheet },
                { id: 'ats_gaps', label: '3. ATS & Missing Requirements', icon: ShieldCheck },
                { id: 'answers', label: '4. Application Answers', icon: HelpCircle },
              ] as const
            ).map((tab) => {
              const Icon = tab.icon;
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  id={`tailored-tab-${tab.id}`}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  aria-controls={`tailored-panel-${tab.id}`}
                  onClick={() => setActiveTab(tab.id)}
                  className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-md border transition-colors cursor-pointer ${
                    active
                      ? 'bg-slate-900 text-white border-slate-900'
                      : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" aria-hidden="true" />
                  {tab.label}
                </button>
              );
            })}
          </div>

          <div
            id={`tailored-panel-${activeTab}`}
            role="tabpanel"
            aria-labelledby={`tailored-tab-${activeTab}`}
          >
          {/* TAB 1: Editable CV + Live ATS Preview */}
          {activeTab === 'cv' && (
            <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
              {/* Editor Column */}
              <SectionCard
                title="Edit Tailored CV Content"
                subtitle="Employment dates, employers, degrees, and certificates remain locked to confirmed records to prevent accidental inaccuracies."
              >
                <div className="space-y-4 text-xs">
                  <div>
                    <label
                      htmlFor="tailored-cv-target-title"
                      className="block font-semibold text-slate-700 mb-1"
                    >
                      Target Headline / Role Title
                    </label>
                    <input
                      id="tailored-cv-target-title"
                      type="text"
                      value={editedCv.header.targetTitle}
                      onChange={(e) =>
                        setEditedCv({
                          ...editedCv,
                          header: { ...editedCv.header, targetTitle: e.target.value },
                        })
                      }
                      className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-900"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="tailored-cv-summary"
                      className="block font-semibold text-slate-700 mb-1"
                    >
                      Professional Summary
                    </label>
                    <textarea
                      id="tailored-cv-summary"
                      rows={4}
                      value={editedCv.professionalSummary}
                      onChange={(e) =>
                        setEditedCv({ ...editedCv, professionalSummary: e.target.value })
                      }
                      className="w-full rounded-md border border-slate-300 px-3 py-2 text-xs text-slate-900 leading-relaxed"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="tailored-cv-competencies"
                      className="block font-semibold text-slate-700 mb-1"
                    >
                      Core Competencies (comma-separated)
                    </label>
                    <input
                      id="tailored-cv-competencies"
                      type="text"
                      value={editedCv.coreCompetencies.join(', ')}
                      onChange={(e) =>
                        setEditedCv({
                          ...editedCv,
                          coreCompetencies: e.target.value
                            .split(',')
                            .map((s) => s.trim())
                            .filter(Boolean),
                        })
                      }
                      className="w-full rounded-md border border-slate-300 px-3 py-2 text-xs text-slate-900"
                    />
                  </div>

                  <div className="space-y-3">
                    <div className="font-semibold text-slate-700">
                      Work Experience Bullets (Dates &amp; Employers Locked)
                    </div>
                    {editedCv.workExperience.length === 0 ? (
                      <p className="text-slate-500">No work history recorded in master profile.</p>
                    ) : (
                      editedCv.workExperience.map((exp, idx) => (
                        <div
                          key={`${exp.employer}-${idx}`}
                          className="border border-slate-200 rounded-md p-3 bg-slate-50 space-y-2"
                        >
                          <div className="font-semibold text-slate-900">
                            {exp.jobTitle} — {exp.employer}
                          </div>
                          <div className="text-[11px] text-slate-500">
                            {exp.location} · {exp.startDate} –{' '}
                            {exp.isCurrent ? 'Present' : exp.endDate || 'N/A'} (Locked)
                          </div>
                          <textarea
                            rows={3}
                            aria-label={`Experience bullets for ${exp.jobTitle} at ${exp.employer}`}
                            value={exp.bulletPoints.join('\n')}
                            onChange={(e) => {
                              const next = [...editedCv.workExperience];
                              next[idx] = {
                                ...exp,
                                bulletPoints: e.target.value
                                  .split('\n')
                                  .map((line) => line.trim())
                                  .filter(Boolean),
                              };
                              setEditedCv({ ...editedCv, workExperience: next });
                            }}
                            className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900"
                          />
                        </div>
                      ))
                    )}
                  </div>

                  <div>
                    <label
                      htmlFor="tailored-cv-achievements"
                      className="block font-semibold text-slate-700 mb-1"
                    >
                      Professional Achievements (one per line)
                    </label>
                    <textarea
                      id="tailored-cv-achievements"
                      rows={3}
                      value={editedCv.professionalAchievements.join('\n')}
                      onChange={(e) =>
                        setEditedCv({
                          ...editedCv,
                          professionalAchievements: e.target.value
                            .split('\n')
                            .map((s) => s.trim())
                            .filter(Boolean),
                        })
                      }
                      className="w-full rounded-md border border-slate-300 px-3 py-2 text-xs text-slate-900"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="tailored-cv-tech-skills"
                      className="block font-semibold text-slate-700 mb-1"
                    >
                      Technical Skills (comma-separated)
                    </label>
                    <input
                      id="tailored-cv-tech-skills"
                      type="text"
                      value={editedCv.technicalSkills.join(', ')}
                      onChange={(e) =>
                        setEditedCv({
                          ...editedCv,
                          technicalSkills: e.target.value
                            .split(',')
                            .map((s) => s.trim())
                            .filter(Boolean),
                        })
                      }
                      className="w-full rounded-md border border-slate-300 px-3 py-2 text-xs text-slate-900"
                    />
                  </div>
                </div>
              </SectionCard>

              {/* Live ATS Document Preview Column */}
              <SectionCard
                title="Live ATS-Friendly CV Preview"
                subtitle="Single-column, clean typographic layout matching your DOCX & PDF export."
              >
                <div className="border border-slate-200 rounded-md p-6 bg-white space-y-4 text-xs text-slate-800 leading-relaxed">
                  <div className="border-b border-slate-300 pb-3">
                    <h3 className="text-lg font-bold text-slate-900">{editedCv.header.fullName}</h3>
                    <div className="text-sm font-semibold text-emerald-800">
                      {editedCv.header.targetTitle}
                    </div>
                    <div className="mt-1 text-[11px] text-slate-600 [overflow-wrap:anywhere]">
                      {editedCv.header.location} | {editedCv.header.phoneNumber} |{' '}
                      {editedCv.header.email} | Nationality: {editedCv.header.nationality} |{' '}
                      {editedCv.header.workAuthorizationLabel}
                      {editedCv.header.portfolioUrl ? ` | ${editedCv.header.portfolioUrl}` : ''}
                    </div>
                  </div>

                  <div>
                    <h4 className="font-bold uppercase tracking-wider text-slate-900 border-b border-slate-200 pb-1 mb-1.5">
                      Professional Summary
                    </h4>
                    <p>{editedCv.professionalSummary}</p>
                  </div>

                  {editedCv.coreCompetencies.length > 0 && (
                    <div>
                      <h4 className="font-bold uppercase tracking-wider text-slate-900 border-b border-slate-200 pb-1 mb-1.5">
                        Core Competencies
                      </h4>
                      <p>{editedCv.coreCompetencies.join(' • ')}</p>
                    </div>
                  )}

                  <div>
                    <h4 className="font-bold uppercase tracking-wider text-slate-900 border-b border-slate-200 pb-1 mb-1.5">
                      Work Experience
                    </h4>
                    {editedCv.workExperience.length === 0 ? (
                      <p className="text-slate-500">No prior employment entries listed.</p>
                    ) : (
                      <div className="space-y-3">
                        {editedCv.workExperience.map((exp, idx) => (
                          <div key={`prev-exp-${idx}`}>
                            <div className="font-semibold text-slate-900">
                              {exp.jobTitle} — {exp.employer}
                            </div>
                            <div className="text-[11px] text-slate-500 italic">
                              {exp.location} | {exp.startDate} –{' '}
                              {exp.isCurrent ? 'Present' : exp.endDate || 'N/A'}
                            </div>
                            <ul className="list-disc pl-4 mt-1 space-y-0.5">
                              {exp.bulletPoints.map((b, bIdx) => (
                                <li key={bIdx}>{b}</li>
                              ))}
                            </ul>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  {editedCv.professionalAchievements.length > 0 && (
                    <div>
                      <h4 className="font-bold uppercase tracking-wider text-slate-900 border-b border-slate-200 pb-1 mb-1.5">
                        Professional Achievements
                      </h4>
                      <ul className="list-disc pl-4 space-y-0.5">
                        {editedCv.professionalAchievements.map((ach, idx) => (
                          <li key={idx}>{ach}</li>
                        ))}
                      </ul>
                    </div>
                  )}

                  <div>
                    <h4 className="font-bold uppercase tracking-wider text-slate-900 border-b border-slate-200 pb-1 mb-1.5">
                      Education
                    </h4>
                    {editedCv.education.length === 0 ? (
                      <p className="text-slate-500">
                        Practical / trade career pathway; no formal academic degrees recorded.
                      </p>
                    ) : (
                      <div className="space-y-1.5">
                        {editedCv.education.map((edu, idx) => (
                          <div key={`prev-edu-${idx}`}>
                            <span className="font-semibold text-slate-900">
                              {edu.qualification} ({eduLabel(edu.educationCategory)})
                            </span>{' '}
                            — {edu.institution}, {edu.fieldOfStudy} ({edu.startDate}
                            {edu.graduationDate ? ` – ${edu.graduationDate}` : ''},{' '}
                            {edu.completionStatus})
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  {editedCv.technicalSkills.length > 0 && (
                    <div>
                      <h4 className="font-bold uppercase tracking-wider text-slate-900 border-b border-slate-200 pb-1 mb-1.5">
                        Technical Skills
                      </h4>
                      <p>{editedCv.technicalSkills.join(', ')}</p>
                    </div>
                  )}

                  {editedCv.certifications.length > 0 && (
                    <div>
                      <h4 className="font-bold uppercase tracking-wider text-slate-900 border-b border-slate-200 pb-1 mb-1.5">
                        Certifications
                      </h4>
                      <ul className="list-disc pl-4 space-y-0.5">
                        {editedCv.certifications.map((c, idx) => (
                          <li key={idx}>
                            {c.name}
                            {c.issuingBody ? ` (${c.issuingBody})` : ''}
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {editedCv.languages.length > 0 && (
                    <div>
                      <h4 className="font-bold uppercase tracking-wider text-slate-900 border-b border-slate-200 pb-1 mb-1.5">
                        Languages
                      </h4>
                      <p>
                        {editedCv.languages
                          .map((l) => `${l.language} (${l.proficiency})`)
                          .join(' • ')}
                      </p>
                    </div>
                  )}

                  {editedCv.projects.length > 0 && (
                    <div>
                      <h4 className="font-bold uppercase tracking-wider text-slate-900 border-b border-slate-200 pb-1 mb-1.5">
                        Projects
                      </h4>
                      <div className="space-y-1.5">
                        {editedCv.projects.map((p, idx) => (
                          <div key={idx}>
                            <span className="font-semibold">{p.title}</span>
                            {p.role ? ` — ${p.role}` : ''}: {p.description}
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              </SectionCard>
            </div>
          )}

          {/* TAB 2: Editable Cover Letter */}
          {activeTab === 'cover_letter' && (
            <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
              <SectionCard
                title="Edit Employer-Specific Cover Letter"
                subtitle="Natural, humanized tone tailored to the employer without robotic clichés."
              >
                <div className="space-y-3 text-xs">
                  <div>
                    <label
                      htmlFor="tailored-letter-recipient"
                      className="block font-semibold text-slate-700 mb-1"
                    >
                      Recipient
                    </label>
                    <input
                      id="tailored-letter-recipient"
                      type="text"
                      value={editedLetter.recipientLine}
                      onChange={(e) =>
                        setEditedLetter({ ...editedLetter, recipientLine: e.target.value })
                      }
                      className="w-full rounded-md border border-slate-300 px-3 py-2 text-xs text-slate-900"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="tailored-letter-subject"
                      className="block font-semibold text-slate-700 mb-1"
                    >
                      Subject Line
                    </label>
                    <input
                      id="tailored-letter-subject"
                      type="text"
                      value={editedLetter.subjectLine}
                      onChange={(e) =>
                        setEditedLetter({ ...editedLetter, subjectLine: e.target.value })
                      }
                      className="w-full rounded-md border border-slate-300 px-3 py-2 text-xs text-slate-900"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="tailored-letter-opening"
                      className="block font-semibold text-slate-700 mb-1"
                    >
                      Opening Paragraph
                    </label>
                    <textarea
                      id="tailored-letter-opening"
                      rows={3}
                      value={editedLetter.openingParagraph}
                      onChange={(e) =>
                        setEditedLetter({ ...editedLetter, openingParagraph: e.target.value })
                      }
                      className="w-full rounded-md border border-slate-300 px-3 py-2 text-xs text-slate-900"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="tailored-letter-body"
                      className="block font-semibold text-slate-700 mb-1"
                    >
                      Body Paragraphs (separate paragraphs with a blank line)
                    </label>
                    <textarea
                      id="tailored-letter-body"
                      rows={6}
                      value={editedLetter.bodyParagraphs.join('\n\n')}
                      onChange={(e) =>
                        setEditedLetter({
                          ...editedLetter,
                          bodyParagraphs: e.target.value
                            .split(/\n\s*\n/)
                            .map((p) => p.trim())
                            .filter((p) => p.length >= 15),
                        })
                      }
                      className="w-full rounded-md border border-slate-300 px-3 py-2 text-xs text-slate-900"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="tailored-letter-closing"
                      className="block font-semibold text-slate-700 mb-1"
                    >
                      Closing Paragraph
                    </label>
                    <textarea
                      id="tailored-letter-closing"
                      rows={3}
                      value={editedLetter.closingParagraph}
                      onChange={(e) =>
                        setEditedLetter({ ...editedLetter, closingParagraph: e.target.value })
                      }
                      className="w-full rounded-md border border-slate-300 px-3 py-2 text-xs text-slate-900"
                    />
                  </div>
                </div>
              </SectionCard>

              <SectionCard
                title="Live Cover Letter Preview"
                subtitle="Exact text exported to DOCX and PDF."
              >
                <div className="border border-slate-200 rounded-md p-6 bg-white space-y-4 text-xs text-slate-800 leading-relaxed">
                  <div className="border-b border-slate-200 pb-3">
                    <div className="text-base font-bold text-slate-900">
                      {editedCv.header.fullName}
                    </div>
                    <div className="text-[11px] text-slate-600">
                      {editedCv.header.location} | {editedCv.header.phoneNumber} |{' '}
                      {editedCv.header.email}
                    </div>
                  </div>
                  <div className="font-semibold text-slate-900">{editedLetter.recipientLine}</div>
                  <div className="font-semibold text-slate-900">
                    Subject: {editedLetter.subjectLine}
                  </div>
                  <p>{editedLetter.salutation}</p>
                  <p>{editedLetter.openingParagraph}</p>
                  {editedLetter.bodyParagraphs.map((para, idx) => (
                    <p key={idx}>{para}</p>
                  ))}
                  <p>{editedLetter.closingParagraph}</p>
                  <div>
                    <div>{editedLetter.signOff}</div>
                    <div className="font-semibold text-slate-900 mt-1">
                      {editedLetter.signatureName}
                    </div>
                  </div>
                </div>
              </SectionCard>
            </div>
          )}

          {/* TAB 3: ATS Keyword Alignment & Missing Requirements Report */}
          {activeTab === 'ats_gaps' && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <SectionCard
                title={`ATS Keyword Alignment Report (${pkg.atsReport.atsMatchRatePercent}%)`}
                subtitle="Only genuinely confirmed keywords are integrated into your CV."
              >
                <div className="space-y-4 text-xs">
                  <div className="border border-emerald-200 bg-emerald-50/50 rounded-md p-3.5">
                    <div className="font-semibold text-emerald-900">
                      Confirmed &amp; Integrated Keywords (
                      {pkg.atsReport.matchedKeywordsIntegrated.length})
                    </div>
                    <p className="mt-1.5 text-emerald-800">
                      {pkg.atsReport.matchedKeywordsIntegrated.length > 0
                        ? pkg.atsReport.matchedKeywordsIntegrated.join(' · ')
                        : 'No direct keyword overlap detected yet.'}
                    </p>
                  </div>

                  <div className="border border-amber-200 bg-amber-50/60 rounded-md p-3.5">
                    <div className="font-semibold text-amber-900">
                      Unconfirmed Employer Keywords — NOT Fabricated (
                      {pkg.atsReport.missingKeywordsNotFabricated.length})
                    </div>
                    <p className="mt-1.5 text-amber-800">
                      {pkg.atsReport.missingKeywordsNotFabricated.length > 0
                        ? pkg.atsReport.missingKeywordsNotFabricated.join(' · ')
                        : 'All extracted keywords were confirmed in your profile.'}
                    </p>
                  </div>

                  <ul className="list-disc pl-4 text-slate-600 space-y-1">
                    {pkg.atsReport.naturalIntegrationNotes.map((note, idx) => (
                      <li key={idx}>{note}</li>
                    ))}
                  </ul>
                </div>
              </SectionCard>

              <SectionCard
                title="Missing Requirement Report"
                subtitle="Transparent readiness breakdown against mandatory and preferred requirements."
              >
                {pkg.missingRequirementsReport.length === 0 ? (
                  <p className="text-xs text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-md p-3.5">
                    No missing mandatory or preferred requirements detected from your confirmed profile.
                  </p>
                ) : (
                  <div className="space-y-3 text-xs">
                    {pkg.missingRequirementsReport.map((item, idx) => (
                      <div
                        key={idx}
                        className={`border rounded-md p-3.5 ${
                          item.severity === 'mandatory'
                            ? 'border-red-200 bg-red-50/50'
                            : 'border-amber-200 bg-amber-50/50'
                        }`}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-semibold text-slate-900">{item.requirement}</span>
                          <span className="uppercase text-[10px] font-bold px-2 py-0.5 rounded bg-white border border-slate-200 text-slate-700">
                            {item.severity} · {item.status.replace(/_/g, ' ')}
                          </span>
                        </div>
                        <p className="mt-1.5 text-slate-700">{item.honestGuidance}</p>
                      </div>
                    ))}
                  </div>
                )}
              </SectionCard>
            </div>
          )}

          {/* TAB 4: Application Answer Suggestions */}
          {activeTab === 'answers' && (
            <SectionCard
              title="Employer Application Answer Suggestions"
              subtitle="Grounded strictly in your confirmed profile. Edit freely before copying into the employer's official application portal."
            >
              <div className="space-y-4 text-xs">
                {editedAnswers.map((item, idx) => (
                  <div key={idx} className="border border-slate-200 rounded-md p-4 space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-semibold text-slate-900 text-sm">
                        {item.question}
                      </span>
                      {item.requiresApplicantVerification && (
                        <span className="px-2 py-0.5 rounded bg-amber-50 border border-amber-200 text-amber-800 font-medium">
                          Verify before submitting
                        </span>
                      )}
                    </div>
                    <textarea
                      rows={3}
                      aria-label={`Suggested answer for: ${item.question}`}
                      value={item.suggestedAnswer}
                      onChange={(e) => {
                        const next = [...editedAnswers];
                        next[idx] = { ...item, suggestedAnswer: e.target.value };
                        setEditedAnswers(next);
                      }}
                      className="w-full rounded-md border border-slate-300 px-3 py-2 text-xs text-slate-900"
                    />
                    {item.groundedFactsUsed.length > 0 && (
                      <div className="text-[11px] text-slate-500">
                        Grounded facts: {item.groundedFactsUsed.join(' · ')}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </SectionCard>
          )}
          </div>

          {/* Export DOCX / PDF & Explicit Human-in-the-Loop Approval Bar */}
          <SectionCard
            title="Export ATS Documents & Approve Before Application"
            subtitle="Download editable DOCX or selectable-text PDF drafts, then explicitly approve once you have verified all details."
          >
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span className="font-semibold text-slate-700">Export Scope:</span>
                  {(
                    [
                      { value: 'combined', label: 'Combined (CV + Cover Letter)' },
                      { value: 'cv', label: 'CV Only' },
                      { value: 'cover_letter', label: 'Cover Letter Only' },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => setExportScope(opt.value)}
                      className={`px-3 py-1.5 rounded-md border cursor-pointer ${
                        exportScope === opt.value
                          ? 'bg-slate-900 text-white border-slate-900'
                          : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>

                <div className="flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    disabled={exportingFormat !== null}
                    onClick={() => void handleExport('docx')}
                    className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-slate-800 bg-white border border-slate-300 hover:bg-slate-50 rounded-md cursor-pointer"
                  >
                    {exportingFormat === 'docx' ? (
                      <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                    ) : (
                      <Download className="w-4 h-4" aria-hidden="true" />
                    )}
                    Download Editable DOCX
                  </button>

                  <button
                    type="button"
                    disabled={exportingFormat !== null}
                    onClick={() => void handleExport('pdf')}
                    className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-md cursor-pointer"
                  >
                    {exportingFormat === 'pdf' ? (
                      <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                    ) : (
                      <Download className="w-4 h-4" aria-hidden="true" />
                    )}
                    Download ATS PDF
                  </button>
                </div>
              </div>

              <div className="border-t border-slate-200 pt-4 space-y-3">
                <label className="flex items-start gap-2.5 text-xs text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={applicantApproved}
                    onChange={(e) => setApplicantApproved(e.target.checked)}
                    className="mt-0.5 rounded border-slate-300 text-emerald-700 focus:ring-emerald-600"
                  />
                  <span>
                    I have reviewed this tailored CV and cover letter, corrected any wording needed,
                    and confirm that all dates, employers, qualifications, skills, and achievements
                    are accurate and ready for my application to <strong>{pkg.employerName}</strong>.
                  </span>
                </label>

                <div className="flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    disabled={approving || !applicantApproved}
                    onClick={() => void handleApprovePackage()}
                    className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-emerald-700 hover:bg-emerald-800 disabled:bg-slate-300 disabled:cursor-not-allowed rounded-md transition-colors cursor-pointer"
                  >
                    {approving ? (
                      <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                    ) : (
                      <FileCheck2 className="w-4 h-4" aria-hidden="true" />
                    )}
                    Approve &amp; Save to Application Tracker
                  </button>

                  {applyHref && (
                    <a
                      href={applyHref}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-md"
                    >
                      Open Official Employer Application URL
                      <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                    </a>
                  )}
                </div>
              </div>
            </div>
          </SectionCard>
        </div>
      )}
    </div>
  );
}
