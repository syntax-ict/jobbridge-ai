import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  BookmarkCheck,
  CheckCircle2,
  Compass,
  ExternalLink,
  Globe,
  Loader2,
  Search,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import {
  runDubaiJobDiscoveryOnServer,
  verifyDubaiJobOnServer,
} from '../services/apiClient.ts';
import {
  saveDiscoveredJobToFirestore,
  saveJobVerificationAuditRecord,
} from '../services/applicantService.ts';
import {
  DISCOVERY_ADAPTER_MODES,
  DUBAI_SECTORS,
  OCCUPATIONAL_DISCOVERY_CATEGORIES,
} from '../shared/constants.ts';
import type {
  DiscoveryAdapterType,
  DubaiJobDiscoveryRunResult,
  ExtractedDubaiVacancy,
  JobVerificationReport,
  NavModuleId,
  VerifiedJob,
} from '../shared/types.ts';
import {
  AdultEligibilityGateNotice,
  EmptyStatePanel,
  LoadingSkeletonPanel,
  SectionCard,
} from '../components/common/StatePanels.tsx';
import { JobVerificationReportPanel } from '../components/verification/JobVerificationReportPanel.tsx';

interface JobDiscoveryPageProps {
  onNavigate: (module: NavModuleId) => void;
}

export function JobDiscoveryPage({ onNavigate }: JobDiscoveryPageProps) {
  const {
    user,
    loadingData,
    isAdmin,
    profile,
    educations,
    experiences,
    skills,
    jobSources,
    verifiedJobs,
    underReviewJobs,
    jobVerifications,
    signInWithGoogle,
    refreshWorkspaceData,
  } = useAuth();

  const [selectedAdapters, setSelectedAdapters] = useState<DiscoveryAdapterType[]>([
    'official_employer_career_page',
    'permitted_public_feed',
    'admin_imported_url',
    'google_search_grounding',
  ]);
  const [selectedCategories, setSelectedCategories] = useState<string[]>([]);
  const [adminUrlsText, setAdminUrlsText] = useState('');

  const [runningDiscovery, setRunningDiscovery] = useState(false);
  const [discoveryError, setDiscoveryError] = useState<string | null>(null);
  const [discoveryResult, setDiscoveryResult] = useState<DubaiJobDiscoveryRunResult | null>(null);
  const [savingUrlMap, setSavingUrlMap] = useState<Record<string, boolean>>({});
  const [savedUrlMap, setSavedUrlMap] = useState<Record<string, string>>({});
  const [saveError, setSaveError] = useState<string | null>(null);

  const [verifyingKeyMap, setVerifyingKeyMap] = useState<Record<string, boolean>>({});
  const [verificationReportMap, setVerificationReportMap] = useState<
    Record<string, JobVerificationReport>
  >({});
  const [savedVerificationIdMap, setSavedVerificationIdMap] = useState<Record<string, string>>({});
  const [verificationError, setVerificationError] = useState<string | null>(null);

  const [searchTerm, setSearchTerm] = useState('');
  const [sectorFilter, setSectorFilter] = useState<string>('all');
  const [expandedJobId, setExpandedJobId] = useState<string | null>(null);

  const combinedDirectoryJobs = useMemo<VerifiedJob[]>(() => {
    const byId = new Map<string, VerifiedJob>();
    for (const j of verifiedJobs) byId.set(j.id, j);
    for (const j of underReviewJobs) {
      if (!byId.has(j.id)) byId.set(j.id, j);
    }
    return Array.from(byId.values()).filter((job) => {
      const matchesSector = sectorFilter === 'all' || job.sector === sectorFilter;
      const q = searchTerm.trim().toLowerCase();
      const matchesQuery =
        !q ||
        job.title.toLowerCase().includes(q) ||
        job.employerName.toLowerCase().includes(q) ||
        job.location.toLowerCase().includes(q);
      return matchesSector && matchesQuery;
    });
  }, [verifiedJobs, underReviewJobs, searchTerm, sectorFilter]);

  if (user && loadingData && !profile) {
    return <LoadingSkeletonPanel rows={4} />;
  }

  if (!user || !profile?.isAdultConfirmed) {
    return (
      <AdultEligibilityGateNotice
        isSignedIn={Boolean(user)}
        onSignIn={signInWithGoogle}
        onGoToRegistration={() => onNavigate('registration')}
        moduleName="Dubai Job Discovery Agent"
      />
    );
  }

  const toggleAdapter = (adapter: DiscoveryAdapterType) => {
    setSelectedAdapters((prev) =>
      prev.includes(adapter) ? prev.filter((a) => a !== adapter) : [...prev, adapter]
    );
  };

  const toggleCategory = (catId: string) => {
    setSelectedCategories((prev) =>
      prev.includes(catId) ? prev.filter((c) => c !== catId) : [...prev, catId]
    );
  };

  const handleRunDiscovery = async () => {
    if (selectedAdapters.length === 0) {
      setDiscoveryError('Select at least one modular source adapter before running discovery.');
      return;
    }
    setDiscoveryError(null);
    setSaveError(null);
    setRunningDiscovery(true);

    try {
      const parsedAdminUrls = isAdmin
        ? adminUrlsText
            .split(/\r?\n/)
            .map((line) => line.trim())
            .filter((line) => /^https:\/\/.+$/i.test(line))
            .slice(0, 10)
        : [];

      const payload = {
        applicantProfile: {
          displayName: profile.displayName,
          nationality: profile.nationality,
          currentCountry: profile.currentCountry,
          currentCity: profile.currentCity,
          targetDubaiSector: profile.targetDubaiSector,
          desiredJobCategories: profile.desiredJobCategories,
          salaryExpectationAed: profile.salaryExpectationAed,
          preferredLocation: profile.preferredLocation,
          relocationReadiness: profile.relocationReadiness,
          availability: profile.availability,
          workAuthorizationStatus: profile.workAuthorizationStatus,
          experienceLevel: profile.experienceLevel,
          passportStatus: profile.passportStatus,
          ...(profile.portfolioUrl ? { portfolioUrl: profile.portfolioUrl } : {}),
          isAdultConfirmed: Boolean(profile.isAdultConfirmed),
          aiProcessingConsent: Boolean(profile.aiProcessingConsent),
          educations: educations.map((e) => ({
            educationCategory: e.educationCategory,
            institution: e.institution,
            qualification: e.qualification,
            fieldOfStudy: e.fieldOfStudy,
            completionStatus: e.completionStatus,
          })),
          experiences: experiences.map((exp) => ({
            employer: exp.employer,
            jobTitle: exp.jobTitle,
            industry: exp.industry,
            isCurrent: exp.isCurrent,
            ...(exp.achievements ? { achievements: exp.achievements } : {}),
            ...(exp.toolsAndSystems ? { toolsAndSystems: exp.toolsAndSystems } : {}),
          })),
          skills: skills.map((s) => ({
            name: s.name,
            category: s.category,
            proficiency: s.proficiency,
          })),
        },
        adapters: selectedAdapters,
        sources: jobSources.map((src) => ({
          id: src.id,
          name: src.name,
          domain: src.domain,
          status: src.status,
          ...(src.adapterType ? { adapterType: src.adapterType } : {}),
          ...(src.feedOrCareerUrl ? { feedOrCareerUrl: src.feedOrCareerUrl } : {}),
        })),
        adminImportedUrls: parsedAdminUrls,
        preferredCategories: selectedCategories,
      };

      const res = await runDubaiJobDiscoveryOnServer(payload);
      setDiscoveryResult(res);
    } catch (error) {
      setDiscoveryError(
        error instanceof Error ? error.message : 'Unable to execute Dubai job discovery run.'
      );
    } finally {
      setRunningDiscovery(false);
    }
  };

  const handleSaveVacancy = async (vacancy: ExtractedDubaiVacancy) => {
    setSaveError(null);
    setSavingUrlMap((prev) => ({ ...prev, [vacancy.sourceUrl]: true }));
    try {
      const jobId = await saveDiscoveredJobToFirestore({
        uid: user.uid,
        isAdmin,
        vacancy,
        verificationStatus: isAdmin ? 'verified' : 'under_review',
      });
      setSavedUrlMap((prev) => ({ ...prev, [vacancy.sourceUrl]: jobId }));
      const existingReport = verificationReportMap[vacancy.sourceUrl];
      if (existingReport) {
        const savedRec = await saveJobVerificationAuditRecord({
          uid: user.uid,
          isAdmin,
          jobId,
          report: existingReport,
        });
        setSavedVerificationIdMap((prev) => ({
          ...prev,
          [vacancy.sourceUrl]: savedRec.id,
          [jobId]: savedRec.id,
        }));
      }
      await refreshWorkspaceData('jobs');
    } catch (error) {
      setSaveError(
        error instanceof Error ? error.message : 'Unable to save vacancy to Firestore /jobs.'
      );
    } finally {
      setSavingUrlMap((prev) => ({ ...prev, [vacancy.sourceUrl]: false }));
    }
  };

  const handleVerifyDiscoveredVacancy = async (vacancy: ExtractedDubaiVacancy) => {
    const key = vacancy.sourceUrl;
    setVerificationError(null);
    setVerifyingKeyMap((prev) => ({ ...prev, [key]: true }));
    try {
      const matchedSource = jobSources.find((s) => s.id === vacancy.sourceId);
      const savedJobId = savedUrlMap[vacancy.sourceUrl];
      const report = await verifyDubaiJobOnServer({
        ...(savedJobId ? { jobId: savedJobId } : {}),
        vacancyTitle: vacancy.title,
        statedEmployerName: vacancy.employerName,
        statedLocation: vacancy.location,
        originalSourceUrl: vacancy.sourceUrl,
        officialApplicationUrl: vacancy.officialApplicationUrl,
        discoveryAdapter: vacancy.discoveryAdapter,
        ...(matchedSource?.domain ? { registeredSourceDomain: matchedSource.domain } : {}),
      });
      setVerificationReportMap((prev) => ({ ...prev, [key]: report }));

      if (savedJobId) {
        const savedRec = await saveJobVerificationAuditRecord({
          uid: user.uid,
          isAdmin,
          jobId: savedJobId,
          report,
        });
        setSavedVerificationIdMap((prev) => ({ ...prev, [key]: savedRec.id }));
        await refreshWorkspaceData('jobs');
      }
    } catch (error) {
      setVerificationError(
        error instanceof Error ? error.message : 'Unable to complete 12-point verification.'
      );
    } finally {
      setVerifyingKeyMap((prev) => ({ ...prev, [key]: false }));
    }
  };

  const handleVerifySavedJob = async (job: VerifiedJob) => {
    const key = job.id;
    setVerificationError(null);
    setExpandedJobId(job.id);
    setVerifyingKeyMap((prev) => ({ ...prev, [key]: true }));
    try {
      const matchedSource = jobSources.find((s) => s.id === job.sourceId);
      const report = await verifyDubaiJobOnServer({
        jobId: job.id,
        vacancyTitle: job.title,
        statedEmployerName: job.employerName,
        statedLocation: job.location,
        originalSourceUrl: job.sourceUrl,
        officialApplicationUrl: job.officialApplicationUrl,
        discoveryAdapter: job.discoveryAdapter,
        ...(matchedSource?.domain ? { registeredSourceDomain: matchedSource.domain } : {}),
      });
      setVerificationReportMap((prev) => ({ ...prev, [key]: report }));
      const savedRec = await saveJobVerificationAuditRecord({
        uid: user.uid,
        isAdmin,
        jobId: job.id,
        report,
      });
      setSavedVerificationIdMap((prev) => ({ ...prev, [key]: savedRec.id }));
      await refreshWorkspaceData('jobs');
    } catch (error) {
      setVerificationError(
        error instanceof Error ? error.message : 'Unable to complete 12-point verification.'
      );
    } finally {
      setVerifyingKeyMap((prev) => ({ ...prev, [key]: false }));
    }
  };

  const activeSourcesCount = jobSources.filter((s) => s.status === 'active').length;

  return (
    <div className="space-y-6">
      <SectionCard
        title="Dubai Job Discovery Agent"
        subtitle="Searches genuine Dubai vacancies using your actual skills, work history, TVET/vocational or degree credentials, and preferences across all 12 occupational categories."
        action={
          <button
            type="button"
            disabled={runningDiscovery || !profile.aiProcessingConsent}
            onClick={() => void handleRunDiscovery()}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-emerald-700 hover:bg-emerald-800 disabled:bg-slate-400 rounded-md whitespace-nowrap cursor-pointer"
          >
            {runningDiscovery ? (
              <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
            ) : (
              <Compass className="w-4 h-4" aria-hidden="true" />
            )}
            <span>{runningDiscovery ? 'Discovering Live Roles...' : 'Run Dubai Job Discovery'}</span>
          </button>
        }
      >
        <div className="space-y-5">
          {!profile.aiProcessingConsent && (
            <div
              role="alert"
              className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-950"
            >
              <span>
                AI processing consent is withdrawn. Re-enable consent in Profile &amp; Credentials
                → Privacy, Consent &amp; Retention to run live Dubai discovery.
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
          <div className="bg-slate-50 border border-slate-200 rounded-md p-4 text-xs text-slate-700 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div>
              <span className="font-semibold text-slate-900">Active Profile Signals:</span>{' '}
              {educations.length} education/TVET record(s), {experiences.length} experience record(s),{' '}
              {skills.length} skill(s) · Target:{' '}
              {DUBAI_SECTORS.find((s) => s.value === profile.targetDubaiSector)?.label}
            </div>
            <div className="text-slate-600 tabular-nums">
              Active registered sources: <strong className="text-slate-900">{activeSourcesCount}</strong>
            </div>
          </div>

          <div>
            <div className="text-xs font-semibold text-slate-900 mb-2">
              Modular Source Adapters ({selectedAdapters.length} selected)
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {DISCOVERY_ADAPTER_MODES.map((mode) => {
                const checked = selectedAdapters.includes(mode.value);
                return (
                  <label
                    key={mode.value}
                    className={`flex items-start gap-3 p-3.5 border rounded-md cursor-pointer transition-colors ${
                      checked
                        ? 'border-emerald-700 bg-emerald-50/40'
                        : 'border-slate-200 bg-white hover:bg-slate-50'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleAdapter(mode.value)}
                      className="mt-0.5 rounded border-slate-300 text-emerald-700 focus:ring-emerald-700"
                    />
                    <div className="text-xs">
                      <div className="font-medium text-slate-900">{mode.label}</div>
                      <div className="text-slate-600 mt-0.5">{mode.description}</div>
                    </div>
                  </label>
                );
              })}
            </div>
          </div>

          <div>
            <div className="text-xs font-semibold text-slate-900 mb-1">
              Occupational Discovery Categories (Optional Override — Leave Unselected to Auto-Match Profile)
            </div>
            <p className="text-xs text-slate-500 mb-2.5">
              Inclusive across Professional, Technical, Vocational (TVET I–V), Hospitality, Service, Sales, Logistics, Construction, IT, Finance, and Licensing-Checked Healthcare.
            </p>
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2">
              {OCCUPATIONAL_DISCOVERY_CATEGORIES.map((cat) => {
                const active = selectedCategories.includes(cat.id);
                return (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => toggleCategory(cat.id)}
                    title={cat.inclusiveNotes}
                    className={`text-left px-3 py-2 text-xs rounded-md border transition-colors cursor-pointer ${
                      active
                        ? 'border-emerald-700 bg-emerald-50 text-emerald-900 font-medium'
                        : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    {cat.label}
                  </button>
                );
              })}
            </div>
          </div>

          {isAdmin && (
            <div>
              <label
                htmlFor="admin-imported-urls"
                className="block text-xs font-semibold text-slate-900 mb-1"
              >
                Direct Administrator Vacancy URLs (Optional — One HTTPS URL per line)
              </label>
              <textarea
                id="admin-imported-urls"
                rows={2}
                value={adminUrlsText}
                onChange={(e) => setAdminUrlsText(e.target.value)}
                placeholder="https://careers.employer-example.ae/jobs/dubai-hvac-technician"
                className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-emerald-700"
              />
            </div>
          )}

          {discoveryError && (
            <div
              role="alert"
              className="bg-red-50 border border-red-200 rounded-md p-3 text-xs text-red-900"
            >
              {discoveryError}
            </div>
          )}
        </div>
      </SectionCard>

      {discoveryResult && (
        <SectionCard
          title="Discovery Run Results & Source Transparency"
          subtitle={`Executed ${new Date(discoveryResult.runAt).toLocaleString()} · Qualification Strategy: ${discoveryResult.strategy.inclusiveQualificationLevel}`}
        >
          <div className="space-y-5">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
              <div className="border border-slate-200 rounded-md p-3.5 bg-slate-50">
                <div className="font-semibold text-slate-900 mb-1">Generated Inclusive Search Queries</div>
                <ul className="space-y-1 text-slate-700 list-disc pl-4">
                  {discoveryResult.strategy.queries.map((q, idx) => (
                    <li key={idx} className="font-mono text-[11px]">
                      {q}
                    </li>
                  ))}
                </ul>
              </div>
              <div className="border border-slate-200 rounded-md p-3.5 bg-slate-50">
                <div className="font-semibold text-slate-900 mb-1">Profile Signals & Pathways Used</div>
                <div className="text-slate-700">
                  <span className="font-medium">Pathways:</span>{' '}
                  {discoveryResult.strategy.credentialPathways.join(' · ')}
                </div>
                <div className="text-slate-700 mt-1">
                  <span className="font-medium">Keywords:</span>{' '}
                  {discoveryResult.strategy.searchKeywords.length > 0
                    ? discoveryResult.strategy.searchKeywords.join(', ')
                    : 'Sector defaults'}
                </div>
                {discoveryResult.strategy.healthcareLicenseCheckRequired && (
                  <div className="mt-1.5 text-amber-900 font-medium">
                    Healthcare licensing check active (DHA / MOHAP / DOH).
                  </div>
                )}
              </div>
            </div>

            <div className="overflow-x-auto border border-slate-200 rounded-md">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-slate-500">
                    <th className="py-2 px-3 font-medium">Adapter</th>
                    <th className="py-2 px-3 font-medium">Status</th>
                    <th className="py-2 px-3 font-medium">Checked</th>
                    <th className="py-2 px-3 font-medium">Extracted</th>
                    <th className="py-2 px-3 font-medium">Details</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {discoveryResult.adapterStatuses.map((st) => (
                    <tr key={st.adapter} className="align-top">
                      <td className="py-2.5 px-3 font-medium text-slate-900">{st.label}</td>
                      <td className="py-2.5 px-3">
                        <span
                          className={`inline-block px-2 py-0.5 rounded font-medium ${
                            st.status === 'success'
                              ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                              : st.status === 'unavailable' || st.status === 'error'
                                ? 'bg-amber-50 text-amber-900 border border-amber-200'
                                : 'bg-slate-100 text-slate-700 border border-slate-200'
                          }`}
                        >
                          {st.status.toUpperCase()}
                          {st.httpStatus ? ` (${st.httpStatus})` : ''}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 tabular-nums text-slate-700">{st.sourcesChecked}</td>
                      <td className="py-2.5 px-3 tabular-nums font-semibold text-slate-900">
                        {st.vacanciesExtracted}
                      </td>
                      <td className="py-2.5 px-3 text-slate-700">{st.message}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {saveError && (
              <div
                role="alert"
                className="bg-red-50 border border-red-200 rounded-md p-3 text-xs text-red-900"
              >
                {saveError}
              </div>
            )}
            {verificationError && (
              <div
                role="alert"
                className="bg-red-50 border border-red-200 rounded-md p-3 text-xs text-red-900"
              >
                {verificationError}
              </div>
            )}

            {discoveryResult.vacancies.length === 0 ? (
              <div className="border border-amber-200 bg-amber-50/70 rounded-md p-4 text-xs text-amber-950 flex items-start gap-2.5">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-700" aria-hidden="true" />
                <div>
                  <div className="font-semibold">No Live Dubai Vacancies Extracted in This Run</div>
                  <p className="mt-1">
                    JOBBRIDGE AI strictly refuses to generate fictional or AI-invented vacancies when live search is unavailable or no active sources are registered. Administrators can add official employer career pages, permitted RSS/JSON feeds, or direct vacancy URLs in Admin Governance.
                  </p>
                </div>
              </div>
            ) : (
              <div className="space-y-4">
                <div className="text-xs font-semibold text-slate-900">
                  Extracted Real Dubai Vacancies ({discoveryResult.vacancies.length})
                </div>
                {discoveryResult.vacancies.map((v) => {
                  const isSaved = Boolean(savedUrlMap[v.sourceUrl]);
                  const isSaving = Boolean(savingUrlMap[v.sourceUrl]);
                  return (
                    <div
                      key={v.sourceUrl}
                      className="border border-slate-200 rounded-lg p-5 bg-white space-y-4"
                    >
                      <div className="flex flex-col md:flex-row md:items-start md:justify-between gap-3">
                        <div>
                          <div className="text-base font-semibold text-slate-900">{v.title}</div>
                          <div className="text-sm text-slate-700 mt-0.5">
                            {v.employerName} · {v.location}
                          </div>
                          <div className="text-xs text-slate-500 mt-1 flex flex-wrap gap-x-3 gap-y-1">
                            <span>
                              Sector:{' '}
                              {DUBAI_SECTORS.find((s) => s.value === v.sector)?.label ?? v.sector}
                            </span>
                            <span>Source: {v.sourceName}</span>
                            <span>Adapter: {v.discoveryAdapter}</span>
                            <span>Checked: {new Date(v.lastCheckedAt).toLocaleString()}</span>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-2 shrink-0">
                          <a
                            href={v.sourceUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-slate-700 border border-slate-300 rounded-md hover:bg-slate-50"
                          >
                            <span>Original URL</span>
                            <ExternalLink className="w-3 h-3" aria-hidden="true" />
                          </a>
                          <a
                            href={v.officialApplicationUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-emerald-800 border border-emerald-300 bg-emerald-50 rounded-md hover:bg-emerald-100"
                          >
                            <span>Official Apply Link</span>
                            <ExternalLink className="w-3 h-3" aria-hidden="true" />
                          </a>
                          <button
                            type="button"
                            disabled={Boolean(verifyingKeyMap[v.sourceUrl])}
                            onClick={() => void handleVerifyDiscoveredVacancy(v)}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-800 border border-slate-300 bg-white hover:bg-slate-50 disabled:bg-slate-100 rounded-md cursor-pointer"
                          >
                            {verifyingKeyMap[v.sourceUrl] ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                            ) : (
                              <ShieldCheck className="w-3.5 h-3.5 text-emerald-700" aria-hidden="true" />
                            )}
                            <span>
                              {verifyingKeyMap[v.sourceUrl]
                                ? 'Verifying 12 Checks...'
                                : 'Run 12-Point Verification'}
                            </span>
                          </button>
                          <button
                            type="button"
                            disabled={isSaved || isSaving}
                            onClick={() => void handleSaveVacancy(v)}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-emerald-700 hover:bg-emerald-800 disabled:bg-slate-400 rounded-md cursor-pointer"
                          >
                            {isSaved ? (
                              <>
                                <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                                <span>Saved to Firestore</span>
                              </>
                            ) : (
                              <>
                                <BookmarkCheck className="w-3.5 h-3.5" aria-hidden="true" />
                                <span>
                                  {isSaving
                                    ? 'Saving...'
                                    : isAdmin
                                      ? 'Publish to /jobs'
                                      : 'Save for Review'}
                                </span>
                              </>
                            )}
                          </button>
                        </div>
                      </div>

                      {verificationReportMap[v.sourceUrl] && (
                        <JobVerificationReportPanel
                          report={verificationReportMap[v.sourceUrl]}
                          savedVerificationId={savedVerificationIdMap[v.sourceUrl]}
                        />
                      )}

                      <p className="text-xs text-slate-700 leading-relaxed whitespace-pre-line">
                        {v.description}
                      </p>

                      <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
                        <div className="bg-slate-50 border border-slate-200 rounded p-3">
                          <div className="font-semibold text-slate-900 mb-1">
                            Mandatory Requirements
                          </div>
                          {v.mandatoryRequirements.length > 0 ? (
                            <ul className="list-disc pl-4 space-y-0.5 text-slate-700">
                              {v.mandatoryRequirements.map((req, idx) => (
                                <li key={idx}>{req}</li>
                              ))}
                            </ul>
                          ) : (
                            <div className="text-slate-500">See official listing description.</div>
                          )}
                        </div>
                        <div className="bg-slate-50 border border-slate-200 rounded p-3">
                          <div className="font-semibold text-slate-900 mb-1">
                            Preferred Qualifications
                          </div>
                          {v.preferredQualifications.length > 0 ? (
                            <ul className="list-disc pl-4 space-y-0.5 text-slate-700">
                              {v.preferredQualifications.map((pref, idx) => (
                                <li key={idx}>{pref}</li>
                              ))}
                            </ul>
                          ) : (
                            <div className="text-slate-500">None explicitly listed.</div>
                          )}
                        </div>
                        <div className="bg-slate-50 border border-slate-200 rounded p-3 space-y-1.5">
                          <div>
                            <span className="font-semibold text-slate-900">Experience:</span>{' '}
                            <span className="text-slate-700">{v.experienceRequirements}</span>
                          </div>
                          <div>
                            <span className="font-semibold text-slate-900">Published Salary:</span>{' '}
                            <span className="text-slate-700">
                              {v.salaryAedRange || 'Not published by employer'}
                            </span>
                          </div>
                          <div>
                            <span className="font-semibold text-slate-900">Posting Date:</span>{' '}
                            <span className="text-slate-700">{v.postingDate || 'Not published'}</span>
                          </div>
                          <div>
                            <span className="font-semibold text-slate-900">Closing Date:</span>{' '}
                            <span className="text-slate-700">{v.closingDate || 'Not published'}</span>
                          </div>
                        </div>
                      </div>

                      {v.healthcareLicensingCheck && (
                        <div className="bg-amber-50 border border-amber-200 rounded p-2.5 text-xs text-amber-950 flex items-start gap-2">
                          <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                          <div>
                            <span className="font-semibold">Healthcare Licensing Check:</span>{' '}
                            {v.healthcareLicensingCheck}
                          </div>
                        </div>
                      )}

                      <div className="border-t border-slate-100 pt-2.5 text-[11px] text-slate-600 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                        <div>
                          <span className="font-semibold text-slate-800">Source Citation Evidence:</span>{' '}
                          &ldquo;{v.sourceEvidence}&rdquo;
                        </div>
                        {v.matchedProfileSignals.length > 0 && (
                          <div className="text-emerald-800 font-medium shrink-0">
                            Matched Profile Signals: {v.matchedProfileSignals.join(', ')}
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </SectionCard>
      )}

      <SectionCard
        title="Search & Filter Saved Dubai Directory (/jobs)"
        subtitle="Verified vacancies and your saved discoveries awaiting administrator MOHRE review."
      >
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="md:col-span-2 relative">
            <Search
              className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2"
              aria-hidden="true"
            />
            <input
              type="search"
              aria-label="Search saved Dubai vacancies"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Filter saved roles, employers, or Dubai areas..."
              className="w-full pl-9 pr-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-emerald-700"
            />
          </div>
          <select
            value={sectorFilter}
            onChange={(e) => setSectorFilter(e.target.value)}
            aria-label="Filter by Dubai sector"
            className="px-3 py-2 text-sm border border-slate-300 rounded-md bg-white"
          >
            <option value="all">All Dubai Sectors</option>
            {DUBAI_SECTORS.map((s) => (
              <option key={s.value} value={s.value}>
                {s.label}
              </option>
            ))}
          </select>
        </div>
      </SectionCard>

      {combinedDirectoryJobs.length === 0 ? (
        <EmptyStatePanel
          icon={Globe}
          title="No Saved Dubai Vacancies in Firestore Yet"
          description="Run the Dubai Job Discovery Agent above against registered official employer career pages, permitted feeds, or admin-imported URLs. Genuine vacancies can then be saved to Firestore with preserved citations."
          footnote="Verification Policy: Active Dubai Trade License · Untrusted HTML Sanitization · Direct Official Application URL"
        />
      ) : (
        <SectionCard title="Saved Dubai Employment Directory">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-xs text-slate-500">
                  <th className="py-2.5 pr-4 font-medium">Role &amp; Location</th>
                  <th className="py-2.5 pr-4 font-medium">Employer &amp; Source</th>
                  <th className="py-2.5 pr-4 font-medium">Sector</th>
                  <th className="py-2.5 pr-4 font-medium">Verification</th>
                  <th className="py-2.5 font-medium text-right">Links</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {combinedDirectoryJobs.map((job) => {
                  const expanded = expandedJobId === job.id;
                  return (
                    <tr key={job.id} className="align-top hover:bg-slate-50">
                      <td className="py-3 pr-4">
                        <button
                          type="button"
                          onClick={() => setExpandedJobId(expanded ? null : job.id)}
                          className="text-left font-medium text-slate-900 hover:text-emerald-800 cursor-pointer"
                        >
                          {job.title}
                        </button>
                        <div className="text-xs text-slate-500 mt-0.5">{job.location}</div>
                        {expanded && (
                          <div className="mt-2 space-y-2.5">
                            <div className="p-3 bg-slate-50 border border-slate-200 rounded text-xs text-slate-700 space-y-1.5">
                              <p>{job.description}</p>
                              <div>
                                <span className="font-semibold">Experience:</span>{' '}
                                {job.experienceRequirements}
                              </div>
                              {job.salaryAedRange && (
                                <div>
                                  <span className="font-semibold">Published Salary:</span>{' '}
                                  {job.salaryAedRange}
                                </div>
                              )}
                              {job.healthcareLicensingCheck && (
                                <div className="text-amber-900">
                                  <span className="font-semibold">Healthcare License:</span>{' '}
                                  {job.healthcareLicensingCheck}
                                </div>
                              )}
                              <div className="text-[11px] text-slate-500">
                                Citation: &ldquo;{job.sourceEvidence}&rdquo; · Last checked:{' '}
                                {new Date(job.lastCheckedAt).toLocaleString()}
                              </div>
                            </div>
                            {verificationReportMap[job.id] && (
                              <JobVerificationReportPanel
                                report={verificationReportMap[job.id]}
                                savedVerificationId={savedVerificationIdMap[job.id]}
                              />
                            )}
                          </div>
                        )}
                      </td>
                      <td className="py-3 pr-4 text-slate-700">
                        <div>{job.employerName}</div>
                        <div className="text-xs text-slate-500">{job.sourceName}</div>
                      </td>
                      <td className="py-3 pr-4 text-slate-600">
                        {DUBAI_SECTORS.find((s) => s.value === job.sector)?.label ?? job.sector}
                      </td>
                      <td className="py-3 pr-4">
                        <span
                          className={`inline-block px-2 py-0.5 rounded text-xs font-medium ${
                            job.verificationStatus === 'verified'
                              ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                              : 'bg-amber-50 text-amber-900 border border-amber-200'
                          }`}
                        >
                          {job.verificationStatus === 'verified' ? 'Verified' : 'Under Review'}
                        </span>
                        <div className="font-mono text-[11px] text-slate-500 mt-0.5">
                          {job.mohreLicenseRef}
                        </div>
                        {jobVerifications.find((v) => v.jobId === job.id) && (
                          <div className="text-[11px] text-slate-600 mt-0.5">
                            12-Pt Audit:{' '}
                            <strong className="uppercase">
                              {jobVerifications.find((v) => v.jobId === job.id)?.overallVerdict}
                            </strong>
                          </div>
                        )}
                      </td>
                      <td className="py-3 text-right space-x-2 whitespace-nowrap">
                        <button
                          type="button"
                          disabled={Boolean(verifyingKeyMap[job.id])}
                          onClick={() => void handleVerifySavedJob(job)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-800 border border-slate-300 rounded hover:bg-slate-50 cursor-pointer"
                        >
                          {verifyingKeyMap[job.id] ? (
                            <Loader2 className="w-3 h-3 animate-spin" aria-hidden="true" />
                          ) : (
                            <ShieldCheck className="w-3 h-3 text-emerald-700" aria-hidden="true" />
                          )}
                          <span>{verifyingKeyMap[job.id] ? 'Auditing...' : 'Verify URL'}</span>
                        </button>
                        <a
                          href={job.sourceUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-xs font-medium text-slate-700 hover:text-slate-900"
                        >
                          <span>Source</span>
                          <ExternalLink className="w-3 h-3" aria-hidden="true" />
                        </a>
                        <a
                          href={job.officialApplicationUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-xs font-medium text-emerald-800 hover:text-emerald-900"
                        >
                          <span>Apply</span>
                          <ExternalLink className="w-3 h-3" aria-hidden="true" />
                        </a>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </SectionCard>
      )}
    </div>
  );
}
