import { useI18n } from '@droidvisx/chat-ui/i18n';
import { useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowUpRight,
  Check,
  Cpu,
  FileDiff,
  Flag,
  Loader2,
  MessageSquareQuote,
  PanelRight,
} from 'lucide-react';
import { AGENT_CHAT_PROTOCOL_VERSION, type AgentChatNavigationMessage } from '../../shared/protocol/agentChatProtocol';
import type { SubagentStatus } from '../../shared/protocol/transcript';
import type { ChatPort } from '../host/chatIntent';
import type { AssistantWebviewState } from '../state/types';
import { Button } from '../ui/button';
import { Popover, PopoverContent, PopoverTrigger, Tooltip } from '../ui/overlays';
import { getModelName } from './composer/ModelPopover';
import { createOperationSummarySelector } from './operationSummary';
import { presentNavigationAgent } from './subagents/agentPresentation';
import type { useSubagentPanelFlow } from './subagents/subagentPanelFlow';

interface HubSubagentItem {
  readonly key: string;
  readonly title: string;
  readonly role: string;
  readonly status: SubagentStatus | 'paused' | 'unknown';
  readonly taskTarget?: { readonly turnId: string; readonly toolUseId: string };
  readonly isActive: boolean;
  readonly onInspect: () => void;
  readonly onOpenTab?: () => void;
  readonly stopPending?: boolean;
  readonly onStop?: () => void;
}

function formatRole(role: string | undefined): string {
  const trimmed = role?.trim();
  return trimmed ? `${trimmed.charAt(0).toUpperCase()}${trimmed.slice(1)}` : '';
}

function statusLabelFor(status: HubSubagentItem['status']): string {
  switch (status) {
    case 'running': return 'Running';
    case 'pending': return 'Starting up';
    case 'completed': return 'Completed';
    case 'failed': return 'Failed';
    case 'cancelled': return 'Stopped';
    case 'paused': return 'Paused';
    default: return 'Status unavailable';
  }
}

export function WorkspaceHubPopover({
  state,
  port,
  subagents,
  agentNavigation,
  onOpenMission,
  onOpenBtw,
  disabled = false,
}: {
  readonly state: AssistantWebviewState;
  readonly port: ChatPort;
  readonly subagents: ReturnType<typeof useSubagentPanelFlow>;
  readonly agentNavigation: AgentChatNavigationMessage | null;
  readonly onOpenMission?: () => void;
  readonly onOpenBtw?: () => void;
  readonly disabled?: boolean;
}) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const summarize = useMemo(() => createOperationSummarySelector(), []);

  const diffTotals = useMemo(() => {
    const perPath = new Map<string, { additions: number; deletions: number }>();
    const summaries = summarize(state.transcript);
    for (const summary of summaries.values()) {
      for (const [path, file] of summary.files) {
        const current = perPath.get(path) ?? { additions: 0, deletions: 0 };
        perPath.set(path, {
          additions: current.additions + (file.additions ?? 0),
          deletions: current.deletions + (file.deletions ?? 0),
        });
      }
    }
    for (const item of state.transcript) {
      if (item.kind !== 'changes') continue;
      for (const file of item.files) {
        if (perPath.has(file.path)) continue;
        perPath.set(file.path, {
          additions: file.additions ?? 0,
          deletions: file.deletions ?? 0,
        });
      }
    }
    let additions = 0;
    let deletions = 0;
    for (const counts of perPath.values()) {
      additions += counts.additions;
      deletions += counts.deletions;
    }
    return { files: perPath.size, additions, deletions };
  }, [state.transcript, summarize]);

  const subagentItems = useMemo<readonly HubSubagentItem[]>(() => {
    const entries: HubSubagentItem[] = [];
    const seenKeys = new Set<string>();
    const navByKey = new Map(agentNavigation?.agents.map((agent) => [agent.key, agent]) ?? []);
    const parentSessionId = agentNavigation?.parentSessionId ?? state.sessionId;
    for (const item of state.transcript) {
      if (item.kind !== 'tool' || item.subagent === undefined) continue;
      const key = `task:${item.toolUseId}`;
      seenKeys.add(key);
      const nav = navByKey.get(key);
      const fallbackStatus: HubSubagentItem['status'] = item.subagent.status
        ?? (item.status === 'running' ? 'running' : item.status === 'failed' ? 'failed' : item.status === 'stopped' ? 'cancelled' : 'completed');
      const status = nav?.status ?? fallbackStatus;
      const title = item.subagent.description || nav?.title || `${formatRole(item.subagent.type)} ${t('Subagent')}`;
      const role = formatRole(item.subagent.type || nav?.role);
      const isInspected = subagents.inspection?.toolUseId === item.toolUseId;
      entries.push({
        key,
        title,
        role,
        status,
        taskTarget: { turnId: item.turnId, toolUseId: item.toolUseId },
        isActive: isInspected,
        onInspect: () => {
          setOpen(false);
          if (!isInspected) subagents.inspectSubagent(item.turnId, item.toolUseId);
        },
        onOpenTab: state.sessionId ? () => {
          setOpen(false);
          subagents.openSubagent(item.turnId, item.toolUseId);
        } : undefined,
        ...(nav && parentSessionId && (nav.canStop || nav.stopPending) ? {
          stopPending: nav.stopPending === true,
          onStop: () => port.postMessage({
            type: 'agent.chat.stop',
            protocolVersion: AGENT_CHAT_PROTOCOL_VERSION,
            parentSessionId,
            key: nav.key,
          }),
        } : {}),
      });
    }
    if (agentNavigation && agentNavigation.parentSessionId !== null) {
      for (const agent of agentNavigation.agents) {
        if (seenKeys.has(agent.key)) continue;
        const row = presentNavigationAgent(agent, agentNavigation.currentKey, {
          open: () => {
            setOpen(false);
            port.postMessage({
              type: 'agent.chat.open',
              protocolVersion: AGENT_CHAT_PROTOCOL_VERSION,
              parentSessionId: agentNavigation.parentSessionId!,
              key: agent.key,
            });
          },
          stop: () => port.postMessage({
            type: 'agent.chat.stop',
            protocolVersion: AGENT_CHAT_PROTOCOL_VERSION,
            parentSessionId: agentNavigation.parentSessionId!,
            key: agent.key,
          }),
        });
        entries.push({
          key: agent.key,
          title: row.title,
          role: formatRole(row.role),
          status: agent.status,
          isActive: row.selected,
          onInspect: row.onOpen ?? (() => setOpen(false)),
          stopPending: row.stopPending,
          onStop: row.onStop,
        });
      }
    }
    return entries;
  }, [state.transcript, state.sessionId, agentNavigation, subagents, port, t]);

  const runningCount = subagentItems.filter((item) => item.status === 'running' || item.status === 'pending').length;
  const activeSettings = state.settings.value;
  const activeModelId = activeSettings?.interactionMode === 'spec'
    ? (activeSettings.specModeModelId ?? activeSettings.modelId)
    : activeSettings?.modelId;
  const currentModelName = activeModelId ? getModelName(activeModelId, state.modelCatalog) : '';
  const connected = state.connection.status === 'connected';
  const canOpenReview = !disabled && state.sessionId !== null && connected;
  const activeBtwQuestion = state.btw?.pendingQuestion?.trim() || state.btw?.entries.at(-1)?.question.trim();
  const btwCount = state.btw?.entries.length ?? 0;

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <Tooltip content={t('Workspace overview')} detail={subagentItems.length > 0 ? `${subagentItems.length} ${t('Subagents')}` : undefined} disabled={open}>
        <PopoverTrigger asChild>
          <Button
            variant="plain"
            size="icon-sm"
            className="chat-header-control dvx-hub-trigger text-muted-foreground"
            aria-label={t('Workspace overview')}
          >
            <PanelRight />
            {subagentItems.length > 0 ? (
              <span aria-hidden="true" className="dvx-hub-dot" data-live={runningCount > 0 || undefined} />
            ) : null}
          </Button>
        </PopoverTrigger>
      </Tooltip>
      <PopoverContent
        align="end"
        side="bottom"
        sideOffset={8}
        className="v2-composer-panel dvx-workspace-hub w-[min(300px,calc(100vw-24px))] p-0"
      >
        <section className="dvx-hub-section" aria-label={t('Overview')}>
          <div data-ui-notice="" className="dvx-hub-label">
            <span>{t('Overview')}</span>
          </div>
          <Button
            variant="plain"
            size="none"
            className="dvx-hub-row"
            disabled={!canOpenReview}
            onClick={() => {
              if (!state.sessionId) return;
              setOpen(false);
              port.postMessage({ type: 'review.panel.open', sessionId: state.sessionId, scopeKind: 'operations' });
            }}
          >
            <FileDiff aria-hidden="true" />
            <span className="dvx-hub-row-title">{t('Review')}</span>
            {diffTotals.additions > 0 || diffTotals.deletions > 0 ? (
              <span className="dvx-hub-stats" data-ui-notice="">
                <i>+{diffTotals.additions}</i>
                <b>-{diffTotals.deletions}</b>
              </span>
            ) : null}
          </Button>
          {onOpenMission ? (
            <Button
              variant="plain"
              size="none"
              className="dvx-hub-row"
              disabled={disabled || !connected}
              onClick={() => {
                setOpen(false);
                onOpenMission();
              }}
            >
              <Flag aria-hidden="true" />
              <span className="dvx-hub-row-title">{t('Missions')}</span>
              {state.missionSnapshot ? (
                <span data-ui-notice="" className="dvx-hub-row-meta">{t('Active')}</span>
              ) : null}
            </Button>
          ) : null}
          <Button
            variant="plain"
            size="none"
            className="dvx-hub-row"
            onClick={() => {
              setOpen(false);
              port.postMessage({ type: 'models.open' });
            }}
          >
            <Cpu aria-hidden="true" />
            <span className="dvx-hub-row-title">{t('Models')}</span>
            {currentModelName ? <span className="dvx-hub-row-meta">{currentModelName}</span> : null}
          </Button>
        </section>

        <section className="dvx-hub-section" aria-label={t('Subagents')}>
          <div data-ui-notice="" className="dvx-hub-label">
            <span>{t('Subagents')}</span>
            {subagentItems.length > 0 ? <span className="dvx-hub-count">{subagentItems.length}</span> : null}
          </div>
          {subagentItems.length === 0 ? (
            <p data-ui-notice="" className="dvx-hub-empty">{t('No subagents in this chat')}</p>
          ) : (
            <div className="grid gap-0.5">
              {subagentItems.map((entry) => {
                const isRunning = entry.status === 'running' || entry.status === 'pending';
                const statusText = t(statusLabelFor(entry.status));
                const subMeta = [entry.role, statusText].filter(Boolean).join(' · ');
                return (
                  <div key={entry.key} className="dvx-hub-agent-item" data-current={entry.isActive || undefined}>
                    <Button
                      variant="plain"
                      size="none"
                      className="dvx-hub-agent-btn"
                      aria-current={entry.isActive ? 'page' : undefined}
                      onClick={entry.onInspect}
                    >
                      <span aria-hidden="true" className="dvx-hub-agent-status">
                        {isRunning ? (
                          <Loader2 className="size-3.5 animate-spin text-[var(--accent)] motion-reduce:animate-none" />
                        ) : entry.status === 'failed' ? (
                          <AlertCircle className="size-3.5 text-[var(--error-ink)]" />
                        ) : (
                          <Check className="size-3.5 text-[var(--ok-ink)]" />
                        )}
                      </span>
                      <span className="dvx-hub-agent-copy">
                        <strong title={entry.title}>{entry.title}</strong>
                        {subMeta ? <span>{subMeta}</span> : null}
                      </span>
                    </Button>
                    {entry.onStop ? (
                      <Button
                        variant="plain"
                        size="sm"
                        className="h-6 shrink-0 px-1.5 text-[11px] text-muted-foreground hover:text-destructive"
                        disabled={entry.stopPending}
                        aria-label={t('{p0} agent task: {p1}', { p0: entry.stopPending ? t('Stopping') : t('Stop'), p1: entry.title })}
                        onClick={entry.onStop}
                      >
                        {entry.stopPending ? t('Stopping…') : t('Stop')}
                      </Button>
                    ) : null}
                    {entry.onOpenTab ? (
                      <Tooltip content={t('Open in tab')}>
                        <Button
                          variant="plain"
                          size="icon-sm"
                          className="size-6 shrink-0 rounded-[6px] text-muted-foreground hover:text-foreground"
                          aria-label={t('Open {p0} in tab', { p0: entry.title })}
                          onClick={entry.onOpenTab}
                        >
                          <ArrowUpRight className="size-3.5" />
                        </Button>
                      </Tooltip>
                    ) : null}
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {state.btwAvailable && state.sessionId !== null && onOpenBtw ? (
          <section className="dvx-hub-section" aria-label={t('Side question')}>
            <div data-ui-notice="" className="dvx-hub-label">
              <span>{t('Side question')}</span>
              {btwCount > 0 ? <span className="dvx-hub-count">{btwCount}</span> : null}
            </div>
            <Button
              variant="plain"
              size="none"
              className="dvx-hub-row"
              disabled={disabled || !connected}
              onClick={() => {
                setOpen(false);
                onOpenBtw();
              }}
            >
              <MessageSquareQuote aria-hidden="true" />
              <span className="dvx-hub-row-title">{activeBtwQuestion || t('Open side question (/btw)')}</span>
            </Button>
          </section>
        ) : null}
      </PopoverContent>
    </Popover>
  );
}
