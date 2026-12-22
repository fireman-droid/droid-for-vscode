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
import { ImageGallery, type ImageGalleryItem } from '../content/ImageGallery';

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
  const renderedClusters: ReactNode[] = [];
  for (let i = 0; i < clusters.length; ) {
    const cluster = clusters[i]!;
    if (cluster.grouped) {
      renderedClusters.push(
        <ActivityGroup
          key={cluster.id} messageId={descriptor.id} cluster={cluster} turnId={descriptor.turnId}
          running={status.type === 'running'} tail={i === clusters.length - 1}
          incomplete={status.type === 'incomplete' ? status.reason : null} waiting={waiting}
          renderItem={render}
        />,
      );
      i += 1;
      continue;
    }
    const first = cluster.items[0]!;
    if (!renderItem && first.kind === 'image' && first.data.length > 0) {
      const run: typeof clusters = [cluster];
      let j = i + 1;
      while (j < clusters.length) {
        const next = clusters[j]!;
        const candidate = !next.grouped ? next.items[0] : undefined;
        if (!candidate || candidate.kind !== 'image' || candidate.data.length === 0) break;
        run.push(next);
        j += 1;
      }
      if (run.length >= 2) {
        const galleryItems: ImageGalleryItem[] = run.map((entry) => {
          const img = entry.items[0] as Extract<SessionTranscriptItem, { kind: 'image' }>;
          return {
            id: entry.id,
            src: `data:${img.mediaType};base64,${img.data}`,
            alt: img.generated ? t("Generated image") : t("Message attachment"),
            generated: img.generated,
          };
        });
        renderedClusters.push(<ImageGallery key={run[0]!.id} items={galleryItems} />);
        i = j;
        continue;
      }
    }
    renderedClusters.push(<div key={cluster.id} className="contents">{render(first, false)}</div>);
    i += 1;
  }
  return <ReplyView label={diagnosticOnly ? t("System notice") : readOnly ? t("Subagent") : 'Droid'} diagnosticOnly={diagnosticOnly}
    readOnly={readOnly} replyText={replyText} running={status.type === 'running'} completedAt={completedAt} regenerate={regenerate} fork={fork} revealActions={isLatest}>
    {renderedClusters}
    {summarized ? <AiOperationSummary summary={operationSummary!} onInteract={onInteract} /> : null}
  </ReplyView>;
}, (before, after) => {
  const { descriptor: a, status: aStatus, ...aRest } = before;
  const { descriptor: b, status: bStatus, ...bRest } = after;
  return a.id === b.id && a.turnId === b.turnId && shallow(a.items, b.items) &&
    shallow(aStatus, bStatus) && shallow(aRest, bRest);
});
