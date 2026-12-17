import { useMemo, useState, type FormEvent } from 'react';
import {
  CheckCircle2,
  ExternalLink,
  Link2,
  Loader2,
  Pencil,
  Plus,
  ShieldCheck,
} from 'lucide-react';
import {
  canPublishVerifiedVacancy,
  detectDuplicateVacancies,
  hasConfirmedQueueVerification,
} from '../../lib/adminDashboard.ts';
import {
  importVacancyUrlOnServer,
  validateAdminJobModerationOnServer,
  validateJobSourceOnServer,
  verifyDubaiJobOnServer,
} from '../../services/apiClient.ts';
import {
  archiveDuplicateVacancies,
  createAdminJobSource,
  saveDiscoveredJobToFirestore,
  saveJobVerificationAuditRecord,
  updateAdminJobSourceDetails,
  updateAdminJobSourceStatus,
  updateVerifiedJobStatus,
} from '../../services/applicantService.ts';
import { DUBAI_SECTORS } from '../../shared/constants.ts';
import { jobSourceInputSchema } from '../../shared/schemas.ts';
import type {
  DubaiSector,
  ExtractedDubaiVacancy,
  JobSource,
  JobSourceAdapterType,
  JobSourceStatus,
  JobVerificationRecord,
  JobVerificationReport,
  VerifiedJob,
} from '../../shared/types.ts';
import { SectionCard } from '../common/StatePanels.tsx';
import { JobVerificationReportPanel } from '../verification/JobVerificationReportPanel.tsx';

interface AdminSourcesAndVerificationPanelProps {
  adminUid: string;
  jobSources: JobSource[];
  adminAllJobs: VerifiedJob[];
  jobVerifications: JobVerificationRecord[];
  onRefreshWorkspace: () => Promise<void>;
}

export function AdminSourcesAndVerificationPanel({
  adminUid,
  jobSources,
  adminAllJobs,
  jobVerifications,
  onRefreshWorkspace,
}: AdminSourcesAndVerificationPanelProps) {
  // Approved Job Sources form & edit state
  const [editingSourceId, setEditingSourceId] = useState<string | null>(null);
  const [editingHadUrl, setEditingHadUrl] = useState(false);
  const [sourceName, setSourceName] = useState('');
  const [sourceDomain, setSourceDomain] = useState('');
  const [licensingAuthority, setLicensingAuthority] = useState('MOHRE Dubai');
  const [sourceStatus, setSourceStatus] = useState<JobSourceStatus>('active');
  const [sourceAdapterType, setSourceAdapterType] = useState<JobSourceAdapterType>(
    'official_employer_career_page'
  );
  const [feedOrCareerUrl, setFeedOrCareerUrl] = useState('');
  const [sourceSearch, setSourceSearch] = useState('');
  const [sourceFormError, setSourceFormError] = useState<string | null>(null);
  const [sourceFeedback, setSourceFeedback] = useState<string | null>(null);
  const [savingSource, setSavingSource] = useState(false);

  // URL Importer state
  const [importUrl, setImportUrl] = useState('');
  const [importSourceId, setImportSourceId] = useState('');
  const [importSectorHint, setImportSectorHint] = useState<DubaiSector>('hospitality_tourism');
  const [importMohreRef, setImportMohreRef] = useState('MOHRE-VERIFIED');
  const [importingUrl, setImportingUrl] = useState(false);
  const [importError, setImportError] = useState<string | null>(null);
  const [importedPreview, setImportedPreview] = useState<ExtractedDubaiVacancy | null>(null);
  const [importedVerification, setImportedVerification] = useState<JobVerificationReport | null>(
    null
  );
  const [verifyingImport, setVerifyingImport] = useState(false);
  const [savingImportedJob, setSavingImportedJob] = useState(false);

  // Queue moderation & duplicate management state
  const [queueFilter, setQueueFilter] = useState<'all' | 'under_review' | 'verified' | 'archived'>(
    'all'
  );
  const [queueSearch, setQueueSearch] = useState('');
  const [moderationMessage, setModerationMessage] = useState<string | null>(null);
  const [moderationError, setModerationError] = useState<string | null>(null);
  const [verifyingQueueJobId, setVerifyingQueueJobId] = useState<string | null>(null);
  const [moderatingJobId, setModeratingJobId] = useState<string | null>(null);
  const [archivingGroupKey, setArchivingGroupKey] = useState<string | null>(null);
  const [activeQueueVerification, setActiveQueueVerification] = useState<{
    jobId: string;
    report: JobVerificationReport;
    auditId: string;
  } | null>(null);

  const filteredSources = useMemo(() => {
    const q = sourceSearch.trim().toLowerCase();
    if (!q) return jobSources;
    return jobSources.filter(
      (s) =>
        s.name.toLowerCase().includes(q) ||
        s.domain.toLowerCase().includes(q) ||
        s.licensingAuthority.toLowerCase().includes(q)
    );
  }, [jobSources, sourceSearch]);

  const duplicateGroups = useMemo(() => detectDuplicateVacancies(adminAllJobs), [adminAllJobs]);

  const filteredQueueJobs = useMemo(() => {
    const q = queueSearch.trim().toLowerCase();
    return adminAllJobs.filter((job) => {
      if (queueFilter !== 'all' && job.verificationStatus !== queueFilter) {
        return false;
      }
      if (!q) return true;
      return (
        job.title.toLowerCase().includes(q) ||
        job.employerName.toLowerCase().includes(q) ||
        job.location.toLowerCase().includes(q)
      );
    });
  }, [adminAllJobs, queueFilter, queueSearch]);

  const resetSourceForm = () => {
    setEditingSourceId(null);
    setEditingHadUrl(false);
    setSourceName('');
    setSourceDomain('');
    setLicensingAuthority('MOHRE Dubai');
    setSourceStatus('active');
    setSourceAdapterType('official_employer_career_page');
    setFeedOrCareerUrl('');
  };

  const handleStartEditSource = (src: JobSource) => {
    setSourceFormError(null);
    setSourceFeedback(null);
    setEditingSourceId(src.id);
    setEditingHadUrl(Boolean(src.feedOrCareerUrl));
    setSourceName(src.name);
    setSourceDomain(src.domain);
    setLicensingAuthority(src.licensingAuthority);
    setSourceStatus(src.status);
    setSourceAdapterType(src.adapterType || 'official_employer_career_page');
    setFeedOrCareerUrl(src.feedOrCareerUrl || '');
  };

  const handleSaveSource = async (e: FormEvent) => {
    e.preventDefault();
    setSourceFormError(null);
    setSourceFeedback(null);

    const parsed = jobSourceInputSchema.safeParse({
      name: sourceName,
      domain: sourceDomain,
      licensingAuthority,
      status: sourceStatus,
      adapterType: sourceAdapterType,
      feedOrCareerUrl,
    });
    if (!parsed.success) {
      setSourceFormError(parsed.error.issues[0]?.message ?? 'Invalid source parameters.');
      return;
    }

    setSavingSource(true);
    try {
      await validateJobSourceOnServer(parsed.data);
      if (editingSourceId) {
        await updateAdminJobSourceDetails(adminUid, editingSourceId, parsed.data, editingHadUrl);
        setSourceFeedback(`Updated approved job source "${parsed.data.name}".`);
      } else {
        await createAdminJobSource(adminUid, parsed.data);
        setSourceFeedback(`Registered approved job source "${parsed.data.name}".`);
      }
      resetSourceForm();
      await onRefreshWorkspace();
    } catch (error) {
      setSourceFormError(
        error instanceof Error ? error.message : 'Unable to save recruitment job source.'
      );
    } finally {
      setSavingSource(false);
    }
  };

  const handleSetSourceStatus = async (sourceId: string, nextStatus: JobSourceStatus) => {
    setSourceFormError(null);
    setSourceFeedback(null);
    try {
      await updateAdminJobSourceStatus(adminUid, sourceId, nextStatus);
      setSourceFeedback(`Updated source ${sourceId} status to ${nextStatus}.`);
      await onRefreshWorkspace();
    } catch (error) {
      setSourceFormError(
        error instanceof Error ? error.message : 'Unable to update source status.'
      );
    }
  };

  const handleInspectImportUrl = async (e: FormEvent) => {
    e.preventDefault();
    setImportError(null);
    setImportedPreview(null);
    setImportedVerification(null);
    setModerationMessage(null);
    setImportingUrl(true);

    try {
      const selectedSrc = jobSources.find((s) => s.id === importSourceId);
      const res = await importVacancyUrlOnServer({
        url: importUrl.trim(),
        ...(selectedSrc ? { sourceId: selectedSrc.id, sourceName: selectedSrc.name } : {}),
        sectorHint: importSectorHint,
      });
      if (!res.vacancy) {
        setImportError(
          res.rejectionReason ||
            `Page returned HTTP ${res.httpStatus} without a verifiable Dubai vacancy posting.`
        );
      } else {
        setImportedPreview(res.vacancy);
      }
    } catch (error) {
      setImportError(
        error instanceof Error ? error.message : 'Unable to extract vacancy from the supplied URL.'
      );
    } finally {
      setImportingUrl(false);
    }
  };

  const handleVerifyImportedPreview = async () => {
    if (!importedPreview) return;
    setVerifyingImport(true);
    setImportError(null);
    try {
      const selectedSrc = jobSources.find((s) => s.id === importSourceId);
      const report = await verifyDubaiJobOnServer({
        vacancyTitle: importedPreview.title,
        statedEmployerName: importedPreview.employerName,
        statedLocation: importedPreview.location,
        originalSourceUrl: importedPreview.sourceUrl,
        officialApplicationUrl: importedPreview.officialApplicationUrl,
        discoveryAdapter: importedPreview.discoveryAdapter,
        ...(selectedSrc?.domain ? { registeredSourceDomain: selectedSrc.domain } : {}),
      });
      setImportedVerification(report);
    } catch (error) {
      setImportError(
        error instanceof Error ? error.message : 'Unable to verify imported vacancy URL.'
      );
    } finally {
      setVerifyingImport(false);
    }
  };

  const handlePublishImportedVacancy = async (
    targetStatus: 'verified' | 'under_review' = 'verified'
  ) => {
    if (!importedPreview) return;
    if (targetStatus === 'verified' && !canPublishVerifiedVacancy(importedVerification)) {
      setImportError(
        'Run 12-Point Verification first and confirm an overall verdict of CONFIRMED before publishing as a Verified Vacancy. Otherwise save as Under Review.'
      );
      return;
    }

    setSavingImportedJob(true);
    setImportError(null);
    try {
      const jobId = await saveDiscoveredJobToFirestore({
        uid: adminUid,
        isAdmin: true,
        vacancy: importedPreview,
        mohreLicenseRef: importMohreRef,
        verificationStatus: targetStatus,
      });
      if (importedVerification) {
        await saveJobVerificationAuditRecord({
          uid: adminUid,
          isAdmin: true,
          jobId,
          report: importedVerification,
        });
      }
      setModerationMessage(
        targetStatus === 'verified'
          ? `Published verified vacancy "${importedPreview.title}" (${jobId}) to Firestore.`
          : `Saved vacancy "${importedPreview.title}" (${jobId}) as Under Review in Firestore.`
      );
      setImportedPreview(null);
      setImportedVerification(null);
      setImportUrl('');
      await onRefreshWorkspace();
    } catch (error) {
      setImportError(
        error instanceof Error ? error.message : 'Unable to publish imported vacancy.'
      );
    } finally {
      setSavingImportedJob(false);
    }
  };

  const handleVerifyQueuedJob = async (job: VerifiedJob) => {
    setModerationError(null);
    setVerifyingQueueJobId(job.id);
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
      const auditRec = await saveJobVerificationAuditRecord({
        uid: adminUid,
        isAdmin: true,
        jobId: job.id,
        report,
      });
      setActiveQueueVerification({ jobId: job.id, report, auditId: auditRec.id });
      await onRefreshWorkspace();
    } catch (error) {
      setModerationError(
        error instanceof Error ? error.message : 'Unable to run 12-point verification.'
      );
    } finally {
      setVerifyingQueueJobId(null);
    }
  };

  const handleModerateJob = async (
    jobId: string,
    nextStatus: 'verified' | 'under_review' | 'archived'
  ) => {
    setModerationMessage(null);
    setModerationError(null);

    if (
      nextStatus === 'verified' &&
      !hasConfirmedQueueVerification(jobId, activeQueueVerification, jobVerifications)
    ) {
      setModerationError(
        `Run "Verify 12-Pt" on vacancy ${jobId} and confirm an overall verdict of CONFIRMED before approving it as Verified.`
      );
      return;
    }

    setModeratingJobId(jobId);
    try {
      await validateAdminJobModerationOnServer({
        action: 'moderate_status',
        jobId,
        nextStatus,
      });
      await updateVerifiedJobStatus(adminUid, jobId, nextStatus);
      await onRefreshWorkspace();
      setModerationMessage(`Updated vacancy ${jobId} verification status to ${nextStatus}.`);
    } catch (error) {
      setModerationError(
        error instanceof Error ? error.message : 'Unable to update vacancy verification status.'
      );
    } finally {
      setModeratingJobId(null);
    }
  };

  const handleArchiveDuplicateCluster = async (
    groupKey: string,
    canonicalJob: VerifiedJob,
    duplicateJobs: VerifiedJob[]
  ) => {
    setModerationMessage(null);
    setModerationError(null);
    setArchivingGroupKey(groupKey);
    const duplicateIds = duplicateJobs.map((d) => d.id);
    try {
      await validateAdminJobModerationOnServer({
        action: 'archive_duplicates',
        canonicalJobId: canonicalJob.id,
        duplicateJobIds: duplicateIds,
      });
      await archiveDuplicateVacancies(adminUid, canonicalJob.id, duplicateIds);
      await onRefreshWorkspace();
      setModerationMessage(
        `Archived ${duplicateIds.length} duplicate listing(s) while retaining "${canonicalJob.title}" (${canonicalJob.id}).`
      );
    } catch (error) {
      setModerationError(
        error instanceof Error ? error.message : 'Unable to archive duplicate vacancies.'
      );
    } finally {
      setArchivingGroupKey(null);
    }
  };

  return (
    <div className="space-y-6">
      <SectionCard
        title={
          editingSourceId
            ? `Edit Approved Vacancy Source (${editingSourceId})`
            : 'Approved Vacancy Source Governance'
        }
        subtitle="Register, edit, enable, pause, or revoke trusted employer career portals and RSS/JSON feeds."
      >
        <form onSubmit={(e) => void handleSaveSource(e)} className="space-y-4">
          {sourceFormError && (
            <div
              role="alert"
              className="bg-red-50 border border-red-200 rounded-md p-3 text-xs text-red-900"
            >
              {sourceFormError}
            </div>
          )}
          {sourceFeedback && (
            <div
              role="status"
              aria-live="polite"
              className="bg-emerald-50 border border-emerald-200 rounded-md p-3 text-xs text-emerald-900"
            >
              {sourceFeedback}
            </div>
          )}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <label htmlFor="admin-src-name" className="block text-xs font-medium text-slate-700 mb-1">
                Recruitment Source Name
              </label>
              <input
                id="admin-src-name"
                type="text"
                required
                value={sourceName}
                onChange={(e) => setSourceName(e.target.value)}
                placeholder="Recruitment Source Name"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
              />
            </div>
            <div>
              <label htmlFor="admin-src-domain" className="block text-xs font-medium text-slate-700 mb-1">
                Source Domain
              </label>
              <input
                id="admin-src-domain"
                type="text"
                required
                value={sourceDomain}
                onChange={(e) => setSourceDomain(e.target.value)}
                placeholder="Domain (e.g. careers.example.ae)"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
              />
            </div>
            <div>
              <label htmlFor="admin-src-license" className="block text-xs font-medium text-slate-700 mb-1">
                Licensing Authority
              </label>
              <input
                id="admin-src-license"
                type="text"
                required
                value={licensingAuthority}
                onChange={(e) => setLicensingAuthority(e.target.value)}
                placeholder="Licensing Authority"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
              />
            </div>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
            <div>
              <label htmlFor="admin-src-adapter" className="block text-xs font-medium text-slate-700 mb-1">
                Discovery Adapter Type
              </label>
              <select
                id="admin-src-adapter"
                value={sourceAdapterType}
                onChange={(e) => setSourceAdapterType(e.target.value as JobSourceAdapterType)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white"
              >
                <option value="official_employer_career_page">Official Employer Career Page</option>
                <option value="permitted_public_feed">Permitted RSS / JSON Feed</option>
                <option value="admin_imported_url">Administrator Imported URL</option>
              </select>
            </div>
            <div className="md:col-span-2">
              <label htmlFor="admin-src-feed" className="block text-xs font-medium text-slate-700 mb-1">
                Career Page or Feed URL (Optional)
              </label>
              <input
                id="admin-src-feed"
                type="url"
                value={feedOrCareerUrl}
                onChange={(e) => setFeedOrCareerUrl(e.target.value)}
                placeholder="https://... career page or RSS/JSON feed URL (optional)"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
              />
            </div>
            <div className="flex items-end gap-2">
              <div className="flex-1">
                <label htmlFor="admin-src-status" className="block text-xs font-medium text-slate-700 mb-1">
                  Source Status
                </label>
                <select
                  id="admin-src-status"
                  value={sourceStatus}
                  onChange={(e) => setSourceStatus(e.target.value as JobSourceStatus)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white"
                >
                  <option value="active">Active</option>
                  <option value="paused">Paused</option>
                  <option value="revoked">Revoked</option>
                </select>
              </div>
              <button
                type="submit"
                disabled={savingSource}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-white bg-emerald-700 hover:bg-emerald-800 disabled:bg-slate-400 rounded-md whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Plus className="w-4 h-4" aria-hidden="true" />
                <span>{editingSourceId ? 'Save' : 'Add'}</span>
              </button>
              {editingSourceId && (
                <button
                  type="button"
                  onClick={resetSourceForm}
                  className="px-3 py-2 text-sm font-medium text-slate-700 border border-slate-300 hover:bg-slate-50 rounded-md whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Cancel
                </button>
              )}
            </div>
          </div>
        </form>

        <div className="mt-6 pt-5 border-t border-slate-200 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div className="text-xs font-semibold text-slate-900 tabular-nums">
              Registered Sources ({filteredSources.length} of {jobSources.length})
            </div>
            <input
              type="search"
              aria-label="Filter registered recruitment sources"
              value={sourceSearch}
              onChange={(e) => setSourceSearch(e.target.value)}
              placeholder="Filter sources by name, domain, or licensing body..."
              className="px-3 py-1.5 text-xs border border-slate-300 rounded-md w-full sm:w-72"
            />
          </div>

          {filteredSources.length === 0 ? (
            <p className="text-xs text-slate-600">
              No recruitment sources match your current filter.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 text-slate-500">
                    <th className="py-2 pr-4 font-medium">Source Name</th>
                    <th className="py-2 pr-4 font-medium">Domain &amp; Endpoint</th>
                    <th className="py-2 pr-4 font-medium">Adapter</th>
                    <th className="py-2 pr-4 font-medium">Status</th>
                    <th className="py-2 font-medium text-right">Controls</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredSources.map((src) => (
                    <tr key={src.id} className="hover:bg-slate-50 align-top">
                      <td className="py-2.5 pr-4">
                        <div className="font-medium text-slate-900">{src.name}</div>
                        <div className="text-[11px] text-slate-500">{src.licensingAuthority}</div>
                      </td>
                      <td className="py-2.5 pr-4">
                        <div className="font-mono text-slate-800">{src.domain}</div>
                        {src.feedOrCareerUrl && (
                          <div className="text-[11px] text-slate-500 truncate max-w-xs">
                            {src.feedOrCareerUrl}
                          </div>
                        )}
                      </td>
                      <td className="py-2.5 pr-4 font-mono text-slate-600">
                        {src.adapterType || 'official_employer_career_page'}
                      </td>
                      <td className="py-2.5 pr-4 font-semibold capitalize whitespace-nowrap">
                        <span
                          className={
                            src.status === 'active'
                              ? 'text-emerald-800'
                              : src.status === 'paused'
                                ? 'text-amber-800'
                                : 'text-red-700'
                          }
                        >
                          {src.status}
                        </span>
                      </td>
                      <td className="py-2.5 text-right space-x-3 whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => handleStartEditSource(src)}
                          className="inline-flex items-center gap-1 text-slate-700 hover:text-slate-900 font-medium cursor-pointer"
                        >
                          <Pencil className="w-3 h-3" aria-hidden="true" />
                          <span>Edit</span>
                        </button>
                        {src.status !== 'active' && (
                          <button
                            type="button"
                            onClick={() => void handleSetSourceStatus(src.id, 'active')}
                            className="text-emerald-800 font-medium hover:underline cursor-pointer"
                          >
                            Enable
                          </button>
                        )}
                        {src.status === 'active' && (
                          <button
                            type="button"
                            onClick={() => void handleSetSourceStatus(src.id, 'paused')}
                            className="text-amber-800 font-medium hover:underline cursor-pointer"
                          >
                            Disable
                          </button>
                        )}
                        {src.status !== 'revoked' && (
                          <button
                            type="button"
                            onClick={() => void handleSetSourceStatus(src.id, 'revoked')}
                            className="text-red-700 hover:underline cursor-pointer"
                          >
                            Revoke
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </SectionCard>

      <SectionCard
        title="Administrator Vacancy URL Importer"
        subtitle="Fetches an HTTPS vacancy webpage safely, extracts structured Dubai requirements, runs 12-point verification, and publishes verified listings."
      >
        <form onSubmit={(e) => void handleInspectImportUrl(e)} className="space-y-4">
          {importError && (
            <div
              role="alert"
              className="bg-red-50 border border-red-200 rounded-md p-3 text-xs text-red-900"
            >
              {importError}
            </div>
          )}
          <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
            <div className="md:col-span-2">
              <label htmlFor="admin-import-url" className="block text-xs font-medium text-slate-700 mb-1">
                Official Dubai Vacancy URL
              </label>
              <input
                id="admin-import-url"
                type="url"
                required
                value={importUrl}
                onChange={(e) => setImportUrl(e.target.value)}
                placeholder="https://careers.employer.ae/dubai-vacancy"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
              />
            </div>
            <div>
              <label htmlFor="admin-import-source" className="block text-xs font-medium text-slate-700 mb-1">
                Registered Job Source
              </label>
              <select
                id="admin-import-source"
                value={importSourceId}
                onChange={(e) => setImportSourceId(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white"
              >
                <option value="">Direct Admin Import (admin_imported_url)</option>
                {jobSources.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name} ({s.domain})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="admin-import-sector" className="block text-xs font-medium text-slate-700 mb-1">
                Dubai Sector Hint
              </label>
              <select
                id="admin-import-sector"
                value={importSectorHint}
                onChange={(e) => setImportSectorHint(e.target.value as DubaiSector)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white"
              >
                {DUBAI_SECTORS.map((s) => (
                  <option key={s.value} value={s.value}>
                    {s.label}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-xs">
              <label htmlFor="admin-mohre-ref" className="text-slate-600 font-medium">
                MOHRE License Reference:
              </label>
              <input
                id="admin-mohre-ref"
                type="text"
                value={importMohreRef}
                onChange={(e) => setImportMohreRef(e.target.value)}
                className="px-2.5 py-1.5 border border-slate-300 rounded-md font-mono text-xs"
              />
            </div>
            <button
              type="submit"
              disabled={importingUrl}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-emerald-700 hover:bg-emerald-800 disabled:bg-slate-400 rounded-md whitespace-nowrap shrink-0 cursor-pointer"
            >
              {importingUrl ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <Link2 className="w-3.5 h-3.5" aria-hidden="true" />
              )}
              <span>{importingUrl ? 'Inspecting URL...' : 'Inspect & Extract Vacancy'}</span>
            </button>
          </div>
        </form>

        {importedPreview && (
          <div className="mt-5 pt-5 border-t border-slate-200 space-y-3 text-xs">
            <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
              <div>
                <div className="text-sm font-semibold text-slate-900">{importedPreview.title}</div>
                <div className="text-slate-700">
                  {importedPreview.employerName} · {importedPreview.location}
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={verifyingImport}
                  onClick={() => void handleVerifyImportedPreview()}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-800 border border-slate-300 bg-white hover:bg-slate-50 disabled:bg-slate-100 rounded-md whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {verifyingImport ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                  ) : (
                    <ShieldCheck className="w-3.5 h-3.5 text-emerald-700" aria-hidden="true" />
                  )}
                  <span>{verifyingImport ? 'Verifying...' : 'Run 12-Point Verification'}</span>
                </button>
                {importedVerification?.overallVerdict !== 'confirmed' && (
                  <button
                    type="button"
                    disabled={savingImportedJob}
                    onClick={() => void handlePublishImportedVacancy('under_review')}
                    className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-amber-900 border border-amber-300 bg-amber-50 hover:bg-amber-100 disabled:bg-slate-100 rounded-md whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <span>{savingImportedJob ? 'Saving...' : 'Save as Under Review'}</span>
                  </button>
                )}
                <button
                  type="button"
                  disabled={savingImportedJob || !canPublishVerifiedVacancy(importedVerification)}
                  title={
                    canPublishVerifiedVacancy(importedVerification)
                      ? 'Publish this 12-point confirmed vacancy to applicants'
                      : 'Run 12-Point Verification with verdict CONFIRMED before publishing as Verified'
                  }
                  onClick={() => void handlePublishImportedVacancy('verified')}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-emerald-700 hover:bg-emerald-800 disabled:bg-slate-400 disabled:cursor-not-allowed rounded-md whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{savingImportedJob ? 'Publishing...' : 'Publish Verified Vacancy'}</span>
                </button>
              </div>
            </div>
            <p className="text-slate-700">{importedPreview.description}</p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-slate-700">
              <div>
                <span className="font-semibold">Experience:</span>{' '}
                {importedPreview.experienceRequirements}
              </div>
              <div>
                <span className="font-semibold">Salary:</span>{' '}
                {importedPreview.salaryAedRange || 'Not published'}
              </div>
              <div>
                <span className="font-semibold">Posted / Closing:</span>{' '}
                <span className="tabular-nums">
                  {importedPreview.postingDate || 'N/A'} / {importedPreview.closingDate || 'N/A'}
                </span>
              </div>
              <div>
                <span className="font-semibold">Official Apply URL:</span>{' '}
                <a
                  href={importedPreview.officialApplicationUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-emerald-800 underline break-all"
                >
                  {importedPreview.officialApplicationUrl}
                </a>
              </div>
            </div>
            <div className="text-[11px] text-slate-600">
              <span className="font-semibold">Citation Evidence:</span> &ldquo;
              {importedPreview.sourceEvidence}&rdquo;
            </div>
            {importedVerification && <JobVerificationReportPanel report={importedVerification} />}
          </div>
        )}
      </SectionCard>

      <SectionCard
        title="Duplicate Vacancy Management"
        subtitle="Detects active or under-review duplicate postings matching by canonical source URL, application URL, or employer and job title."
      >
        {moderationError && (
          <div
            role="alert"
            className="mb-4 bg-red-50 border border-red-200 rounded-md p-3 text-xs text-red-900"
          >
            {moderationError}
          </div>
        )}
        {moderationMessage && (
          <div
            role="status"
            aria-live="polite"
            className="mb-4 bg-emerald-50 border border-emerald-200 rounded-md p-3 text-xs text-emerald-900"
          >
            {moderationMessage}
          </div>
        )}

        {duplicateGroups.length === 0 ? (
          <p className="text-xs text-slate-600">
            No duplicate vacancy clusters detected across active or under-review listings.
          </p>
        ) : (
          <div className="divide-y divide-slate-200">
            {duplicateGroups.map((group) => (
              <div key={group.groupKey} className="py-4 first:pt-0 last:pb-0 space-y-2 text-xs">
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                  <div>
                    <div className="font-semibold text-slate-900">
                      Canonical: {group.canonicalJob.title} · {group.canonicalJob.employerName}
                    </div>
                    <div className="text-slate-500">
                      Match basis: {group.matchBasis.replace(/_/g, ' ')} · Canonical ID:{' '}
                      <span className="font-mono">{group.canonicalJob.id}</span> (
                      {group.canonicalJob.verificationStatus})
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={archivingGroupKey === group.groupKey}
                    onClick={() =>
                      void handleArchiveDuplicateCluster(
                        group.groupKey,
                        group.canonicalJob,
                        group.duplicateJobs
                      )
                    }
                    className="px-3.5 py-2 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 disabled:bg-slate-400 rounded-md whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    {archivingGroupKey === group.groupKey
                      ? 'Archiving...'
                      : `Archive ${group.duplicateJobs.length} Duplicate(s) & Keep Canonical`}
                  </button>
                </div>
                <div className="space-y-1 text-slate-700 pl-3 border-l border-slate-200">
                  {group.duplicateJobs.map((dup) => (
                    <div key={dup.id} className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-slate-500">{dup.id}</span>
                      <span>·</span>
                      <span>{dup.title}</span>
                      <span>·</span>
                      <span className="capitalize">{dup.verificationStatus.replace('_', ' ')}</span>
                      <span>·</span>
                      <span className="font-mono text-slate-500 truncate max-w-xs">
                        {dup.sourceUrl}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}
      </SectionCard>

      <SectionCard
        title="Job Verification Review Queue"
        subtitle="Inspect applicant-saved discoveries and verified Dubai roles. Only server-verified administrators can approve, hold, or archive job records."
      >
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3 mb-4">
          <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg">
            {(['all', 'under_review', 'verified', 'archived'] as const).map((status) => (
              <button
                key={status}
                type="button"
                onClick={() => setQueueFilter(status)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  queueFilter === status
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {status === 'all'
                  ? `All (${adminAllJobs.length})`
                  : status === 'under_review'
                    ? 'Under Review'
                    : status === 'verified'
                      ? 'Verified'
                      : 'Archived'}
              </button>
            ))}
          </div>
          <input
            type="search"
            aria-label="Search moderation queue vacancies"
            value={queueSearch}
            onChange={(e) => setQueueSearch(e.target.value)}
            placeholder="Search job title, employer, or Dubai location..."
            className="px-3 py-1.5 text-xs border border-slate-300 rounded-md w-full md:w-72"
          />
        </div>

        {filteredQueueJobs.length === 0 ? (
          <p className="text-xs text-slate-600">
            No vacancy records match your current queue filter.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500">
                  <th className="py-2 pr-3 font-medium">Vacancy</th>
                  <th className="py-2 pr-3 font-medium">Employer &amp; Adapter</th>
                  <th className="py-2 pr-3 font-medium">Status</th>
                  <th className="py-2 pr-3 font-medium">Source Link</th>
                  <th className="py-2 font-medium text-right">Moderation Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredQueueJobs.map((job) => (
                  <tr key={job.id} className="hover:bg-slate-50 align-top">
                    <td className="py-2.5 pr-3">
                      <div className="font-medium text-slate-900">{job.title}</div>
                      <div className="text-[11px] text-slate-500">{job.location}</div>
                    </td>
                    <td className="py-2.5 pr-3">
                      <div className="text-slate-800">{job.employerName}</div>
                      <div className="font-mono text-[11px] text-slate-500">
                        {job.discoveryAdapter}
                      </div>
                    </td>
                    <td className="py-2.5 pr-3 capitalize font-semibold whitespace-nowrap">
                      <span
                        className={
                          job.verificationStatus === 'verified'
                            ? 'text-emerald-800'
                            : job.verificationStatus === 'under_review'
                              ? 'text-amber-800'
                              : 'text-slate-500'
                        }
                      >
                        {job.verificationStatus.replace('_', ' ')}
                      </span>
                    </td>
                    <td className="py-2.5 pr-3">
                      <a
                        href={job.sourceUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-emerald-800 hover:underline whitespace-nowrap"
                      >
                        <span>Inspect</span>
                        <ExternalLink className="w-3 h-3" aria-hidden="true" />
                      </a>
                    </td>
                    <td className="py-2.5 text-right space-x-3 whitespace-nowrap">
                      <button
                        type="button"
                        disabled={verifyingQueueJobId === job.id}
                        onClick={() => void handleVerifyQueuedJob(job)}
                        className="text-slate-800 font-medium hover:text-emerald-800 hover:underline cursor-pointer"
                      >
                        {verifyingQueueJobId === job.id ? 'Verifying...' : 'Verify 12-Pt'}
                      </button>
                      {job.verificationStatus !== 'verified' && (
                        <button
                          type="button"
                          disabled={moderatingJobId === job.id}
                          onClick={() => void handleModerateJob(job.id, 'verified')}
                          className="text-emerald-800 font-medium hover:underline cursor-pointer"
                        >
                          Approve
                        </button>
                      )}
                      {job.verificationStatus === 'verified' && (
                        <button
                          type="button"
                          disabled={moderatingJobId === job.id}
                          onClick={() => void handleModerateJob(job.id, 'under_review')}
                          className="text-amber-800 font-medium hover:underline cursor-pointer"
                        >
                          Hold
                        </button>
                      )}
                      {job.verificationStatus !== 'archived' && (
                        <button
                          type="button"
                          disabled={moderatingJobId === job.id}
                          onClick={() => void handleModerateJob(job.id, 'archived')}
                          className="text-slate-600 hover:text-red-700 cursor-pointer"
                        >
                          Archive
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {activeQueueVerification && (
          <div className="mt-4">
            <JobVerificationReportPanel
              report={activeQueueVerification.report}
              savedVerificationId={activeQueueVerification.auditId}
            />
          </div>
        )}
      </SectionCard>

      <SectionCard
        title="12-Point Verification Audit Records"
        subtitle="Immutable compliance records capturing employer domain ownership, listing activity, Ethiopian applicant eligibility, and UAE visa sponsorship."
      >
        {jobVerifications.length === 0 ? (
          <p className="text-xs text-slate-600">
            No 12-point verification records recorded yet. Run &ldquo;Verify 12-Pt&rdquo; on any
            vacancy above to save an immutable audit record.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500">
                  <th className="py-2 pr-3 font-medium">Vacancy &amp; Employer</th>
                  <th className="py-2 pr-3 font-medium">Verdict</th>
                  <th className="py-2 pr-3 font-medium">Evidence Tier</th>
                  <th className="py-2 pr-3 font-medium">Ethiopian</th>
                  <th className="py-2 pr-3 font-medium">Visa</th>
                  <th className="py-2 font-medium text-right">Last Verified</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {jobVerifications.map((ver) => (
                  <tr key={ver.id} className="hover:bg-slate-50 align-top">
                    <td className="py-2.5 pr-3">
                      <div className="font-medium text-slate-900">{ver.vacancyTitle}</div>
                      <div className="text-[11px] text-slate-500">{ver.statedEmployerName}</div>
                    </td>
                    <td className="py-2.5 pr-3 uppercase font-semibold text-slate-800">
                      {ver.overallVerdict}
                    </td>
                    <td className="py-2.5 pr-3 font-mono text-[11px] text-slate-700">
                      {ver.evidenceSourceTier}
                    </td>
                    <td className="py-2.5 pr-3 uppercase text-slate-700">
                      {ver.ethiopianEligibilityStatus}
                    </td>
                    <td className="py-2.5 pr-3 uppercase text-slate-700">
                      {ver.visaSponsorshipStatus}
                    </td>
                    <td className="py-2.5 text-right text-slate-500 tabular-nums whitespace-nowrap">
                      {new Date(ver.lastVerifiedAt).toLocaleString()}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </SectionCard>
    </div>
  );
}
