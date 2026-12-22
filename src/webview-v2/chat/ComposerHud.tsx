import { useI18n } from '@droidvisx/chat-ui/i18n';
import { useEffect, useMemo, useState } from 'react';
import { Check, ChevronUp } from 'lucide-react';
import type { AssistantWebviewState } from '../state/types';
import { Button } from '../ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '../ui/overlays';
import { resolveToolAction } from '../../shared/transcript/toolActivity';
import { classifyExploreTool } from './transcript/activityGrouping';
import { compactExploreTarget } from './transcript/compactTarget';
import { createPlanAnchorSelector, isPlanLive, latestPlanFromAnchors } from './transcript/planAnchor';

function formatElapsed(seconds: number): string {
  if (seconds < 60) return `${seconds}s`;
  const minutes = Math.floor(seconds / 60);
  const remainder = seconds % 60;
  return `${minutes}m ${String(remainder).padStart(2, '0')}s`;
}

export function ComposerHud({ state, running, turnBusy }: {
  readonly state: AssistantWebviewState;
  readonly running: boolean;
  readonly turnBusy: boolean;
}) {
  const { t } = useI18n();
  const [planOpen, setPlanOpen] = useState(false);
  const selectPlans = useMemo(() => createPlanAnchorSelector(), []);
  const latestPlan = useMemo(
    () => latestPlanFromAnchors(selectPlans(state.transcript)),
    [selectPlans, state.transcript],
  );
  const planLive = latestPlan !== null && isPlanLive(latestPlan, running, state.turn?.turnId ?? null);
  useEffect(() => {
    setPlanOpen(false);
  }, [state.conversationId]);

  const turnKey = turnBusy ? (state.turn?.turnId ?? 'active') : null;
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  useEffect(() => {
    setElapsedSeconds(0);
    if (turnKey === null) return;
    const startedAt = Date.now();
    const timer = setInterval(() => {
      setElapsedSeconds(Math.max(0, Math.floor((Date.now() - startedAt) / 1000)));
    }, 1000);
    return () => clearInterval(timer);
  }, [turnKey]);

  const liveActivity = useMemo(() => {
    if (!turnBusy) return null;
    if (state.turn?.status === 'stopping') return t('Stopping…');
    if (state.turn?.compacting) return t('Compacting conversation…');
    const activeTurnId = state.turn?.turnId;
    for (let index = state.transcript.length - 1; index >= 0; index -= 1) {
      const item = state.transcript[index]!;
      if (item.kind !== 'tool' || item.status !== 'running') continue;
      if (activeTurnId && item.turnId !== activeTurnId) continue;
      const action = t(resolveToolAction(item.toolName, item.action));
      const rawTarget = item.filePath ?? item.target;
      const target = rawTarget ? compactExploreTarget(rawTarget, classifyExploreTool(item.toolName)).label : undefined;
      return target ? `${action} · ${target}` : action;
    }
    if (planLive && latestPlan) return latestPlan.title;
    return t(state.turn?.activity === 'working' ? 'Working…' : 'Responding…');
  }, [turnBusy, state.turn?.status, state.turn?.compacting, state.turn?.turnId, state.turn?.activity, state.transcript, planLive, latestPlan, t]);

  if (!turnBusy && latestPlan === null) return null;

  const planSummary = latestPlan
    ? (latestPlan.allCompleted
      ? (latestPlan.totalCount === 1
        ? t('Completed 1 step')
        : t('Completed {count} steps', { count: latestPlan.totalCount }))
      : latestPlan.title)
    : '';
  const ratio = latestPlan ? `${latestPlan.completedCount}/${latestPlan.totalCount}` : '';

  return (
    <div className="dvx-composer-hud" data-ui-notice="">
      {turnBusy ? (
        <div className="dvx-hud-live">
          <span aria-hidden="true" className="dvx-hud-pulse" />
          <span className="dvx-hud-timer">{formatElapsed(elapsedSeconds)}</span>
          {liveActivity ? (
            <>
              <span aria-hidden="true" className="dvx-hud-sep" />
              <span className="dvx-hud-activity" title={liveActivity}>{liveActivity}</span>
            </>
          ) : null}
        </div>
      ) : null}
      {latestPlan !== null ? (
        <Popover open={planOpen} onOpenChange={setPlanOpen}>
          <PopoverTrigger asChild>
            <Button
              variant="plain"
              size="none"
              className="dvx-hud-plan-trigger"
              data-live={(planLive && !latestPlan.allCompleted) || undefined}
              data-complete={latestPlan.allCompleted || undefined}
              aria-label={t('Task plan, {p0}', { p0: `${latestPlan.completedCount} of ${latestPlan.totalCount} steps completed` })}
              title={planSummary}
            >
              <span aria-hidden="true" className="dvx-hud-plan-marker">
                {latestPlan.allCompleted ? <Check /> : null}
              </span>
              <span className="dvx-hud-plan-label">{planSummary}</span>
              <span className="dvx-hud-plan-ratio">{ratio}</span>
              <ChevronUp aria-hidden="true" className="dvx-hud-plan-chevron" />
            </Button>
          </PopoverTrigger>
          <PopoverContent
            side="top"
            align="end"
            sideOffset={10}
            className="v2-composer-panel dvx-hud-plan-popover w-[min(364px,calc(100vw-24px))] p-0"
          >
            <div className="dvx-hud-plan-head">
              <strong>{t('Task plan')}</strong>
              <span className="dvx-hud-plan-badge" data-complete={latestPlan.allCompleted || undefined}>{ratio}</span>
            </div>
            <ol className="dvx-hud-plan-list" aria-label={t('Plan steps')}>
              {latestPlan.steps.map((step, index) => (
                <li
                  key={`${index}:${step.text}`}
                  className="dvx-hud-plan-step"
                  data-status={step.status}
                  aria-current={step.status === 'in_progress' ? 'step' : undefined}
                >
                  <span aria-hidden="true" className="dvx-hud-step-marker">
                    {step.status === 'completed' ? <Check /> : null}
                  </span>
                  <span className="sr-only">
                    {step.status === 'completed'
                      ? t('Completed:')
                      : step.status === 'in_progress'
                        ? t('In progress:')
                        : t('Pending:')}
                  </span>
                  <span className="dvx-hud-step-text">{step.text}</span>
                </li>
              ))}
            </ol>
          </PopoverContent>
        </Popover>
      ) : null}
    </div>
  );
}
