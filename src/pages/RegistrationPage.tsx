import { useMemo, useState, type FormEvent } from 'react';
import { AlertCircle, CheckCircle2, Lock, ShieldCheck } from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { validateRegistrationOnServer } from '../services/apiClient.ts';
import { registerAdultApplicant } from '../services/applicantService.ts';
import {
  DUBAI_SECTORS,
  ETHIOPIAN_REGIONS,
  EXPERIENCE_LEVELS,
  MINIMUM_ADULT_AGE,
  PASSPORT_STATUSES,
} from '../shared/constants.ts';
import { applicantRegistrationSchema, calculateAgeFromDob } from '../shared/schemas.ts';
import type { DubaiSector, ExperienceLevel, NavModuleId, PassportStatus } from '../shared/types.ts';
import { SectionCard } from '../components/common/StatePanels.tsx';

interface RegistrationPageProps {
  onNavigate: (module: NavModuleId) => void;
}

export function RegistrationPage({ onNavigate }: RegistrationPageProps) {
  const { user, summary, identity, signInWithGoogle, refreshWorkspaceData } = useAuth();

  const [fullName, setFullName] = useState(user?.displayName || '');
  const [displayName, setDisplayName] = useState(user?.displayName || '');
  const [email, setEmail] = useState(user?.email || '');
  const [phoneNumber, setPhoneNumber] = useState('+251');
  const [dateOfBirth, setDateOfBirth] = useState('');
  const [nationality, setNationality] = useState('Ethiopian');
  const [ethiopianRegion, setEthiopianRegion] = useState<string>('Addis Ababa');
  const [currentCity, setCurrentCity] = useState('Addis Ababa');
  const [passportStatus, setPassportStatus] = useState<PassportStatus>('valid_passport');
  const [targetDubaiSector, setTargetDubaiSector] = useState<DubaiSector>('hospitality_tourism');
  const [experienceLevel, setExperienceLevel] = useState<ExperienceLevel>('mid');
  const [isAdultConfirmed, setIsAdultConfirmed] = useState(false);

  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const computedAge = useMemo(() => {
    if (!dateOfBirth) return null;
    const age = calculateAgeFromDob(dateOfBirth);
    return age >= 0 ? age : null;
  }, [dateOfBirth]);

  const isUnderage = computedAge !== null && computedAge < MINIMUM_ADULT_AGE;

  if (!user) {
    return (
      <SectionCard
        title="Sign In Required Before Registration"
        subtitle="Authenticate with a verified Google account to begin 18+ applicant onboarding."
      >
        <div className="space-y-4 max-w-xl">
          <p className="text-sm text-slate-600 leading-relaxed">
            JOBBRIDGE AI separates your personal identity details into an isolated private record
            accessible only to you and authorized platform administrators. Sign in first to verify
            your email identity.
          </p>
          <button
            type="button"
            onClick={() => void signInWithGoogle()}
            className="px-4 py-2 text-sm font-medium text-white bg-emerald-700 hover:bg-emerald-800 rounded-md transition-colors whitespace-nowrap cursor-pointer"
          >
            Sign In with Google
          </button>
        </div>
      </SectionCard>
    );
  }

  if (summary?.isAdultConfirmed && identity) {
    const sectorLabel =
      DUBAI_SECTORS.find((s) => s.value === summary.targetDubaiSector)?.label ??
      summary.targetDubaiSector;

    return (
      <div className="space-y-6">
        <div className="bg-emerald-50 border border-emerald-200 rounded-lg p-5 flex items-start gap-3">
          <CheckCircle2 className="w-5 h-5 text-emerald-700 shrink-0 mt-0.5" aria-hidden="true" />
          <div className="space-y-1">
            <h2 className="text-sm font-semibold text-emerald-950">
              Adult Eligibility Verified (18+)
            </h2>
            <p className="text-xs text-emerald-900 leading-relaxed">
              Your registration is active and confirmed. You may now build your qualifications,
              upload CVs, and run AI readiness intelligence.
            </p>
          </div>
        </div>

        <SectionCard
          title="Registered Applicant Record"
          subtitle="Operational profile summary paired with isolated private identity verification."
          action={
            <button
              type="button"
              onClick={() => onNavigate('profile')}
              className="px-4 py-2 text-xs font-medium text-white bg-emerald-700 hover:bg-emerald-800 rounded-md transition-colors whitespace-nowrap cursor-pointer"
            >
              Manage Profile & Credentials
            </button>
          }
        >
          <dl className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-x-6 gap-y-5 text-sm">
            <div>
              <dt className="text-xs text-slate-500">Full Legal Name</dt>
              <dd className="mt-1 font-medium text-slate-900">{identity.fullName}</dd>
            </div>
            <div>
              <dt className="text-xs text-slate-500">Verified Email</dt>
              <dd className="mt-1 font-medium text-slate-900">{identity.email}</dd>
            </div>
            <div>
              <dt className="text-xs text-slate-500">Phone Number</dt>
              <dd className="mt-1 font-medium text-slate-900 tabular-nums">
                {identity.phoneNumber}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-slate-500">Current Location</dt>
              <dd className="mt-1 font-medium text-slate-900">
                {summary.currentCity}, {identity.ethiopianRegion}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-slate-500">Target Dubai Sector</dt>
              <dd className="mt-1 font-medium text-slate-900">{sectorLabel}</dd>
            </div>
            <div>
              <dt className="text-xs text-slate-500">Verified Age Status</dt>
              <dd className="mt-1 font-medium text-slate-900 tabular-nums">
                {identity.ageYearsAtVerification} years (Confirmed 18+)
              </dd>
            </div>
          </dl>
        </SectionCard>
      </div>
    );
  }

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setFieldErrors({});
    setSubmitError(null);

    const candidatePayload = {
      fullName,
      displayName,
      email: email || user.email || '',
      phoneNumber,
      dateOfBirth,
      nationality,
      ethiopianRegion,
      currentCity,
      passportStatus,
      targetDubaiSector,
      experienceLevel,
      isAdultConfirmed,
    };

    const clientCheck = applicantRegistrationSchema.safeParse(candidatePayload);
    if (!clientCheck.success) {
      const nextErrors: Record<string, string> = {};
      for (const issue of clientCheck.error.issues) {
        const key = issue.path.join('.') || 'form';
        if (!nextErrors[key]) nextErrors[key] = issue.message;
      }
      setFieldErrors(nextErrors);
      return;
    }

    setSubmitting(true);
    try {
      const validated = await validateRegistrationOnServer(candidatePayload);
      await registerAdultApplicant(user.uid, validated);
      await refreshWorkspaceData();
    } catch (error) {
      const err = error as Error & { fieldErrors?: Record<string, string> };
      if (err.fieldErrors) {
        setFieldErrors(err.fieldErrors);
      }
      setSubmitError(err.message || 'Unable to complete applicant registration.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="bg-white border border-slate-200 rounded-lg p-5 flex items-start gap-3">
        <Lock className="w-5 h-5 text-slate-700 shrink-0 mt-0.5" aria-hidden="true" />
        <div className="space-y-1">
          <h2 className="text-sm font-semibold text-slate-900">
            Strict 18+ Adult Eligibility Policy
          </h2>
          <p className="text-xs text-slate-600 leading-relaxed">
            JOBBRIDGE AI is strictly restricted to adults aged 18 or older. Minors cannot register,
            upload CVs, or enter recruitment pipelines. Personal identity records are stored in an
            isolated private subcollection.
          </p>
        </div>
      </div>

      <SectionCard
        title="Applicant Registration & Eligibility Verification"
        subtitle="All fields are validated on both client and server using Zod schemas before saving."
      >
        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-6" noValidate>
          {submitError && (
            <div
              role="alert"
              className="bg-red-50 border border-red-200 rounded-md p-4 flex items-start gap-3 text-sm text-red-900"
            >
              <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" aria-hidden="true" />
              <span>{submitError}</span>
            </div>
          )}

          {isUnderage && (
            <div
              role="alert"
              className="bg-red-50 border border-red-200 rounded-md p-4 flex items-start gap-3 text-sm text-red-900"
            >
              <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" aria-hidden="true" />
              <div>
                <div className="font-semibold">Underage Applicant Blocked</div>
                <p className="text-xs mt-0.5">
                  Calculated age is {computedAge} years. Applicants must be at least 18 years old to
                  register or submit CVs on JOBBRIDGE AI.
                </p>
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            <div>
              <label htmlFor="fullName" className="block text-xs font-medium text-slate-700 mb-1.5">
                Full Legal Name (as on Passport)
              </label>
              <input
                id="fullName"
                type="text"
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="e.g. Abebe Bikila Tadesse"
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-emerald-700 focus:border-emerald-700"
              />
              {fieldErrors.fullName && (
                <p className="mt-1 text-xs text-red-700">{fieldErrors.fullName}</p>
              )}
            </div>

            <div>
              <label
                htmlFor="displayName"
                className="block text-xs font-medium text-slate-700 mb-1.5"
              >
                Preferred Display Name
              </label>
              <input
                id="displayName"
                type="text"
                required
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder="e.g. Abebe Tadesse"
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-emerald-700 focus:border-emerald-700"
              />
              {fieldErrors.displayName && (
                <p className="mt-1 text-xs text-red-700">{fieldErrors.displayName}</p>
              )}
            </div>

            <div>
              <label htmlFor="email" className="block text-xs font-medium text-slate-700 mb-1.5">
                Verified Email Address
              </label>
              <input
                id="email"
                type="email"
                required
                value={email || user.email || ''}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-emerald-700 focus:border-emerald-700"
              />
              {fieldErrors.email && (
                <p className="mt-1 text-xs text-red-700">{fieldErrors.email}</p>
              )}
            </div>

            <div>
              <label
                htmlFor="phoneNumber"
                className="block text-xs font-medium text-slate-700 mb-1.5"
              >
                Phone Number (Ethiopia / International)
              </label>
              <input
                id="phoneNumber"
                type="tel"
                required
                value={phoneNumber}
                onChange={(e) => setPhoneNumber(e.target.value)}
                placeholder="+251 911 000 000"
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-emerald-700 focus:border-emerald-700 tabular-nums"
              />
              {fieldErrors.phoneNumber && (
                <p className="mt-1 text-xs text-red-700">{fieldErrors.phoneNumber}</p>
              )}
            </div>

            <div>
              <label
                htmlFor="dateOfBirth"
                className="block text-xs font-medium text-slate-700 mb-1.5"
              >
                Date of Birth (18+ Verification)
              </label>
              <input
                id="dateOfBirth"
                type="date"
                required
                value={dateOfBirth}
                onChange={(e) => setDateOfBirth(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-emerald-700 focus:border-emerald-700 tabular-nums"
              />
              {computedAge !== null && !isUnderage && (
                <p className="mt-1 text-xs text-emerald-800 tabular-nums">
                  Calculated age: {computedAge} years (Eligible)
                </p>
              )}
              {fieldErrors.dateOfBirth && (
                <p className="mt-1 text-xs text-red-700">{fieldErrors.dateOfBirth}</p>
              )}
            </div>

            <div>
              <label
                htmlFor="passportStatus"
                className="block text-xs font-medium text-slate-700 mb-1.5"
              >
                Ethiopian Passport Status
              </label>
              <select
                id="passportStatus"
                value={passportStatus}
                onChange={(e) => setPassportStatus(e.target.value as PassportStatus)}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-emerald-700 focus:border-emerald-700"
              >
                {PASSPORT_STATUSES.map((item) => (
                  <option key={item.value} value={item.value}>
                    {item.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="ethiopianRegion"
                className="block text-xs font-medium text-slate-700 mb-1.5"
              >
                Region / City Administration
              </label>
              <select
                id="ethiopianRegion"
                value={ethiopianRegion}
                onChange={(e) => setEthiopianRegion(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-emerald-700 focus:border-emerald-700"
              >
                {ETHIOPIAN_REGIONS.map((region) => (
                  <option key={region} value={region}>
                    {region}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="currentCity"
                className="block text-xs font-medium text-slate-700 mb-1.5"
              >
                Current City
              </label>
              <input
                id="currentCity"
                type="text"
                required
                value={currentCity}
                onChange={(e) => setCurrentCity(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-emerald-700 focus:border-emerald-700"
              />
              {fieldErrors.currentCity && (
                <p className="mt-1 text-xs text-red-700">{fieldErrors.currentCity}</p>
              )}
            </div>

            <div>
              <label
                htmlFor="nationality"
                className="block text-xs font-medium text-slate-700 mb-1.5"
              >
                Nationality
              </label>
              <input
                id="nationality"
                type="text"
                required
                value={nationality}
                onChange={(e) => setNationality(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-emerald-700 focus:border-emerald-700"
              />
              {fieldErrors.nationality && (
                <p className="mt-1 text-xs text-red-700">{fieldErrors.nationality}</p>
              )}
            </div>

            <div>
              <label
                htmlFor="targetDubaiSector"
                className="block text-xs font-medium text-slate-700 mb-1.5"
              >
                Target Dubai Employment Sector
              </label>
              <select
                id="targetDubaiSector"
                value={targetDubaiSector}
                onChange={(e) => setTargetDubaiSector(e.target.value as DubaiSector)}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-emerald-700 focus:border-emerald-700"
              >
                {DUBAI_SECTORS.map((sector) => (
                  <option key={sector.value} value={sector.value}>
                    {sector.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="experienceLevel"
                className="block text-xs font-medium text-slate-700 mb-1.5"
              >
                Overall Experience Level
              </label>
              <select
                id="experienceLevel"
                value={experienceLevel}
                onChange={(e) => setExperienceLevel(e.target.value as ExperienceLevel)}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-emerald-700 focus:border-emerald-700"
              >
                {EXPERIENCE_LEVELS.map((level) => (
                  <option key={level.value} value={level.value}>
                    {level.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="pt-4 border-t border-slate-200 space-y-2">
            <label className="flex items-start gap-3 cursor-pointer">
              <input
                type="checkbox"
                checked={isAdultConfirmed}
                onChange={(e) => setIsAdultConfirmed(e.target.checked)}
                className="mt-1 h-4 w-4 rounded border-slate-300 text-emerald-700 focus:ring-emerald-700"
              />
              <span className="text-sm text-slate-700 leading-relaxed">
                I confirm that I am at least 18 years of age, that all details provided are truthful,
                and that JOBBRIDGE AI will not submit any job application without my explicit
                approval.
              </span>
            </label>
            {fieldErrors.isAdultConfirmed && (
              <p className="text-xs text-red-700">{fieldErrors.isAdultConfirmed}</p>
            )}
          </div>

          <div className="flex items-center justify-end gap-3 pt-2">
            <button
              type="submit"
              disabled={submitting || isUnderage}
              className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium text-white bg-emerald-700 hover:bg-emerald-800 disabled:bg-slate-300 disabled:text-slate-600 rounded-md transition-colors whitespace-nowrap cursor-pointer"
            >
              <ShieldCheck className="w-4 h-4" aria-hidden="true" />
              <span>{submitting ? 'Verifying & Registering...' : 'Verify Eligibility & Register'}</span>
            </button>
          </div>
        </form>
      </SectionCard>
    </div>
  );
}
