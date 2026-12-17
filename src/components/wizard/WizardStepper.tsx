import { Check } from 'lucide-react';
import { WIZARD_STEPS, type WizardStepIndex } from './WizardTypes.ts';

interface WizardStepperProps {
  currentStep: WizardStepIndex;
  onSelectStep: (step: WizardStepIndex) => void;
  allowFreeNavigation: boolean;
}

export function WizardStepper({
  currentStep,
  onSelectStep,
  allowFreeNavigation,
}: WizardStepperProps) {
  return (
    <nav
      aria-label="Applicant Profile Wizard Steps"
      className="bg-white border border-slate-200 rounded-lg p-4"
    >
      <ol className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
        {WIZARD_STEPS.map((step) => {
          const isActive = step.index === currentStep;
          const isCompleted = step.index < currentStep;
          const canClick = allowFreeNavigation || step.index <= currentStep;

          return (
            <li key={step.index}>
              <button
                type="button"
                disabled={!canClick}
                onClick={() => canClick && onSelectStep(step.index)}
                aria-current={isActive ? 'step' : undefined}
                className={`w-full text-left px-3 py-2.5 rounded-md border transition-colors flex items-center gap-2.5 ${
                  isActive
                    ? 'bg-emerald-50 border-emerald-700 text-emerald-950 cursor-pointer'
                    : isCompleted
                      ? 'bg-white border-slate-300 text-slate-800 hover:bg-slate-50 cursor-pointer'
                      : allowFreeNavigation
                        ? 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50 cursor-pointer'
                        : 'bg-slate-50 border-slate-200 text-slate-600 opacity-80 cursor-not-allowed'
                }`}
              >
                <span
                  className={`w-6 h-6 rounded-md text-xs font-semibold flex items-center justify-center shrink-0 tabular-nums ${
                    isActive
                      ? 'bg-emerald-700 text-white'
                      : isCompleted
                        ? 'bg-emerald-100 text-emerald-800'
                        : 'bg-slate-200 text-slate-600'
                  }`}
                >
                  {isCompleted ? <Check className="w-3.5 h-3.5" aria-hidden="true" /> : step.index + 1}
                </span>
                <span className="min-w-0">
                  <span className="block text-xs font-semibold truncate">{step.shortLabel}</span>
                  <span className="block text-[11px] text-slate-500 truncate">
                    Step {step.index + 1} of {WIZARD_STEPS.length}
                  </span>
                </span>
              </button>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
