import { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  ClipboardCopy,
  Download,
  ExternalLink,
  FileCheck2,
  Loader2,
  Send,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import {
  APPLICATION_STATUS_LABELS,
  SUBMISSION_CHANNEL_LABELS,
} from '../../shared/constants.ts';
import type {
  ApplicantProfile,
  ApplicationPreparationResult,
  ApplicationSharedAnswer,
  ApplicationSubmissionResult,
  ApplicationValidationReport,
  CvDocumentRecord,
  EducationRecord,
  ExperienceRecord,
  JobApplicationRecord,
  JobMatchRecord,
  NavModuleId,
  SkillCredential,
  TailoredCoverLetter,
  TailoredCvDocument,
  VerifiedJob,
} from '../../shared/types.ts';
import {
  exportTailoredDocumentOnServer,
  prepareApplicationOnServer,
  submitApplicationOnServer,
  validateApplicationOnServer,
} from '../../services/apiClient.ts';
import {
  authorizeIndividualApplication,
  createOrUpdatePreparedApplication,
  recordApplicationSubmissionOutcome,
  revokeApplicationAuthorization,
} from '../../services/applicantService.ts';
import { SectionCard } from '../common/StatePanels.tsx';

interface ApplicationAuthorizationWorkspaceProps {
  uid: string;
  profile: ApplicantProfile;
  educations: EducationRecord[];
  experiences: ExperienceRecord[];
  skills: SkillCredential[];
  cvDocuments: CvDocumentRecord[];
  jobs: VerifiedJob[];
  jobMatches: JobMatchRecord[];
  applications: JobApplicationRecord[];
  onNavigate: (module: NavModuleId) => void;
  onRefreshWorkspace: () => Promise<void>;
  initialJobId?: string | null;
}

function safeHttpsUrl(rawUrl: string | undefined): string | null {
  if (!rawUrl) return null;
  try {
    const parsed = new URL(rawUrl);
    return parsed.protocol === 'https:' ? parsed.toString() : null;
  } catch {
    return null;
  }
}

export function ApplicationAuthorizationWorkspace({
  uid,
  profile,
  educations,
  experiences,
  skills,
  cvDocuments,
  jobs,
  jobMatches,
  applications,
  onNavigate,
  onRefreshWorkspace,
  initialJobId,
}: ApplicationAuthorizationWorkspaceProps) {
  const candidateOptions = useMemo(() => {
    const matchByJobId = new Map<string, JobMatchRecord>();
    for (const m of jobMatches) {
      if (m.hardEligibilityStatus !== 'rejected') {
        matchByJobId.set(m.jobId, m);
      }
    }

    return [...jobs]
      .filter((job) => {
        const matched = jobMatches.find((m) => m.jobId === job.id);
        return !matched || matched.hardEligibilityStatus !== 'rejected';
      })
      .sort((a, b) => {
        const ma = matchByJobId.get(a.id)?.totalScore ?? -1;
        const mb = matchByJobId.get(b.id)?.totalScore ?? -1;
        return mb - ma;
      })
      .map((job) => ({
        job,
        match: matchByJobId.get(job.id) ?? null,
      }));
  }, [jobs, jobMatches]);

  const [selectedJobId, setSelectedJobId] = useState<string>('');
  const [customQuestionsText, setCustomQuestionsText] = useState<string>('');

  const [prepResult, setPrepResult] = useState<ApplicationPreparationResult | null>(null);
  const [editedCv, setEditedCv] = useState<TailoredCvDocument | null>(null);
  const [editedCoverLetter, setEditedCoverLetter] = useState<TailoredCoverLetter | null>(null);
  const [editedAnswers, setEditedAnswers] = useState<ApplicationSharedAnswer[]>([]);
  const [validationReport, setValidationReport] = useState<ApplicationValidationReport | null>(null);
  const [submissionResult, setSubmissionResult] = useState<ApplicationSubmissionResult | null>(null);

  const [authCheckboxChecked, setAuthCheckboxChecked] = useState(false);
  const [manualReferenceInput, setManualReferenceInput] = useState('');
  const [failureReasonInput, setFailureReasonInput] = useState('');

  const [busyAction, setBusyAction] = useState<
    | 'prepare'
    | 'validate'
    | 'authorize'
    | 'revoke'
    | 'submit'
    | 'confirm_manual'
    | 'record_failed'
    | 'export'
    | null
  >(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  useEffect(() => {
    if (initialJobId && candidateOptions.some((c) => c.job.id === initialJobId)) {
      setSelectedJobId(initialJobId);
      setPrepResult(null);
      setSubmissionResult(null);
      setAuthCheckboxChecked(false);
    } else if (!selectedJobId && candidateOptions.length > 0) {
      setSelectedJobId(candidateOptions[0].job.id);
    }
  }, [candidateOptions, initialJobId, selectedJobId]);

  const activeCandidate = useMemo(
    () => candidateOptions.find((c) => c.job.id === selectedJobId) ?? candidateOptions[0] ?? null,
    [candidateOptions, selectedJobId]
  );

  const existingAppRecord = useMemo(() => {
    if (!activeCandidate) return null;
    return applications.find((a) => a.jobId === activeCandidate.job.id) ?? null;
  }, [applications, activeCandidate]);

  const latestCvExcerpt = useMemo(() => {
    const uploaded = cvDocuments.find((d) => d.sourceType === 'uploaded_metadata' && d.extractedTextExcerpt);
    return uploaded?.extractedTextExcerpt ?? cvDocuments[0]?.extractedTextExcerpt ?? '';
  }, [cvDocuments]);

  const handlePreparePackage = async () => {
    if (!activeCandidate) {
      setErrorMsg('Select a verified Dubai vacancy or career match first.');
      return;
    }
    if (!profile.aiProcessingConsent) {
      setErrorMsg('Explicit AI processing consent is required before preparing application documents.');
      return;
    }

    setErrorMsg(null);
    setStatusMsg(null);
    setSubmissionResult(null);
    setAuthCheckboxChecked(false);
    setBusyAction('prepare');

    try {
      const { job, match } = activeCandidate;
      const compatibilityScore = match?.totalScore ?? 75;

      const prepared = await prepareApplicationOnServer({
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
        originalCvExcerpt: latestCvExcerpt.slice(0, 15000),
        selectedJob: {
          id: job.id,
          title: job.title,
          employerName: job.employerName,
          location: job.location,
          sector: job.sector,
          sourceName: job.sourceName,
          verificationStatus: job.verificationStatus,
          sourceUrl: job.sourceUrl,
          officialApplicationUrl: job.officialApplicationUrl,
          description: job.description,
          mandatoryRequirements: job.mandatoryRequirements.slice(0, 20),
          preferredQualifications: job.preferredQualifications.slice(0, 20),
          experienceRequirements: job.experienceRequirements,
          ...(job.salaryAedRange ? { salaryAedRange: job.salaryAedRange } : {}),
          ...(job.postingDate ? { postingDate: job.postingDate } : {}),
          ...(job.closingDate ? { closingDate: job.closingDate } : {}),
          ...(job.requiredSkills && job.requiredSkills.length > 0
            ? { requiredSkills: job.requiredSkills.slice(0, 20) }
            : {}),
          sourceEvidence:
            job.sourceEvidence.length >= 10 ? job.sourceEvidence.slice(0, 600) : job.description.slice(0, 200),
          ...(job.healthcareLicensingCheck ? { healthcareLicensingCheck: job.healthcareLicensingCheck } : {}),
          lastCheckedAt: job.lastCheckedAt,
        },
        sourceId: job.sourceId,
        compatibilityScore,
        customScreeningQuestions: customQuestionsText
          .split('\n')
          .map((q) => q.trim())
          .filter((q) => q.length >= 4)
          .slice(0, 6),
        extraEmployerRequirements: [],
      });

      setPrepResult(prepared);
      setEditedCv(prepared.tailoredPackage.cv);
      setEditedCoverLetter(prepared.tailoredPackage.coverLetter);
      setEditedAnswers(prepared.preparedAnswers);
      setValidationReport(prepared.validationReport);

      const fullLetterText = [
        prepared.tailoredPackage.coverLetter.subjectLine,
        prepared.tailoredPackage.coverLetter.salutation,
        prepared.tailoredPackage.coverLetter.openingParagraph,
        ...prepared.tailoredPackage.coverLetter.bodyParagraphs,
        prepared.tailoredPackage.coverLetter.closingParagraph,
        `${prepared.tailoredPackage.coverLetter.signOff} ${prepared.tailoredPackage.coverLetter.signatureName}`,
      ].join('\n\n');

      const answersText = prepared.preparedAnswers
        .map((a, idx) => `${idx + 1}. Q: ${a.question}\nA: ${a.answer}`)
        .join('\n\n');

      const applicantSummaryText = prepared.availableApplicantFields
        .map((f) => `${f.label}: ${f.value}`)
        .join('\n');

      const attachedDocsText = prepared.validationReport.attachedDocumentsCheck.allDocumentsValid
        ? `CV (${prepared.validationReport.attachedDocumentsCheck.cvFileName}) & Cover Letter (${prepared.validationReport.attachedDocumentsCheck.coverLetterWordCount} words) valid`
        : `Document checks: ${prepared.validationReport.attachedDocumentsCheck.issues.join('; ')}`;

      await createOrUpdatePreparedApplication({
        uid,
        jobId: job.id,
        jobTitle: job.title,
        employerName: job.employerName,
        jobSector: job.sector,
        officialApplicationUrl: job.officialApplicationUrl,
        compatibilityScore,
        status: prepared.status,
        tailoredCvTitle: `${prepared.tailoredPackage.cv.header.fullName} — ${prepared.tailoredPackage.cv.header.targetTitle}`,
        cvSummarySnapshot: prepared.tailoredPackage.cv.professionalSummary,
        coverLetterText: fullLetterText,
        sharedAnswersText: answersText,
        sharedApplicantSummary: applicantSummaryText,
        attachedDocumentsSummary: attachedDocsText,
        requiredFieldsValidated: prepared.validationReport.requiredFieldsValid,
      });

      await onRefreshWorkspace();
      setStatusMsg(
        `Application package prepared (${prepared.status}). Review all displayed fields, documents, and answers below before authorizing submission.`
      );
    } catch (error) {
      setErrorMsg(error instanceof Error ? error.message : 'Unable to prepare application package.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleValidatePackage = async () => {
    if (!activeCandidate || !editedCv || !editedCoverLetter) return;
    setErrorMsg(null);
    setBusyAction('validate');

    try {
      const report = await validateApplicationOnServer({
        applicantProfile: {
          fullName: profile.fullName,
          email: profile.email,
          phoneNumber: profile.phoneNumber,
          nationality: profile.nationality,
          passportStatus: profile.passportStatus,
          workAuthorizationStatus: profile.workAuthorizationStatus,
          isAdultConfirmed: Boolean(profile.isAdultConfirmed),
          aiProcessingConsent: Boolean(profile.aiProcessingConsent),
        },
        jobId: activeCandidate.job.id,
        employerName: activeCandidate.job.employerName,
        jobTitle: activeCandidate.job.title,
        officialApplicationUrl: activeCandidate.job.officialApplicationUrl,
        cvDocumentTitle:
          existingAppRecord?.cvDocumentTitle ||
          `Tailored_CV_${activeCandidate.job.employerName}_${activeCandidate.job.title}.docx`,
        cv: editedCv,
        coverLetter: editedCoverLetter,
        sharedAnswers: editedAnswers,
      });
      setValidationReport(report);
      setStatusMsg(
        report.readyForApplicantApproval
          ? 'Validation passed: all mandatory fields and attached documents are complete.'
          : 'Validation highlighted blocking issues — resolve them before authorizing.'
      );
    } catch (error) {
      setErrorMsg(error instanceof Error ? error.message : 'Validation check failed.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleAuthorizeApplication = async () => {
    if (!activeCandidate || !existingAppRecord) {
      setErrorMsg('Prepare the application package first so a review record exists.');
      return;
    }
    if (!authCheckboxChecked) {
      setErrorMsg('Tick the explicit authorization confirmation checkbox first.');
      return;
    }

    setErrorMsg(null);
    setBusyAction('authorize');

    try {
      await authorizeIndividualApplication({
        uid,
        applicationId: existingAppRecord.id,
        jobTitle: activeCandidate.job.title,
        employerName: activeCandidate.job.employerName,
      });
      await onRefreshWorkspace();
      setStatusMsg(
        `Individual authorization recorded for "${activeCandidate.job.title}" at ${activeCandidate.job.employerName}. You may now submit via the official integration or official employer website.`
      );
    } catch (error) {
      setErrorMsg(error instanceof Error ? error.message : 'Unable to authorize application.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleRevokeAuthorization = async () => {
    if (!activeCandidate || !existingAppRecord) return;
    setErrorMsg(null);
    setBusyAction('revoke');
    try {
      await revokeApplicationAuthorization({
        uid,
        applicationId: existingAppRecord.id,
        jobTitle: activeCandidate.job.title,
        employerName: activeCandidate.job.employerName,
      });
      setAuthCheckboxChecked(false);
      await onRefreshWorkspace();
      setStatusMsg(
        `Authorization revoked for "${activeCandidate.job.title}" at ${activeCandidate.job.employerName}. Status returned to awaiting_approval.`
      );
    } catch (error) {
      setErrorMsg(error instanceof Error ? error.message : 'Unable to revoke authorization.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleDispatchSubmission = async () => {
    if (!activeCandidate || !existingAppRecord || !editedCv || !editedCoverLetter) {
      setErrorMsg('Prepare and authorize the application first.');
      return;
    }
    if (!existingAppRecord.applicantApproved || !existingAppRecord.applicantApprovedAt) {
      setErrorMsg('Submission blocked: applicant authorization is required for this application.');
      return;
    }

    setErrorMsg(null);
    setStatusMsg(null);
    setBusyAction('submit');

    try {
      const result = await submitApplicationOnServer({
        applicationId: existingAppRecord.id,
        applicantUid: uid,
        jobId: activeCandidate.job.id,
        sourceId: activeCandidate.job.sourceId,
        employerName: activeCandidate.job.employerName,
        jobTitle: activeCandidate.job.title,
        officialApplicationUrl: activeCandidate.job.officialApplicationUrl,
        applicantApproved: existingAppRecord.applicantApproved,
        applicantApprovedAt: existingAppRecord.applicantApprovedAt,
        applicantSummary: {
          fullName: profile.fullName,
          email: profile.email,
          phoneNumber: profile.phoneNumber,
          nationality: profile.nationality,
          workAuthorizationStatus: profile.workAuthorizationStatus,
        },
        cv: editedCv,
        coverLetter: editedCoverLetter,
        sharedAnswers: editedAnswers,
      });

      setSubmissionResult(result);

      if (result.outcome === 'submitted') {
        await recordApplicationSubmissionOutcome({
          uid,
          applicationId: existingAppRecord.id,
          jobTitle: activeCandidate.job.title,
          employerName: activeCandidate.job.employerName,
          status: 'submitted',
          submissionChannel: result.submissionChannel,
          confirmedSubmittedAt: result.confirmedSubmittedAt,
          applicationReferenceNumber: result.applicationReferenceNumber,
          submissionOutcomeNote: result.outcomeMessage,
        });
        await onRefreshWorkspace();
      } else if (result.outcome === 'submission_failed') {
        await recordApplicationSubmissionOutcome({
          uid,
          applicationId: existingAppRecord.id,
          jobTitle: activeCandidate.job.title,
          employerName: activeCandidate.job.employerName,
          status: 'submission_failed',
          submissionChannel: result.submissionChannel,
          submissionOutcomeNote: result.outcomeMessage,
        });
        await onRefreshWorkspace();
      } else {
        // Portal handoff required: keep status at 'approved' and update channel guidance
        await recordApplicationSubmissionOutcome({
          uid,
          applicationId: existingAppRecord.id,
          jobTitle: activeCandidate.job.title,
          employerName: activeCandidate.job.employerName,
          status: 'approved',
          submissionChannel: 'official_portal_manual',
          submissionOutcomeNote: result.outcomeMessage,
        });
        await onRefreshWorkspace();
      }

      setStatusMsg(result.outcomeMessage);
    } catch (error) {
      setErrorMsg(error instanceof Error ? error.message : 'Submission dispatch failed.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleConfirmManualPortalSubmission = async () => {
    if (!activeCandidate || !existingAppRecord) return;
    if (!existingAppRecord.applicantApproved) {
      setErrorMsg('Only an authorized application can be confirmed as submitted.');
      return;
    }

    setErrorMsg(null);
    setBusyAction('confirm_manual');

    try {
      const nowIso = new Date().toISOString();
      const trimmedRef = manualReferenceInput.trim();
      await recordApplicationSubmissionOutcome({
        uid,
        applicationId: existingAppRecord.id,
        jobTitle: activeCandidate.job.title,
        employerName: activeCandidate.job.employerName,
        status: 'submitted',
        submissionChannel: 'official_portal_manual',
        confirmedSubmittedAt: nowIso,
        ...(trimmedRef.length >= 2 ? { applicationReferenceNumber: trimmedRef } : {}),
        submissionOutcomeNote: trimmedRef
          ? `Applicant confirmed submission on official employer website (Ref: ${trimmedRef}).`
          : 'Applicant confirmed submission on official employer website.',
      });
      setManualReferenceInput('');
      await onRefreshWorkspace();
      setStatusMsg(
        `Confirmed submission recorded for "${activeCandidate.job.title}" at ${activeCandidate.job.employerName}.`
      );
    } catch (error) {
      setErrorMsg(error instanceof Error ? error.message : 'Unable to record confirmed submission.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleReportSubmissionFailed = async () => {
    if (!activeCandidate || !existingAppRecord) return;
    setErrorMsg(null);
    setBusyAction('record_failed');

    try {
      const note =
        failureReasonInput.trim() ||
        'Employer portal closed, errored, or rejected submission before completion.';
      await recordApplicationSubmissionOutcome({
        uid,
        applicationId: existingAppRecord.id,
        jobTitle: activeCandidate.job.title,
        employerName: activeCandidate.job.employerName,
        status: 'submission_failed',
        submissionChannel: 'official_portal_manual',
        submissionOutcomeNote: note,
      });
      setFailureReasonInput('');
      await onRefreshWorkspace();
      setStatusMsg('Recorded submission_failed outcome with reason.');
    } catch (error) {
      setErrorMsg(error instanceof Error ? error.message : 'Unable to record failure status.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleExport = async (format: 'docx' | 'pdf', scope: 'cv' | 'cover_letter' | 'combined') => {
    if (!activeCandidate || !editedCv || !editedCoverLetter) return;
    setErrorMsg(null);
    setBusyAction('export');
    try {
      const exported = await exportTailoredDocumentOnServer({
        format,
        documentKind: scope,
        applicantApproved: Boolean(existingAppRecord?.applicantApproved),
        employerName: activeCandidate.job.employerName,
        jobTitle: activeCandidate.job.title,
        cv: editedCv,
        coverLetter: editedCoverLetter,
      });
      setStatusMsg(`Exported ${exported.fileName} (${Math.round(exported.sizeBytes / 1024)} KB).`);
    } catch (error) {
      setErrorMsg(error instanceof Error ? error.message : 'Document export failed.');
    } finally {
      setBusyAction(null);
    }
  };

  const copyText = async (text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setStatusMsg(`Copied ${label} to clipboard.`);
    } catch {
      setStatusMsg(`Select and copy ${label} directly from the panel.`);
    }
  };

  const officialHref = safeHttpsUrl(
    prepResult?.officialApplicationUrl ||
      existingAppRecord?.officialApplicationUrl ||
      activeCandidate?.job.officialApplicationUrl
  );

  return (
    <div className="space-y-6">
      <div className="bg-white border border-slate-200 rounded-lg p-5 flex items-start gap-3">
        <ShieldCheck className="w-5 h-5 text-emerald-700 shrink-0 mt-0.5" aria-hidden="true" />
        <div className="space-y-1">
          <h2 className="text-sm font-semibold text-slate-900">
            Application Management Agent — Per-Application Authorization Enforced
          </h2>
          <p className="text-xs text-slate-600 leading-relaxed">
            Every application is tailored, validated for mandatory fields and documents, and held for
            your individual review. JOBBRIDGE AI never submits unapproved applications, never stores
            third-party portal passwords, never bypasses logins or CAPTCHAs, and never invents
            confirmation numbers.
          </p>
        </div>
      </div>

      <SectionCard
        title="1. Select Verified Match & Prepare Application Package"
        subtitle="Only verified, non-rejected Dubai opportunities are eligible. Preparing builds your tailored CV, cover letter, screening answers, and runs field/document validation."
      >
        {!profile.aiProcessingConsent && (
          <div
            role="alert"
            className="mb-4 border border-amber-200 bg-amber-50 rounded-md p-3.5 text-xs text-amber-950 flex flex-wrap items-center justify-between gap-2"
          >
            <span>
              AI processing consent is currently withdrawn. Re-enable consent in Profile &amp;
              Credentials → Privacy, Consent &amp; Retention before preparing tailored packages.
            </span>
            <button
              type="button"
              onClick={() => onNavigate('profile')}
              className="px-3 py-1.5 font-medium text-amber-900 bg-white border border-amber-300 hover:bg-amber-100 rounded-md cursor-pointer"
            >
              Manage Privacy Consent
            </button>
          </div>
        )}
        {candidateOptions.length === 0 ? (
          <div className="border border-amber-200 bg-amber-50 rounded-md p-4 text-sm text-amber-900 flex flex-wrap items-center justify-between gap-3">
            <span>
              No eligible verified Dubai vacancies found yet. Run Job Discovery and Career Matching
              first.
            </span>
            <button
              type="button"
              onClick={() => onNavigate('recommendations')}
              className="px-3 py-1.5 text-xs font-medium text-white bg-emerald-700 hover:bg-emerald-800 rounded-md cursor-pointer"
            >
              Open Career Matching
            </button>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <div>
                <label
                  htmlFor="app-agent-job-select"
                  className="block text-xs font-medium text-slate-700 mb-1"
                >
                  Verified Dubai Vacancy / Approved Match
                </label>
                <select
                  id="app-agent-job-select"
                  value={activeCandidate?.job.id ?? ''}
                  onChange={(e) => {
                    setSelectedJobId(e.target.value);
                    setPrepResult(null);
                    setSubmissionResult(null);
                    setAuthCheckboxChecked(false);
                  }}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-600"
                >
                  {candidateOptions.map(({ job, match }) => (
                    <option key={job.id} value={job.id}>
                      {match ? `[${match.totalScore}% Match] ` : ''}
                      {job.title} — {job.employerName}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor="app-agent-questions"
                  className="block text-xs font-medium text-slate-700 mb-1"
                >
                  Optional Employer Portal Screening Questions (One per line)
                </label>
                <textarea
                  id="app-agent-questions"
                  rows={2}
                  value={customQuestionsText}
                  onChange={(e) => setCustomQuestionsText(e.target.value)}
                  placeholder="e.g., Are you willing to relocate to Dubai within 30 days?"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-600"
                />
              </div>
            </div>

            {existingAppRecord && (
              <div className="bg-slate-50 border border-slate-200 rounded-md px-4 py-3 text-xs text-slate-700 flex flex-wrap items-center justify-between gap-2">
                <span>
                  Current Saved Status:{' '}
                  <strong className="text-slate-900">
                    {APPLICATION_STATUS_LABELS[existingAppRecord.status] ?? existingAppRecord.status}
                  </strong>
                  {existingAppRecord.applicantApproved && existingAppRecord.applicantApprovedAt
                    ? ` • Authorized ${existingAppRecord.applicantApprovedAt.slice(0, 10)}`
                    : ' • Not yet authorized'}
                  {existingAppRecord.applicationReferenceNumber
                    ? ` • Ref: ${existingAppRecord.applicationReferenceNumber}`
                    : ''}
                </span>
                {existingAppRecord.submissionChannel && (
                  <span className="text-slate-600">
                    Channel:{' '}
                    {SUBMISSION_CHANNEL_LABELS[existingAppRecord.submissionChannel] ??
                      existingAppRecord.submissionChannel}
                  </span>
                )}
              </div>
            )}

            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={handlePreparePackage}
                disabled={busyAction !== null || !profile.aiProcessingConsent}
                className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-emerald-700 hover:bg-emerald-800 rounded-md disabled:opacity-60 cursor-pointer"
              >
                {busyAction === 'prepare' ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Sparkles className="w-4 h-4" />
                )}
                {busyAction === 'prepare'
                  ? 'Preparing Documents, Answers & Checks...'
                  : 'Prepare & Validate Application Package'}
              </button>

              {prepResult && (
                <button
                  type="button"
                  onClick={handleValidatePackage}
                  disabled={busyAction !== null}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-md cursor-pointer"
                >
                  <FileCheck2 className="w-3.5 h-3.5" />
                  Re-validate Required Fields & Docs
                </button>
              )}
            </div>
          </div>
        )}
      </SectionCard>

      {errorMsg && (
        <div
          role="alert"
          className="bg-red-50 border border-red-200 rounded-md p-3.5 text-xs text-red-900 flex items-start gap-2"
        >
          <AlertCircle className="w-4 h-4 text-red-700 shrink-0 mt-0.5" />
          <span>{errorMsg}</span>
        </div>
      )}

      {statusMsg && (
        <div
          role="status"
          aria-live="polite"
          className="bg-emerald-50 border border-emerald-200 rounded-md p-3.5 text-xs text-emerald-900 flex items-start gap-2"
        >
          <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" aria-hidden="true" />
          <span>{statusMsg}</span>
        </div>
      )}

      {prepResult && editedCv && editedCoverLetter && (
        <div className="space-y-6">
          <SectionCard
            title="2. Pre-Authorization Review — Required Disclosure Before Approval"
            subtitle="Inspect the exact Employer, Role, Official Application URL, CV, Cover Letter, Screening Answers, and Applicant Data before granting individual approval."
          >
            <div className="space-y-5">
              {/* Employer, Title, URL */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4 bg-slate-50 border border-slate-200 rounded-md p-4 text-xs">
                <div>
                  <div className="text-slate-500 font-medium">Employer</div>
                  <div className="text-sm font-semibold text-slate-900 mt-0.5">
                    {prepResult.employerName}
                  </div>
                </div>
                <div>
                  <div className="text-slate-500 font-medium">Job Title</div>
                  <div className="text-sm font-semibold text-slate-900 mt-0.5">
                    {prepResult.jobTitle}
                  </div>
                </div>
                <div>
                  <div className="text-slate-500 font-medium">Original Application URL</div>
                  {officialHref ? (
                    <a
                      href={officialHref}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-emerald-700 hover:underline font-medium mt-0.5 break-all"
                    >
                      {officialHref}
                      <ExternalLink className="w-3 h-3 shrink-0" />
                    </a>
                  ) : (
                    <div className="text-red-700 font-medium mt-0.5">Invalid non-HTTPS URL</div>
                  )}
                </div>
              </div>

              {/* Validation & Attached Document Checks */}
              {validationReport && (
                <div
                  className={`border rounded-md p-4 text-xs space-y-2 ${
                    validationReport.readyForApplicantApproval
                      ? 'border-emerald-200 bg-emerald-50/70 text-emerald-950'
                      : 'border-amber-200 bg-amber-50 text-amber-950'
                  }`}
                >
                  <div className="font-semibold flex flex-wrap items-center justify-between gap-2">
                    <span>
                      Required Fields & Attached Documents Check:{' '}
                      {validationReport.readyForApplicantApproval
                        ? 'Validated & Ready for Authorization'
                        : 'Action Required'}
                    </span>
                    <span className="font-mono break-words">
                      CV: {validationReport.attachedDocumentsCheck.cvAttached ? 'Attached' : 'Missing'} |
                      Cover Letter: {validationReport.attachedDocumentsCheck.coverLetterWordCount} words
                    </span>
                  </div>
                  {validationReport.blockingIssues.length > 0 && (
                    <ul className="list-disc pl-5 text-red-800 space-y-1">
                      {validationReport.blockingIssues.map((issue, idx) => (
                        <li key={idx}>{issue}</li>
                      ))}
                    </ul>
                  )}
                  {validationReport.warnings.length > 0 && (
                    <ul className="list-disc pl-5 text-amber-900 space-y-1">
                      {validationReport.warnings.map((w, idx) => (
                        <li key={idx}>{w}</li>
                      ))}
                    </ul>
                  )}
                </div>
              )}

              {/* Available Applicant Information Being Shared */}
              <div className="border border-slate-200 rounded-md p-4 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-xs font-semibold text-slate-900 uppercase tracking-wide">
                    Available Applicant Information Being Shared
                  </h3>
                  <span className="text-xs text-slate-500">
                    No portal passwords or passport numbers included
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 text-xs pt-1">
                  {prepResult.availableApplicantFields.map((field) => (
                    <div key={field.label} className="bg-slate-50 border border-slate-200 rounded p-2.5">
                      <div className="text-slate-500">{field.label}</div>
                      <div className="font-medium text-slate-900 mt-0.5 break-words">{field.value}</div>
                    </div>
                  ))}
                </div>
              </div>

              {/* CV Being Submitted + Export */}
              <div className="border border-slate-200 rounded-md p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-xs font-semibold text-slate-900 uppercase tracking-wide">
                      CV Being Submitted ({editedCv.header.targetTitle})
                    </h3>
                    <p className="text-xs text-slate-500">
                      {editedCv.workExperience.length} work entries • {editedCv.education.length}{' '}
                      education records • {editedCv.technicalSkills.length} confirmed skills
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => handleExport('docx', 'cv')}
                      disabled={busyAction !== null}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5" />
                      CV DOCX
                    </button>
                    <button
                      type="button"
                      onClick={() => handleExport('pdf', 'cv')}
                      disabled={busyAction !== null}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5" />
                      CV PDF
                    </button>
                  </div>
                </div>
                <div className="bg-slate-50 border border-slate-200 rounded p-3 text-xs text-slate-800 space-y-2">
                  <div>
                    <span className="font-semibold">Professional Summary: </span>
                    {editedCv.professionalSummary}
                  </div>
                  <div>
                    <span className="font-semibold">Core Competencies: </span>
                    {editedCv.coreCompetencies.join(' • ')}
                  </div>
                </div>
              </div>

              {/* Cover Letter */}
              <div className="border border-slate-200 rounded-md p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-xs font-semibold text-slate-900 uppercase tracking-wide">
                    Cover Letter Being Shared
                  </h3>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => handleExport('docx', 'cover_letter')}
                      disabled={busyAction !== null}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5" />
                      Letter DOCX
                    </button>
                    <button
                      type="button"
                      onClick={() => handleExport('pdf', 'cover_letter')}
                      disabled={busyAction !== null}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5" />
                      Letter PDF
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        copyText(
                          [
                            editedCoverLetter.subjectLine,
                            editedCoverLetter.salutation,
                            editedCoverLetter.openingParagraph,
                            ...editedCoverLetter.bodyParagraphs,
                            editedCoverLetter.closingParagraph,
                            `${editedCoverLetter.signOff} ${editedCoverLetter.signatureName}`,
                          ].join('\n\n'),
                          'Cover Letter'
                        )
                      }
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded cursor-pointer"
                    >
                      <ClipboardCopy className="w-3.5 h-3.5" />
                      Copy Text
                    </button>
                  </div>
                </div>
                <div className="bg-slate-50 border border-slate-200 rounded p-3 text-xs text-slate-800 space-y-2 whitespace-pre-line">
                  <div className="font-semibold">{editedCoverLetter.subjectLine}</div>
                  <div>{editedCoverLetter.salutation}</div>
                  <div>{editedCoverLetter.openingParagraph}</div>
                  {editedCoverLetter.bodyParagraphs.map((para, i) => (
                    <div key={i}>{para}</div>
                  ))}
                  <div>{editedCoverLetter.closingParagraph}</div>
                  <div>
                    {editedCoverLetter.signOff} {editedCoverLetter.signatureName}
                  </div>
                </div>
              </div>

              {/* Answers Being Shared */}
              <div className="border border-slate-200 rounded-md p-4 space-y-3">
                <h3 className="text-xs font-semibold text-slate-900 uppercase tracking-wide">
                  Application Answers Being Shared (Editable Before Authorization)
                </h3>
                <div className="space-y-3">
                  {editedAnswers.map((ans, idx) => (
                    <div key={idx} className="bg-slate-50 border border-slate-200 rounded p-3 space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-medium text-slate-900">{ans.question}</span>
                        <button
                          type="button"
                          onClick={() => copyText(ans.answer, `Answer ${idx + 1}`)}
                          className="text-xs text-emerald-700 hover:underline inline-flex items-center gap-1 cursor-pointer shrink-0"
                        >
                          <ClipboardCopy className="w-3 h-3" />
                          Copy
                        </button>
                      </div>
                      <textarea
                        rows={2}
                        aria-label={`Answer for screening question ${idx + 1}: ${ans.question}`}
                        value={ans.answer}
                        onChange={(e) => {
                          const next = [...editedAnswers];
                          next[idx] = { ...next[idx], answer: e.target.value };
                          setEditedAnswers(next);
                        }}
                        className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded bg-white text-slate-900"
                      />
                    </div>
                  ))}
                </div>
              </div>

              {/* Explicit Individual Authorization Box */}
              <div className="border border-emerald-300 bg-emerald-50/50 rounded-md p-4 space-y-3">
                <label className="flex items-start gap-2.5 text-xs text-slate-800 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={authCheckboxChecked}
                    onChange={(e) => setAuthCheckboxChecked(e.target.checked)}
                    className="mt-0.5 h-4 w-4 accent-emerald-700"
                  />
                  <span>
                    I have personally verified the <strong>Employer</strong>,{' '}
                    <strong>Job Title</strong>, <strong>Official Application URL</strong>,{' '}
                    <strong>Tailored CV</strong>, <strong>Cover Letter</strong>,{' '}
                    <strong>Screening Answers</strong>, and{' '}
                    <strong>Available Applicant Information</strong> above, and explicitly authorize
                    this single application.
                  </span>
                </label>

                <div className="flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    onClick={handleAuthorizeApplication}
                    disabled={
                      busyAction !== null ||
                      !authCheckboxChecked ||
                      !validationReport?.readyForApplicantApproval ||
                      existingAppRecord?.applicantApproved === true
                    }
                    className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-emerald-700 hover:bg-emerald-800 rounded-md disabled:opacity-50 cursor-pointer"
                  >
                    {busyAction === 'authorize' ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <ShieldCheck className="w-4 h-4" />
                    )}
                    {existingAppRecord?.applicantApproved
                      ? 'Application Authorized'
                      : 'Authorize This Application'}
                  </button>

                  {existingAppRecord?.applicantApproved && (
                    <button
                      type="button"
                      onClick={handleDispatchSubmission}
                      disabled={busyAction !== null || existingAppRecord.status === 'submitted'}
                      className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-md disabled:opacity-50 cursor-pointer"
                    >
                      {busyAction === 'submit' ? (
                        <Loader2 className="w-4 h-4 animate-spin" />
                      ) : (
                        <Send className="w-4 h-4" />
                      )}
                      {prepResult.directIntegrationPermitted
                        ? `Submit via ${prepResult.directIntegrationProviderName || 'Official Integration'}`
                        : 'Check Integration / Open Official Application Portal'}
                    </button>
                  )}

                  {existingAppRecord?.applicantApproved &&
                    (existingAppRecord.status === 'approved' ||
                      existingAppRecord.status === 'submission_failed') && (
                      <button
                        type="button"
                        onClick={handleRevokeAuthorization}
                        disabled={busyAction !== null}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-amber-900 bg-white border border-amber-300 hover:bg-amber-50 rounded-md disabled:opacity-50 cursor-pointer"
                      >
                        <ShieldAlert className="w-3.5 h-3.5" />
                        {busyAction === 'revoke' ? 'Revoking...' : 'Revoke Authorization'}
                      </button>
                    )}
                </div>
              </div>
            </div>
          </SectionCard>

          {/* Portal Handoff & Confirmation Recording */}
          {(submissionResult?.outcome === 'portal_handoff_required' ||
            (existingAppRecord?.applicantApproved &&
              (existingAppRecord.status === 'approved' ||
                existingAppRecord.status === 'submission_failed'))) && (
            <SectionCard
              title="3. Official Employer Portal Submission & Confirmation"
              subtitle="Direct API submission is disabled for this employer portal. Complete your submission directly on the official website, then record only your confirmed result and genuine reference number."
            >
              <div className="space-y-4">
                <div className="bg-slate-50 border border-slate-200 rounded-md p-4 flex flex-wrap items-center justify-between gap-3">
                  <div className="text-xs text-slate-700 space-y-1">
                    <div className="font-semibold text-slate-900">
                      Official Application Portal Ready
                    </div>
                    <div>
                      Upload your exported CV & Cover Letter PDF/DOCX on the official employer page.
                      No login automation or CAPTCHA bypass is performed.
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => handleExport('pdf', 'combined')}
                      disabled={busyAction !== null}
                      className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-md cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5" />
                      Download Combined PDF
                    </button>
                    {officialHref && (
                      <a
                        href={officialHref}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-white bg-emerald-700 hover:bg-emerald-800 rounded-md"
                      >
                        Open Official Application Website
                        <ExternalLink className="w-3.5 h-3.5" />
                      </a>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                  <div className="border border-emerald-200 rounded-md p-4 space-y-3">
                    <h4 className="text-xs font-semibold text-slate-900">
                      Confirm Successful Portal Submission
                    </h4>
                    <div>
                      <label
                        htmlFor="manual-ref-input"
                        className="block text-xs text-slate-600 mb-1"
                      >
                        Employer Reference / Confirmation Number (Optional — enter only if provided
                        on your official receipt)
                      </label>
                      <input
                        id="manual-ref-input"
                        type="text"
                        value={manualReferenceInput}
                        onChange={(e) => setManualReferenceInput(e.target.value)}
                        placeholder="e.g., DXB-2026-84192 (leave blank if none)"
                        className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md bg-white text-slate-900"
                      />
                    </div>
                    <button
                      type="button"
                      onClick={handleConfirmManualPortalSubmission}
                      disabled={busyAction !== null}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-emerald-700 hover:bg-emerald-800 rounded-md cursor-pointer"
                    >
                      {busyAction === 'confirm_manual' ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <CheckCircle2 className="w-3.5 h-3.5" />
                      )}
                      Confirm Application Submitted
                    </button>
                  </div>

                  <div className="border border-slate-200 rounded-md p-4 space-y-3">
                    <h4 className="text-xs font-semibold text-slate-900">
                      Report Submission Blocked or Failed
                    </h4>
                    <div>
                      <label
                        htmlFor="failed-reason-input"
                        className="block text-xs text-slate-600 mb-1"
                      >
                        Reason (e.g., vacancy closed on employer portal, regional restriction)
                      </label>
                      <input
                        id="failed-reason-input"
                        type="text"
                        value={failureReasonInput}
                        onChange={(e) => setFailureReasonInput(e.target.value)}
                        placeholder="Describe why official portal submission did not complete"
                        className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md bg-white text-slate-900"
                      />
                    </div>
                    <button
                      type="button"
                      onClick={handleReportSubmissionFailed}
                      disabled={busyAction !== null}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-red-700 bg-white border border-red-300 hover:bg-red-50 rounded-md cursor-pointer"
                    >
                      {busyAction === 'record_failed' ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <ShieldAlert className="w-3.5 h-3.5" />
                      )}
                      Mark Submission Failed
                    </button>
                  </div>
                </div>
              </div>
            </SectionCard>
          )}
        </div>
      )}
    </div>
  );
}
