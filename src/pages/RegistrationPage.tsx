import { useEffect, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Edit3,
  ShieldCheck,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import {
  validateProfileUpdateOnServer,
  validateRegistrationOnServer,
} from '../services/apiClient.ts';
import {
  addEducationEntry,
  addExperienceEntry,
  addSkillEntry,
  deleteEducationEntry,
  deleteExperienceEntry,
  deleteSkillEntry,
  recalculateAndSaveCompletion,
  registerAdultApplicant,
  updateApplicantProfile,
} from '../services/applicantService.ts';
import {
  AVAILABILITY_OPTIONS,
  DUBAI_PREFERRED_LOCATIONS,
  DUBAI_SECTORS,
  MINIMUM_ADULT_AGE,
  RELOCATION_READINESS_OPTIONS,
  SALARY_EXPECTATION_RANGES_AED,
  WORK_AUTHORIZATION_OPTIONS,
} from '../shared/constants.ts';
import {
  applicantProfileUpdateSchema,
  applicantRegistrationSchema,
  calculateAgeFromDob,
} from '../shared/schemas.ts';
import type { NavModuleId } from '../shared/types.ts';
import { LoadingSkeletonPanel, SectionCard } from '../components/common/StatePanels.tsx';
import { ConsentReviewStep } from '../components/wizard/ConsentReviewStep.tsx';
import { EducationStep } from '../components/wizard/EducationStep.tsx';
import { ExperienceStep } from '../components/wizard/ExperienceStep.tsx';
import { PersonalInfoStep } from '../components/wizard/PersonalInfoStep.tsx';
import { PreferencesStep } from '../components/wizard/PreferencesStep.tsx';
import { SkillsPortfolioStep } from '../components/wizard/SkillsPortfolioStep.tsx';
import { WizardStepper } from '../components/wizard/WizardStepper.tsx';
import {
  WIZARD_STEPS,
  type DraftEducationItem,
  type DraftExperienceItem,
  type DraftSkillItem,
  type WizardProfileFormData,
  type WizardStepIndex,
} from '../components/wizard/WizardTypes.ts';

interface RegistrationPageProps {
  onNavigate: (module: NavModuleId) => void;
}

export function RegistrationPage({ onNavigate }: RegistrationPageProps) {
  const {
    user,
    loadingData,
    profile,
    educations,
    experiences,
    skills,
    refreshWorkspaceData,
  } = useAuth();

  const isRegistered = Boolean(profile?.isAdultConfirmed);
  const [isEditingWizard, setIsEditingWizard] = useState(false);
  const [currentStep, setCurrentStep] = useState<WizardStepIndex>(0);

  const [formData, setFormData] = useState<WizardProfileFormData>(() => ({
    fullName: user?.displayName || '',
    displayName: user?.displayName || '',
    email: user?.email || '',
    phoneNumber: '+251',
    dateOfBirth: '',
    nationality: 'Ethiopian',
    currentCountry: 'Ethiopia',
    ethiopianRegion: 'Addis Ababa',
    currentCity: 'Addis Ababa',
    passportStatus: 'valid_passport',
    portfolioUrl: '',
    targetDubaiSector: 'hospitality_tourism',
    desiredJobCategories: ['Hotel & Front Office'],
    salaryExpectationAed: SALARY_EXPECTATION_RANGES_AED[1],
    preferredLocation: DUBAI_PREFERRED_LOCATIONS[0],
    relocationReadiness: 'within_1_month',
    availability: 'one_month',
    workAuthorizationStatus: 'requires_uae_employer_visa',
    experienceLevel: 'mid',
    isAdultConfirmed: false,
    aiProcessingConsent: false,
  }));

  const [draftEducations, setDraftEducations] = useState<DraftEducationItem[]>([]);
  const [draftExperiences, setDraftExperiences] = useState<DraftExperienceItem[]>([]);
  const [draftSkills, setDraftSkills] = useState<DraftSkillItem[]>([]);

  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [saveMessage, setSaveMessage] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (profile) {
      setFormData({
        fullName: profile.fullName,
        displayName: profile.displayName,
        email: profile.email,
        phoneNumber: profile.phoneNumber,
        dateOfBirth: profile.dateOfBirth,
        nationality: profile.nationality,
        currentCountry: profile.currentCountry || 'Ethiopia',
        ethiopianRegion: profile.ethiopianRegion,
        currentCity: profile.currentCity,
        passportStatus: profile.passportStatus,
        portfolioUrl: profile.portfolioUrl || '',
        targetDubaiSector: profile.targetDubaiSector,
        desiredJobCategories:
          profile.desiredJobCategories.length > 0
            ? profile.desiredJobCategories
            : ['Hotel & Front Office'],
        salaryExpectationAed: profile.salaryExpectationAed || SALARY_EXPECTATION_RANGES_AED[1],
        preferredLocation: profile.preferredLocation || DUBAI_PREFERRED_LOCATIONS[0],
        relocationReadiness: profile.relocationReadiness || 'within_1_month',
        availability: profile.availability || 'one_month',
        workAuthorizationStatus: profile.workAuthorizationStatus || 'requires_uae_employer_visa',
        experienceLevel: profile.experienceLevel,
        isAdultConfirmed: profile.isAdultConfirmed,
        aiProcessingConsent: profile.aiProcessingConsent ?? true,
      });
    } else if (user) {
      setFormData((prev) => ({
        ...prev,
        fullName: prev.fullName || user.displayName || '',
        displayName: prev.displayName || user.displayName || '',
        email: prev.email || user.email || '',
      }));
    }
  }, [profile, user]);

  if (!user) return null;
  if (loadingData && !profile) {
    return <LoadingSkeletonPanel rows={4} />;
  }

  const updateField = <K extends keyof WizardProfileFormData>(
    key: K,
    value: WizardProfileFormData[K]
  ) => {
    setFormData((prev) => ({ ...prev, [key]: value }));
  };

  const validateStepBeforeNext = (step: WizardStepIndex): boolean => {
    setFieldErrors({});
    setSubmitError(null);

    if (step === 0) {
      const nextErrors: Record<string, string> = {};
      if (formData.fullName.trim().length < 2) nextErrors.fullName = 'Enter your full legal name.';
      if (formData.displayName.trim().length < 2) {
        nextErrors.displayName = 'Enter your preferred display name.';
      }
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(formData.email.trim())) {
        nextErrors.email = 'Enter a valid email address.';
      }
      if (!/^\+?[0-9\s\-()]{7,24}$/.test(formData.phoneNumber.trim())) {
        nextErrors.phoneNumber = 'Enter a valid international or Ethiopian phone number.';
      }
      if (formData.nationality.trim().length < 2) nextErrors.nationality = 'Nationality is required.';
      if (formData.currentCountry.trim().length < 2) {
        nextErrors.currentCountry = 'Current country is required.';
      }
      if (formData.currentCity.trim().length < 2) nextErrors.currentCity = 'Current city is required.';

      if (!isRegistered) {
        const age = calculateAgeFromDob(formData.dateOfBirth);
        if (age < 0 || age > 100) {
          nextErrors.dateOfBirth = 'Enter a valid calendar date of birth.';
        } else if (age < MINIMUM_ADULT_AGE) {
          nextErrors.dateOfBirth = `Applicants must be at least ${MINIMUM_ADULT_AGE} years old.`;
        }
      }

      if (Object.keys(nextErrors).length > 0) {
        setFieldErrors(nextErrors);
        return false;
      }
    }

    if (step === 3 && formData.portfolioUrl.trim().length > 0) {
      if (!/^https?:\/\/.+$/i.test(formData.portfolioUrl.trim())) {
        setFieldErrors({ portfolioUrl: 'Portfolio URL must begin with http:// or https://' });
        return false;
      }
    }

    if (step === 4) {
      const nextErrors: Record<string, string> = {};
      if (formData.desiredJobCategories.length === 0) {
        nextErrors.desiredJobCategories = 'Select at least one desired job category.';
      }
      if (formData.salaryExpectationAed.trim().length < 2) {
        nextErrors.salaryExpectationAed = 'Select a salary expectation range.';
      }
      if (formData.preferredLocation.trim().length < 2) {
        nextErrors.preferredLocation = 'Select a preferred work location.';
      }
      if (Object.keys(nextErrors).length > 0) {
        setFieldErrors(nextErrors);
        return false;
      }
    }

    return true;
  };

  const handleNextStep = () => {
    if (!validateStepBeforeNext(currentStep)) return;
    if (currentStep < 5) {
      setCurrentStep((currentStep + 1) as WizardStepIndex);
    }
  };

  const handlePrevStep = () => {
    setFieldErrors({});
    setSubmitError(null);
    if (currentStep > 0) {
      setCurrentStep((currentStep - 1) as WizardStepIndex);
    }
  };

  const handleAddEducation = async (item: Omit<DraftEducationItem, 'localId'>) => {
    if (isRegistered) {
      await addEducationEntry(user.uid, item);
      if (profile) {
        await recalculateAndSaveCompletion(user.uid, profile, {
          educationCount: educations.length + 1,
          experienceCount: experiences.length,
          skillCount: skills.length,
        });
      }
      await refreshWorkspaceData('credentials');
    } else {
      setDraftEducations((prev) => [
        ...prev,
        { ...item, localId: `draft_edu_${Date.now()}_${Math.random().toString(36).slice(2, 6)}` },
      ]);
    }
  };

  const handleRemoveEducation = async (idOrLocalId: string, isSaved: boolean) => {
    if (isSaved) {
      await deleteEducationEntry(user.uid, idOrLocalId);
      if (profile) {
        await recalculateAndSaveCompletion(user.uid, profile, {
          educationCount: Math.max(0, educations.length - 1),
          experienceCount: experiences.length,
          skillCount: skills.length,
        });
      }
      await refreshWorkspaceData('credentials');
    } else {
      setDraftEducations((prev) => prev.filter((item) => item.localId !== idOrLocalId));
    }
  };

  const handleAddExperience = async (item: Omit<DraftExperienceItem, 'localId'>) => {
    if (isRegistered) {
      await addExperienceEntry(user.uid, item);
      if (profile) {
        await recalculateAndSaveCompletion(user.uid, profile, {
          educationCount: educations.length,
          experienceCount: experiences.length + 1,
          skillCount: skills.length,
        });
      }
      await refreshWorkspaceData('credentials');
    } else {
      setDraftExperiences((prev) => [
        ...prev,
        { ...item, localId: `draft_exp_${Date.now()}_${Math.random().toString(36).slice(2, 6)}` },
      ]);
    }
  };

  const handleRemoveExperience = async (idOrLocalId: string, isSaved: boolean) => {
    if (isSaved) {
      await deleteExperienceEntry(user.uid, idOrLocalId);
      if (profile) {
        await recalculateAndSaveCompletion(user.uid, profile, {
          educationCount: educations.length,
          experienceCount: Math.max(0, experiences.length - 1),
          skillCount: skills.length,
        });
      }
      await refreshWorkspaceData('credentials');
    } else {
      setDraftExperiences((prev) => prev.filter((item) => item.localId !== idOrLocalId));
    }
  };

  const handleAddSkill = async (item: Omit<DraftSkillItem, 'localId'>) => {
    if (isRegistered) {
      await addSkillEntry(user.uid, item);
      if (profile) {
        await recalculateAndSaveCompletion(user.uid, profile, {
          educationCount: educations.length,
          experienceCount: experiences.length,
          skillCount: skills.length + 1,
        });
      }
      await refreshWorkspaceData('credentials');
    } else {
      setDraftSkills((prev) => [
        ...prev,
        { ...item, localId: `draft_skl_${Date.now()}_${Math.random().toString(36).slice(2, 6)}` },
      ]);
    }
  };

  const handleRemoveSkill = async (idOrLocalId: string, isSaved: boolean) => {
    if (isSaved) {
      await deleteSkillEntry(user.uid, idOrLocalId);
      if (profile) {
        await recalculateAndSaveCompletion(user.uid, profile, {
          educationCount: educations.length,
          experienceCount: experiences.length,
          skillCount: Math.max(0, skills.length - 1),
        });
      }
      await refreshWorkspaceData('credentials');
    } else {
      setDraftSkills((prev) => prev.filter((item) => item.localId !== idOrLocalId));
    }
  };

  const handleFinalSubmit = async () => {
    setFieldErrors({});
    setSubmitError(null);
    setSaveMessage(null);

    if (!isRegistered) {
      const payload = {
        fullName: formData.fullName,
        displayName: formData.displayName,
        email: formData.email || user.email || '',
        phoneNumber: formData.phoneNumber,
        dateOfBirth: formData.dateOfBirth,
        nationality: formData.nationality,
        currentCountry: formData.currentCountry,
        ethiopianRegion: formData.ethiopianRegion,
        currentCity: formData.currentCity,
        passportStatus: formData.passportStatus,
        portfolioUrl: formData.portfolioUrl,
        targetDubaiSector: formData.targetDubaiSector,
        desiredJobCategories: formData.desiredJobCategories,
        salaryExpectationAed: formData.salaryExpectationAed,
        preferredLocation: formData.preferredLocation,
        relocationReadiness: formData.relocationReadiness,
        availability: formData.availability,
        workAuthorizationStatus: formData.workAuthorizationStatus,
        experienceLevel: formData.experienceLevel,
        isAdultConfirmed: formData.isAdultConfirmed,
        aiProcessingConsent: formData.aiProcessingConsent,
      };

      const check = applicantRegistrationSchema.safeParse(payload);
      if (!check.success) {
        const nextErrors: Record<string, string> = {};
        for (const issue of check.error.issues) {
          const key = issue.path.join('.') || 'form';
          if (!nextErrors[key]) nextErrors[key] = issue.message;
        }
        setFieldErrors(nextErrors);
        setSubmitError(
          check.error.issues[0]?.message ?? 'Please review required fields before saving.'
        );
        return;
      }

      setSubmitting(true);
      try {
        const validated = await validateRegistrationOnServer(payload);
        await registerAdultApplicant(user.uid, validated);

        // Save any queued wizard credentials in parallel after adult profile doc exists
        await Promise.all([
          ...draftEducations.map((edu) =>
            addEducationEntry(user.uid, {
              educationCategory: edu.educationCategory,
              institution: edu.institution,
              qualification: edu.qualification,
              fieldOfStudy: edu.fieldOfStudy,
              country: edu.country,
              startDate: edu.startDate,
              graduationDate: edu.graduationDate,
              completionStatus: edu.completionStatus,
            })
          ),
          ...draftExperiences.map((exp) =>
            addExperienceEntry(user.uid, {
              employer: exp.employer,
              jobTitle: exp.jobTitle,
              industry: exp.industry,
              location: exp.location,
              startDate: exp.startDate,
              endDate: exp.endDate,
              isCurrent: exp.isCurrent,
              responsibilitiesSummary: exp.responsibilitiesSummary,
              achievements: exp.achievements,
              toolsAndSystems: exp.toolsAndSystems,
            })
          ),
          ...draftSkills.map((sk) =>
            addSkillEntry(user.uid, {
              name: sk.name,
              category: sk.category,
              proficiency: sk.proficiency,
              issuingBody: sk.issuingBody,
            })
          ),
        ]);

        if (
          draftEducations.length > 0 ||
          draftExperiences.length > 0 ||
          draftSkills.length > 0
        ) {
          await recalculateAndSaveCompletion(
            user.uid,
            {
              ...validated.sanitizedProfile,
              uid: user.uid,
              isAdultConfirmed: true,
              adultEligibilityStatus: 'verified_adult',
              aiConsentAcceptedAt: new Date().toISOString(),
              createdAt: new Date().toISOString(),
              updatedAt: new Date().toISOString(),
            },
            {
              educationCount: draftEducations.length,
              experienceCount: draftExperiences.length,
              skillCount: draftSkills.length,
            }
          );
        }

        setDraftEducations([]);
        setDraftExperiences([]);
        setDraftSkills([]);
        await refreshWorkspaceData();
        setSaveMessage('Applicant profile verified and saved to Cloud Firestore.');
        setIsEditingWizard(false);
      } catch (error) {
        const err = error as Error & { fieldErrors?: Record<string, string> };
        if (err.fieldErrors) setFieldErrors(err.fieldErrors);
        setSubmitError(err.message || 'Unable to complete registration.');
      } finally {
        setSubmitting(false);
      }
      return;
    }

    // Edit Mode Update
    const updatePayload = {
      fullName: formData.fullName,
      displayName: formData.displayName,
      email: formData.email,
      phoneNumber: formData.phoneNumber,
      nationality: formData.nationality,
      currentCountry: formData.currentCountry,
      ethiopianRegion: formData.ethiopianRegion,
      currentCity: formData.currentCity,
      passportStatus: formData.passportStatus,
      portfolioUrl: formData.portfolioUrl,
      targetDubaiSector: formData.targetDubaiSector,
      desiredJobCategories: formData.desiredJobCategories,
      salaryExpectationAed: formData.salaryExpectationAed,
      preferredLocation: formData.preferredLocation,
      relocationReadiness: formData.relocationReadiness,
      availability: formData.availability,
      workAuthorizationStatus: formData.workAuthorizationStatus,
      experienceLevel: formData.experienceLevel,
      aiProcessingConsent: Boolean(profile?.aiProcessingConsent),
    };

    const check = applicantProfileUpdateSchema.safeParse(updatePayload);
    if (!check.success) {
      const nextErrors: Record<string, string> = {};
      for (const issue of check.error.issues) {
        const key = issue.path.join('.') || 'form';
        if (!nextErrors[key]) nextErrors[key] = issue.message;
      }
      setFieldErrors(nextErrors);
      setSubmitError(check.error.issues[0]?.message ?? 'Please review the updated fields.');
      return;
    }

    setSubmitting(true);
    try {
      const validated = await validateProfileUpdateOnServer(updatePayload, {
        educationCount: educations.length,
        experienceCount: experiences.length,
        skillCount: skills.length,
      });
      await updateApplicantProfile(user.uid, validated, Boolean(profile?.portfolioUrl));
      await refreshWorkspaceData('credentials');
      setSaveMessage('Profile changes saved to Cloud Firestore.');
      setIsEditingWizard(false);
    } catch (error) {
      const err = error as Error & { fieldErrors?: Record<string, string> };
      if (err.fieldErrors) setFieldErrors(err.fieldErrors);
      setSubmitError(err.message || 'Unable to save profile updates.');
    } finally {
      setSubmitting(false);
    }
  };

  if (isRegistered && profile && !isEditingWizard) {
    const sectorLabel =
      DUBAI_SECTORS.find((s) => s.value === profile.targetDubaiSector)?.label ??
      profile.targetDubaiSector;
    const relocLabel =
      RELOCATION_READINESS_OPTIONS.find((r) => r.value === profile.relocationReadiness)?.label ??
      profile.relocationReadiness;
    const availLabel =
      AVAILABILITY_OPTIONS.find((a) => a.value === profile.availability)?.label ??
      profile.availability;
    const workAuthLabel =
      WORK_AUTHORIZATION_OPTIONS.find((w) => w.value === profile.workAuthorizationStatus)?.label ??
      profile.workAuthorizationStatus;

    return (
      <div className="space-y-6">
        {saveMessage && (
          <div
            role="status"
            aria-live="polite"
            className="bg-emerald-50 border border-emerald-200 rounded-lg p-4 text-sm text-emerald-950"
          >
            {saveMessage}
          </div>
        )}

        <div className="bg-emerald-50 border border-emerald-200 rounded-lg p-5 flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-start gap-3">
            <CheckCircle2 className="w-5 h-5 text-emerald-700 shrink-0 mt-0.5" aria-hidden="true" />
            <div className="space-y-1">
              <h2 className="text-sm font-semibold text-emerald-950">
                Adult Eligibility Verified (18+) · AI Consent Active
              </h2>
              <p className="text-xs text-emerald-900 leading-relaxed">
                Your profile is {profile.profileCompletionPercent}% complete. You can edit any step
                at any time using the 6-step profile wizard or launch AI Career Intelligence.
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => {
                setCurrentStep(0);
                setSaveMessage(null);
                setIsEditingWizard(true);
              }}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-emerald-900 bg-white border border-emerald-300 hover:bg-emerald-100 rounded-md whitespace-nowrap cursor-pointer"
            >
              <Edit3 className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Edit Profile Wizard</span>
            </button>
            <button
              type="button"
              onClick={() => onNavigate('intelligence')}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-emerald-700 hover:bg-emerald-800 rounded-md whitespace-nowrap cursor-pointer"
            >
              <span>Run AI Intelligence</span>
              <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>
        </div>

        <SectionCard
          title="Applicant Profile Overview"
          subtitle="Stored at /applicants/{uid} with zero passport numbers, ID scans, or bank details."
        >
          <dl className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-x-6 gap-y-5 text-sm">
            <div className="min-w-0">
              <dt className="text-xs text-slate-500">Full Legal Name</dt>
              <dd className="mt-1 font-medium text-slate-900 break-words">{profile.fullName}</dd>
            </div>
            <div className="min-w-0">
              <dt className="text-xs text-slate-500">Contact Email & Phone</dt>
              <dd className="mt-1 font-medium text-slate-900 tabular-nums break-all">
                {profile.email} · {profile.phoneNumber}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-slate-500">Location & Nationality</dt>
              <dd className="mt-1 font-medium text-slate-900">
                {profile.currentCity}, {profile.currentCountry} ({profile.nationality})
              </dd>
            </div>
            <div>
              <dt className="text-xs text-slate-500">Target Dubai Sector</dt>
              <dd className="mt-1 font-medium text-slate-900">{sectorLabel}</dd>
            </div>
            <div>
              <dt className="text-xs text-slate-500">Desired Job Categories</dt>
              <dd className="mt-1 font-medium text-slate-900">
                {profile.desiredJobCategories.join(' · ') || 'Not specified'}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-slate-500">Salary & Preferred Location</dt>
              <dd className="mt-1 font-medium text-slate-900">
                {profile.salaryExpectationAed} · {profile.preferredLocation}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-slate-500">Relocation & Availability</dt>
              <dd className="mt-1 font-medium text-slate-900">
                {relocLabel} · {availLabel}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-slate-500">Work Authorization</dt>
              <dd className="mt-1 font-medium text-slate-900">{workAuthLabel}</dd>
            </div>
            <div>
              <dt className="text-xs text-slate-500">Credentials & Portfolio</dt>
              <dd className="mt-1 font-medium text-slate-900 tabular-nums">
                {educations.length} education · {experiences.length} experience · {skills.length}{' '}
                skills
                {profile.portfolioUrl ? ' · Portfolio linked' : ''}
              </dd>
            </div>
          </dl>
        </SectionCard>
      </div>
    );
  }

  const activeStepMeta = WIZARD_STEPS[currentStep];
  const educationCount = isRegistered ? educations.length : draftEducations.length;
  const experienceCount = isRegistered ? experiences.length : draftExperiences.length;
  const skillCount = isRegistered ? skills.length : draftSkills.length;

  return (
    <div className="space-y-6">
      <WizardStepper
        currentStep={currentStep}
        onSelectStep={(step) => {
          setFieldErrors({});
          setSubmitError(null);
          setCurrentStep(step);
        }}
        allowFreeNavigation={isRegistered}
      />

      <SectionCard
        title={`Step ${activeStepMeta.index + 1}: ${activeStepMeta.title}`}
        subtitle={activeStepMeta.description}
        action={
          isRegistered ? (
            <button
              type="button"
              onClick={() => setIsEditingWizard(false)}
              className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-md whitespace-nowrap cursor-pointer"
            >
              Exit Edit Mode
            </button>
          ) : undefined
        }
      >
        <div className="space-y-6">
          {submitError && (
            <div
              role="alert"
              className="bg-red-50 border border-red-200 rounded-md p-4 flex items-start gap-3 text-sm text-red-900"
            >
              <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" aria-hidden="true" />
              <span>{submitError}</span>
            </div>
          )}

          {currentStep === 0 && (
            <PersonalInfoStep
              formData={formData}
              onChange={updateField}
              fieldErrors={fieldErrors}
              isEditMode={isRegistered}
              verifiedAgeYears={profile?.ageYearsAtVerification}
            />
          )}

          {currentStep === 1 && (
            <EducationStep
              isEditMode={isRegistered}
              savedEducations={educations}
              draftEducations={draftEducations}
              onAddEducation={handleAddEducation}
              onRemoveEducation={handleRemoveEducation}
            />
          )}

          {currentStep === 2 && (
            <ExperienceStep
              isEditMode={isRegistered}
              savedExperiences={experiences}
              draftExperiences={draftExperiences}
              onAddExperience={handleAddExperience}
              onRemoveExperience={handleRemoveExperience}
            />
          )}

          {currentStep === 3 && (
            <SkillsPortfolioStep
              formData={formData}
              onChange={updateField}
              fieldErrors={fieldErrors}
              isEditMode={isRegistered}
              savedSkills={skills}
              draftSkills={draftSkills}
              onAddSkill={handleAddSkill}
              onRemoveSkill={handleRemoveSkill}
            />
          )}

          {currentStep === 4 && (
            <PreferencesStep
              formData={formData}
              onChange={updateField}
              fieldErrors={fieldErrors}
            />
          )}

          {currentStep === 5 && (
            <ConsentReviewStep
              formData={formData}
              onChange={updateField}
              fieldErrors={fieldErrors}
              educationCount={educationCount}
              experienceCount={experienceCount}
              skillCount={skillCount}
              isEditMode={isRegistered}
              consentTimestamp={profile?.aiConsentAcceptedAt}
            />
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 pt-4 border-t border-slate-200">
            <button
              type="button"
              onClick={handlePrevStep}
              disabled={currentStep === 0 || submitting}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed rounded-md whitespace-nowrap cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" aria-hidden="true" />
              <span>Previous Step</span>
            </button>

            <div className="flex items-center gap-3">
              {currentStep < 5 ? (
                <button
                  type="button"
                  onClick={handleNextStep}
                  className="inline-flex items-center gap-1.5 px-5 py-2 text-sm font-medium text-white bg-emerald-700 hover:bg-emerald-800 rounded-md whitespace-nowrap cursor-pointer"
                >
                  <span>Continue</span>
                  <ArrowRight className="w-4 h-4" aria-hidden="true" />
                </button>
              ) : (
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => void handleFinalSubmit()}
                  className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium text-white bg-emerald-700 hover:bg-emerald-800 disabled:bg-slate-300 disabled:cursor-not-allowed rounded-md whitespace-nowrap cursor-pointer"
                >
                  <ShieldCheck className="w-4 h-4" aria-hidden="true" />
                  <span>
                    {submitting
                      ? 'Saving Profile...'
                      : isRegistered
                        ? 'Save Updated Profile'
                        : 'Verify 18+ & Save Profile'}
                  </span>
                </button>
              )}
            </div>
          </div>
        </div>
      </SectionCard>
    </div>
  );
}
