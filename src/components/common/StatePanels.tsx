import type { ReactNode } from 'react';
import { ShieldAlert, type LucideIcon } from 'lucide-react';

interface EmptyStatePanelProps {
  icon: LucideIcon;
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
  footnote?: string;
}

export function EmptyStatePanel({
  icon: Icon,
  title,
  description,
  actionLabel,
  onAction,
  footnote,
}: EmptyStatePanelProps) {
  return (
    <div className="bg-white border border-slate-200 rounded-lg p-8 text-center max-w-2xl mx-auto">
      <div className="w-10 h-10 rounded-md bg-slate-100 text-slate-600 flex items-center justify-center mx-auto">
        <Icon className="w-5 h-5" aria-hidden="true" />
      </div>
      <h2 className="mt-4 text-base font-semibold text-slate-900">{title}</h2>
      <p className="mt-2 text-sm text-slate-600 leading-relaxed max-w-lg mx-auto">{description}</p>
      {actionLabel && onAction && (
        <div className="mt-5">
          <button
            type="button"
            onClick={onAction}
            className="inline-flex items-center justify-center px-4 py-2 text-sm font-medium text-white bg-emerald-700 hover:bg-emerald-800 rounded-md transition-colors whitespace-nowrap cursor-pointer"
          >
            {actionLabel}
          </button>
        </div>
      )}
      {footnote && <p className="mt-4 text-xs text-slate-500">{footnote}</p>}
    </div>
  );
}

export function LoadingSkeletonPanel({ rows = 4 }: { rows?: number }) {
  return (
    <div className="bg-white border border-slate-200 rounded-lg p-6 space-y-4" aria-busy="true">
      <div className="h-5 w-48 bg-slate-200 rounded animate-pulse" />
      <div className="space-y-3">
        {Array.from({ length: rows }).map((_, idx) => (
          <div key={idx} className="h-10 bg-slate-100 rounded animate-pulse" />
        ))}
      </div>
    </div>
  );
}

export function AdultEligibilityGateNotice({
  isSignedIn,
  onSignIn,
  onGoToRegistration,
  moduleName,
}: {
  isSignedIn: boolean;
  onSignIn: () => Promise<void>;
  onGoToRegistration: () => void;
  moduleName: string;
}) {
  return (
    <div className="bg-white border border-slate-200 rounded-lg p-6 space-y-4">
      <div className="flex items-start gap-3">
        <ShieldAlert className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" aria-hidden="true" />
        <div className="space-y-1.5">
          <h2 className="text-base font-semibold text-slate-900">
            Adult Eligibility Confirmation Required for {moduleName}
          </h2>
          <p className="text-sm text-slate-600 leading-relaxed">
            JOBBRIDGE AI strictly serves adult Ethiopian applicants aged 18 or older. CVs,
            qualifications, and Dubai employment workflows remain locked until you sign in and
            complete your 18+ eligibility verification.
          </p>
        </div>
      </div>

      <div className="pt-1 flex flex-wrap items-center gap-3">
        {!isSignedIn ? (
          <button
            type="button"
            onClick={() => void onSignIn()}
            className="px-4 py-2 text-sm font-medium text-white bg-emerald-700 hover:bg-emerald-800 rounded-md transition-colors whitespace-nowrap cursor-pointer"
          >
            Sign In with Google
          </button>
        ) : (
          <button
            type="button"
            onClick={onGoToRegistration}
            className="px-4 py-2 text-sm font-medium text-white bg-emerald-700 hover:bg-emerald-800 rounded-md transition-colors whitespace-nowrap cursor-pointer"
          >
            Complete 18+ Applicant Registration
          </button>
        )}
      </div>
    </div>
  );
}

export function SectionCard({
  title,
  subtitle,
  action,
  children,
}: {
  title: string;
  subtitle?: string;
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="bg-white border border-slate-200 rounded-lg">
      <div className="px-6 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-base font-semibold text-slate-900">{title}</h2>
          {subtitle && <p className="text-xs text-slate-500 mt-0.5">{subtitle}</p>}
        </div>
        {action && <div className="shrink-0">{action}</div>}
      </div>
      <div className="p-6">{children}</div>
    </section>
  );
}
