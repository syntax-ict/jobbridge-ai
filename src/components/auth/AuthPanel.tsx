import { useState, type FormEvent } from 'react';
import { AlertCircle, CheckCircle2, MailCheck, RefreshCw, ShieldCheck } from 'lucide-react';
import { useAuth } from '../../context/AuthContext.tsx';
import { SectionCard } from '../common/StatePanels.tsx';
import { ApplicantJourneyPanel } from '../journey/ApplicantJourneyPanel.tsx';

export function formatAuthError(error: unknown): string {
  const code = (error as { code?: string })?.code ?? '';
  switch (code) {
    case 'auth/email-already-in-use':
      return 'An account with this email address already exists. Please sign in instead.';
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return 'Incorrect email or password. Please verify your credentials and try again.';
    case 'auth/weak-password':
      return 'Password must be at least 6 characters long.';
    case 'auth/operation-not-allowed':
      return 'Email/Password sign-in is not yet enabled in Firebase Console > Authentication > Sign-in method.';
    case 'auth/too-many-requests':
      return 'Too many attempts. Please wait a moment before trying again.';
    case 'auth/popup-closed-by-user':
    case 'auth/cancelled-popup-request':
      return 'Google sign-in was cancelled before completion. Click Continue with Google to try again.';
    case 'auth/popup-blocked':
      return 'Google sign-in popup was blocked by your browser. Please allow popups for this site and try again.';
    case 'auth/unauthorized-domain':
      return 'This domain is not authorized for Google Sign-In in Firebase Authentication settings.';
    case 'auth/account-exists-with-different-credential':
      return 'An account already exists with this email using a different sign-in method. Please sign in with email and password.';
    default:
      return error instanceof Error ? error.message : 'Authentication request failed.';
  }
}

export async function executeGoogleSignInFlow(params: {
  isBusy: boolean;
  signInWithGoogle: () => Promise<void>;
  setBusy: (busy: boolean) => void;
  setErrorMessage: (message: string | null) => void;
  setStatusMessage: (message: string | null) => void;
}): Promise<void> {
  if (params.isBusy) return;
  params.setBusy(true);
  params.setErrorMessage(null);
  params.setStatusMessage(null);
  try {
    await params.signInWithGoogle();
  } catch (err) {
    params.setErrorMessage(formatAuthError(err));
  } finally {
    params.setBusy(false);
  }
}

export function AuthPanel() {
  const {
    user,
    isEmailVerified,
    signInWithEmail,
    signUpWithEmail,
    signInWithGoogle,
    resendVerificationEmail,
    refreshVerificationStatus,
  } = useAuth();

  const [mode, setMode] = useState<'signin' | 'signup'>('signin');
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  if (user && !isEmailVerified) {
    const handleResend = async () => {
      setBusy(true);
      setErrorMessage(null);
      setStatusMessage(null);
      try {
        await resendVerificationEmail();
        setStatusMessage(
          `Verification email sent to ${user.email}. Open the link in your inbox, then click Refresh Status.`
        );
      } catch (err) {
        setErrorMessage(formatAuthError(err));
      } finally {
        setBusy(false);
      }
    };

    const handleCheck = async () => {
      setBusy(true);
      setErrorMessage(null);
      setStatusMessage(null);
      try {
        const verified = await refreshVerificationStatus();
        if (!verified) {
          setStatusMessage(
            'Your email is still unverified. Click the verification link in your email and check again.'
          );
        }
      } catch (err) {
        setErrorMessage(formatAuthError(err));
      } finally {
        setBusy(false);
      }
    };

    return (
      <SectionCard
        title="Verify Your Email Address to Unlock the Dashboard"
        subtitle="JOBBRIDGE AI enforces verified email accounts before collecting applicant profiles or credentials."
      >
        <div className="space-y-4 max-w-xl">
          <div className="flex items-start gap-3 text-sm text-slate-700">
            <MailCheck className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" aria-hidden="true" />
            <p className="leading-relaxed">
              Signed in as <span className="font-semibold text-slate-900">{user.email}</span>.
              Please verify your inbox link before proceeding to 18+ eligibility registration and
              Dubai career intelligence.
            </p>
          </div>

          {statusMessage && (
            <div
              role="status"
              aria-live="polite"
              className="bg-emerald-50 border border-emerald-200 rounded-md p-3.5 text-xs text-emerald-900 flex items-start gap-2"
            >
              <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" aria-hidden="true" />
              <span>{statusMessage}</span>
            </div>
          )}

          {errorMessage && (
            <div
              role="alert"
              className="bg-red-50 border border-red-200 rounded-md p-3.5 text-xs text-red-900 flex items-start gap-2"
            >
              <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" aria-hidden="true" />
              <span>{errorMessage}</span>
            </div>
          )}

          <div className="flex flex-wrap items-center gap-3 pt-1">
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleCheck()}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-emerald-700 hover:bg-emerald-800 disabled:bg-slate-300 disabled:cursor-not-allowed rounded-md transition-colors whitespace-nowrap cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
              <span>I&apos;ve Verified — Check Status</span>
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleResend()}
              className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 disabled:opacity-50 disabled:cursor-not-allowed rounded-md transition-colors whitespace-nowrap cursor-pointer"
            >
              Resend Verification Email
            </button>
          </div>
        </div>
      </SectionCard>
    );
  }

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setErrorMessage(null);
    setStatusMessage(null);
    try {
      if (mode === 'signup') {
        await signUpWithEmail({ displayName: displayName.trim(), email: email.trim(), password });
        setStatusMessage('Account created. Please check your inbox for the verification email.');
      } else {
        await signInWithEmail({ email: email.trim(), password });
      }
    } catch (err) {
      setErrorMessage(formatAuthError(err));
    } finally {
      setBusy(false);
    }
  };

  const handleGoogleSignIn = async () => {
    await executeGoogleSignInFlow({
      isBusy: busy,
      signInWithGoogle,
      setBusy,
      setErrorMessage,
      setStatusMessage,
    });
  };

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 lg:grid-cols-5 gap-6">
        <div className="lg:col-span-3">
          <SectionCard
            title={mode === 'signin' ? 'Sign In to JOBBRIDGE AI' : 'Create Applicant Account'}
            subtitle="Secure Firebase Authentication with mandatory email verification."
            action={
              <div
                role="tablist"
                aria-label="Authentication mode"
                onKeyDown={(e) => {
                  if (busy) return;
                  if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
                    e.preventDefault();
                    setMode((prev) => (prev === 'signin' ? 'signup' : 'signin'));
                    setErrorMessage(null);
                  }
                }}
                className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-md"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={mode === 'signin'}
                  disabled={busy}
                  onClick={() => {
                    if (busy) return;
                    setMode('signin');
                    setErrorMessage(null);
                  }}
                  className={`px-3 py-1 text-xs font-medium rounded transition-colors cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed ${
                    mode === 'signin' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                  }`}
                >
                  Sign In
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={mode === 'signup'}
                  disabled={busy}
                  onClick={() => {
                    if (busy) return;
                    setMode('signup');
                    setErrorMessage(null);
                  }}
                  className={`px-3 py-1 text-xs font-medium rounded transition-colors cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed ${
                    mode === 'signup' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                  }`}
                >
                  Create Account
                </button>
              </div>
            }
          >
            <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
              {errorMessage && (
                <div
                  role="alert"
                  className="bg-red-50 border border-red-200 rounded-md p-3.5 text-xs text-red-900 flex items-start gap-2"
                >
                  <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" aria-hidden="true" />
                  <span>{errorMessage}</span>
                </div>
              )}

              {statusMessage && (
                <div
                  role="status"
                  aria-live="polite"
                  className="bg-emerald-50 border border-emerald-200 rounded-md p-3.5 text-xs text-emerald-900"
                >
                  {statusMessage}
                </div>
              )}

              {mode === 'signup' && (
                <div>
                  <label htmlFor="authDisplayName" className="block text-xs font-medium text-slate-700 mb-1.5">
                    Full Name / Display Name
                  </label>
                  <input
                    id="authDisplayName"
                    type="text"
                    required
                    minLength={2}
                    maxLength={100}
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    placeholder="e.g. Selamawit Bekele"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-emerald-700"
                  />
                </div>
              )}

              <div>
                <label htmlFor="authEmail" className="block text-xs font-medium text-slate-700 mb-1.5">
                  Email Address
                </label>
                <input
                  id="authEmail"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="applicant.test@jobbridge-example.test"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-emerald-700"
                />
              </div>

              <div>
                <label htmlFor="authPassword" className="block text-xs font-medium text-slate-700 mb-1.5">
                  Password
                </label>
                <input
                  id="authPassword"
                  type="password"
                  required
                  minLength={6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Minimum 6 characters"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-emerald-700"
                />
              </div>

              <div className="pt-2 flex flex-wrap items-center gap-3">
                <button
                  type="submit"
                  disabled={busy}
                  className="px-5 py-2 text-sm font-medium text-white bg-emerald-700 hover:bg-emerald-800 disabled:bg-slate-300 disabled:cursor-not-allowed rounded-md transition-colors whitespace-nowrap cursor-pointer"
                >
                  {busy
                    ? 'Processing...'
                    : mode === 'signin'
                      ? 'Sign In with Email'
                      : 'Register & Send Verification Email'}
                </button>

                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleGoogleSignIn()}
                  className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 disabled:opacity-50 disabled:cursor-not-allowed rounded-md transition-colors whitespace-nowrap cursor-pointer"
                >
                  {busy ? 'Processing...' : 'Continue with Google'}
                </button>
              </div>
            </form>
          </SectionCard>
        </div>

        <div className="lg:col-span-2">
          <SectionCard title="Security & Access Safeguards">
            <div className="space-y-4 text-xs text-slate-600 leading-relaxed">
              <div className="flex items-start gap-2.5">
                <ShieldCheck className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" aria-hidden="true" />
                <p>
                  <strong className="text-slate-900">Email Verification Enforced:</strong> Protected
                  applicant profiles, CV metadata, and job workflows stay locked until your email is
                  verified.
                </p>
              </div>
              <div className="flex items-start gap-2.5">
                <ShieldCheck className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" aria-hidden="true" />
                <p>
                  <strong className="text-slate-900">Server-Verified Roles:</strong> Client profile
                  edits can never grant administrator access. Admin roles are verified strictly on the
                  server and via immutable Firestore rules.
                </p>
              </div>
              <div className="flex items-start gap-2.5">
                <ShieldCheck className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" aria-hidden="true" />
                <p>
                  <strong className="text-slate-900">Minimal Personal Data:</strong> We never collect
                  passport numbers, identity document scans, or bank details.
                </p>
              </div>
            </div>
          </SectionCard>
        </div>
      </div>

      <ApplicantJourneyPanel
        snapshot={{
          isAuthenticated: false,
          isEmailVerified: false,
          profile: null,
          educations: [],
          experiences: [],
          skills: [],
          cvDocuments: [],
          verifiedJobs: [],
          underReviewJobs: [],
          jobVerifications: [],
          jobMatches: [],
          applications: [],
        }}
      />
    </div>
  );
}
