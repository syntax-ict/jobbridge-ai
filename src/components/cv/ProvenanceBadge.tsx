import type { ConfidenceLevel, InformationStatus, ProvenanceSource } from '../../shared/types.ts';

const STATUS_STYLES: Record<InformationStatus, { label: string; className: string }> = {
  confirmed: {
    label: 'Confirmed',
    className: 'bg-emerald-50 text-emerald-900 border-emerald-200',
  },
  cv_extracted: {
    label: 'CV-Extracted',
    className: 'bg-sky-50 text-sky-900 border-sky-200',
  },
  applicant_provided: {
    label: 'Applicant-Provided',
    className: 'bg-slate-100 text-slate-800 border-slate-300',
  },
  conflicting: {
    label: 'Conflicting',
    className: 'bg-amber-50 text-amber-950 border-amber-300',
  },
  missing: {
    label: 'Missing',
    className: 'bg-red-50 text-red-900 border-red-200',
  },
};

const SOURCE_LABELS: Record<ProvenanceSource, string> = {
  both_matched: 'CV + Profile Match',
  cv_document: 'CV Document',
  applicant_profile: 'Applicant Profile',
  not_found: 'Not Found',
};

interface ProvenanceBadgeProps {
  status: InformationStatus;
  source: ProvenanceSource;
  confidence: ConfidenceLevel;
  confidenceScore: number;
}

export function ProvenanceBadge({
  status,
  source,
  confidence,
  confidenceScore,
}: ProvenanceBadgeProps) {
  const style = STATUS_STYLES[status];

  return (
    <div className="space-y-1">
      <span
        className={`inline-block text-[11px] font-medium px-2 py-0.5 rounded border whitespace-nowrap ${style.className}`}
      >
        {style.label}
      </span>
      <div className="text-[11px] text-slate-500 tabular-nums">
        {SOURCE_LABELS[source]} ·{' '}
        {confidence === 'none' ? 'No evidence' : `${confidence} (${confidenceScore}%)`}
      </div>
    </div>
  );
}
