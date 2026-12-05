import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  where,
  writeBatch,
} from 'firebase/firestore';
import { db } from '../lib/firebase.ts';
import { handleFirestoreError, OperationType } from '../lib/firestoreError.ts';
import type {
  ApplicantIdentity,
  ApplicantSummary,
  CvDocumentRecord,
  EducationRecord,
  ExperienceRecord,
  JobApplicationRecord,
  RegistrationValidationResponse,
  SkillCredential,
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

export async function fetchApplicantProfile(uid: string): Promise<{
  summary: ApplicantSummary | null;
  identity: ApplicantIdentity | null;
}> {
  const summaryPath = `applicants/${uid}`;
  const identityPath = `applicants/${uid}/private/identity`;

  let summary: ApplicantSummary | null = null;
  let identity: ApplicantIdentity | null = null;

  try {
    const summarySnap = await getDoc(doc(db, 'applicants', uid));
    if (summarySnap.exists()) {
      const d = summarySnap.data();
      summary = {
        uid: d.uid,
        displayName: d.displayName,
        nationality: d.nationality,
        currentCity: d.currentCity,
        targetDubaiSector: d.targetDubaiSector,
        experienceLevel: d.experienceLevel,
        isAdultConfirmed: d.isAdultConfirmed,
        adultEligibilityStatus: d.adultEligibilityStatus,
        profileCompletionPercent: d.profileCompletionPercent,
        createdAt: toIsoString(d.createdAt),
        updatedAt: toIsoString(d.updatedAt),
      };
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, summaryPath);
  }

  try {
    const identitySnap = await getDoc(doc(db, 'applicants', uid, 'private', 'identity'));
    if (identitySnap.exists()) {
      const d = identitySnap.data();
      identity = {
        uid: d.uid,
        fullName: d.fullName,
        email: d.email,
        phoneNumber: d.phoneNumber,
        dateOfBirth: d.dateOfBirth,
        passportStatus: d.passportStatus,
        ethiopianRegion: d.ethiopianRegion,
        isAdultConfirmed: d.isAdultConfirmed,
        ageYearsAtVerification: d.ageYearsAtVerification,
        eligibilityAttestedAt: toIsoString(d.eligibilityAttestedAt),
        createdAt: toIsoString(d.createdAt),
        updatedAt: toIsoString(d.updatedAt),
      };
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, identityPath);
  }

  return { summary, identity };
}

export async function registerAdultApplicant(
  uid: string,
  validated: RegistrationValidationResponse
): Promise<void> {
  const summaryRef = doc(db, 'applicants', uid);
  const identityRef = doc(db, 'applicants', uid, 'private', 'identity');

  try {
    const batch = writeBatch(db);

    batch.set(summaryRef, {
      uid,
      displayName: validated.sanitizedSummary.displayName,
      nationality: validated.sanitizedSummary.nationality,
      currentCity: validated.sanitizedSummary.currentCity,
      targetDubaiSector: validated.sanitizedSummary.targetDubaiSector,
      experienceLevel: validated.sanitizedSummary.experienceLevel,
      isAdultConfirmed: true,
      adultEligibilityStatus: 'verified_adult',
      profileCompletionPercent: validated.sanitizedSummary.profileCompletionPercent,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    batch.set(identityRef, {
      uid,
      fullName: validated.sanitizedIdentity.fullName,
      email: validated.sanitizedIdentity.email,
      phoneNumber: validated.sanitizedIdentity.phoneNumber,
      dateOfBirth: validated.sanitizedIdentity.dateOfBirth,
      passportStatus: validated.sanitizedIdentity.passportStatus,
      ethiopianRegion: validated.sanitizedIdentity.ethiopianRegion,
      isAdultConfirmed: true,
      ageYearsAtVerification: validated.sanitizedIdentity.ageYearsAtVerification,
      eligibilityAttestedAt: serverTimestamp(),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `applicants/${uid}`);
  }
}

export async function fetchApplicantCredentials(uid: string): Promise<{
  educations: EducationRecord[];
  experiences: ExperienceRecord[];
  skills: SkillCredential[];
  cvDocuments: CvDocumentRecord[];
}> {
  const educations: EducationRecord[] = [];
  const experiences: ExperienceRecord[] = [];
  const skills: SkillCredential[] = [];
  const cvDocuments: CvDocumentRecord[] = [];

  try {
    const eduSnap = await getDocs(
      query(
        collection(db, 'applicants', uid, 'educations'),
        where('uid', '==', uid),
        limit(25)
      )
    );
    eduSnap.forEach((docSnap) => {
      const d = docSnap.data();
      educations.push({
        id: docSnap.id,
        uid: d.uid,
        institution: d.institution,
        degreeLevel: d.degreeLevel,
        fieldOfStudy: d.fieldOfStudy,
        country: d.country,
        startYear: d.startYear,
        endYear: d.endYear,
        createdAt: toIsoString(d.createdAt),
        updatedAt: toIsoString(d.updatedAt),
      });
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, `applicants/${uid}/educations`);
  }

  try {
    const expSnap = await getDocs(
      query(
        collection(db, 'applicants', uid, 'experiences'),
        where('uid', '==', uid),
        limit(25)
      )
    );
    expSnap.forEach((docSnap) => {
      const d = docSnap.data();
      experiences.push({
        id: docSnap.id,
        uid: d.uid,
        employer: d.employer,
        jobTitle: d.jobTitle,
        location: d.location,
        startDate: d.startDate,
        endDate: d.endDate,
        isCurrent: d.isCurrent,
        responsibilitiesSummary: d.responsibilitiesSummary,
        createdAt: toIsoString(d.createdAt),
        updatedAt: toIsoString(d.updatedAt),
      });
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, `applicants/${uid}/experiences`);
  }

  try {
    const skillSnap = await getDocs(
      query(
        collection(db, 'applicants', uid, 'skills'),
        where('uid', '==', uid),
        limit(40)
      )
    );
    skillSnap.forEach((docSnap) => {
      const d = docSnap.data();
      skills.push({
        id: docSnap.id,
        uid: d.uid,
        name: d.name,
        category: d.category,
        proficiency: d.proficiency,
        issuingBody: d.issuingBody,
        createdAt: toIsoString(d.createdAt),
        updatedAt: toIsoString(d.updatedAt),
      });
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, `applicants/${uid}/skills`);
  }

  try {
    const cvSnap = await getDocs(
      query(
        collection(db, 'applicants', uid, 'cvDocuments'),
        where('uid', '==', uid),
        limit(15)
      )
    );
    cvSnap.forEach((docSnap) => {
      const d = docSnap.data();
      cvDocuments.push({
        id: docSnap.id,
        uid: d.uid,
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
    handleFirestoreError(error, OperationType.LIST, `applicants/${uid}/cvDocuments`);
  }

  return { educations, experiences, skills, cvDocuments };
}

export async function addEducationEntry(
  uid: string,
  entry: Omit<EducationRecord, 'id' | 'uid' | 'createdAt' | 'updatedAt'>
): Promise<void> {
  const id = `edu_${Date.now()}`;
  const path = `applicants/${uid}/educations/${id}`;
  try {
    await setDoc(doc(db, 'applicants', uid, 'educations', id), {
      uid,
      institution: entry.institution,
      degreeLevel: entry.degreeLevel,
      fieldOfStudy: entry.fieldOfStudy,
      country: entry.country,
      startYear: entry.startYear,
      ...(entry.endYear !== undefined ? { endYear: entry.endYear } : {}),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function addExperienceEntry(
  uid: string,
  entry: Omit<ExperienceRecord, 'id' | 'uid' | 'createdAt' | 'updatedAt'>
): Promise<void> {
  const id = `exp_${Date.now()}`;
  const path = `applicants/${uid}/experiences/${id}`;
  try {
    await setDoc(doc(db, 'applicants', uid, 'experiences', id), {
      uid,
      employer: entry.employer,
      jobTitle: entry.jobTitle,
      location: entry.location,
      startDate: entry.startDate,
      ...(entry.endDate ? { endDate: entry.endDate } : {}),
      isCurrent: entry.isCurrent,
      responsibilitiesSummary: entry.responsibilitiesSummary,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function addSkillEntry(
  uid: string,
  entry: Omit<SkillCredential, 'id' | 'uid' | 'createdAt' | 'updatedAt'>
): Promise<void> {
  const id = `skl_${Date.now()}`;
  const path = `applicants/${uid}/skills/${id}`;
  try {
    await setDoc(doc(db, 'applicants', uid, 'skills', id), {
      uid,
      name: entry.name,
      category: entry.category,
      proficiency: entry.proficiency,
      ...(entry.issuingBody ? { issuingBody: entry.issuingBody } : {}),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function fetchVerifiedJobs(): Promise<VerifiedJob[]> {
  try {
    const q = query(
      collection(db, 'jobs'),
      where('verificationStatus', '==', 'verified'),
      orderBy('createdAt', 'desc'),
      limit(25)
    );
    const snap = await getDocs(q);
    return snap.docs.map((docSnap) => {
      const d = docSnap.data();
      return {
        id: docSnap.id,
        title: d.title,
        employerName: d.employerName,
        emirate: d.emirate,
        sector: d.sector,
        verificationStatus: d.verificationStatus,
        mohreLicenseRef: d.mohreLicenseRef,
        sourceUrl: d.sourceUrl,
        salaryAedRange: d.salaryAedRange,
        requiredSkills: d.requiredSkills,
        createdByUid: d.createdByUid,
        createdAt: toIsoString(d.createdAt),
        updatedAt: toIsoString(d.updatedAt),
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'jobs');
  }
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
        status: d.status,
        applicantApproved: d.applicantApproved,
        applicantApprovedAt: d.applicantApprovedAt ? toIsoString(d.applicantApprovedAt) : undefined,
        compatibilityScore: d.compatibilityScore,
        coverLetterSummary: d.coverLetterSummary,
        createdAt: toIsoString(d.createdAt),
        updatedAt: toIsoString(d.updatedAt),
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'applications');
  }
}
