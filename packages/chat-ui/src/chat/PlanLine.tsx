import { useI18n } from '../i18n';
import { Check, ChevronDown } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';
import { Button } from '../ui/button';
import { cn } from '../ui/cn';
import { Collapsible, CollapsibleTrigger, AnimatedCollapsibleContent } from '../ui/collapsible';

export interface PlanStep { readonly text: string; readonly status: 'pending' | 'in_progress' | 'completed' }
export interface PlanPresentation { readonly id: string; readonly title: string; readonly steps: readonly PlanStep[]; readonly completedCount: number; readonly totalCount: number; readonly allCompleted: boolean }

/** Tern circular SVG progress ring that fills as steps complete and flips to a green check once done. */
export function PlanProgressRing({ completed, total, allCompleted, live = false, className }: {
  readonly completed: number;
  readonly total: number;
  readonly allCompleted: boolean;
  readonly live?: boolean;
  readonly className?: string;
}) {
  if (allCompleted && total > 0) {
    return (
      <span aria-hidden="true" className={cn('dvx-plan-done-dot', className)}>
        <Check />
      </span>
    );
  }
  const fraction = total > 0 ? Math.max(0, Math.min(1, completed / total)) : 0;
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 16 16"
      className={cn('dvx-plan-ring', live && completed === 0 && 'is-live', className)}
    >
      <circle className="dvx-plan-ring-tr" cx="8" cy="8" r="6" pathLength={1} />
      <circle
        className="dvx-plan-ring-fl"
        cx="8"
        cy="8"
        r="6"
        pathLength={1}
        strokeDasharray={`${fraction} 1`}
      />
    </svg>
  );
}

export function PlanLine({ anchor, running, override, onToggle }: {
  readonly anchor: PlanPresentation;
  readonly running: boolean;
  readonly override: boolean | null;
  readonly onToggle: (id: string, expanded: boolean) => void;
}) {
  const { t } = useI18n();
  const id = useId();
  const expanded = override ?? false;
  const live = running && !anchor.allCompleted;
  const current = anchor.steps.find((step) => step.status === 'in_progress')?.text ?? anchor.steps.find((step) => step.status === 'pending')?.text ?? anchor.title;
  const completedTitle = anchor.totalCount === 1
    ? t("Completed 1 step")
    : t("Completed {count} steps", { count: anchor.totalCount });
  const title = anchor.allCompleted ? completedTitle : expanded ? t("Task plan") : current;
  const progress = `${anchor.completedCount} of ${anchor.totalCount} steps completed`;
  return <Collapsible open={expanded} onOpenChange={(open) => onToggle(anchor.id, open)} asChild>
    <section aria-label={t("Task plan, {p0}", { p0: progress })} data-transcript-quote-exclude="" className="dvx-plan" data-live={live} data-complete={anchor.allCompleted}>
      <CollapsibleTrigger asChild>
        <Button variant="plain" size="none" className="dvx-plan-trigger" aria-controls={id}
          aria-label={t("{p0} plan steps: {p1}. {p2}", { p0: expanded ? t("Hide") : t("Show"), p1: title, p2: progress })} title={title}>
          <PlanProgressRing completed={anchor.completedCount} total={anchor.totalCount} allCompleted={anchor.allCompleted} live={live} />
          <span className="dvx-plan-title"><span key={title} className="dvx-plan-title-text">{title}</span></span>
          <span className="dvx-plan-count" aria-hidden="true">{anchor.completedCount} / {anchor.totalCount}</span>
          <ChevronDown aria-hidden="true" className="dvx-plan-chevron" />
        </Button>
      </CollapsibleTrigger>
      <AnimatedCollapsibleContent id={id} open={expanded} className="dvx-plan-details">
        <PlanSteps steps={anchor.steps} />
      </AnimatedCollapsibleContent>
    </section>
  </Collapsible>;
}

export function PlanChecklistCard({ steps, completedCount, totalCount, live = false, stateLabel, errorMessage }: {
  readonly steps: readonly PlanStep[];
  readonly completedCount: number;
  readonly totalCount: number;
  readonly live?: boolean;
  readonly stateLabel?: string;
  readonly errorMessage?: string;
}) {
  const { t } = useI18n();
  const id = useId();
  const allCompleted = totalCount > 0 && completedCount === totalCount;
  const [open, setOpen] = useState(() => !allCompleted);
  return <Collapsible open={open} onOpenChange={setOpen} asChild>
    <section aria-label={t("Task plan")} data-transcript-quote-exclude="" className="dvx-checklist-card" data-complete={allCompleted || undefined}>
      <CollapsibleTrigger asChild>
        <Button variant="plain" size="none" aria-controls={id} className="dvx-checklist-head">
          <PlanProgressRing completed={completedCount} total={totalCount} allCompleted={allCompleted} live={live} />
          <span className="dvx-checklist-title">{t("Task plan")}</span>
          {stateLabel ? <span data-ui-notice="" className="dvx-checklist-state">{stateLabel}</span> : null}
          <span data-ui-notice="" className="dvx-checklist-count">{completedCount}/{totalCount}</span>
          <ChevronDown aria-hidden="true" className="dvx-plan-chevron" />
        </Button>
      </CollapsibleTrigger>
      <AnimatedCollapsibleContent id={id} open={open} className="dvx-plan-details">
        <div className="dvx-checklist-body">
          <PlanSteps steps={steps} />
          {errorMessage ? <p role="status" className="v2-tool-error">{errorMessage}</p> : null}
        </div>
      </AnimatedCollapsibleContent>
    </section>
  </Collapsible>;
}

export function PlanSteps({ steps }: { readonly steps: readonly PlanStep[] }) {
  const { t } = useI18n();
  const previousCompletedRef = useRef<ReadonlySet<string> | null>(null);
  useEffect(() => {
    previousCompletedRef.current = new Set(
      steps
        .map((step, index) => (step.status === 'completed' ? `${index}:${step.text}` : null))
        .filter((key): key is string => key !== null),
    );
  }, [steps]);

  return <ol className="dvx-plan-steps" aria-label={t("Plan steps")} data-transcript-quote-exclude="">
    {steps.map((step, index) => {
      const key = `${index}:${step.text}`;
      const fresh = step.status === 'completed'
        && previousCompletedRef.current !== null
        && !previousCompletedRef.current.has(key);
      return <li key={key} className="dvx-plan-step" data-status={step.status} data-fresh={fresh || undefined}
        aria-current={step.status === 'in_progress' ? 'step' : undefined}>
        <span aria-hidden="true" className="dvx-plan-step-marker">{step.status === 'completed' ? <Check /> : null}</span>
        <span className="sr-only">{step.status === 'completed' ? t("Completed:") : step.status === 'in_progress' ? t("In progress:") : t("Pending:")}</span>
        <span>{step.text}</span>
      </li>;
    })}
  </ol>;
}
