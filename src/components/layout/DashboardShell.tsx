import { useState, type ReactNode } from 'react';
import { AlertCircle } from 'lucide-react';
import { useAuth } from '../../context/AuthContext.tsx';
import type { NavModuleId } from '../../shared/types.ts';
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
  const { authReady, user, isAdmin, summary, dataError, signInWithGoogle, signOutUser } =
    useAuth();
  const [mobileOpen, setMobileOpen] = useState(false);

  const heading = MODULE_TITLES[activeModule];

  return (
    <div className="min-h-screen bg-slate-50 flex">
      <SidebarNav
        activeModule={activeModule}
        onSelectModule={onSelectModule}
        isAdmin={isAdmin}
        isAdultVerified={Boolean(summary?.isAdultConfirmed)}
        mobileOpen={mobileOpen}
        onCloseMobile={() => setMobileOpen(false)}
      />

      <div className="flex-1 min-w-0 flex flex-col">
        <TopHeader
          activeModule={activeModule}
          user={user}
          authReady={authReady}
          onOpenMobileMenu={() => setMobileOpen(true)}
          onSignIn={signInWithGoogle}
          onSignOut={signOutUser}
        />

        <main className="flex-1 px-4 sm:px-6 lg:px-8 py-6 lg:py-8">
          <div className="max-w-[1200px] mx-auto space-y-6">
            <div className="border-b border-slate-200 pb-4">
              <h1 className="text-xl sm:text-2xl font-semibold text-slate-900 tracking-tight">
                {heading.title}
              </h1>
              <p className="mt-1 text-sm text-slate-600">{heading.subtitle}</p>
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

            {children}
          </div>
        </main>
      </div>
    </div>
  );
}
