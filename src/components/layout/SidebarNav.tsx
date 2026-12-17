import { useEffect, useRef, type RefObject } from 'react';
import { X } from 'lucide-react';
import type { NavModuleId } from '../../shared/types.ts';
import { NAV_ITEMS } from './navigationConfig.ts';

interface SidebarNavProps {
  activeModule: NavModuleId;
  onSelectModule: (id: NavModuleId) => void;
  isAdmin: boolean;
  isAdultVerified: boolean;
  mobileOpen: boolean;
  onCloseMobile: () => void;
  restoreFocusRef?: RefObject<HTMLButtonElement | null>;
}

const SECTIONS: Array<'Workspace' | 'Career Intelligence' | 'Applications' | 'Governance'> = [
  'Workspace',
  'Career Intelligence',
  'Applications',
  'Governance',
];

export function SidebarNav({
  activeModule,
  onSelectModule,
  isAdmin,
  isAdultVerified,
  mobileOpen,
  onCloseMobile,
  restoreFocusRef,
}: SidebarNavProps) {
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const wasOpenRef = useRef(false);

  useEffect(() => {
    if (mobileOpen) {
      wasOpenRef.current = true;
      const frame = requestAnimationFrame(() => {
        closeButtonRef.current?.focus();
      });
      const handleKeyDown = (event: KeyboardEvent) => {
        if (event.key === 'Escape') {
          onCloseMobile();
        }
      };
      window.addEventListener('keydown', handleKeyDown);
      return () => {
        cancelAnimationFrame(frame);
        window.removeEventListener('keydown', handleKeyDown);
      };
    } else if (wasOpenRef.current) {
      wasOpenRef.current = false;
      restoreFocusRef?.current?.focus();
    }
    return undefined;
  }, [mobileOpen, onCloseMobile, restoreFocusRef]);

  const handleSelect = (id: NavModuleId) => {
    onSelectModule(id);
    onCloseMobile();
  };

  const navContent = (isMobileDrawer: boolean) => (
    <div className="flex flex-col h-full bg-white border-r border-slate-200">
      <div className="h-16 px-5 flex items-center justify-between border-b border-slate-200 shrink-0">
        <span className="font-display text-base font-bold tracking-tight text-slate-900 whitespace-nowrap">
          JOBBRIDGE AI
        </span>
        <button
          ref={isMobileDrawer ? closeButtonRef : undefined}
          type="button"
          onClick={onCloseMobile}
          aria-label="Close navigation menu"
          className="lg:hidden p-2 text-slate-600 hover:text-slate-900 rounded-md cursor-pointer"
        >
          <X className="w-4 h-4" aria-hidden="true" />
        </button>
      </div>

      <nav className="flex-1 overflow-y-auto px-3 py-5 space-y-6" aria-label="Main navigation">
        {SECTIONS.map((section) => {
          const items = NAV_ITEMS.filter(
            (item) => item.section === section && (!item.adminOnly || isAdmin)
          );
          if (items.length === 0) return null;

          return (
            <div key={section} className="space-y-1">
              <div className="px-3 pb-1.5 text-xs font-medium text-slate-500">
                {section}
              </div>
              <ul className="space-y-0.5">
                {items.map((item) => {
                  const Icon = item.icon;
                  const isActive = activeModule === item.id;
                  return (
                    <li key={item.id}>
                      <button
                        type="button"
                        onClick={() => handleSelect(item.id)}
                        aria-current={isActive ? 'page' : undefined}
                        className={`w-full flex items-center gap-3 px-3 py-2 text-sm font-medium rounded-md transition-colors whitespace-nowrap text-left cursor-pointer ${
                          isActive
                            ? 'bg-emerald-50 text-emerald-900'
                            : 'text-slate-700 hover:bg-slate-100 hover:text-slate-900'
                        }`}
                      >
                        <Icon
                          className={`w-4 h-4 shrink-0 ${
                            isActive ? 'text-emerald-700' : 'text-slate-500'
                          }`}
                          aria-hidden="true"
                        />
                        <span className="truncate">{item.label}</span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>
          );
        })}
      </nav>

      <div className="p-4 border-t border-slate-200 text-xs text-slate-600 space-y-1 shrink-0">
        <div className="font-medium text-slate-900">Ethiopia to Dubai Corridor</div>
        <div>
          Eligibility: {isAdultVerified ? 'Confirmed 18+ Adult' : '18+ Verification Required'}
        </div>
      </div>
    </div>
  );

  return (
    <>
      <aside className="hidden lg:block w-[260px] shrink-0 h-screen sticky top-0">
        {navContent(false)}
      </aside>

      {mobileOpen && (
        <div
          id="mobile-workspace-drawer"
          role="dialog"
          aria-modal="true"
          aria-label="Workspace navigation menu"
          className="fixed inset-0 z-50 lg:hidden flex"
        >
          <div
            className="fixed inset-0 bg-slate-900/40"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <aside className="relative z-10 w-[260px] max-w-[85vw] h-full">
            {navContent(true)}
          </aside>
        </div>
      )}
    </>
  );
}
