import { useI18n } from '@droidvisx/chat-ui/i18n';
import { memo, useCallback, useMemo, type ReactNode } from 'react';
import { ReplyView } from '@droidvisx/chat-ui/chat/ReplyView';
import { shallow } from 'zustand/shallow';
import type { SessionTranscriptItem } from '../../shared/protocol/transcript';
import type { AssistantGroupDescriptor } from './transcript/transcriptGroups';
import type { TranscriptStatus } from './transcript/transcriptStatus';
import type { ProcessWaiting } from './transcript/activityPresentation';
import { ActivityGroup, clusterActivity } from './ActivityGroup';
import { TranscriptRow } from './TranscriptRow';
import { AiOperationSummary } from './AiOperationSummary';
import type { OperationSummary } from './operationSummary';

export const AssistantReply = memo(function AssistantReply({ descriptor, status, waiting, replyText, completedAt, regenerate, fork, renderItem, readOnly = false, operationSummary, operationsLive = status.type === 'running', isLatest = true, onInteract }: {
  readonly descriptor: AssistantGroupDescriptor;
  readonly status: TranscriptStatus;
  readonly waiting: ProcessWaiting | null;
  readonly replyText: string | undefined;
  readonly completedAt: number | undefined;
  readonly regenerate: (() => void) | undefined;
  readonly fork: (() => void) | undefined;
  readonly renderItem?: (item: SessionTranscriptItem, grouped: boolean) => ReactNode;
  readonly readOnly?: boolean;
  readonly operationSummary?: OperationSummary;
  readonly operationsLive?: boolean;
  readonly isLatest?: boolean;
  readonly onInteract?: () => void;
}) {
  const { t } = useI18n();
  const summarized = !operationsLive && !!operationSummary?.files.size;
  const clusters = useMemo(() => clusterActivity(descriptor.items).filter((cluster) => {
    const item = cluster.items[0]!;
    return item.kind !== 'assistant' || item.text.trim().length > 0;
  }), [descriptor.items]);
  const renderDefault = useCallback((item: SessionTranscriptItem, grouped: boolean) =>
    <TranscriptRow item={item} messageId={descriptor.id} streaming={status.type === 'running'} grouped={grouped} readOnly={readOnly} onInteract={onInteract} />,
  [descriptor.id, status.type, readOnly, onInteract]);
  const render = renderItem ?? renderDefault;
  const diagnosticOnly = descriptor.items.every((item) => item.kind === 'diagnostic');
  return <ReplyView label={diagnosticOnly ? t("System notice") : readOnly ? t("Subagent") : 'Droid'} diagnosticOnly={diagnosticOnly}
    readOnly={readOnly} replyText={replyText} running={status.type === 'running'} completedAt={completedAt} regenerate={regenerate} fork={fork} revealActions={isLatest}>
    {clusters.map((cluster, index) => cluster.grouped ? (
      <ActivityGroup
        key={cluster.id} messageId={descriptor.id} cluster={cluster} turnId={descriptor.turnId}
        running={status.type === 'running'} tail={index === clusters.length - 1}
        incomplete={status.type === 'incomplete' ? status.reason : null} waiting={waiting}
        renderItem={render}
      />
    ) : <div key={cluster.id} className="contents">{render(cluster.items[0]!, false)}</div>)}
    {summarized ? <AiOperationSummary summary={operationSummary!} onInteract={onInteract} /> : null}
  </ReplyView>;
}, (before, after) => {
  const { descriptor: a, status: aStatus, ...aRest } = before;
  const { descriptor: b, status: bStatus, ...bRest } = after;
  return a.id === b.id && a.turnId === b.turnId && shallow(a.items, b.items) &&
    shallow(aStatus, bStatus) && shallow(aRest, bRest);
});
