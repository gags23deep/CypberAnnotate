import { useState, useEffect } from 'react';
import { cn } from '@/lib/utils';
import { FocusTrap } from '@/components/a11y/FocusTrap';

/**
 * First-time student onboarding tutorial.
 *
 * PRD 9.3:
 *  - Onboarding: first-time guided tutorial (dismissible)
 *  - In-app tutorial (< 3 minutes)
 *
 * PRD 11.3:
 *  - Student orientation: in-app tutorial (< 3 minutes), printable quick-reference card
 */

const STEPS = [
  {
    title: 'Welcome to CyberAnnotate',
    description: 'Collaboratively annotate texts, PDFs, and web content with your classmates.',
    icon: '1',
  },
  {
    title: 'Select & Highlight',
    description: 'Select any text to highlight it. Choose a color, then add your comment.',
    icon: '2',
  },
  {
    title: 'Reply & Discuss',
    description: 'Click on any annotation to see the discussion thread. Reply to start a conversation.',
    icon: '3',
  },
  {
    title: 'Layers & Privacy',
    description: 'Switch between Public (everyone sees), Private (only you), and Group layers.',
    icon: '4',
  },
  {
    title: 'You\'re Ready!',
    description: 'Start annotating! Use the sidebar to view all annotations and filter by layer.',
    icon: '5',
  },
];

interface OnboardingTutorialProps {
  onComplete: () => void;
}

export function OnboardingTutorial({ onComplete }: OnboardingTutorialProps) {
  const [step, setStep] = useState(0);
  const [visible, setVisible] = useState(true);

  // Check if user has seen the tutorial
  useEffect(() => {
    const seen = localStorage.getItem('cyberannotate-onboarding-complete');
    if (seen === 'true') setVisible(false);
  }, []);

  const handleComplete = () => {
    localStorage.setItem('cyberannotate-onboarding-complete', 'true');
    setVisible(false);
    onComplete();
  };

  const handleDismiss = () => {
    handleComplete();
  };

  if (!visible) return null;

  const currentStep = STEPS[step];
  const isLast = step === STEPS.length - 1;

  return (
    <div
      className="fixed inset-0 z-[9999] flex items-center justify-center bg-black/50"
      role="dialog"
      aria-modal="true"
      aria-label="Onboarding tutorial"
    >
      <FocusTrap active={true}>
        <div className="bg-background rounded-xl shadow-2xl max-w-md w-full mx-4 overflow-hidden">
          {/* Progress bar */}
          <div className="h-1 bg-muted">
            <div
              className="h-full bg-primary transition-all duration-300"
              style={{ width: `${((step + 1) / STEPS.length) * 100}%` }}
              role="progressbar"
              aria-valuenow={step + 1}
              aria-valuemin={1}
              aria-valuemax={STEPS.length}
              aria-label={`Step ${step + 1} of ${STEPS.length}`}
            />
          </div>

          <div className="p-6 space-y-4">
            {/* Step indicator */}
            <div className="flex items-center gap-3">
              <span className="w-10 h-10 rounded-full bg-primary text-primary-foreground flex items-center justify-center text-lg font-bold">
                {currentStep.icon}
              </span>
              <div>
                <h2 className="text-lg font-semibold">{currentStep.title}</h2>
                <p className="text-sm text-muted-foreground">
                  Step {step + 1} of {STEPS.length}
                </p>
              </div>
            </div>

            <p className="text-sm leading-relaxed">{currentStep.description}</p>

            {/* Dots */}
            <div className="flex justify-center gap-1.5" aria-hidden="true">
              {STEPS.map((_, i) => (
                <span
                  key={i}
                  className={cn(
                    'w-2 h-2 rounded-full transition-colors',
                    i === step ? 'bg-primary' : 'bg-muted',
                  )}
                />
              ))}
            </div>

            {/* Actions */}
            <div className="flex items-center justify-between pt-2">
              <button
                onClick={handleDismiss}
                className="text-sm text-muted-foreground hover:text-foreground
                           focus:outline-none focus:ring-2 focus:ring-ring rounded px-2 py-1"
              >
                Skip tutorial
              </button>
              <div className="flex gap-2">
                {step > 0 && (
                  <button
                    onClick={() => setStep(step - 1)}
                    className="px-4 py-2 text-sm border rounded hover:bg-muted
                               focus:outline-none focus:ring-2 focus:ring-ring"
                  >
                    Back
                  </button>
                )}
                <button
                  onClick={isLast ? handleComplete : () => setStep(step + 1)}
                  className="px-4 py-2 text-sm bg-primary text-primary-foreground rounded
                             focus:outline-none focus:ring-2 focus:ring-ring"
                >
                  {isLast ? 'Get Started' : 'Next'}
                </button>
              </div>
            </div>
          </div>
        </div>
      </FocusTrap>
    </div>
  );
}
