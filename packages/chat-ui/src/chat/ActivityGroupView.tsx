import { useI18n } from '../i18n';
import { useId, useRef, type CSSProperties, type ReactNode } from 'react';
import { ChevronRight } from 'lucide-react';
import { ProcessGroupContext, ProcessLatestContext, useProcessDisclosure } from './processPresentation';
import { Button } from '../ui/button';
import { Collapsible, CollapsibleTrigger, AnimatedCollapsibleContent } from '../ui/collapsible';
export interface ActivityPresentation {
  readonly running: boolean;
  readonly action: string;
  readonly summary?: string;
  readonly target?: string | null;
  readonly targetTitle?: string | null;
  readonly latestAction?: string;
  readonly latestTarget?: string | null;
  readonly latestTargetTitle?: string | null;
  readonly targetTone?: 'thought';
  readonly facts: readonly string[];
  readonly detailFacts?: readonly string[];
  readonly failed: boolean;
  readonly waiting?: boolean;
  readonly count: number;
  readonly notice?: string;
}
export function ActivityGroupView({ messageId, groupId, presentation, children, latest }: {
  readonly messageId: string; readonly groupId: string; readonly presentation: ActivityPresentation;
  readonly children: ReactNode; readonly attention?: ReactNode; readonly latest?: ReactNode;
}) {
  const { t } = useI18n();
  const disclosure = useProcessDisclosure(messageId, groupId, false, false, { surface: 'history', records: presentation.count });
  const id = useId();
  const summaryText = presentation.summary || t('{count} records', { count: presentation.count });
  const resolvedAction = presentation.latestAction ?? presentation.action;
  const resolvedTarget = presentation.latestTarget ?? presentation.target ?? null;
  const resolvedTargetTitle = presentation.latestTargetTitle ?? presentation.targetTitle ?? resolvedTarget;
  const resolvedTargetTone = presentation.targetTone;
  const liveStep = useRef({
    action: resolvedAction,
    target: resolvedTarget,
    targetTitle: resolvedTargetTitle,
    targetTone: resolvedTargetTone,
    actionVersion: 0,
    targetVersion: 0,
    shimmerDelay: '0s',
  });
  if (!presentation.running) {
    liveStep.current = { action: 'Processing', target: null, targetTitle: null, targetTone: undefined, actionVersion: 0, targetVersion: 0, shimmerDelay: '0s' };
  } else {
    const holdPrevious = resolvedAction === 'Processing' && liveStep.current.action !== 'Processing';
    const incomingAction = holdPrevious ? liveStep.current.action : resolvedAction;
    const incomingTarget = holdPrevious ? liveStep.current.target : resolvedTarget;
    const incomingTargetTitle = holdPrevious ? liveStep.current.targetTitle : resolvedTargetTitle;
    const incomingTargetTone = holdPrevious ? liveStep.current.targetTone : resolvedTargetTone;
    const actionChanged = incomingAction !== liveStep.current.action;
    const targetChanged = incomingTarget !== liveStep.current.target;
    if (actionChanged || targetChanged || incomingTargetTitle !== liveStep.current.targetTitle || incomingTargetTone !== liveStep.current.targetTone) {
      const nowSeconds = (typeof performance !== 'undefined' ? performance.now() : 0) / 1000;
      liveStep.current = {
        action: incomingAction,
        target: incomingTarget,
        targetTitle: incomingTargetTitle,
        targetTone: incomingTargetTone,
        actionVersion: liveStep.current.actionVersion + (actionChanged ? 1 : 0),
        targetVersion: liveStep.current.targetVersion + (targetChanged ? 1 : 0),
        shimmerDelay: actionChanged || targetChanged ? `${-(nowSeconds % 1.8).toFixed(3)}s` : liveStep.current.shimmerDelay,
      };
    }
  }
  const activeAction = liveStep.current.action;
  const activeTarget = liveStep.current.target;
  const activeTargetTitle = liveStep.current.targetTitle;
  const activeTargetTone = liveStep.current.targetTone;
  return <div className="v2-activity-group min-w-0">
    {presentation.count > 0 ? <Collapsible open={disclosure.expanded}>
    <CollapsibleTrigger asChild><Button ref={disclosure.buttonRef} variant="plain" size="none" aria-label={t('Process: {action}', { action: t('Execution history') })} aria-controls={id} onClick={disclosure.toggle} className="v2-explored-summary select-none">
      <span className="v2-explored-verb">{t('Explored')}</span>
      <span className="v2-explored-counts" title={summaryText}>{summaryText}</span>
      {presentation.facts.length ? <span className={`v2-explored-facts ${presentation.failed ? 'failed' : ''}`}>{presentation.facts.join(' · ')}</span> : null}
      <ChevronRight className="v2-explored-chev" />
    </Button></CollapsibleTrigger>
    <AnimatedCollapsibleContent id={id} ref={disclosure.contentRef} open={disclosure.expanded} visible={disclosure.visible}>
      {disclosure.mounted ? <div className="v2-activity-items min-w-0">
        <ProcessGroupContext.Provider value={true}>{children}</ProcessGroupContext.Provider>
        {presentation.detailFacts?.length ? <p data-ui-notice="" className="py-1 text-[11px] text-muted-foreground">{presentation.detailFacts.join(' · ')}</p> : null}
      </div> : null}
    </AnimatedCollapsibleContent>
    {presentation.running ? <AnimatedCollapsibleContent open={!disclosure.expanded} visible={!disclosure.visible}>
      {!disclosure.expanded ? <Button variant="plain" size="none" aria-controls={id} aria-expanded={disclosure.expanded} onClick={disclosure.toggle}
        style={{ '--shimmer-delay': liveStep.current.shimmerDelay } as CSSProperties} className="v2-running-latest select-none">
        <span key={`action:${liveStep.current.actionVersion}`} className="v2-running-slot v2-running-slot-action">
          <span className="v2-shimmer-text">{t(activeAction)}</span>
        </span>
        {activeTarget ? <span key={`target:${liveStep.current.targetVersion}`} className="v2-running-slot v2-running-slot-target">
          <span className="v2-shimmer-sub" data-tone={activeTargetTone} title={activeTargetTitle ?? activeTarget}>{activeTarget}</span>
        </span> : null}
      </Button> : null}
    </AnimatedCollapsibleContent> : null}
    </Collapsible> : null}
    {presentation.waiting ? <p data-ui-notice="" role="status" className="select-none py-0.5 text-xs text-muted-foreground">{t(presentation.action)}</p> : null}
    {presentation.notice ? <p data-ui-notice="" role="status" className={`select-none py-0.5 text-xs ${presentation.failed ? 'text-destructive' : 'text-muted-foreground'}`}>{presentation.notice}</p> : null}
    {latest ? <ProcessGroupContext.Provider value={false}>
      <ProcessLatestContext.Provider value={true}>{latest}</ProcessLatestContext.Provider>
    </ProcessGroupContext.Provider> : null}
  </div>;
}
