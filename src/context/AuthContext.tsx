import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from 'react';
import { onAuthStateChanged, signInWithPopup, signOut, type User } from 'firebase/auth';
import { doc, getDoc } from 'firebase/firestore';
import { auth, db, googleProvider } from '../lib/firebase.ts';
import {
  fetchApplicantApplications,
  fetchApplicantCredentials,
  fetchApplicantProfile,
  fetchVerifiedJobs,
} from '../services/applicantService.ts';
import { ADMIN_BOOTSTRAP_EMAIL } from '../shared/constants.ts';
import type {
  ApplicantIdentity,
  ApplicantSummary,
  CvDocumentRecord,
  EducationRecord,
  ExperienceRecord,
  JobApplicationRecord,
  SkillCredential,
  VerifiedJob,
} from '../shared/types.ts';

interface AuthContextValue {
  authReady: boolean;
  user: User | null;
  isAdmin: boolean;
  loadingData: boolean;
  dataError: string | null;
  summary: ApplicantSummary | null;
  identity: ApplicantIdentity | null;
  educations: EducationRecord[];
  experiences: ExperienceRecord[];
  skills: SkillCredential[];
  cvDocuments: CvDocumentRecord[];
  verifiedJobs: VerifiedJob[];
  applications: JobApplicationRecord[];
  signInWithGoogle: () => Promise<void>;
  signOutUser: () => Promise<void>;
  refreshWorkspaceData: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [loadingData, setLoadingData] = useState(false);
  const [dataError, setDataError] = useState<string | null>(null);

  const [summary, setSummary] = useState<ApplicantSummary | null>(null);
  const [identity, setIdentity] = useState<ApplicantIdentity | null>(null);
  const [educations, setEducations] = useState<EducationRecord[]>([]);
  const [experiences, setExperiences] = useState<ExperienceRecord[]>([]);
  const [skills, setSkills] = useState<SkillCredential[]>([]);
  const [cvDocuments, setCvDocuments] = useState<CvDocumentRecord[]>([]);
  const [verifiedJobs, setVerifiedJobs] = useState<VerifiedJob[]>([]);
  const [applications, setApplications] = useState<JobApplicationRecord[]>([]);

  const loadWorkspaceData = useCallback(async (activeUser: User) => {
    setLoadingData(true);
    setDataError(null);
    try {
      let adminFlag = activeUser.email === ADMIN_BOOTSTRAP_EMAIL && activeUser.emailVerified;
      if (!adminFlag) {
        try {
          const adminSnap = await getDoc(doc(db, 'admins', activeUser.uid));
          adminFlag = adminSnap.exists();
        } catch {
          adminFlag = false;
        }
      }
      setIsAdmin(adminFlag);

      const profile = await fetchApplicantProfile(activeUser.uid);
      setSummary(profile.summary);
      setIdentity(profile.identity);

      if (profile.summary?.isAdultConfirmed) {
        const [credentials, jobs, apps] = await Promise.all([
          fetchApplicantCredentials(activeUser.uid),
          fetchVerifiedJobs(),
          fetchApplicantApplications(activeUser.uid),
        ]);
        setEducations(credentials.educations);
        setExperiences(credentials.experiences);
        setSkills(credentials.skills);
        setCvDocuments(credentials.cvDocuments);
        setVerifiedJobs(jobs);
        setApplications(apps);
      } else {
        setEducations([]);
        setExperiences([]);
        setSkills([]);
        setCvDocuments([]);
        setVerifiedJobs([]);
        setApplications([]);
      }
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Unable to load workspace data.';
      setDataError(msg);
    } finally {
      setLoadingData(false);
    }
  }, []);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (firebaseUser) => {
      setUser(firebaseUser);
      setAuthReady(true);
      if (firebaseUser) {
        void loadWorkspaceData(firebaseUser);
      } else {
        setIsAdmin(false);
        setSummary(null);
        setIdentity(null);
        setEducations([]);
        setExperiences([]);
        setSkills([]);
        setCvDocuments([]);
        setVerifiedJobs([]);
        setApplications([]);
      }
    });
    return unsubscribe;
  }, [loadWorkspaceData]);

  const signInWithGoogle = useCallback(async () => {
    await signInWithPopup(auth, googleProvider);
  }, []);

  const signOutUser = useCallback(async () => {
    await signOut(auth);
  }, []);

  const refreshWorkspaceData = useCallback(async () => {
    if (user) {
      await loadWorkspaceData(user);
    }
  }, [user, loadWorkspaceData]);

  return (
    <AuthContext.Provider
      value={{
        authReady,
        user,
        isAdmin,
        loadingData,
        dataError,
        summary,
        identity,
        educations,
        experiences,
        skills,
        cvDocuments,
        verifiedJobs,
        applications,
        signInWithGoogle,
        signOutUser,
        refreshWorkspaceData,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside AuthProvider');
  }
  return ctx;
}
