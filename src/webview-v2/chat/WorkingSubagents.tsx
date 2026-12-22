import { useI18n } from '@droidvisx/chat-ui/i18n';
import { useEffect, useId, type ReactNode } from 'react';
import { ArrowLeft, ArrowUpRight } from 'lucide-react';
import type { ToolTranscriptItem } from '../../shared/protocol/toolProtocol';
import type { SessionTranscriptItem } from '../../shared/protocol/transcript';
import type { SubagentInspectionState } from './subagents/subagentPanelFlow';
import { Button } from '../ui/button';
import { DroidLoading } from '../ui/droid-motion';
import { Tooltip } from '../ui/overlays';
import { ReadOnlyTranscript } from '../viewer/ReadOnlyTranscript';

function formatRole(role: string | undefined): string {
  const trimmed = role?.trim();
  return trimmed ? `${trimmed.charAt(0).toUpperCase()}${trimmed.slice(1)}` : '';
}

function useSubagentMeta(inspection: SubagentInspectionState, transcript: readonly SessionTranscriptItem[]) {
  const { t } = useI18n();
  const taskItem = transcript.find(
    (item): item is ToolTranscriptItem => item.kind === 'tool' && item.toolUseId === inspection.toolUseId,
  );
  const snapshot = inspection.snapshot;
  const title = snapshot?.title ?? taskItem?.subagent?.description ?? t('Subagent activity');
  const roleLabel = formatRole(taskItem?.subagent?.type);
  const lifecycle = snapshot?.lifecycle ?? (taskItem?.subagent?.status === 'running' ? 'running'
    : taskItem?.subagent?.status === 'completed' ? 'completed'
    : taskItem?.subagent?.status === 'failed' ? 'failed'
    : taskItem?.subagent?.status === 'cancelled' ? 'cancelled' : null);
  const statusText = snapshot === null || snapshot.status === 'loading'
    ? t('Loading')
    : lifecycle === 'cancelled' ? t('Stopped')
    : lifecycle ? t(lifecycle.charAt(0).toUpperCase() + lifecycle.slice(1)) : t('Ready');
  const headerMeta = [roleLabel, statusText].filter(Boolean).join(' · ');
  return { snapshot, title, lifecycle, headerMeta };
}

export function SubagentPaneHeader({ inspection, transcript, onClose, onOpenExternal, hub }: {
  readonly inspection: SubagentInspectionState;
  readonly transcript: readonly SessionTranscriptItem[];
  readonly onClose: () => void;
  readonly onOpenExternal?: (turnId: string, toolUseId: string) => void;
  readonly hub?: ReactNode;
}) {
  const { t } = useI18n();
  const { lifecycle, headerMeta } = useSubagentMeta(inspection, transcript);
  return (
    <>
      <div className="flex min-w-0 flex-1 items-center gap-2">
        <Button
          variant="plain"
          size="sm"
          className="inline-flex h-6 shrink-0 items-center gap-1 rounded-[var(--control-radius)] px-1.5 text-[12px] font-medium text-muted-foreground transition-colors hover:bg-[var(--control-surface-hover)] hover:text-foreground motion-reduce:transition-none"
          aria-label={t('Close subagent view')}
          onClick={onClose}
        >
          <ArrowLeft className="size-3.5" />
          <span>{t('Back')}</span>
        </Button>
        {headerMeta ? (
          <span role="status" data-ui-notice="" className="dvx-subagent-pane-meta" data-failed={lifecycle === 'failed' || undefined}>
            {headerMeta}
          </span>
        ) : null}
      </div>
      <div className="chat-header-actions flex shrink-0 items-center gap-1">
        {onOpenExternal ? (
          <Tooltip content={t('Expand subagent session')}>
            <Button
              variant="plain"
              size="sm"
              className="dvx-subagent-tab-btn inline-flex h-6 shrink-0 items-center gap-1 whitespace-nowrap rounded-[var(--control-radius)] px-2 text-[11.5px] font-medium text-muted-foreground transition-colors hover:bg-[var(--control-surface-hover)] hover:text-foreground motion-reduce:transition-none"
              aria-label={t('Open in tab')}
              onClick={() => {
                onOpenExternal(inspection.turnId, inspection.toolUseId);
                onClose();
              }}
            >
              <span>{t('Open in tab')}</span>
              <ArrowUpRight className="size-3.5" />
            </Button>
          </Tooltip>
        ) : null}
        {hub}
      </div>
    </>
  );
}

export function SubagentPaneBody({ inspection, transcript, onClose }: {
  readonly inspection: SubagentInspectionState;
  readonly transcript: readonly SessionTranscriptItem[];
  readonly onClose: () => void;
}) {
  const { t } = useI18n();
  const titleId = useId();
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !event.defaultPrevented && !event.isComposing) {
        event.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);
  const { snapshot, title } = useSubagentMeta(inspection, transcript);
  return (
    <section role="dialog" aria-labelledby={titleId} className="dvx-subagent-pane relative z-[1] col-start-1 row-start-1">
      <div className="dvx-subagent-pane-banner">
        <h2 id={titleId} className="dvx-subagent-pane-title">{title}</h2>
      </div>
      {snapshot === null || snapshot.status === 'loading' ? (
        <div className="v2-chat-rail overflow-auto py-4">
          <DroidLoading label={t('Loading session…')} detail={t('Reading the subagent conversation.')} />
        </div>
      ) : snapshot.status === 'unavailable' ? (
        <div className="v2-chat-rail grid min-h-[120px] place-items-center overflow-auto py-6 text-center text-xs text-muted-foreground">
          <p data-ui-notice="">{snapshot.reason ?? t('Subagent transcript is unavailable.')}</p>
        </div>
      ) : (
        <ReadOnlyTranscript key={`${inspection.turnId}:${inspection.toolUseId}`} items={snapshot.items} running={snapshot.running} truncated={snapshot.truncated} />
      )}
    </section>
  );
}

/** Standalone composite dialog preserved for direct component tests. */
export function InlineSubagentOverlay({ inspection, transcript, onClose, onOpenExternal }: {
  readonly inspection: SubagentInspectionState;
  readonly transcript: readonly SessionTranscriptItem[];
  readonly onClose: () => void;
  readonly onOpenExternal?: (turnId: string, toolUseId: string) => void;
}) {
  return (
    <div className="flex h-full min-h-0 flex-col">
      <header className="flex h-10 shrink-0 items-center justify-between gap-2 px-3 py-1">
        <SubagentPaneHeader inspection={inspection} transcript={transcript} onClose={onClose} onOpenExternal={onOpenExternal} />
      </header>
      <div className="grid min-h-0 flex-1">
        <SubagentPaneBody inspection={inspection} transcript={transcript} onClose={onClose} />
      </div>
    </div>
  );
}
