import {
  AlertTriangle,
  CheckCircle2,
  ExternalLink,
  HelpCircle,
  Lock,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import type {
  JobVerificationReport,
  VerificationEvidenceTier,
  VerificationTriState,
} from '../../shared/types.ts';

interface JobVerificationReportPanelProps {
  report: JobVerificationReport;
  savedVerificationId?: string;
}

function TriStateBadge({ status }: { status: VerificationTriState }) {
  if (status === 'confirmed') {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-semibold bg-emerald-50 text-emerald-800 border border-emerald-200">
        <CheckCircle2 className="w-3 h-3" aria-hidden="true" />
        <span>CONFIRMED</span>
      </span>
    );
  }
  if (status === 'rejected') {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-semibold bg-red-50 text-red-800 border border-red-200">
        <XCircle className="w-3 h-3" aria-hidden="true" />
        <span>REJECTED</span>
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-semibold bg-amber-50 text-amber-900 border border-amber-200">
      <HelpCircle className="w-3 h-3" aria-hidden="true" />
      <span>UNKNOWN</span>
    </span>
  );
}

function formatEvidenceTier(tier: VerificationEvidenceTier): string {
  switch (tier) {
    case 'direct_employer_page':
      return 'Direct Employer Career Page (Preferred Evidence)';
    case 'registered_official_source':
      return 'Admin-Verified Official Source';
    case 'third_party_portal':
      return 'Third-Party Portal (Corroboration Needed)';
    case 'search_result_only':
      return 'Search Result Only (Insufficient Evidence)';
  }
}

export function JobVerificationReportPanel({
  report,
  savedVerificationId,
}: JobVerificationReportPanelProps) {
  const verdictFrameClass =
    report.overallVerdict === 'confirmed'
      ? 'border-emerald-200 bg-emerald-50/40'
      : report.overallVerdict === 'rejected'
        ? 'border-red-200 bg-red-50/40'
        : 'border-amber-200 bg-amber-50/40';

  const checkRows: Array<{
    step: string;
    label: string;
    status: VerificationTriState;
    detail: string;
    evidence: string | null;
  }> = [
    {
      step: '1',
      label: 'Employer Identity & Domain Ownership',
      status: report.employerCheck.status,
      detail: report.employerCheck.detail,
      evidence: report.employerCheck.evidenceQuote,
    },
    {
      step: '2',
      label: 'Original Vacancy Page Inspection',
      status:
        report.pageFetchOutcome === 'fetched_ok'
          ? 'confirmed'
          : report.pageFetchOutcome === 'http_not_found' || report.pageFetchOutcome === 'http_gone'
            ? 'rejected'
            : 'unknown',
      detail: `Outcome: ${report.pageFetchOutcome.replace(/_/g, ' ')}${
        report.httpStatus ? ` (HTTP ${report.httpStatus})` : ''
      }`,
      evidence: report.resolvedPageUrl,
    },
    {
      step: '3',
      label: 'Confirmed Job Title',
      status: report.jobTitleCheck.status,
      detail: report.jobTitleCheck.detail,
      evidence: report.jobTitleCheck.confirmedTitle,
    },
    {
      step: '4',
      label: 'Confirmed Dubai Location',
      status: report.locationCheck.status,
      detail: report.locationCheck.detail,
      evidence: report.locationCheck.confirmedLocation,
    },
    {
      step: '5',
      label: 'Listing Active Status',
      status: report.listingActiveCheck.status,
      detail: report.listingActiveCheck.detail,
      evidence: report.listingActiveCheck.evidenceQuote,
    },
    {
      step: '6',
      label: 'Posting & Closing Dates',
      status: report.postingDate || report.closingDate ? 'confirmed' : 'unknown',
      detail: `Posted: ${report.postingDate || 'Not published'} · Closing: ${
        report.closingDate || 'Not published'
      }`,
      evidence: null,
    },
    {
      step: '7',
      label: 'Official Application URL',
      status: report.officialApplicationUrlCheck.status,
      detail: report.officialApplicationUrlCheck.detail,
      evidence: report.officialApplicationUrl,
    },
    {
      step: '8a',
      label: 'Required Education / Credentials',
      status: report.educationRequirementCheck.status,
      detail: report.educationRequirementCheck.detail,
      evidence: report.educationRequirementCheck.evidenceQuote,
    },
    {
      step: '8b',
      label: 'Required Work Experience',
      status: report.experienceRequirementCheck.status,
      detail: report.experienceRequirementCheck.detail,
      evidence: report.experienceRequirementCheck.evidenceQuote,
    },
    {
      step: '9',
      label: 'Overseas Applications Accepted',
      status: report.overseasApplicationsCheck.status,
      detail: report.overseasApplicationsCheck.detail,
      evidence: report.overseasApplicationsCheck.evidenceQuote,
    },
    {
      step: '10',
      label: 'Nationality & Ethiopian Eligibility',
      status: report.nationalityEligibilityCheck.ethiopianApplicantEligibilityStatus,
      detail: report.nationalityEligibilityCheck.detail,
      evidence:
        report.nationalityEligibilityCheck.statedNationalityClause ||
        report.nationalityEligibilityCheck.evidenceQuote,
    },
    {
      step: '11',
      label: 'UAE Visa Sponsorship Stated',
      status: report.visaSponsorshipCheck.status,
      detail: report.visaSponsorshipCheck.detail,
      evidence: report.visaSponsorshipCheck.evidenceQuote,
    },
  ];

  return (
    <div className={`border rounded-lg p-4 space-y-4 text-xs ${verdictFrameClass}`}>
      <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-slate-800 shrink-0" aria-hidden="true" />
            <span className="font-semibold text-sm text-slate-900">
              12-Point Job Verification Verdict
            </span>
            <TriStateBadge status={report.overallVerdict} />
          </div>
          <p className="text-slate-700 leading-relaxed">{report.verdictSummary}</p>
        </div>

        <div className="text-[11px] text-slate-600 sm:text-right shrink-0 space-y-0.5">
          <div>
            <span className="font-semibold text-slate-800">Step 12 Verified At:</span>{' '}
            <span className="tabular-nums">
              {new Date(report.lastVerifiedAt).toLocaleString()}
            </span>
          </div>
          <div>{formatEvidenceTier(report.evidenceSourceTier)}</div>
          {savedVerificationId && (
            <div className="text-emerald-800 font-mono">
              Audit Saved: {savedVerificationId}
            </div>
          )}
        </div>
      </div>

      {report.websiteRestrictionEncountered && (
        <div className="bg-amber-100/80 border border-amber-300 rounded p-3 flex items-start gap-2 text-amber-950">
          <Lock className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
          <div>
            <span className="font-semibold">Website Restriction Respected (Not Bypassed):</span>{' '}
            The employer site returned an access control or bot challenge. JOBBRIDGE AI never
            bypasses site restrictions—open the official URL directly in your browser to inspect.
          </div>
        </div>
      )}

      {report.employerCheck.nameImpersonationWarning && (
        <div className="bg-amber-50 border border-amber-300 rounded p-3 flex items-start gap-2 text-amber-950">
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
          <div>
            <span className="font-semibold">Employer Corroboration Notice:</span>{' '}
            {report.employerCheck.nameImpersonationWarning}
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 bg-white border border-slate-200 rounded-md p-3">
        {checkRows.map((row) => (
          <div
            key={row.step}
            className="border border-slate-100 rounded p-2.5 bg-slate-50/70 space-y-1"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="font-semibold text-slate-900">
                {row.step}. {row.label}
              </span>
              <TriStateBadge status={row.status} />
            </div>
            <div className="text-slate-700 leading-snug">{row.detail}</div>
            {row.evidence && (
              <div className="text-[11px] text-slate-500 font-mono break-all">
                Evidence: {row.evidence}
              </div>
            )}
          </div>
        ))}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-600 pt-1">
        <div>
          Policy Guardrails Active: Search snippet insufficient · Genuine name alone insufficient ·
          Zero visa/Ethiopian eligibility inference when silent.
        </div>
        {report.officialApplicationUrl && (
          <a
            href={report.officialApplicationUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 font-medium text-emerald-800 hover:underline"
          >
            <span>Open Official Application URL</span>
            <ExternalLink className="w-3 h-3" aria-hidden="true" />
          </a>
        )}
      </div>
    </div>
  );
}
