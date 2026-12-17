import type { User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  deleteField,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { db } from '../lib/firebase.ts';
import {
  mergeApplicantAccountSummaries,
  sanitizeApplicationForAdminMonitor,
} from '../lib/adminDashboard.ts';
import { handleFirestoreError, OperationType } from '../lib/firestoreError.ts';
import {
  jobMatchRecordInputSchema,
  jobVerificationRecordInputSchema,
  verifiedJobInputSchema,
} from '../shared/schemas.ts';
import type {
  AdminApplicantSummary,
  AdminApplicationMonitorRecord,
  ApplicantProfile,
  ApplicationStatus,
  ApplicationSubmissionChannel,
  AuditLogRecord,
  CareerMatchEvaluation,
  CvDocumentRecord,
  DubaiSector,
  EducationRecord,
  EmployerResponseType,
  ExperienceLevel,
  ExperienceRecord,
  ExtractedDubaiVacancy,
  JobApplicationRecord,
  JobMatchRecord,
  JobSource,
  JobSourceAdapterType,
  JobSourceStatus,
  JobVerificationRecord,
  JobVerificationReport,
  ProfileUpdateValidationResponse,
  RegistrationValidationResponse,
  SkillCredential,
  UserAccount,
  UserAccountStatus,
  UserRole,
  VerifiedJob,
} from '../shared/types.ts';

function toIsoString(val: unknown): string {
  if (val instanceof Timestamp) {
    return val.toDate().toISOString();
  }
  if (typeof val === 'string') {
    return val;
  }
  return new Date().toISOString();
}

export async function writeAuditLog(entry: {
  actorUid: string;
  actorRole: UserRole;
  action: string;
  targetCollection: string;
  targetId: string;
  summary: string;
}): Promise<void> {
  const id = `log_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const path = `audit_logs/${id}`;
  try {
    await setDoc(doc(db, 'audit_logs', id), {
      actorUid: entry.actorUid,
      actorRole: entry.actorRole,
      action: entry.action,
      targetCollection: entry.targetCollection,
      targetId: entry.targetId,
      summary: entry.summary,
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function syncUserAccountDoc(
  user: User,
  authProvider: 'password' | 'google.com'
): Promise<UserAccount | null> {
  const userRef = doc(db, 'users', user.uid);
  const path = `users/${user.uid}`;
  try {
    const existingSnap = await getDoc(userRef);
    const displayName = (user.displayName || user.email?.split('@')[0] || 'Applicant').slice(0, 100);
    const email = user.email || 'unknown@jobbridge-example.test';
    const nowIso = new Date().toISOString();

    if (!existingSnap.exists()) {
      await setDoc(userRef, {
        uid: user.uid,
        email,
        displayName,
        role: 'applicant',
        emailVerified: user.emailVerified,
        authProvider,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      return {
        uid: user.uid,
        email,
        displayName,
        role: 'applicant',
        accountStatus: 'active',
        emailVerified: user.emailVerified,
        authProvider,
        createdAt: nowIso,
        updatedAt: nowIso,
      };
    }

    const existingData = existingSnap.data();
    const needsUpdate =
      existingData.emailVerified !== user.emailVerified || existingData.displayName !== displayName;
    if (needsUpdate) {
      await updateDoc(userRef, {
        displayName,
        emailVerified: user.emailVerified,
        updatedAt: serverTimestamp(),
      });
    }

    return {
      uid: existingData.uid,
      email: existingData.email,
      displayName: needsUpdate ? displayName : existingData.displayName,
      role: existingData.role,
      accountStatus: existingData.accountStatus === 'suspended' ? 'suspended' : 'active',
      emailVerified: needsUpdate ? user.emailVerified : existingData.emailVerified,
      authProvider: existingData.authProvider,
      createdAt: toIsoString(existingData.createdAt),
      updatedAt: needsUpdate ? nowIso : toIsoString(existingData.updatedAt),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function fetchApplicantProfile(uid: string): Promise<ApplicantProfile | null> {
  const path = `applicants/${uid}`;
  try {
    const snap = await getDoc(doc(db, 'applicants', uid));
    if (!snap.exists()) return null;
    const d = snap.data();
    return {
      uid: d.uid,
      fullName: d.fullName,
      displayName: d.displayName,
      email: d.email,
      phoneNumber: d.phoneNumber,
      dateOfBirth: d.dateOfBirth,
      nationality: d.nationality,
      currentCountry: d.currentCountry ?? 'Ethiopia',
      ethiopianRegion: d.ethiopianRegion,
      currentCity: d.currentCity,
      passportStatus: d.passportStatus,
      ...(d.portfolioUrl ? { portfolioUrl: d.portfolioUrl } : {}),
      targetDubaiSector: d.targetDubaiSector,
      desiredJobCategories: Array.isArray(d.desiredJobCategories) ? d.desiredJobCategories : [],
      salaryExpectationAed: d.salaryExpectationAed ?? 'Negotiable per MOHRE contract',
      preferredLocation: d.preferredLocation ?? 'Dubai (Anywhere in Emirate)',
      relocationReadiness: d.relocationReadiness ?? 'flexible',
      availability: d.availability ?? 'one_month',
      workAuthorizationStatus: d.workAuthorizationStatus ?? 'requires_uae_employer_visa',
      experienceLevel: d.experienceLevel,
      isAdultConfirmed: d.isAdultConfirmed,
      ageYearsAtVerification: d.ageYearsAtVerification,
      adultEligibilityStatus: d.adultEligibilityStatus,
      aiProcessingConsent: Boolean(d.aiProcessingConsent),
      aiConsentAcceptedAt: d.aiConsentAcceptedAt ? toIsoString(d.aiConsentAcceptedAt) : toIsoString(d.createdAt),
      ...(d.aiConsentRevokedAt ? { aiConsentRevokedAt: toIsoString(d.aiConsentRevokedAt) } : {}),
      profileCompletionPercent: d.profileCompletionPercent ?? 40,
      createdAt: toIsoString(d.createdAt),
      updatedAt: toIsoString(d.updatedAt),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function registerAdultApplicant(
  uid: string,
  validated: RegistrationValidationResponse
): Promise<void> {
  const path = `applicants/${uid}`;
  const s = validated.sanitizedProfile;
  try {
    await setDoc(doc(db, 'applicants', uid), {
      uid,
      fullName: s.fullName,
      displayName: s.displayName,
      email: s.email,
      phoneNumber: s.phoneNumber,
      dateOfBirth: s.dateOfBirth,
      nationality: s.nationality,
      currentCountry: s.currentCountry,
      ethiopianRegion: s.ethiopianRegion,
      currentCity: s.currentCity,
      passportStatus: s.passportStatus,
      ...(s.portfolioUrl ? { portfolioUrl: s.portfolioUrl } : {}),
      targetDubaiSector: s.targetDubaiSector,
      desiredJobCategories: s.desiredJobCategories,
      salaryExpectationAed: s.salaryExpectationAed,
      preferredLocation: s.preferredLocation,
      relocationReadiness: s.relocationReadiness,
      availability: s.availability,
      workAuthorizationStatus: s.workAuthorizationStatus,
      experienceLevel: s.experienceLevel,
      isAdultConfirmed: true,
      ageYearsAtVerification: s.ageYearsAtVerification,
      adultEligibilityStatus: 'verified_adult',
      aiProcessingConsent: true,
      aiConsentAcceptedAt: serverTimestamp(),
      profileCompletionPercent: s.profileCompletionPercent,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    await writeAuditLog({
      actorUid: uid,
      actorRole: 'applicant',
      action: 'applicant_registered',
      targetCollection: 'applicants',
      targetId: uid,
      summary: `Adult eligibility verified (${validated.ageYears} years), AI consent granted, and profile created.`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function updateApplicantProfile(
  uid: string,
  validated: ProfileUpdateValidationResponse,
  hadExistingPortfolioUrl: boolean
): Promise<void> {
  const path = `applicants/${uid}`;
  const s = validated.sanitizedProfile;
  try {
    const updatePayload: Record<string, unknown> = {
      fullName: s.fullName,
      displayName: s.displayName,
      email: s.email,
      phoneNumber: s.phoneNumber,
      nationality: s.nationality,
      currentCountry: s.currentCountry,
      ethiopianRegion: s.ethiopianRegion,
      currentCity: s.currentCity,
      passportStatus: s.passportStatus,
      targetDubaiSector: s.targetDubaiSector,
      desiredJobCategories: s.desiredJobCategories,
      salaryExpectationAed: s.salaryExpectationAed,
      preferredLocation: s.preferredLocation,
      relocationReadiness: s.relocationReadiness,
      availability: s.availability,
      workAuthorizationStatus: s.workAuthorizationStatus,
      experienceLevel: s.experienceLevel,
      profileCompletionPercent: s.profileCompletionPercent,
      updatedAt: serverTimestamp(),
    };

    if (s.portfolioUrl) {
      updatePayload.portfolioUrl = s.portfolioUrl;
    } else if (hadExistingPortfolioUrl) {
      updatePayload.portfolioUrl = deleteField();
    }

    await updateDoc(doc(db, 'applicants', uid), updatePayload);

    await writeAuditLog({
      actorUid: uid,
      actorRole: 'applicant',
      action: 'applicant_profile_updated',
      targetCollection: 'applicants',
      targetId: uid,
      summary: `Updated applicant profile details and Dubai career preferences (${s.profileCompletionPercent}% complete).`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateAiProcessingConsent(
  uid: string,
  consent: boolean
): Promise<void> {
  const path = `applicants/${uid}`;
  try {
    const payload: Record<string, unknown> = consent
      ? {
          aiProcessingConsent: true,
          aiConsentAcceptedAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        }
      : {
          aiProcessingConsent: false,
          aiConsentRevokedAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        };

    await updateDoc(doc(db, 'applicants', uid), payload);

    await writeAuditLog({
      actorUid: uid,
      actorRole: 'applicant',
      action: consent ? 'ai_processing_consent_granted' : 'ai_processing_consent_withdrawn',
      targetCollection: 'applicants',
      targetId: uid,
      summary: consent
        ? 'Applicant re-enabled explicit AI processing consent.'
        : 'Applicant withdrew explicit AI processing consent; automated AI processing halted.',
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteAllMyApplicantData(uid: string): Promise<{ deletedCount: number }> {
  const ownedCollections = [
    'education',
    'experience',
    'skills',
    'cv_documents',
    'job_matches',
    'applications',
  ] as const;

  let deletedCount = 0;

  for (const colName of ownedCollections) {
    try {
      while (true) {
        const snap = await getDocs(
          query(collection(db, colName), where('applicantUid', '==', uid), limit(100))
        );
        if (snap.empty) break;
        const batch = writeBatch(db);
        snap.forEach((docSnap) => {
          batch.delete(docSnap.ref);
          deletedCount += 1;
        });
        await batch.commit();
        if (snap.size < 100) break;
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, colName);
    }
  }

  // Record anonymized erasure audit trail before removing applicant & user records
  await writeAuditLog({
    actorUid: uid,
    actorRole: 'applicant',
    action: 'applicant_data_erased',
    targetCollection: 'applicants',
    targetId: uid,
    summary: `Applicant exercised self-service erasure; removed ${deletedCount} credential/application record(s), profile, and account document.`,
  });

  try {
    const applicantRef = doc(db, 'applicants', uid);
    const applicantSnap = await getDoc(applicantRef);
    if (applicantSnap.exists()) {
      await deleteDoc(applicantRef);
      deletedCount += 1;
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `applicants/${uid}`);
  }

  try {
    const userRef = doc(db, 'users', uid);
    const userSnap = await getDoc(userRef);
    if (userSnap.exists()) {
      await deleteDoc(userRef);
      deletedCount += 1;
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `users/${uid}`);
  }

  return { deletedCount };
}

export async function recalculateAndSaveCompletion(
  uid: string,
  profile: ApplicantProfile,
  counts: { educationCount: number; experienceCount: number; skillCount: number }
): Promise<void> {
  let score = 35;
  if (profile.desiredJobCategories.length > 0 && profile.salaryExpectationAed.trim().length > 0) {
    score += 10;
  }
  if (profile.passportStatus === 'valid_passport') score += 5;
  if (profile.portfolioUrl) score += 5;
  if (counts.educationCount > 0) score += 15;
  if (counts.experienceCount > 0) score += 15;
  if (counts.skillCount > 0) score += 15;
  const clamped = Math.min(100, score);
  if (clamped === profile.profileCompletionPercent) return;

  try {
    await updateDoc(doc(db, 'applicants', uid), {
      profileCompletionPercent: clamped,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `applicants/${uid}`);
  }
}

export async function fetchApplicantCredentials(uid: string): Promise<{
  educations: EducationRecord[];
  experiences: ExperienceRecord[];
  skills: SkillCredential[];
  cvDocuments: CvDocumentRecord[];
  jobMatches: JobMatchRecord[];
}> {
  const educations: EducationRecord[] = [];
  const experiences: ExperienceRecord[] = [];
  const skills: SkillCredential[] = [];
  const cvDocuments: CvDocumentRecord[] = [];
  const jobMatches: JobMatchRecord[] = [];

  try {
    const eduSnap = await getDocs(
      query(collection(db, 'education'), where('applicantUid', '==', uid), limit(25))
    );
    eduSnap.forEach((docSnap) => {
      const d = docSnap.data();
      educations.push({
        id: docSnap.id,
        applicantUid: d.applicantUid,
        educationCategory: d.educationCategory,
        institution: d.institution,
        qualification: d.qualification,
        fieldOfStudy: d.fieldOfStudy,
        country: d.country,
        startDate: d.startDate,
        ...(d.graduationDate ? { graduationDate: d.graduationDate } : {}),
        completionStatus: d.completionStatus,
        createdAt: toIsoString(d.createdAt),
        updatedAt: toIsoString(d.updatedAt),
      });
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'education');
  }

  try {
    const expSnap = await getDocs(
      query(collection(db, 'experience'), where('applicantUid', '==', uid), limit(25))
    );
    expSnap.forEach((docSnap) => {
      const d = docSnap.data();
      experiences.push({
        id: docSnap.id,
        applicantUid: d.applicantUid,
        employer: d.employer,
        jobTitle: d.jobTitle,
        industry: d.industry,
        location: d.location,
        startDate: d.startDate,
        ...(d.endDate ? { endDate: d.endDate } : {}),
        isCurrent: d.isCurrent,
        responsibilitiesSummary: d.responsibilitiesSummary,
        ...(d.achievements ? { achievements: d.achievements } : {}),
        ...(Array.isArray(d.toolsAndSystems) ? { toolsAndSystems: d.toolsAndSystems } : {}),
        createdAt: toIsoString(d.createdAt),
        updatedAt: toIsoString(d.updatedAt),
      });
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'experience');
  }

  try {
    const skillSnap = await getDocs(
      query(collection(db, 'skills'), where('applicantUid', '==', uid), limit(40))
    );
    skillSnap.forEach((docSnap) => {
      const d = docSnap.data();
      skills.push({
        id: docSnap.id,
        applicantUid: d.applicantUid,
        name: d.name,
        category: d.category,
        proficiency: d.proficiency,
        ...(d.issuingBody ? { issuingBody: d.issuingBody } : {}),
        createdAt: toIsoString(d.createdAt),
        updatedAt: toIsoString(d.updatedAt),
      });
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'skills');
  }

  try {
    const cvSnap = await getDocs(
      query(collection(db, 'cv_documents'), where('applicantUid', '==', uid), limit(20))
    );
    cvSnap.forEach((docSnap) => {
      const d = docSnap.data();
      cvDocuments.push({
        id: docSnap.id,
        applicantUid: d.applicantUid,
        fileName: d.fileName,
        mimeType: d.mimeType,
        fileSizeBytes: d.fileSizeBytes,
        sourceType: d.sourceType,
        extractedTextExcerpt: d.extractedTextExcerpt,
        createdAt: toIsoString(d.createdAt),
        updatedAt: toIsoString(d.updatedAt),
      });
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'cv_documents');
  }

  try {
    const matchSnap = await getDocs(
      query(collection(db, 'job_matches'), where('applicantUid', '==', uid), limit(20))
    );
    matchSnap.forEach((docSnap) => {
      const d = docSnap.data();
      if (typeof d.skillsScore !== 'number' || typeof d.sourceUrl !== 'string') {
        return;
      }
      jobMatches.push({
        id: docSnap.id,
        applicantUid: String(d.applicantUid || ''),
        jobId: String(d.jobId || ''),
        jobTitle: String(d.jobTitle || ''),
        employerName: String(d.employerName || ''),
        salaryDisplay:
          typeof d.salaryDisplay === 'string' && d.salaryDisplay.trim().length > 0
            ? d.salaryDisplay
            : 'Undisclosed',
        mandatoryRequirements: Array.isArray(d.mandatoryRequirements)
          ? (d.mandatoryRequirements as string[])
          : [],
        requiredExperience:
          typeof d.requiredExperience === 'string' && d.requiredExperience.trim().length > 0
            ? d.requiredExperience
            : 'Not explicitly stated',
        visaStatus:
          d.visaStatus === 'confirmed' || d.visaStatus === 'rejected' ? d.visaStatus : 'unknown',
        nationalityStatus:
          d.nationalityStatus === 'confirmed' || d.nationalityStatus === 'restricted'
            ? d.nationalityStatus
            : 'unknown',
        vacancyVerificationStatus:
          typeof d.vacancyVerificationStatus === 'string' &&
          d.vacancyVerificationStatus.trim().length > 0
            ? d.vacancyVerificationStatus
            : 'Directory Verified',
        sourceUrl: String(d.sourceUrl || ''),
        officialApplicationUrl: String(d.officialApplicationUrl || d.sourceUrl || ''),
        sourceEvidence: String(d.sourceEvidence || ''),
        lastCheckedAt: String(d.lastCheckedAt || toIsoString(d.updatedAt)),
        totalScore: Number(d.totalScore ?? 0),
        skillsScore: Number(d.skillsScore ?? 0),
        experienceScore: Number(d.experienceScore ?? 0),
        educationCertificationsScore: Number(d.educationCertificationsScore ?? 0),
        industryDutiesScore: Number(d.industryDutiesScore ?? 0),
        languageDigitalScore: Number(d.languageDigitalScore ?? 0),
        salaryPreferencesScore: Number(d.salaryPreferencesScore ?? 0),
        hardEligibilityStatus:
          (d.hardEligibilityStatus as JobMatchRecord['hardEligibilityStatus']) ||
          'eligible_with_uncertainties',
        eligibilityLabel: String(d.eligibilityLabel || 'Unverified Eligibility — Not Approved'),
        vocationalDegreeExemptionApplied: Boolean(d.vocationalDegreeExemptionApplied),
        ...(typeof d.rankPosition === 'number' ? { rankPosition: d.rankPosition } : {}),
        relevantApplicantQualifications: Array.isArray(d.relevantApplicantQualifications)
          ? (d.relevantApplicantQualifications as string[])
          : [],
        matchingExperience: Array.isArray(d.matchingExperience)
          ? (d.matchingExperience as string[])
          : [],
        matchingSkills: Array.isArray(d.matchingSkills) ? (d.matchingSkills as string[]) : [],
        missingRequirements: Array.isArray(d.missingRequirements)
          ? (d.missingRequirements as string[])
          : [],
        potentialWeaknesses: Array.isArray(d.potentialWeaknesses)
          ? (d.potentialWeaknesses as string[])
          : [],
        eligibilityUncertainties: Array.isArray(d.eligibilityUncertainties)
          ? (d.eligibilityUncertainties as string[])
          : [],
        recommendation: String(d.recommendation || ''),
        matchedAt: String(d.matchedAt || toIsoString(d.updatedAt)),
        createdAt: toIsoString(d.createdAt),
        updatedAt: toIsoString(d.updatedAt),
      });
    });
    jobMatches.sort((a, b) => (a.rankPosition ?? 99) - (b.rankPosition ?? 99) || b.totalScore - a.totalScore);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'job_matches');
  }

  return { educations, experiences, skills, cvDocuments, jobMatches };
}

export async function addEducationEntry(
  uid: string,
  entry: Omit<EducationRecord, 'id' | 'applicantUid' | 'createdAt' | 'updatedAt'>
): Promise<void> {
  const id = `edu_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  const path = `education/${id}`;
  try {
    await setDoc(doc(db, 'education', id), {
      applicantUid: uid,
      educationCategory: entry.educationCategory,
      institution: entry.institution,
      qualification: entry.qualification,
      fieldOfStudy: entry.fieldOfStudy,
      country: entry.country,
      startDate: entry.startDate,
      ...(entry.graduationDate ? { graduationDate: entry.graduationDate } : {}),
      completionStatus: entry.completionStatus,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await writeAuditLog({
      actorUid: uid,
      actorRole: 'applicant',
      action: 'education_added',
      targetCollection: 'education',
      targetId: id,
      summary: `Added ${entry.educationCategory} qualification (${entry.qualification}) at ${entry.institution}.`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateEducationEntry(
  uid: string,
  id: string,
  entry: Omit<EducationRecord, 'id' | 'applicantUid' | 'createdAt' | 'updatedAt'>,
  hadGraduationDate: boolean
): Promise<void> {
  const path = `education/${id}`;
  try {
    const payload: Record<string, unknown> = {
      educationCategory: entry.educationCategory,
      institution: entry.institution,
      qualification: entry.qualification,
      fieldOfStudy: entry.fieldOfStudy,
      country: entry.country,
      startDate: entry.startDate,
      completionStatus: entry.completionStatus,
      updatedAt: serverTimestamp(),
    };
    if (entry.graduationDate) {
      payload.graduationDate = entry.graduationDate;
    } else if (hadGraduationDate) {
      payload.graduationDate = deleteField();
    }
    await updateDoc(doc(db, 'education', id), payload);
    await writeAuditLog({
      actorUid: uid,
      actorRole: 'applicant',
      action: 'education_updated',
      targetCollection: 'education',
      targetId: id,
      summary: `Updated ${entry.qualification} at ${entry.institution}.`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteEducationEntry(uid: string, id: string): Promise<void> {
  const path = `education/${id}`;
  try {
    await deleteDoc(doc(db, 'education', id));
    await writeAuditLog({
      actorUid: uid,
      actorRole: 'applicant',
      action: 'education_deleted',
      targetCollection: 'education',
      targetId: id,
      summary: `Removed education record ${id}.`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function addExperienceEntry(
  uid: string,
  entry: Omit<ExperienceRecord, 'id' | 'applicantUid' | 'createdAt' | 'updatedAt'>
): Promise<void> {
  const id = `exp_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  const path = `experience/${id}`;
  try {
    await setDoc(doc(db, 'experience', id), {
      applicantUid: uid,
      employer: entry.employer,
      jobTitle: entry.jobTitle,
      industry: entry.industry,
      location: entry.location,
      startDate: entry.startDate,
      ...(entry.endDate ? { endDate: entry.endDate } : {}),
      isCurrent: entry.isCurrent,
      responsibilitiesSummary: entry.responsibilitiesSummary,
      ...(entry.achievements ? { achievements: entry.achievements } : {}),
      ...(entry.toolsAndSystems && entry.toolsAndSystems.length > 0
        ? { toolsAndSystems: entry.toolsAndSystems }
        : {}),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await writeAuditLog({
      actorUid: uid,
      actorRole: 'applicant',
      action: 'experience_added',
      targetCollection: 'experience',
      targetId: id,
      summary: `Added work experience as ${entry.jobTitle} at ${entry.employer}.`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateExperienceEntry(
  uid: string,
  id: string,
  entry: Omit<ExperienceRecord, 'id' | 'applicantUid' | 'createdAt' | 'updatedAt'>,
  existingFlags: { hasEndDate: boolean; hasAchievements: boolean; hasTools: boolean }
): Promise<void> {
  const path = `experience/${id}`;
  try {
    const payload: Record<string, unknown> = {
      employer: entry.employer,
      jobTitle: entry.jobTitle,
      industry: entry.industry,
      location: entry.location,
      startDate: entry.startDate,
      isCurrent: entry.isCurrent,
      responsibilitiesSummary: entry.responsibilitiesSummary,
      updatedAt: serverTimestamp(),
    };
    if (entry.endDate) {
      payload.endDate = entry.endDate;
    } else if (existingFlags.hasEndDate) {
      payload.endDate = deleteField();
    }
    if (entry.achievements) {
      payload.achievements = entry.achievements;
    } else if (existingFlags.hasAchievements) {
      payload.achievements = deleteField();
    }
    if (entry.toolsAndSystems && entry.toolsAndSystems.length > 0) {
      payload.toolsAndSystems = entry.toolsAndSystems;
    } else if (existingFlags.hasTools) {
      payload.toolsAndSystems = deleteField();
    }

    await updateDoc(doc(db, 'experience', id), payload);
    await writeAuditLog({
      actorUid: uid,
      actorRole: 'applicant',
      action: 'experience_updated',
      targetCollection: 'experience',
      targetId: id,
      summary: `Updated work experience ${entry.jobTitle} at ${entry.employer}.`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteExperienceEntry(uid: string, id: string): Promise<void> {
  const path = `experience/${id}`;
  try {
    await deleteDoc(doc(db, 'experience', id));
    await writeAuditLog({
      actorUid: uid,
      actorRole: 'applicant',
      action: 'experience_deleted',
      targetCollection: 'experience',
      targetId: id,
      summary: `Removed experience record ${id}.`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function addSkillEntry(
  uid: string,
  entry: Omit<SkillCredential, 'id' | 'applicantUid' | 'createdAt' | 'updatedAt'>
): Promise<void> {
  const id = `skl_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  const path = `skills/${id}`;
  try {
    await setDoc(doc(db, 'skills', id), {
      applicantUid: uid,
      name: entry.name,
      category: entry.category,
      proficiency: entry.proficiency,
      ...(entry.issuingBody ? { issuingBody: entry.issuingBody } : {}),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await writeAuditLog({
      actorUid: uid,
      actorRole: 'applicant',
      action: 'skill_added',
      targetCollection: 'skills',
      targetId: id,
      summary: `Added ${entry.category} skill ${entry.name} (${entry.proficiency}).`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function deleteSkillEntry(uid: string, id: string): Promise<void> {
  const path = `skills/${id}`;
  try {
    await deleteDoc(doc(db, 'skills', id));
    await writeAuditLog({
      actorUid: uid,
      actorRole: 'applicant',
      action: 'skill_deleted',
      targetCollection: 'skills',
      targetId: id,
      summary: `Removed skill record ${id}.`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function addCvMetadataEntry(
  uid: string,
  entry: Omit<CvDocumentRecord, 'id' | 'applicantUid' | 'createdAt' | 'updatedAt'>
): Promise<string> {
  const id = `cv_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  const path = `cv_documents/${id}`;
  try {
    await setDoc(doc(db, 'cv_documents', id), {
      applicantUid: uid,
      fileName: entry.fileName,
      mimeType: entry.mimeType,
      fileSizeBytes: entry.fileSizeBytes,
      sourceType: entry.sourceType,
      ...(entry.extractedTextExcerpt ? { extractedTextExcerpt: entry.extractedTextExcerpt } : {}),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await writeAuditLog({
      actorUid: uid,
      actorRole: 'applicant',
      action: 'cv_metadata_registered',
      targetCollection: 'cv_documents',
      targetId: id,
      summary: `Recorded CV metadata for ${entry.fileName} without Cloud Storage.`,
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

function mapVerifiedJobDoc(docSnap: { id: string; data: () => Record<string, unknown> }): VerifiedJob {
  const d = docSnap.data();
  const fallbackUrl = typeof d.sourceUrl === 'string' ? d.sourceUrl : 'https://mohre.gov.ae';
  return {
    id: docSnap.id,
    title: String(d.title || ''),
    employerName: String(d.employerName || ''),
    emirate: 'Dubai',
    location: typeof d.location === 'string' ? d.location : 'Dubai, UAE',
    sector: d.sector as VerifiedJob['sector'],
    sourceId: String(d.sourceId || ''),
    sourceName: typeof d.sourceName === 'string' ? d.sourceName : 'Verified Source',
    discoveryAdapter:
      (d.discoveryAdapter as VerifiedJob['discoveryAdapter']) || 'admin_imported_url',
    verificationStatus: d.verificationStatus as VerifiedJob['verificationStatus'],
    mohreLicenseRef: String(d.mohreLicenseRef || 'PENDING-REVIEW'),
    sourceUrl: fallbackUrl,
    officialApplicationUrl:
      typeof d.officialApplicationUrl === 'string' ? d.officialApplicationUrl : fallbackUrl,
    description:
      typeof d.description === 'string' ? d.description : 'Official Dubai vacancy listing.',
    mandatoryRequirements: Array.isArray(d.mandatoryRequirements)
      ? (d.mandatoryRequirements as string[])
      : [],
    preferredQualifications: Array.isArray(d.preferredQualifications)
      ? (d.preferredQualifications as string[])
      : [],
    experienceRequirements:
      typeof d.experienceRequirements === 'string'
        ? d.experienceRequirements
        : 'Per official listing',
    ...(typeof d.salaryAedRange === 'string' ? { salaryAedRange: d.salaryAedRange } : {}),
    ...(typeof d.postingDate === 'string' ? { postingDate: d.postingDate } : {}),
    ...(typeof d.closingDate === 'string' ? { closingDate: d.closingDate } : {}),
    ...(Array.isArray(d.requiredSkills) ? { requiredSkills: d.requiredSkills as string[] } : {}),
    sourceEvidence:
      typeof d.sourceEvidence === 'string'
        ? d.sourceEvidence
        : `Verified source URL: ${fallbackUrl}`,
    ...(typeof d.healthcareLicensingCheck === 'string'
      ? { healthcareLicensingCheck: d.healthcareLicensingCheck }
      : {}),
    lastCheckedAt:
      typeof d.lastCheckedAt === 'string' ? d.lastCheckedAt : toIsoString(d.updatedAt),
    createdByUid: String(d.createdByUid || ''),
    createdAt: toIsoString(d.createdAt),
    updatedAt: toIsoString(d.updatedAt),
  };
}

export async function fetchVerifiedJobs(): Promise<VerifiedJob[]> {
  try {
    const q = query(
      collection(db, 'jobs'),
      where('verificationStatus', '==', 'verified'),
      orderBy('createdAt', 'desc'),
      limit(30)
    );
    const snap = await getDocs(q);
    return snap.docs.map((docSnap) => mapVerifiedJobDoc(docSnap));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'jobs');
  }
}

export async function fetchApplicantUnderReviewJobs(uid: string): Promise<VerifiedJob[]> {
  try {
    const q = query(
      collection(db, 'jobs'),
      where('createdByUid', '==', uid),
      where('verificationStatus', '==', 'under_review'),
      limit(25)
    );
    const snap = await getDocs(q);
    return snap.docs.map((docSnap) => mapVerifiedJobDoc(docSnap));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'jobs');
  }
}

export async function fetchAllJobsForAdmin(): Promise<VerifiedJob[]> {
  try {
    const q = query(collection(db, 'jobs'), orderBy('createdAt', 'desc'), limit(50));
    const snap = await getDocs(q);
    return snap.docs.map((docSnap) => mapVerifiedJobDoc(docSnap));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'jobs');
  }
}

export async function saveDiscoveredJobToFirestore(params: {
  uid: string;
  isAdmin: boolean;
  vacancy: ExtractedDubaiVacancy;
  mohreLicenseRef?: string;
  verificationStatus?: 'verified' | 'under_review';
}): Promise<string> {
  const { uid, isAdmin, vacancy } = params;
  const targetStatus: 'verified' | 'under_review' =
    isAdmin && params.verificationStatus === 'verified' ? 'verified' : 'under_review';

  const normalizedInput = {
    title: vacancy.title.slice(0, 140),
    employerName: vacancy.employerName.slice(0, 140),
    emirate: 'Dubai' as const,
    location: vacancy.location.slice(0, 120),
    sector: vacancy.sector,
    sourceId: vacancy.sourceId,
    sourceName: vacancy.sourceName.slice(0, 140),
    discoveryAdapter: vacancy.discoveryAdapter,
    verificationStatus: targetStatus,
    mohreLicenseRef: (params.mohreLicenseRef?.trim() || 'PENDING-VERIFY').slice(0, 80),
    sourceUrl: vacancy.sourceUrl.slice(0, 400),
    officialApplicationUrl: vacancy.officialApplicationUrl.slice(0, 400),
    description: vacancy.description.slice(0, 4000),
    mandatoryRequirements: vacancy.mandatoryRequirements.slice(0, 20),
    preferredQualifications: vacancy.preferredQualifications.slice(0, 20),
    experienceRequirements: vacancy.experienceRequirements.slice(0, 300),
    ...(vacancy.salaryAedRange ? { salaryAedRange: vacancy.salaryAedRange.slice(0, 80) } : {}),
    ...(vacancy.postingDate ? { postingDate: vacancy.postingDate.slice(0, 40) } : {}),
    ...(vacancy.closingDate ? { closingDate: vacancy.closingDate.slice(0, 40) } : {}),
    ...(vacancy.requiredSkills.length > 0
      ? { requiredSkills: vacancy.requiredSkills.slice(0, 20) }
      : {}),
    sourceEvidence: vacancy.sourceEvidence.slice(0, 600),
    ...(vacancy.healthcareLicensingCheck
      ? { healthcareLicensingCheck: vacancy.healthcareLicensingCheck.slice(0, 300) }
      : {}),
    lastCheckedAt: vacancy.lastCheckedAt,
  };

  const validated = verifiedJobInputSchema.safeParse(normalizedInput);
  if (!validated.success) {
    throw new Error(validated.error.issues[0]?.message || 'Invalid extracted vacancy payload.');
  }

  const jobId = `job_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  const path = `jobs/${jobId}`;

  try {
    await setDoc(doc(db, 'jobs', jobId), {
      ...validated.data,
      createdByUid: uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await writeAuditLog({
      actorUid: uid,
      actorRole: isAdmin ? 'admin' : 'applicant',
      action: targetStatus === 'verified' ? 'job_verified_imported' : 'job_discovered_saved',
      targetCollection: 'jobs',
      targetId: jobId,
      summary: `Saved discovered vacancy "${validated.data.title}" (${validated.data.employerName}) with status ${targetStatus}.`,
    });
    return jobId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateVerifiedJobStatus(
  adminUid: string,
  jobId: string,
  verificationStatus: 'verified' | 'under_review' | 'archived',
  mohreLicenseRef?: string
): Promise<void> {
  const path = `jobs/${jobId}`;
  try {
    const payload: Record<string, unknown> = {
      verificationStatus,
      updatedAt: serverTimestamp(),
    };
    if (mohreLicenseRef && mohreLicenseRef.trim().length >= 3) {
      payload.mohreLicenseRef = mohreLicenseRef.trim().slice(0, 80);
    }
    await updateDoc(doc(db, 'jobs', jobId), payload);
    await writeAuditLog({
      actorUid: adminUid,
      actorRole: 'admin',
      action: 'job_verification_status_updated',
      targetCollection: 'jobs',
      targetId: jobId,
      summary: `Updated vacancy ${jobId} verificationStatus to ${verificationStatus}.`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

function normalizeStoredApplicationStatus(raw: unknown): ApplicationStatus {
  if (raw === 'draft') return 'prepared';
  if (raw === 'approved_by_applicant') return 'approved';
  if (raw === 'interview') return 'interview_invited';
  if (
    raw === 'prepared' ||
    raw === 'awaiting_approval' ||
    raw === 'approved' ||
    raw === 'submitted' ||
    raw === 'submission_failed' ||
    raw === 'interview_invited' ||
    raw === 'rejected' ||
    raw === 'withdrawn'
  ) {
    return raw;
  }
  return 'prepared';
}

export async function fetchApplicantApplications(uid: string): Promise<JobApplicationRecord[]> {
  try {
    const q = query(
      collection(db, 'applications'),
      where('applicantUid', '==', uid),
      limit(30)
    );
    const snap = await getDocs(q);
    return snap.docs.map((docSnap) => {
      const d = docSnap.data();
      return {
        id: docSnap.id,
        applicantUid: d.applicantUid,
        jobId: d.jobId,
        jobTitle: d.jobTitle,
        employerName: d.employerName,
        ...(typeof d.jobSector === 'string'
          ? { jobSector: d.jobSector as VerifiedJob['sector'] }
          : {}),
        ...(typeof d.officialApplicationUrl === 'string'
          ? { officialApplicationUrl: d.officialApplicationUrl }
          : {}),
        status: normalizeStoredApplicationStatus(d.status),
        applicantApproved: Boolean(d.applicantApproved),
        applicantApprovedAt: d.applicantApprovedAt ? toIsoString(d.applicantApprovedAt) : undefined,
        compatibilityScore: Number(d.compatibilityScore ?? 0),
        ...(typeof d.cvDocumentId === 'string' ? { cvDocumentId: d.cvDocumentId } : {}),
        ...(typeof d.cvDocumentTitle === 'string' ? { cvDocumentTitle: d.cvDocumentTitle } : {}),
        ...(typeof d.cvSummarySnapshot === 'string' ? { cvSummarySnapshot: d.cvSummarySnapshot } : {}),
        ...(typeof d.coverLetterSummary === 'string' ? { coverLetterSummary: d.coverLetterSummary } : {}),
        ...(typeof d.sharedAnswersText === 'string' ? { sharedAnswersText: d.sharedAnswersText } : {}),
        ...(typeof d.sharedApplicantSummary === 'string'
          ? { sharedApplicantSummary: d.sharedApplicantSummary }
          : {}),
        ...(typeof d.attachedDocumentsSummary === 'string'
          ? { attachedDocumentsSummary: d.attachedDocumentsSummary }
          : {}),
        ...(typeof d.requiredFieldsValidated === 'boolean'
          ? { requiredFieldsValidated: d.requiredFieldsValidated }
          : {}),
        ...(typeof d.submissionChannel === 'string'
          ? { submissionChannel: d.submissionChannel as ApplicationSubmissionChannel }
          : {}),
        ...(typeof d.applicationReferenceNumber === 'string'
          ? { applicationReferenceNumber: d.applicationReferenceNumber }
          : {}),
        ...(typeof d.confirmedSubmittedAt === 'string'
          ? { confirmedSubmittedAt: d.confirmedSubmittedAt }
          : {}),
        ...(typeof d.submissionOutcomeNote === 'string'
          ? { submissionOutcomeNote: d.submissionOutcomeNote }
          : {}),
        ...(typeof d.applicantNotes === 'string' ? { applicantNotes: d.applicantNotes } : {}),
        ...(Array.isArray(d.employerResponseNotes)
          ? { employerResponseNotes: d.employerResponseNotes as string[] }
          : {}),
        createdAt: toIsoString(d.createdAt),
        updatedAt: toIsoString(d.updatedAt),
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'applications');
  }
}

export async function fetchJobSources(isAdmin: boolean): Promise<JobSource[]> {
  try {
    const q = isAdmin
      ? query(collection(db, 'job_sources'), limit(30))
      : query(collection(db, 'job_sources'), where('status', '==', 'active'), limit(30));
    const snap = await getDocs(q);
    return snap.docs.map((docSnap) => {
      const d = docSnap.data();
      return {
        id: docSnap.id,
        name: d.name,
        domain: d.domain,
        licensingAuthority: d.licensingAuthority,
        status: d.status,
        ...(d.adapterType ? { adapterType: d.adapterType as JobSourceAdapterType } : {}),
        ...(d.feedOrCareerUrl ? { feedOrCareerUrl: d.feedOrCareerUrl } : {}),
        createdByUid: d.createdByUid,
        createdAt: toIsoString(d.createdAt),
        updatedAt: toIsoString(d.updatedAt),
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'job_sources');
  }
}

export async function createAdminJobSource(
  adminUid: string,
  input: {
    name: string;
    domain: string;
    licensingAuthority: string;
    status: JobSourceStatus;
    adapterType?: JobSourceAdapterType;
    feedOrCareerUrl?: string;
  }
): Promise<void> {
  const id = `src_${Date.now()}`;
  const path = `job_sources/${id}`;
  try {
    await setDoc(doc(db, 'job_sources', id), {
      name: input.name,
      domain: input.domain,
      licensingAuthority: input.licensingAuthority,
      status: input.status,
      ...(input.adapterType ? { adapterType: input.adapterType } : {}),
      ...(input.feedOrCareerUrl ? { feedOrCareerUrl: input.feedOrCareerUrl } : {}),
      createdByUid: adminUid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await writeAuditLog({
      actorUid: adminUid,
      actorRole: 'admin',
      action: 'job_source_created',
      targetCollection: 'job_sources',
      targetId: id,
      summary: `Registered verified recruitment source: ${input.name} (${input.domain}).`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateAdminJobSourceStatus(
  adminUid: string,
  sourceId: string,
  status: JobSourceStatus
): Promise<void> {
  const path = `job_sources/${sourceId}`;
  try {
    await updateDoc(doc(db, 'job_sources', sourceId), {
      status,
      updatedAt: serverTimestamp(),
    });
    await writeAuditLog({
      actorUid: adminUid,
      actorRole: 'admin',
      action: 'job_source_status_updated',
      targetCollection: 'job_sources',
      targetId: sourceId,
      summary: `Updated job source ${sourceId} status to ${status}.`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function fetchAuditLogs(uid: string, isAdmin: boolean): Promise<AuditLogRecord[]> {
  try {
    const q = isAdmin
      ? query(collection(db, 'audit_logs'), orderBy('createdAt', 'desc'), limit(80))
      : query(
          collection(db, 'audit_logs'),
          where('actorUid', '==', uid),
          orderBy('createdAt', 'desc'),
          limit(25)
        );
    const snap = await getDocs(q);
    return snap.docs.map((docSnap) => {
      const d = docSnap.data();
      return {
        id: docSnap.id,
        actorUid: d.actorUid,
        actorRole: d.actorRole,
        action: d.action,
        targetCollection: d.targetCollection,
        targetId: d.targetId,
        summary: d.summary,
        createdAt: toIsoString(d.createdAt),
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'audit_logs');
  }
}

export async function saveJobVerificationAuditRecord(params: {
  uid: string;
  isAdmin: boolean;
  jobId: string;
  report: JobVerificationReport;
}): Promise<JobVerificationRecord> {
  const { uid, isAdmin, jobId, report } = params;
  const officialAppUrl = (report.officialApplicationUrl || report.originalSourceUrl).slice(0, 400);

  const eduSummaryRaw =
    report.educationRequirementCheck.statedEducationRequirements.length > 0
      ? report.educationRequirementCheck.statedEducationRequirements.join('; ')
      : report.educationRequirementCheck.detail;

  const expSummaryRaw =
    report.experienceRequirementCheck.statedExperienceRequirement ||
    report.experienceRequirementCheck.detail;

  const highlightsRaw = [
    `Evidence tier: ${report.evidenceSourceTier}`,
    report.employerCheck.detail,
    report.listingActiveCheck.detail,
    report.overseasApplicationsCheck.detail,
    report.nationalityEligibilityCheck.detail,
    report.visaSponsorshipCheck.detail,
    report.employerCheck.nameImpersonationWarning,
  ]
    .filter((item): item is string => typeof item === 'string' && item.trim().length >= 2)
    .map((item) => item.trim().slice(0, 240))
    .slice(0, 8);

  const candidatePayload = {
    jobId,
    statedEmployerName: report.statedEmployerName.slice(0, 140),
    vacancyTitle: report.vacancyTitle.slice(0, 140),
    originalSourceUrl: report.originalSourceUrl.slice(0, 400),
    officialApplicationUrl: officialAppUrl,
    evidenceSourceTier: report.evidenceSourceTier,
    directEmployerEvidence: report.directEmployerEvidence,
    pageFetchOutcome: report.pageFetchOutcome,
    websiteRestrictionEncountered: report.websiteRestrictionEncountered,
    overallVerdict: report.overallVerdict,
    employerStatus: report.employerCheck.status,
    titleStatus: report.jobTitleCheck.status,
    locationStatus: report.locationCheck.status,
    listingActiveStatus: report.listingActiveCheck.status,
    overseasApplicationsStatus: report.overseasApplicationsCheck.status,
    nationalityEligibilityStatus: report.nationalityEligibilityCheck.status,
    ethiopianEligibilityStatus:
      report.nationalityEligibilityCheck.ethiopianApplicantEligibilityStatus,
    visaSponsorshipStatus: report.visaSponsorshipCheck.status,
    ...(report.postingDate ? { postingDate: report.postingDate.slice(0, 40) } : {}),
    ...(report.closingDate ? { closingDate: report.closingDate.slice(0, 40) } : {}),
    educationSummary: (eduSummaryRaw || 'Not stated').slice(0, 400),
    experienceSummary: (expSummaryRaw || 'Not stated').slice(0, 400),
    verdictSummary: report.verdictSummary.slice(0, 500),
    evidenceHighlights: highlightsRaw,
    lastVerifiedAt: report.lastVerifiedAt.slice(0, 40),
  };

  const validated = jobVerificationRecordInputSchema.safeParse(candidatePayload);
  if (!validated.success) {
    throw new Error(
      validated.error.issues[0]?.message || 'Invalid verification audit record payload.'
    );
  }

  const verificationId = `ver_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  const path = `job_verifications/${verificationId}`;
  const verifiedByRole: UserRole = isAdmin ? 'admin' : 'applicant';

  try {
    await setDoc(doc(db, 'job_verifications', verificationId), {
      ...validated.data,
      verifiedByUid: uid,
      verifiedByRole,
      createdAt: serverTimestamp(),
    });

    await writeAuditLog({
      actorUid: uid,
      actorRole: verifiedByRole,
      action: 'job_verification_audited',
      targetCollection: 'job_verifications',
      targetId: verificationId,
      summary: `12-point verification (${validated.data.overallVerdict}) recorded for "${validated.data.vacancyTitle}" (${validated.data.evidenceSourceTier}).`,
    });

    return {
      id: verificationId,
      ...validated.data,
      verifiedByUid: uid,
      verifiedByRole,
      createdAt: validated.data.lastVerifiedAt,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function fetchJobVerifications(
  uid: string,
  isAdmin: boolean
): Promise<JobVerificationRecord[]> {
  try {
    const q = isAdmin
      ? query(collection(db, 'job_verifications'), orderBy('createdAt', 'desc'), limit(40))
      : query(
          collection(db, 'job_verifications'),
          where('verifiedByUid', '==', uid),
          limit(30)
        );
    const snap = await getDocs(q);
    const items: JobVerificationRecord[] = snap.docs.map((docSnap) => {
      const d = docSnap.data();
      return {
        id: docSnap.id,
        jobId: String(d.jobId || ''),
        verifiedByUid: String(d.verifiedByUid || ''),
        verifiedByRole: (d.verifiedByRole as UserRole) || 'applicant',
        statedEmployerName: String(d.statedEmployerName || ''),
        vacancyTitle: String(d.vacancyTitle || ''),
        originalSourceUrl: String(d.originalSourceUrl || ''),
        officialApplicationUrl: String(d.officialApplicationUrl || ''),
        evidenceSourceTier: d.evidenceSourceTier as JobVerificationRecord['evidenceSourceTier'],
        directEmployerEvidence: Boolean(d.directEmployerEvidence),
        pageFetchOutcome: d.pageFetchOutcome as JobVerificationRecord['pageFetchOutcome'],
        websiteRestrictionEncountered: Boolean(d.websiteRestrictionEncountered),
        overallVerdict: d.overallVerdict as JobVerificationRecord['overallVerdict'],
        employerStatus: d.employerStatus as JobVerificationRecord['employerStatus'],
        titleStatus: d.titleStatus as JobVerificationRecord['titleStatus'],
        locationStatus: d.locationStatus as JobVerificationRecord['locationStatus'],
        listingActiveStatus: d.listingActiveStatus as JobVerificationRecord['listingActiveStatus'],
        overseasApplicationsStatus:
          d.overseasApplicationsStatus as JobVerificationRecord['overseasApplicationsStatus'],
        nationalityEligibilityStatus:
          d.nationalityEligibilityStatus as JobVerificationRecord['nationalityEligibilityStatus'],
        ethiopianEligibilityStatus:
          d.ethiopianEligibilityStatus as JobVerificationRecord['ethiopianEligibilityStatus'],
        visaSponsorshipStatus:
          d.visaSponsorshipStatus as JobVerificationRecord['visaSponsorshipStatus'],
        ...(typeof d.postingDate === 'string' ? { postingDate: d.postingDate } : {}),
        ...(typeof d.closingDate === 'string' ? { closingDate: d.closingDate } : {}),
        educationSummary: String(d.educationSummary || ''),
        experienceSummary: String(d.experienceSummary || ''),
        verdictSummary: String(d.verdictSummary || ''),
        evidenceHighlights: Array.isArray(d.evidenceHighlights)
          ? (d.evidenceHighlights as string[])
          : [],
        lastVerifiedAt: String(d.lastVerifiedAt || toIsoString(d.createdAt)),
        createdAt: toIsoString(d.createdAt),
      };
    });
    items.sort((a, b) => b.lastVerifiedAt.localeCompare(a.lastVerifiedAt));
    return items;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'job_verifications');
  }
}

export async function saveCareerMatchesToFirestore(params: {
  uid: string;
  evaluations: Array<CareerMatchEvaluation & { rank?: number }>;
}): Promise<number> {
  const { uid, evaluations } = params;
  const validatedEntries = evaluations.map((item) => {
    const candidate = {
      jobId: item.jobId,
      jobTitle: item.evidenceLinks.jobTitle.slice(0, 140),
      employerName: item.evidenceLinks.employerName.slice(0, 140),
      salaryDisplay: (item.evidenceLinks.salaryDisplay || 'Undisclosed').slice(0, 80),
      mandatoryRequirements: (item.evidenceLinks.mandatoryRequirements ?? []).slice(0, 20),
      requiredExperience: (
        item.evidenceLinks.requiredExperience || 'Not explicitly stated'
      ).slice(0, 300),
      visaStatus: item.evidenceLinks.visaStatus,
      nationalityStatus: item.evidenceLinks.nationalityStatus,
      vacancyVerificationStatus: (
        item.evidenceLinks.vacancyVerificationStatus || 'Directory Verified'
      ).slice(0, 120),
      sourceUrl: item.evidenceLinks.sourceUrl.slice(0, 400),
      officialApplicationUrl: item.evidenceLinks.officialApplicationUrl.slice(0, 400),
      sourceEvidence: item.evidenceLinks.sourceEvidence.slice(0, 600),
      lastCheckedAt: item.evidenceLinks.lastCheckedAt.slice(0, 40),
      totalScore: item.scoreBreakdown.totalScore,
      skillsScore: item.scoreBreakdown.skillsScore,
      experienceScore: item.scoreBreakdown.experienceScore,
      educationCertificationsScore: item.scoreBreakdown.educationCertificationsScore,
      industryDutiesScore: item.scoreBreakdown.industryDutiesScore,
      languageDigitalScore: item.scoreBreakdown.languageDigitalScore,
      salaryPreferencesScore: item.scoreBreakdown.salaryPreferencesScore,
      hardEligibilityStatus: item.hardEligibilityStatus,
      eligibilityLabel: item.eligibilityLabel.slice(0, 120),
      vocationalDegreeExemptionApplied: item.vocationalDegreeExemptionApplied,
      ...(typeof item.rank === 'number' && item.rank >= 1 && item.rank <= 10
        ? { rankPosition: item.rank }
        : {}),
      relevantApplicantQualifications: item.explanation.relevantApplicantQualifications.slice(0, 10),
      matchingExperience: item.explanation.matchingExperience.slice(0, 10),
      matchingSkills: item.explanation.matchingSkills.slice(0, 20),
      missingRequirements: item.explanation.missingRequirements.slice(0, 15),
      potentialWeaknesses: item.explanation.potentialWeaknesses.slice(0, 10),
      eligibilityUncertainties: item.explanation.eligibilityUncertainties.slice(0, 10),
      recommendation: item.explanation.recommendation.slice(0, 500),
      matchedAt: item.evaluatedAt.slice(0, 40),
    };

    const validated = jobMatchRecordInputSchema.safeParse(candidate);
    if (!validated.success) {
      throw new Error(validated.error.issues[0]?.message || 'Invalid career match payload.');
    }
    return {
      jobId: item.jobId,
      matchId: `${uid}_${item.jobId}`.slice(0, 128),
      data: validated.data,
    };
  });

  const activeJobIds = new Set(validatedEntries.map((entry) => entry.jobId));
  const existingMatchIds = new Set<string>();
  const staleDocIds: string[] = [];

  try {
    const existingMatchesSnap = await getDocs(
      query(collection(db, 'job_matches'), where('applicantUid', '==', uid), limit(60))
    );
    for (const docSnap of existingMatchesSnap.docs) {
      existingMatchIds.add(docSnap.id);
      const storedJobId = String(docSnap.data()?.jobId || '');
      if (storedJobId && !activeJobIds.has(storedJobId)) {
        staleDocIds.push(docSnap.id);
      }
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, `job_matches/${uid}`);
  }

  const batch = writeBatch(db);
  for (const entry of validatedEntries) {
    const docRef = doc(db, 'job_matches', entry.matchId);
    if (existingMatchIds.has(entry.matchId)) {
      batch.update(docRef, {
        ...entry.data,
        updatedAt: serverTimestamp(),
      });
    } else {
      batch.set(docRef, {
        ...entry.data,
        applicantUid: uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  }

  for (const staleId of staleDocIds) {
    batch.delete(doc(db, 'job_matches', staleId));
  }

  const savedCount = validatedEntries.length;
  const prunedCount = staleDocIds.length;
  if (savedCount > 0 || prunedCount > 0) {
    const logId = `log_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    batch.set(doc(db, 'audit_logs', logId), {
      actorUid: uid,
      actorRole: 'applicant',
      action: 'career_matches_persisted',
      targetCollection: 'job_matches',
      targetId: uid,
      summary: `Persisted ${savedCount} deterministic career match result(s)${prunedCount > 0 ? ` and pruned ${prunedCount} stale match(es)` : ''} with 6-component breakdowns and original evidence links.`,
      createdAt: serverTimestamp(),
    });
    try {
      await batch.commit();
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `job_matches/${uid}`);
    }
  }

  return savedCount;
}

export async function createOrUpdatePreparedApplication(params: {
  uid: string;
  jobId: string;
  jobTitle: string;
  employerName: string;
  jobSector?: VerifiedJob['sector'];
  officialApplicationUrl: string;
  compatibilityScore: number;
  status: 'prepared' | 'awaiting_approval';
  tailoredCvTitle: string;
  cvSummarySnapshot: string;
  coverLetterText: string;
  sharedAnswersText: string;
  sharedApplicantSummary: string;
  attachedDocumentsSummary: string;
  requiredFieldsValidated: boolean;
}): Promise<{ cvDocId: string; applicationId: string }> {
  const {
    uid,
    jobId,
    jobTitle,
    employerName,
    jobSector,
    officialApplicationUrl,
    compatibilityScore,
    status,
    tailoredCvTitle,
    cvSummarySnapshot,
    coverLetterText,
    sharedAnswersText,
    sharedApplicantSummary,
    attachedDocumentsSummary,
    requiredFieldsValidated,
  } = params;

  const safeScore = Math.max(0, Math.min(100, Math.round(compatibilityScore)));
  const cleanFileName = `Tailored_CV_${employerName}_${jobTitle}`
    .replace(/[^a-zA-Z0-9._-]+/g, '_')
    .slice(0, 170)
    .concat('.docx');

  const applicationId = `${uid}_${jobId}`.slice(0, 128);
  const appPath = `applications/${applicationId}`;
  const appRef = doc(db, 'applications', applicationId);

  try {
    const existing = await getDoc(appRef);
    const existingStatus = existing.exists()
      ? normalizeStoredApplicationStatus(existing.data()?.status)
      : null;

    if (
      existingStatus === 'submitted' ||
      existingStatus === 'interview_invited' ||
      existingStatus === 'rejected' ||
      existingStatus === 'withdrawn'
    ) {
      throw new Error(
        `This application is already "${existingStatus.replace(/_/g, ' ')}" and cannot be overwritten back to prepared.`
      );
    }

    const excerptText = `${tailoredCvTitle}\n\n${cvSummarySnapshot}`.slice(0, 3900);
    let cvDocId =
      existing.exists() && typeof existing.data()?.cvDocumentId === 'string'
        ? String(existing.data()?.cvDocumentId).trim()
        : '';

    if (cvDocId) {
      try {
        const existingCvSnap = await getDoc(doc(db, 'cv_documents', cvDocId));
        if (existingCvSnap.exists()) {
          await updateDoc(doc(db, 'cv_documents', cvDocId), {
            fileName: cleanFileName,
            extractedTextExcerpt: excerptText,
            updatedAt: serverTimestamp(),
          });
        } else {
          cvDocId = '';
        }
      } catch {
        cvDocId = '';
      }
    }

    if (!cvDocId) {
      cvDocId = await addCvMetadataEntry(uid, {
        fileName: cleanFileName,
        mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        fileSizeBytes: Math.max(1024, Math.min(5242880, coverLetterText.length + cvSummarySnapshot.length + 8192)),
        sourceType: 'tailored_ai',
        extractedTextExcerpt: excerptText,
      });
    }

    const effectiveStatus =
      existing.exists() && (existingStatus === 'approved' || existingStatus === 'submission_failed')
        ? 'awaiting_approval'
        : status;

    const sharedPayload = {
      ...(jobSector ? { jobSector } : {}),
      officialApplicationUrl: officialApplicationUrl.slice(0, 400),
      status: effectiveStatus,
      applicantApproved: false,
      compatibilityScore: safeScore,
      cvDocumentId: cvDocId,
      cvDocumentTitle: cleanFileName.slice(0, 180),
      cvSummarySnapshot: cvSummarySnapshot.slice(0, 2950),
      coverLetterSummary: coverLetterText.slice(0, 3450),
      sharedAnswersText: sharedAnswersText.slice(0, 3950),
      sharedApplicantSummary: sharedApplicantSummary.slice(0, 1950),
      attachedDocumentsSummary: attachedDocumentsSummary.slice(0, 490),
      requiredFieldsValidated,
      submissionOutcomeNote:
        effectiveStatus === 'awaiting_approval'
          ? 'Package prepared and validated; awaiting explicit applicant authorization.'
          : 'Prepared with missing fields or document items requiring applicant attention.',
      updatedAt: serverTimestamp(),
    };

    if (!existing.exists()) {
      await setDoc(appRef, {
        applicantUid: uid,
        jobId,
        jobTitle: jobTitle.slice(0, 140),
        employerName: employerName.slice(0, 140),
        submissionChannel: 'unsubmitted' as const,
        ...sharedPayload,
        createdAt: serverTimestamp(),
      });
    } else {
      await updateDoc(appRef, sharedPayload);
    }

    await writeAuditLog({
      actorUid: uid,
      actorRole: 'applicant',
      action: 'application_package_prepared',
      targetCollection: 'applications',
      targetId: applicationId,
      summary: `Prepared application package (${effectiveStatus}) for "${jobTitle}" at ${employerName}; explicit applicant authorization still required.`,
    });

    return { cvDocId, applicationId };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, appPath);
  }
}

export async function authorizeIndividualApplication(params: {
  uid: string;
  applicationId: string;
  jobTitle: string;
  employerName: string;
}): Promise<void> {
  const { uid, applicationId, jobTitle, employerName } = params;
  const path = `applications/${applicationId}`;
  try {
    await updateDoc(doc(db, 'applications', applicationId), {
      status: 'approved',
      applicantApproved: true,
      applicantApprovedAt: serverTimestamp(),
      submissionOutcomeNote: 'Explicitly authorized by applicant for official submission.',
      updatedAt: serverTimestamp(),
    });

    await writeAuditLog({
      actorUid: uid,
      actorRole: 'applicant',
      action: 'application_explicitly_authorized',
      targetCollection: 'applications',
      targetId: applicationId,
      summary: `Applicant individually authorized application for "${jobTitle}" at ${employerName}.`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function revokeApplicationAuthorization(params: {
  uid: string;
  applicationId: string;
  jobTitle: string;
  employerName: string;
}): Promise<void> {
  const { uid, applicationId, jobTitle, employerName } = params;
  const path = `applications/${applicationId}`;
  try {
    await updateDoc(doc(db, 'applications', applicationId), {
      status: 'awaiting_approval',
      applicantApproved: false,
      submissionOutcomeNote: 'Applicant revoked individual authorization prior to confirmed submission.',
      updatedAt: serverTimestamp(),
    });

    await writeAuditLog({
      actorUid: uid,
      actorRole: 'applicant',
      action: 'application_authorization_revoked',
      targetCollection: 'applications',
      targetId: applicationId,
      summary: `Applicant revoked authorization for "${jobTitle}" at ${employerName}; status returned to awaiting_approval.`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function recordApplicationSubmissionOutcome(params: {
  uid: string;
  applicationId: string;
  jobTitle: string;
  employerName: string;
  status: 'submitted' | 'submission_failed' | 'approved';
  submissionChannel: ApplicationSubmissionChannel;
  confirmedSubmittedAt?: string;
  applicationReferenceNumber?: string;
  submissionOutcomeNote: string;
}): Promise<void> {
  const {
    uid,
    applicationId,
    jobTitle,
    employerName,
    status,
    submissionChannel,
    confirmedSubmittedAt,
    applicationReferenceNumber,
    submissionOutcomeNote,
  } = params;
  const path = `applications/${applicationId}`;

  if (status === 'submitted' && (!confirmedSubmittedAt || confirmedSubmittedAt.length < 10)) {
    throw new Error('Confirmed submission timestamp is required before recording submitted status.');
  }

  try {
    const updatePayload: Record<string, unknown> = {
      status,
      submissionChannel,
      submissionOutcomeNote: submissionOutcomeNote.slice(0, 590),
      updatedAt: serverTimestamp(),
    };
    if (confirmedSubmittedAt) {
      updatePayload.confirmedSubmittedAt = confirmedSubmittedAt.slice(0, 40);
    }
    if (applicationReferenceNumber && applicationReferenceNumber.trim().length >= 2) {
      updatePayload.applicationReferenceNumber = applicationReferenceNumber.trim().slice(0, 120);
    }

    await updateDoc(doc(db, 'applications', applicationId), updatePayload);

    await writeAuditLog({
      actorUid: uid,
      actorRole: 'applicant',
      action: `application_${status}`,
      targetCollection: 'applications',
      targetId: applicationId,
      summary: `Recorded ${status} via ${submissionChannel} for "${jobTitle}" at ${employerName}${applicationReferenceNumber ? ` (Ref: ${applicationReferenceNumber})` : ''}.`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateApplicationNotes(params: {
  uid: string;
  applicationId: string;
  jobTitle: string;
  employerName: string;
  applicantNotes: string;
}): Promise<void> {
  const { uid, applicationId, jobTitle, employerName, applicantNotes } = params;
  const path = `applications/${applicationId}`;
  try {
    await updateDoc(doc(db, 'applications', applicationId), {
      applicantNotes: applicantNotes.trim().slice(0, 1950),
      updatedAt: serverTimestamp(),
    });
    await writeAuditLog({
      actorUid: uid,
      actorRole: 'applicant',
      action: 'application_notes_updated',
      targetCollection: 'applications',
      targetId: applicationId,
      summary: `Updated applicant tracking notes for "${jobTitle}" (${employerName}).`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function saveApplicationReferenceAndResponse(params: {
  uid: string;
  applicationId: string;
  jobTitle: string;
  employerName: string;
  nextStatus: 'submitted' | 'interview_invited' | 'rejected' | 'withdrawn';
  applicationReferenceNumber?: string;
  responseType?: EmployerResponseType;
  responseNote?: string;
  applicantNotes?: string;
  existingNotes?: string[];
}): Promise<void> {
  const {
    uid,
    applicationId,
    jobTitle,
    employerName,
    nextStatus,
    applicationReferenceNumber,
    responseType,
    responseNote,
    applicantNotes,
    existingNotes = [],
  } = params;
  const path = `applications/${applicationId}`;

  try {
    const updatedNotes = [...existingNotes];
    if (responseNote && responseNote.trim().length >= 3) {
      const stamp = new Date().toISOString().slice(0, 10);
      const label = responseType ? `[${responseType}] ` : '';
      updatedNotes.unshift(`${stamp} ${label}${responseNote.trim()}`.slice(0, 390));
    }

    const payload: Record<string, unknown> = {
      status: nextStatus,
      updatedAt: serverTimestamp(),
    };
    if (nextStatus !== 'withdrawn') {
      payload.employerResponseNotes = updatedNotes.slice(0, 20);
    }
    if (nextStatus !== 'withdrawn' && applicationReferenceNumber && applicationReferenceNumber.trim().length >= 2) {
      payload.applicationReferenceNumber = applicationReferenceNumber.trim().slice(0, 120);
    }
    if (responseNote && responseNote.trim().length >= 3) {
      payload.submissionOutcomeNote = responseNote.trim().slice(0, 590);
    }
    if (typeof applicantNotes === 'string') {
      payload.applicantNotes = applicantNotes.trim().slice(0, 1950);
    }

    await updateDoc(doc(db, 'applications', applicationId), payload);

    await writeAuditLog({
      actorUid: uid,
      actorRole: 'applicant',
      action: 'application_status_or_response_updated',
      targetCollection: 'applications',
      targetId: applicationId,
      summary: `Updated "${jobTitle}" (${employerName}) status to ${nextStatus}${applicationReferenceNumber ? ` | Ref: ${applicationReferenceNumber}` : ''}.`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function saveApprovedTailoredApplication(params: {
  uid: string;
  jobId: string;
  jobTitle: string;
  employerName: string;
  jobSector?: VerifiedJob['sector'];
  compatibilityScore: number;
  tailoredCvTitle: string;
  summaryExcerpt: string;
  coverLetterText: string;
  officialApplicationUrl?: string;
  sharedAnswersText?: string;
  sharedApplicantSummary?: string;
}): Promise<{ cvDocId: string; applicationId: string }> {
  const {
    uid,
    jobId,
    jobTitle,
    employerName,
    jobSector,
    compatibilityScore,
    tailoredCvTitle,
    summaryExcerpt,
    coverLetterText,
    officialApplicationUrl,
    sharedAnswersText,
    sharedApplicantSummary,
  } = params;

  const safeScore = Math.max(0, Math.min(100, Math.round(compatibilityScore)));
  const cleanFileName = `Tailored_CV_${employerName}_${jobTitle}`
    .replace(/[^a-zA-Z0-9._-]+/g, '_')
    .slice(0, 170)
    .concat('.docx');

  const applicationId = `${uid}_${jobId}`.slice(0, 128);
  const appPath = `applications/${applicationId}`;
  const appRef = doc(db, 'applications', applicationId);

  try {
    const existing = await getDoc(appRef);
    const existingStatus = existing.exists()
      ? normalizeStoredApplicationStatus(existing.data()?.status)
      : null;

    if (
      existingStatus === 'submitted' ||
      existingStatus === 'interview_invited' ||
      existingStatus === 'rejected' ||
      existingStatus === 'withdrawn'
    ) {
      throw new Error(
        `This application is already "${existingStatus.replace(/_/g, ' ')}" and cannot be reverted to approved. Manage submitted applications in the Applications workspace.`
      );
    }

    const cvDocId = await addCvMetadataEntry(uid, {
      fileName: cleanFileName,
      mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      fileSizeBytes: Math.max(1024, Math.min(5242880, coverLetterText.length + summaryExcerpt.length + 8192)),
      sourceType: 'tailored_ai',
      extractedTextExcerpt: `${tailoredCvTitle}\n\n${summaryExcerpt}`.slice(0, 3900),
    });

    const commonFields = {
      ...(jobSector ? { jobSector } : {}),
      ...(officialApplicationUrl ? { officialApplicationUrl: officialApplicationUrl.slice(0, 400) } : {}),
      compatibilityScore: safeScore,
      cvDocumentId: cvDocId,
      cvDocumentTitle: cleanFileName.slice(0, 180),
      cvSummarySnapshot: summaryExcerpt.slice(0, 2950),
      coverLetterSummary: coverLetterText.slice(0, 3450),
      ...(sharedAnswersText ? { sharedAnswersText: sharedAnswersText.slice(0, 3950) } : {}),
      ...(sharedApplicantSummary ? { sharedApplicantSummary: sharedApplicantSummary.slice(0, 1950) } : {}),
      attachedDocumentsSummary: `CV (${cleanFileName}) & Cover Letter verified`,
      requiredFieldsValidated: true,
    };

    if (!existing.exists()) {
      // Firestore rules enforce creation starting as awaiting_approval (applicantApproved=false)
      // before explicit human authorization updates it to 'approved'.
      await setDoc(appRef, {
        applicantUid: uid,
        jobId,
        jobTitle: jobTitle.slice(0, 140),
        employerName: employerName.slice(0, 140),
        status: 'awaiting_approval' as const,
        applicantApproved: false,
        submissionChannel: 'unsubmitted' as const,
        ...commonFields,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else if (existingStatus === 'approved' || existingStatus === 'submission_failed') {
      await updateDoc(appRef, {
        status: 'awaiting_approval',
        applicantApproved: false,
        ...commonFields,
        updatedAt: serverTimestamp(),
      });
    }

    await updateDoc(appRef, {
      status: 'approved',
      applicantApproved: true,
      applicantApprovedAt: serverTimestamp(),
      ...commonFields,
      submissionOutcomeNote: 'Tailored CV & Cover Letter reviewed, corrected, and approved by applicant.',
      updatedAt: serverTimestamp(),
    });

    await writeAuditLog({
      actorUid: uid,
      actorRole: 'applicant',
      action: 'tailored_cv_application_approved',
      targetCollection: 'applications',
      targetId: applicationId,
      summary: `Applicant reviewed, corrected, and approved tailored CV & cover letter for "${jobTitle}" at ${employerName} (CV metadata: ${cvDocId}).`,
    });

    return { cvDocId, applicationId };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, appPath);
  }
}

export async function fetchAllApplicantSummariesForAdmin(): Promise<AdminApplicantSummary[]> {
  const usersList: UserAccount[] = [];
  const applicantDocs: Array<{
    uid: string;
    isAdultConfirmed?: boolean;
    targetDubaiSector?: DubaiSector;
    experienceLevel?: ExperienceLevel;
    profileCompletionPercent?: number;
    currentCity?: string;
    currentCountry?: string;
  }> = [];

  try {
    const userSnap = await getDocs(
      query(collection(db, 'users'), orderBy('createdAt', 'desc'), limit(80))
    );
    userSnap.forEach((docSnap) => {
      const d = docSnap.data();
      usersList.push({
        uid: String(d.uid || docSnap.id),
        email: String(d.email || ''),
        displayName: String(d.displayName || 'Applicant'),
        role: d.role === 'admin' ? 'admin' : 'applicant',
        accountStatus: d.accountStatus === 'suspended' ? 'suspended' : 'active',
        emailVerified: Boolean(d.emailVerified),
        authProvider: d.authProvider === 'google.com' ? 'google.com' : 'password',
        createdAt: toIsoString(d.createdAt),
        updatedAt: toIsoString(d.updatedAt),
      });
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'users');
  }

  try {
    const appSnap = await getDocs(query(collection(db, 'applicants'), limit(80)));
    appSnap.forEach((docSnap) => {
      const d = docSnap.data();
      applicantDocs.push({
        uid: String(d.uid || docSnap.id),
        isAdultConfirmed: Boolean(d.isAdultConfirmed),
        targetDubaiSector: d.targetDubaiSector as DubaiSector | undefined,
        experienceLevel: d.experienceLevel as ExperienceLevel | undefined,
        profileCompletionPercent:
          typeof d.profileCompletionPercent === 'number' ? d.profileCompletionPercent : undefined,
        currentCity: typeof d.currentCity === 'string' ? d.currentCity : undefined,
        currentCountry: typeof d.currentCountry === 'string' ? d.currentCountry : undefined,
      });
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'applicants');
  }

  return mergeApplicantAccountSummaries(usersList, applicantDocs);
}

export async function updateAdminUserAccountStatus(
  adminUid: string,
  targetUid: string,
  accountStatus: UserAccountStatus
): Promise<void> {
  const path = `users/${targetUid}`;
  try {
    await updateDoc(doc(db, 'users', targetUid), {
      accountStatus,
      updatedAt: serverTimestamp(),
    });
    await writeAuditLog({
      actorUid: adminUid,
      actorRole: 'admin',
      action:
        accountStatus === 'suspended' ? 'user_account_suspended' : 'user_account_reactivated',
      targetCollection: 'users',
      targetId: targetUid,
      summary: `Administrator set account status of user ${targetUid} to ${accountStatus}.`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function fetchAllApplicationSubmissionsForAdmin(): Promise<
  AdminApplicationMonitorRecord[]
> {
  try {
    const snap = await getDocs(
      query(collection(db, 'applications'), orderBy('updatedAt', 'desc'), limit(80))
    );
    return snap.docs.map((docSnap) => {
      const d = docSnap.data() as Record<string, unknown>;
      return sanitizeApplicationForAdminMonitor(
        docSnap.id,
        d,
        toIsoString(d.createdAt),
        toIsoString(d.updatedAt),
        d.applicantApprovedAt ? toIsoString(d.applicantApprovedAt) : undefined
      );
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'applications');
  }
}

export async function archiveDuplicateVacancies(
  adminUid: string,
  canonicalJobId: string,
  duplicateJobIds: string[]
): Promise<void> {
  if (duplicateJobIds.length === 0) return;
  const batch = writeBatch(db);
  for (const dupId of duplicateJobIds) {
    batch.update(doc(db, 'jobs', dupId), {
      verificationStatus: 'archived',
      updatedAt: serverTimestamp(),
    });
  }
  const logId = `log_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  batch.set(doc(db, 'audit_logs', logId), {
    actorUid: adminUid,
    actorRole: 'admin',
    action: 'duplicate_vacancies_archived',
    targetCollection: 'jobs',
    targetId: canonicalJobId,
    summary: `Archived ${duplicateJobIds.length} duplicate listing(s) while retaining canonical vacancy ${canonicalJobId}.`,
    createdAt: serverTimestamp(),
  });
  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `jobs/${canonicalJobId}`);
  }
}

export async function updateAdminJobSourceDetails(
  adminUid: string,
  sourceId: string,
  updates: {
    name: string;
    domain: string;
    licensingAuthority: string;
    status: JobSourceStatus;
    adapterType?: JobSourceAdapterType;
    feedOrCareerUrl?: string;
  },
  hadExistingUrl: boolean
): Promise<void> {
  const path = `job_sources/${sourceId}`;
  try {
    const payload: Record<string, unknown> = {
      name: updates.name,
      domain: updates.domain,
      licensingAuthority: updates.licensingAuthority,
      status: updates.status,
      ...(updates.adapterType ? { adapterType: updates.adapterType } : {}),
      updatedAt: serverTimestamp(),
    };
    if (updates.feedOrCareerUrl) {
      payload.feedOrCareerUrl = updates.feedOrCareerUrl;
    } else if (hadExistingUrl) {
      payload.feedOrCareerUrl = deleteField();
    }
    await updateDoc(doc(db, 'job_sources', sourceId), payload);
    await writeAuditLog({
      actorUid: adminUid,
      actorRole: 'admin',
      action: 'job_source_updated',
      targetCollection: 'job_sources',
      targetId: sourceId,
      summary: `Updated job source "${updates.name}" (${updates.domain}, status: ${updates.status}).`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}



