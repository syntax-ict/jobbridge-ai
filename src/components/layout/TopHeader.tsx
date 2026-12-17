import type { RefObject } from 'react';
import { LogIn, LogOut, Menu } from 'lucide-react';
import type { User } from 'firebase/auth';
import type { NavModuleId, UserRole } from '../../shared/types.ts';
import { MODULE_TITLES } from './navigationConfig.ts';

interface TopHeaderProps {
  activeModule: NavModuleId;
  user: User | null;
  authReady: boolean;
  role: UserRole;
  mobileOpen: boolean;
  mobileMenuButtonRef?: RefObject<HTMLButtonElement | null>;
  onOpenMobileMenu: () => void;
  onSignOut: () => Promise<void>;
  onGoToAuth: () => void;
}

export function TopHeader({
  activeModule,
  user,
  authReady,
  role,
  mobileOpen,
  mobileMenuButtonRef,
  onOpenMobileMenu,
  onSignOut,
  onGoToAuth,
}: TopHeaderProps) {
  const currentTitle = MODULE_TITLES[activeModule].title;

  return (
    <header className="h-16 bg-white border-b border-slate-200 px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-3 sm:gap-6 sticky top-0 z-30">
      <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
        <button
          ref={mobileMenuButtonRef}
          type="button"
          onClick={onOpenMobileMenu}
          aria-label="Open navigation menu"
          aria-expanded={mobileOpen}
          aria-controls="mobile-workspace-drawer"
          className="lg:hidden p-2 text-slate-600 hover:text-slate-900 rounded-md cursor-pointer"
        >
          <Menu className="w-5 h-5" aria-hidden="true" />
        </button>

        <div className="flex items-center gap-2 text-sm min-w-0">
          <span className="text-slate-500 whitespace-nowrap hidden sm:inline">JOBBRIDGE AI</span>
          <span className="text-slate-300 hidden sm:inline" aria-hidden="true">
            /
          </span>
          <span className="font-semibold text-slate-900 truncate">{currentTitle}</span>
        </div>
      </div>

      <div className="flex items-center gap-4 shrink-0">
        {!authReady ? (
          <span className="text-xs text-slate-500 whitespace-nowrap">Checking session...</span>
        ) : user ? (
          <div className="flex items-center gap-4 shrink-0">
            <span className="hidden md:inline text-xs text-slate-600 truncate max-w-[260px]">
              {user.email} · {role === 'admin' ? 'Administrator' : 'Applicant'}
            </span>
            <button
              type="button"
              onClick={() => void onSignOut()}
              className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Sign Out</span>
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={onGoToAuth}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-emerald-700 hover:bg-emerald-800 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <LogIn className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Sign In</span>
          </button>
        )}
      </div>
    </header>
  );
}
