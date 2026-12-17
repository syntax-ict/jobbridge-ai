import { useRef, useState, type ReactNode } from 'react';
import { AlertCircle, ShieldAlert } from 'lucide-react';
import { useAuth } from '../../context/AuthContext.tsx';
import type { NavModuleId } from '../../shared/types.ts';
import { AuthPanel } from '../auth/AuthPanel.tsx';
import { EmptyStatePanel, LoadingSkeletonPanel } from '../common/StatePanels.tsx';
import { SidebarNav } from './SidebarNav.tsx';
import { TopHeader } from './TopHeader.tsx';
import { MODULE_TITLES } from './navigationConfig.ts';

interface DashboardShellProps {
  activeModule: NavModuleId;
  onSelectModule: (id: NavModuleId) => void;
  children: ReactNode;
}

export function DashboardShell({
  activeModule,
  onSelectModule,
  children,
}: DashboardShellProps) {
  const {
    authReady,
    user,
    userAccount,
    isAdmin,
    isEmailVerified,
    serverRole,
    profile,
    dataError,
    signOutUser,
  } = useAuth();
  const [mobileOpen, setMobileOpen] = useState(false);
  const mobileMenuButtonRef = useRef<HTMLButtonElement>(null);

  const heading = MODULE_TITLES[activeModule];
  const isProtectedUnlocked = Boolean(user && isEmailVerified);
  const isAccountSuspended = Boolean(userAccount?.accountStatus === 'suspended' && !isAdmin);

  return (
    <div className="min-h-screen bg-slate-50 flex">
      <SidebarNav
        activeModule={activeModule}
        onSelectModule={onSelectModule}
        isAdmin={isAdmin}
        isAdultVerified={Boolean(profile?.isAdultConfirmed)}
        mobileOpen={mobileOpen}
        onCloseMobile={() => setMobileOpen(false)}
        restoreFocusRef={mobileMenuButtonRef}
      />

      <div className="flex-1 min-w-0 flex flex-col">
        <TopHeader
          activeModule={activeModule}
          user={user}
          authReady={authReady}
          role={serverRole}
          mobileOpen={mobileOpen}
          mobileMenuButtonRef={mobileMenuButtonRef}
          onOpenMobileMenu={() => setMobileOpen(true)}
          onSignOut={signOutUser}
          onGoToAuth={() => onSelectModule('overview')}
        />

        <main className="flex-1 px-4 sm:px-6 lg:px-8 py-6 lg:py-8">
          <div className="max-w-[1200px] mx-auto space-y-6">
            <div className="border-b border-slate-200 pb-4">
              <h1 className="text-xl sm:text-2xl font-semibold text-slate-900 tracking-tight">
                {isProtectedUnlocked ? heading.title : 'Authenticated Career Workspace'}
              </h1>
              <p className="mt-1 text-sm text-slate-600">
                {isProtectedUnlocked
                  ? heading.subtitle
                  : 'Sign in with a verified email account to access your protected applicant dashboard.'}
              </p>
            </div>

            {dataError && (
              <div
                role="alert"
                className="bg-red-50 border border-red-200 rounded-lg p-4 flex items-start gap-3 text-sm text-red-900"
              >
                <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" aria-hidden="true" />
                <span>{dataError}</span>
              </div>
            )}

            {!authReady ? (
              <LoadingSkeletonPanel rows={4} />
            ) : !isProtectedUnlocked ? (
              <AuthPanel />
            ) : isAccountSuspended ? (
              <EmptyStatePanel
                icon={ShieldAlert}
                title="Account Suspended"
                description="Your JOBBRIDGE AI applicant account has been temporarily suspended by an administrator. Please contact support or an administrator to review your eligibility status."
                actionLabel="Sign Out"
                onAction={() => void signOutUser()}
              />
            ) : (
              children
            )}
          </div>
        </main>
      </div>
    </div>
  );
}
