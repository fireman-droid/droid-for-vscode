import { useI18n, type UiLocale } from '@droidvisx/chat-ui/i18n';
import { useEffect, useMemo, useState } from 'react';
import { Check, ChevronUp } from 'lucide-react';
import type { AssistantWebviewState } from '../state/types';
import { Button } from '../ui/button';
import { DroidActivity } from '../ui/droid-motion';
import { Popover, PopoverContent, PopoverTrigger } from '../ui/overlays';
import { createPlanAnchorSelector, isPlanLive, latestPlanFromAnchors } from './transcript/planAnchor';

function formatElapsed(tenths: number, locale: UiLocale): string {
  const zh = locale === 'zh-CN' || locale === 'zh-TW';
  if (tenths < 600) {
    const value = (tenths / 10).toFixed(1);
    return zh ? `${value}秒` : `${value}s`;
  }
  const totalSeconds = Math.floor(tenths / 10);
  const minutes = Math.floor(totalSeconds / 60);
  const remainder = String(totalSeconds % 60).padStart(2, '0');
  return zh ? `${minutes}分${remainder}秒` : `${minutes}m ${remainder}s`;
}

export function ComposerHud({ state, running, turnBusy }: {
  readonly state: AssistantWebviewState;
  readonly running: boolean;
  readonly turnBusy: boolean;
}) {
  const { locale, t } = useI18n();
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

  const liveVisible = turnBusy && state.interactions.length === 0;
  const turnKey = liveVisible ? (state.turn?.turnId ?? 'active') : null;
  const [elapsedTenths, setElapsedTenths] = useState(0);
  useEffect(() => {
    setElapsedTenths(0);
    if (turnKey === null) return;
    const startedAt = Date.now();
    const timer = setInterval(() => {
      const rawTenths = Math.max(0, Math.floor((Date.now() - startedAt) / 100));
      const next = rawTenths < 600 ? rawTenths : Math.floor(rawTenths / 10) * 10;
      setElapsedTenths((prev) => (prev === next ? prev : next));
    }, 100);
    return () => clearInterval(timer);
  }, [turnKey]);

  const activeTools = useMemo(
    () => (liveVisible && state.turn?.status !== 'stopping'
      ? state.transcript.filter((item) =>
        item.kind === 'tool' && item.status === 'running'
        && (!state.turn?.turnId || item.turnId === state.turn?.turnId))
      : []),
    [liveVisible, state.transcript, state.turn?.status, state.turn?.turnId],
  );
  const waitingForSubagents = activeTools.length > 0 && activeTools.every((item) =>
    item.kind === 'tool' && item.subagent !== undefined
    && (item.subagent.status === undefined || item.subagent.status === 'running' || item.subagent.status === 'pending'));
  const activityPhase = state.turn?.status === 'stopping' || state.turn?.compacting
    ? 'loading'
    : activeTools.length > 0 ? 'working' : 'thinking';

  const liveActivity = useMemo(() => {
    if (!liveVisible) return null;
    if (state.turn?.status === 'stopping') return t('Stopping…');
    if (state.turn?.compacting) return t('Compacting conversation…');
    if (waitingForSubagents) {
      return activeTools.length === 1
        ? t('Waiting for subagent…')
        : t('Waiting for {count} subagents…', { count: activeTools.length });
    }
    if (state.turn?.activity === 'working' || activeTools.length > 0) return t('Droid is working');
    return t('Droid is responding');
  }, [liveVisible, state.turn?.status, state.turn?.compacting, state.turn?.activity, waitingForSubagents, activeTools.length, t]);

  if (!liveVisible && latestPlan === null) return null;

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
      {liveVisible && liveActivity ? (
        <div className="dvx-hud-live" role="status" aria-label={t('Droid status')} aria-live="polite">
          <DroidActivity phase={activityPhase} className="dvx-hud-spinner" />
          <span className="dvx-hud-timer">{formatElapsed(elapsedTenths, locale)}</span>
          <span aria-hidden="true" className="dvx-hud-sep" />
          <span className="dvx-hud-activity" title={liveActivity}>{liveActivity}</span>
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
