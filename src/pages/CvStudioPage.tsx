import { useState } from 'react';
import { CheckCircle2, FileText } from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import {
  analyzeCvDocumentOnServer,
  validateProfileUpdateOnServer,
} from '../services/apiClient.ts';
import {
  addCvMetadataEntry,
  addEducationEntry,
  addExperienceEntry,
  addSkillEntry,
  recalculateAndSaveCompletion,
  updateApplicantProfile,
  writeAuditLog,
} from '../services/applicantService.ts';
import type { CvIntelligenceReport, NavModuleId } from '../shared/types.ts';
import {
  AdultEligibilityGateNotice,
  EmptyStatePanel,
  LoadingSkeletonPanel,
  SectionCard,
} from '../components/common/StatePanels.tsx';
import {
  CvConfirmationReview,
  type ApprovedCvImportPayload,
} from '../components/cv/CvConfirmationReview.tsx';
import { CvUploadDropzone } from '../components/cv/CvUploadDropzone.tsx';
import { TailoredDocumentWorkspace } from '../components/cv/TailoredDocumentWorkspace.tsx';

interface CvStudioPageProps {
  onNavigate: (module: NavModuleId) => void;
}

export function CvStudioPage({ onNavigate }: CvStudioPageProps) {
  const {
    user,
    loadingData,
    isAdmin,
    profile,
    educations,
    experiences,
    skills,
    cvDocuments,
    verifiedJobs,
    underReviewJobs,
    adminAllJobs,
    jobMatches,
    signInWithGoogle,
    refreshWorkspaceData,
  } = useAuth();

  const availableJobs = [
    ...verifiedJobs,
    ...underReviewJobs.filter((u) => !verifiedJobs.some((v) => v.id === u.id)),
    ...(isAdmin
      ? adminAllJobs.filter(
          (a) =>
            !verifiedJobs.some((v) => v.id === a.id) &&
            !underReviewJobs.some((u) => u.id === a.id)
        )
      : []),
  ];

  const [analyzing, setAnalyzing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [report, setReport] = useState<CvIntelligenceReport | null>(null);
  const [successBanner, setSuccessBanner] = useState<string | null>(null);
  const [pageError, setPageError] = useState<string | null>(null);

  if (user && loadingData && !profile) {
    return <LoadingSkeletonPanel rows={4} />;
  }

  if (!user || !profile?.isAdultConfirmed) {
    return (
      <AdultEligibilityGateNotice
        isSignedIn={Boolean(user)}
        onSignIn={signInWithGoogle}
        onGoToRegistration={() => onNavigate('registration')}
        moduleName="CV Intelligence Agent & Studio"
      />
    );
  }

  const consentBlockedReason = !profile.aiProcessingConsent
    ? 'AI processing consent is required before running the CV Intelligence Agent. Update your consent in the Profile Wizard.'
    : null;

  const handleAnalyzeFile = async (file: File) => {
    setPageError(null);
    setSuccessBanner(null);
    setAnalyzing(true);
    try {
      const result = await analyzeCvDocumentOnServer(file, {
        fullName: profile.fullName,
        email: profile.email,
        phoneNumber: profile.phoneNumber,
        nationality: profile.nationality,
        currentCountry: profile.currentCountry,
        currentCity: profile.currentCity,
        portfolioUrl: profile.portfolioUrl,
        isAdultConfirmed: Boolean(profile.isAdultConfirmed),
        aiProcessingConsent: Boolean(profile.aiProcessingConsent),
        existingEducations: educations.map((e) => ({
          institution: e.institution,
          qualification: e.qualification,
          startDate: e.startDate,
          graduationDate: e.graduationDate,
        })),
        existingExperiences: experiences.map((ex) => ({
          employer: ex.employer,
          jobTitle: ex.jobTitle,
          startDate: ex.startDate,
          endDate: ex.endDate,
        })),
        existingSkills: skills.map((s) => s.name),
      });
      setReport(result);
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Unable to analyze CV document.';
      setPageError(msg);
      throw error;
    } finally {
      setAnalyzing(false);
    }
  };

  const handleApplyToMasterProfile = async (approved: ApprovedCvImportPayload) => {
    if (!report) return;
    setPageError(null);
    setSaving(true);
    try {
      const nextEduCount = educations.length + approved.educationsToAdd.length;
      const nextExpCount = experiences.length + approved.experiencesToAdd.length;
      const nextSkillCount = skills.length + approved.skillsToAdd.length;

      let effectiveProfile = profile;
      if (Object.keys(approved.personalUpdates).length > 0) {
        const mergedProfile = {
          fullName: approved.personalUpdates.fullName ?? profile.fullName,
          displayName: profile.displayName,
          email: approved.personalUpdates.email ?? profile.email,
          phoneNumber: approved.personalUpdates.phoneNumber ?? profile.phoneNumber,
          nationality: approved.personalUpdates.nationality ?? profile.nationality,
          currentCountry: approved.personalUpdates.currentCountry ?? profile.currentCountry,
          ethiopianRegion: profile.ethiopianRegion,
          currentCity: approved.personalUpdates.currentCity ?? profile.currentCity,
          passportStatus: profile.passportStatus,
          portfolioUrl: approved.personalUpdates.portfolioUrl ?? profile.portfolioUrl,
          targetDubaiSector: profile.targetDubaiSector,
          desiredJobCategories:
            profile.desiredJobCategories.length > 0
              ? profile.desiredJobCategories
              : ['General Sector Support'],
          salaryExpectationAed: profile.salaryExpectationAed,
          preferredLocation: profile.preferredLocation,
          relocationReadiness: profile.relocationReadiness,
          availability: profile.availability,
          workAuthorizationStatus: profile.workAuthorizationStatus,
          experienceLevel: profile.experienceLevel,
          aiProcessingConsent: Boolean(profile.aiProcessingConsent),
        };
        const validated = await validateProfileUpdateOnServer(mergedProfile, {
          educationCount: nextEduCount,
          experienceCount: nextExpCount,
          skillCount: nextSkillCount,
        });
        await updateApplicantProfile(user.uid, validated, Boolean(profile.portfolioUrl));
        effectiveProfile = {
          ...profile,
          ...validated.sanitizedProfile,
        };
      }

      await Promise.all([
        ...approved.educationsToAdd.map((edu) => addEducationEntry(user.uid, edu)),
        ...approved.experiencesToAdd.map((exp) => addExperienceEntry(user.uid, exp)),
        ...approved.skillsToAdd.map((sk) => addSkillEntry(user.uid, sk)),
        ...(approved.recordCvMetadata
          ? [
              addCvMetadataEntry(user.uid, {
                fileName: report.fileMeta.fileName,
                mimeType: report.fileMeta.mimeType,
                fileSizeBytes: report.fileMeta.fileSizeBytes,
                sourceType: 'uploaded_metadata',
                extractedTextExcerpt: report.extractedTextExcerpt.slice(0, 3900),
              }),
            ]
          : []),
      ]);

      await Promise.all([
        recalculateAndSaveCompletion(user.uid, effectiveProfile, {
          educationCount: nextEduCount,
          experienceCount: nextExpCount,
          skillCount: nextSkillCount,
        }),
        writeAuditLog({
          actorUid: user.uid,
          actorRole: 'applicant',
          action: 'cv_intelligence_confirmed',
          targetCollection: 'applicants',
          targetId: user.uid,
          summary: `Applicant confirmed CV extraction (${report.fileMeta.fileName}): +${approved.educationsToAdd.length} edu, +${approved.experiencesToAdd.length} exp, +${approved.skillsToAdd.length} skills.`,
        }),
      ]);

      await refreshWorkspaceData('credentials');
      setReport(null);
      setSuccessBanner(
        `Confirmed CV updates applied to your master profile (+${approved.educationsToAdd.length} education, +${approved.experiencesToAdd.length} experience, +${approved.skillsToAdd.length} skills/languages).`
      );
    } catch (error) {
      setPageError(
        error instanceof Error ? error.message : 'Unable to save confirmed CV updates.'
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      {successBanner && (
        <div
          role="status"
          aria-live="polite"
          className="bg-emerald-50 border border-emerald-200 rounded-lg p-4 flex items-start gap-3 text-sm text-emerald-950"
        >
          <CheckCircle2 className="w-5 h-5 text-emerald-700 shrink-0 mt-0.5" aria-hidden="true" />
          <span>{successBanner}</span>
        </div>
      )}

      {pageError && (
        <div
          role="alert"
          className="bg-red-50 border border-red-200 rounded-lg p-4 text-sm text-red-900"
        >
          {pageError}
        </div>
      )}

      <SectionCard
        title="CV Intelligence Agent (PDF & DOCX Extraction)"
        subtitle="Extracts personal details, education, work history, responsibilities, achievements, skills, certificates, languages, and projects with strict no-fabrication provenance."
      >
        <div className="space-y-5">
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-4 text-sm pb-4 border-b border-slate-200">
            <div>
              <div className="text-xs text-slate-500">Education & TVET</div>
              <div className="mt-1 font-semibold text-slate-900 tabular-nums">
                {educations.length} verified
              </div>
            </div>
            <div>
              <div className="text-xs text-slate-500">Work History</div>
              <div className="mt-1 font-semibold text-slate-900 tabular-nums">
                {experiences.length} verified
              </div>
            </div>
            <div>
              <div className="text-xs text-slate-500">Skills & Languages</div>
              <div className="mt-1 font-semibold text-slate-900 tabular-nums">
                {skills.length} verified
              </div>
            </div>
            <div>
              <div className="text-xs text-slate-500">CV Metadata Vault</div>
              <div className="mt-1 font-semibold text-slate-900 tabular-nums">
                {cvDocuments.length} recorded
              </div>
            </div>
          </div>

          <CvUploadDropzone
            analyzing={analyzing}
            disabledReason={consentBlockedReason}
            onAnalyzeFile={handleAnalyzeFile}
          />
        </div>
      </SectionCard>

      {report ? (
        <CvConfirmationReview
          report={report}
          profile={profile}
          saving={saving}
          onApplyToMasterProfile={handleApplyToMasterProfile}
          onDiscardReport={() => setReport(null)}
        />
      ) : (
        <EmptyStatePanel
          icon={FileText}
          title="Upload a PDF or DOCX CV to Inspect Extracted Credentials"
          description="Our CV Intelligence Agent compares extracted CV facts against your profile—flagging confirmed, conflicting, and missing items with source confidence before you approve updates."
          actionLabel="Manage Profile Credentials"
          onAction={() => onNavigate('profile')}
        />
      )}

      <TailoredDocumentWorkspace
        uid={user.uid}
        profile={profile}
        educations={educations}
        experiences={experiences}
        skills={skills}
        cvDocuments={cvDocuments}
        latestExtractedCvExcerpt={report?.extractedTextExcerpt}
        jobs={availableJobs}
        jobMatches={jobMatches}
        onNavigate={onNavigate}
        onRefreshWorkspace={() => refreshWorkspaceData('applications')}
      />
    </div>
  );
}
