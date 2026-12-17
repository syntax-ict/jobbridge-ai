import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import {
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  reload,
  sendEmailVerification,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
  type User,
} from 'firebase/auth';
import { auth, googleProvider } from '../lib/firebase.ts';
import { fetchServerSession } from '../services/apiClient.ts';
import {
  fetchAllJobsForAdmin,
  fetchApplicantApplications,
  fetchApplicantCredentials,
  fetchApplicantProfile,
  fetchApplicantUnderReviewJobs,
  fetchAuditLogs,
  fetchJobSources,
  fetchJobVerifications,
  fetchVerifiedJobs,
  syncUserAccountDoc,
} from '../services/applicantService.ts';
import type {
  ApplicantProfile,
  AuditLogRecord,
  CvDocumentRecord,
  EducationRecord,
  ExperienceRecord,
  JobApplicationRecord,
  JobMatchRecord,
  JobSource,
  JobVerificationRecord,
  SkillCredential,
  UserAccount,
  UserRole,
  VerifiedJob,
} from '../shared/types.ts';

export type WorkspaceRefreshScope =
  | 'all'
  | 'credentials'
  | 'jobs'
  | 'applications'
  | 'matches';

interface AuthContextValue {
  authReady: boolean;
  user: User | null;
  userAccount: UserAccount | null;
  serverRole: UserRole;
  isAdmin: boolean;
  isEmailVerified: boolean;
  loadingData: boolean;
  dataError: string | null;
  profile: ApplicantProfile | null;
  educations: EducationRecord[];
  experiences: ExperienceRecord[];
  skills: SkillCredential[];
  cvDocuments: CvDocumentRecord[];
  jobMatches: JobMatchRecord[];
  jobSources: JobSource[];
  verifiedJobs: VerifiedJob[];
  underReviewJobs: VerifiedJob[];
  adminAllJobs: VerifiedJob[];
  jobVerifications: JobVerificationRecord[];
  applications: JobApplicationRecord[];
  auditLogs: AuditLogRecord[];
  signUpWithEmail: (params: {
    displayName: string;
    email: string;
    password: string;
  }) => Promise<void>;
  signInWithEmail: (params: { email: string; password: string }) => Promise<void>;
  signInWithGoogle: () => Promise<void>;
  resendVerificationEmail: () => Promise<void>;
  refreshVerificationStatus: () => Promise<boolean>;
  signOutUser: () => Promise<void>;
  refreshWorkspaceData: (scope?: WorkspaceRefreshScope) => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [userAccount, setUserAccount] = useState<UserAccount | null>(null);
  const [serverRole, setServerRole] = useState<UserRole>('applicant');
  const [loadingData, setLoadingData] = useState(false);
  const [dataError, setDataError] = useState<string | null>(null);

  const [profile, setProfile] = useState<ApplicantProfile | null>(null);
  const [educations, setEducations] = useState<EducationRecord[]>([]);
  const [experiences, setExperiences] = useState<ExperienceRecord[]>([]);
  const [skills, setSkills] = useState<SkillCredential[]>([]);
  const [cvDocuments, setCvDocuments] = useState<CvDocumentRecord[]>([]);
  const [jobMatches, setJobMatches] = useState<JobMatchRecord[]>([]);
  const [jobSources, setJobSources] = useState<JobSource[]>([]);
  const [verifiedJobs, setVerifiedJobs] = useState<VerifiedJob[]>([]);
  const [underReviewJobs, setUnderReviewJobs] = useState<VerifiedJob[]>([]);
  const [adminAllJobs, setAdminAllJobs] = useState<VerifiedJob[]>([]);
  const [jobVerifications, setJobVerifications] = useState<JobVerificationRecord[]>([]);
  const [applications, setApplications] = useState<JobApplicationRecord[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogRecord[]>([]);

  const sessionStateRef = useRef<{
    uid: string | null;
    emailVerified: boolean;
    role: UserRole;
  }>({ uid: null, emailVerified: false, role: 'applicant' });
  const inFlightLoadRef = useRef<{ key: string; promise: Promise<void> } | null>(null);

  const clearWorkspaceState = useCallback(() => {
    sessionStateRef.current = { uid: null, emailVerified: false, role: 'applicant' };
    inFlightLoadRef.current = null;
    setUserAccount(null);
    setServerRole('applicant');
    setProfile(null);
    setEducations([]);
    setExperiences([]);
    setSkills([]);
    setCvDocuments([]);
    setJobMatches([]);
    setJobSources([]);
    setVerifiedJobs([]);
    setUnderReviewJobs([]);
    setAdminAllJobs([]);
    setJobVerifications([]);
    setApplications([]);
    setAuditLogs([]);
  }, []);

  const loadWorkspaceData = useCallback(
    async (
      activeUser: User,
      options?: { scope?: WorkspaceRefreshScope; forceSessionSync?: boolean }
    ) => {
      const scope = options?.scope ?? 'all';
      const forceSessionSync = options?.forceSessionSync ?? false;
      const loadKey = `${activeUser.uid}:${activeUser.emailVerified}:${scope}:${forceSessionSync}`;

      if (inFlightLoadRef.current && inFlightLoadRef.current.key === loadKey) {
        return inFlightLoadRef.current.promise;
      }

      const run = async () => {
        setLoadingData(true);
        setDataError(null);
        try {
          const needsSessionSync =
            forceSessionSync ||
            sessionStateRef.current.uid !== activeUser.uid ||
            sessionStateRef.current.emailVerified !== activeUser.emailVerified;

          let effectiveRole = sessionStateRef.current.role;

          if (needsSessionSync) {
            const providerId =
              activeUser.providerData[0]?.providerId === 'google.com' ? 'google.com' : 'password';

            const [account, session] = await Promise.all([
              syncUserAccountDoc(activeUser, providerId),
              fetchServerSession(),
            ]);
            setUserAccount(account);
            setServerRole(session.role);
            effectiveRole = session.role;
            sessionStateRef.current = {
              uid: activeUser.uid,
              emailVerified: activeUser.emailVerified,
              role: session.role,
            };
          }

          const adminFlag = effectiveRole === 'admin' && activeUser.emailVerified;

          if (!activeUser.emailVerified) {
            setProfile(null);
            setEducations([]);
            setExperiences([]);
            setSkills([]);
            setCvDocuments([]);
            setJobMatches([]);
            setJobSources([]);
            setVerifiedJobs([]);
            setUnderReviewJobs([]);
            setAdminAllJobs([]);
            setJobVerifications([]);
            setApplications([]);
            setAuditLogs([]);
            return;
          }

          if (scope === 'applications') {
            const [apps, credentials, logs] = await Promise.all([
              fetchApplicantApplications(activeUser.uid),
              fetchApplicantCredentials(activeUser.uid),
              fetchAuditLogs(activeUser.uid, adminFlag),
            ]);
            setApplications(apps);
            setCvDocuments(credentials.cvDocuments);
            setAuditLogs(logs);
            return;
          }

          if (scope === 'matches') {
            const [credentials, logs] = await Promise.all([
              fetchApplicantCredentials(activeUser.uid),
              fetchAuditLogs(activeUser.uid, adminFlag),
            ]);
            setJobMatches(credentials.jobMatches);
            setAuditLogs(logs);
            return;
          }

          if (scope === 'jobs') {
            const [jobs, myPendingJobs, allAdminJobs, sources, verifications, logs] =
              await Promise.all([
                fetchVerifiedJobs(),
                fetchApplicantUnderReviewJobs(activeUser.uid),
                adminFlag ? fetchAllJobsForAdmin() : Promise.resolve([]),
                adminFlag ? fetchJobSources(true) : Promise.resolve(null),
                fetchJobVerifications(activeUser.uid, adminFlag),
                fetchAuditLogs(activeUser.uid, adminFlag),
              ]);
            setVerifiedJobs(jobs);
            setUnderReviewJobs(myPendingJobs);
            if (adminFlag) {
              setAdminAllJobs(allAdminJobs);
              if (sources) setJobSources(sources);
            }
            setJobVerifications(verifications);
            setAuditLogs(logs);
            return;
          }

          if (scope === 'credentials') {
            const [applicantProfile, credentials, logs] = await Promise.all([
              fetchApplicantProfile(activeUser.uid),
              fetchApplicantCredentials(activeUser.uid),
              fetchAuditLogs(activeUser.uid, adminFlag),
            ]);
            setProfile(applicantProfile);
            setEducations(credentials.educations);
            setExperiences(credentials.experiences);
            setSkills(credentials.skills);
            setCvDocuments(credentials.cvDocuments);
            setJobMatches(credentials.jobMatches);
            setAuditLogs(logs);
            return;
          }

          // Full workspace load ('all'): parallelize profile with shared governance/job queries
          const [applicantProfile, sources, jobs, allAdminJobs, logs, verifications] =
            await Promise.all([
              fetchApplicantProfile(activeUser.uid),
              fetchJobSources(adminFlag),
              fetchVerifiedJobs(),
              adminFlag ? fetchAllJobsForAdmin() : Promise.resolve([]),
              fetchAuditLogs(activeUser.uid, adminFlag),
              fetchJobVerifications(activeUser.uid, adminFlag),
            ]);

          setProfile(applicantProfile);
          setJobSources(sources);
          setVerifiedJobs(jobs);
          setAdminAllJobs(allAdminJobs);
          setAuditLogs(logs);
          setJobVerifications(verifications);

          if (applicantProfile?.isAdultConfirmed) {
            const [credentials, apps, myPendingJobs] = await Promise.all([
              fetchApplicantCredentials(activeUser.uid),
              fetchApplicantApplications(activeUser.uid),
              fetchApplicantUnderReviewJobs(activeUser.uid),
            ]);
            setEducations(credentials.educations);
            setExperiences(credentials.experiences);
            setSkills(credentials.skills);
            setCvDocuments(credentials.cvDocuments);
            setJobMatches(credentials.jobMatches);
            setApplications(apps);
            setUnderReviewJobs(myPendingJobs);
          } else {
            setEducations([]);
            setExperiences([]);
            setSkills([]);
            setCvDocuments([]);
            setJobMatches([]);
            setUnderReviewJobs([]);
            setApplications([]);
          }
        } catch (error) {
          const msg = error instanceof Error ? error.message : 'Unable to load workspace data.';
          setDataError(msg);
        } finally {
          setLoadingData(false);
          if (inFlightLoadRef.current?.key === loadKey) {
            inFlightLoadRef.current = null;
          }
        }
      };

      const promise = run();
      inFlightLoadRef.current = { key: loadKey, promise };
      return promise;
    },
    []
  );

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (firebaseUser) => {
      setUser(firebaseUser);
      setAuthReady(true);
      if (firebaseUser) {
        void loadWorkspaceData(firebaseUser, { scope: 'all', forceSessionSync: true });
      } else {
        clearWorkspaceState();
      }
    });
    return unsubscribe;
  }, [loadWorkspaceData, clearWorkspaceState]);

  const signUpWithEmail = useCallback(
    async ({
      displayName,
      email,
      password,
    }: {
      displayName: string;
      email: string;
      password: string;
    }) => {
      const cred = await createUserWithEmailAndPassword(auth, email, password);
      await updateProfile(cred.user, { displayName });
      await sendEmailVerification(cred.user);
    },
    []
  );

  const signInWithEmail = useCallback(
    async ({ email, password }: { email: string; password: string }) => {
      await signInWithEmailAndPassword(auth, email, password);
    },
    []
  );

  const signInWithGoogle = useCallback(async () => {
    await signInWithPopup(auth, googleProvider);
  }, []);

  const resendVerificationEmail = useCallback(async () => {
    if (!auth.currentUser) {
      throw new Error('No active user session.');
    }
    await sendEmailVerification(auth.currentUser);
  }, []);

  const refreshVerificationStatus = useCallback(async (): Promise<boolean> => {
    if (!auth.currentUser) return false;
    await reload(auth.currentUser);
    await auth.currentUser.getIdToken(true);
    const updatedUser = auth.currentUser;
    setUser(updatedUser);
    await loadWorkspaceData(updatedUser, { scope: 'all', forceSessionSync: true });
    return updatedUser.emailVerified;
  }, [loadWorkspaceData]);

  const signOutUser = useCallback(async () => {
    await signOut(auth);
  }, []);

  const refreshWorkspaceData = useCallback(
    async (scope: WorkspaceRefreshScope = 'all') => {
      if (auth.currentUser) {
        await loadWorkspaceData(auth.currentUser, {
          scope,
          forceSessionSync: scope === 'all',
        });
      }
    },
    [loadWorkspaceData]
  );

  const isEmailVerified = Boolean(user?.emailVerified);
  const isAdmin = serverRole === 'admin' && isEmailVerified;

  return (
    <AuthContext.Provider
      value={{
        authReady,
        user,
        userAccount,
        serverRole,
        isAdmin,
        isEmailVerified,
        loadingData,
        dataError,
        profile,
        educations,
        experiences,
        skills,
        cvDocuments,
        jobMatches,
        jobSources,
        verifiedJobs,
        underReviewJobs,
        adminAllJobs,
        jobVerifications,
        applications,
        auditLogs,
        signUpWithEmail,
        signInWithEmail,
        signInWithGoogle,
        resendVerificationEmail,
        refreshVerificationStatus,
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
