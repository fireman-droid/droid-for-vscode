import { useI18n } from '@droidvisx/chat-ui/i18n';
import { CornerDownLeft, Pencil, Send, X } from 'lucide-react';
import { QuoteChips } from '@droidvisx/chat-ui/chat/QuoteChips';
import { MAX_QUEUED_MESSAGES, type QueuePausedReason, type SessionQueueState } from '../../shared/protocol/queueProtocol';
import type { useComposerFlow } from './composer/useComposerFlow';
import { parseSelectionQuotes } from '@droidvisx/chat-ui/chat/selectionQuote';
import { parseCodeReferences } from '@droidvisx/chat-ui/chat/codeReferences';
import { ReferencedText } from '@droidvisx/chat-ui/chat/CodeReferenceChips';
import { Button } from '../ui/button';
import { Tooltip } from '../ui/overlays';

const pausedCopy: Record<QueuePausedReason, string> = {
  stopped: 'paused after stop',
  'turn-failed': 'paused after a failed turn',
  'dispatch-blocked': 'sending is blocked right now',
};

export function QueueBar({ queue, flow }: {
  readonly queue: SessionQueueState;
  readonly flow: Pick<ReturnType<typeof useComposerFlow>,
    'queueEditingId' | 'handleQueueEditBegin' | 'handleQueueEditCancel' | 'handleQueuePromote' | 'handleQueueRemove' | 'handleQueueResume' | 'handleQueueClear'>;
}) {
  const { t } = useI18n();
  if (queue.items.length === 0) return null;
  const meta = t(queue.paused !== null ? pausedCopy[queue.paused] : queue.items.length >= MAX_QUEUED_MESSAGES ? 'Queue full' : '');
  const label = t(queue.items.length === 1 ? '{count} Queued Message' : '{count} Queued Messages', { count: queue.items.length });
  const markers = { image: '[image]', pdf: '[pdf]', text: '[file]', editor: '[editor]', selection: '[selection]' };
  return (
    <section aria-label={t("Queued messages")} className="v2-composer-queue">
      <span aria-live="polite" className="sr-only">{label}{meta ? `, ${meta}` : ''}</span>
      <div className="v2-queue-list" role="list">
        {queue.items.map((item, index) => {
          const parsed = parseSelectionQuotes(item.text);
          const { body } = parseCodeReferences(parsed?.body ?? item.text);
          const editing = flow.queueEditingId === item.queueId;
          return <div key={item.queueId} role="listitem" className="v2-queue-item"
            data-editing={editing || undefined} data-steering={item.steering || undefined}>
            <Send aria-hidden="true" className="v2-queue-icon" data-steering={item.steering || undefined} />
            <div className="v2-queue-message">
              <div className="v2-queue-preview" title={body}>
                {item.attachments.map((attachment, attachmentIndex) => <span key={attachmentIndex} title={attachment.name} className="v2-queue-attachment">{markers[attachment.kind]}</span>)}
                <ReferencedText text={parsed?.body ?? item.text} />
              </div>
              {parsed ? <QuoteChips quotes={parsed.quotes} /> : null}
            </div>
            {item.steering ? (
              <span className="v2-queue-status-pill" data-steering="true" role="status">{t('Steering…')}</span>
            ) : editing ? (
              <div className="v2-queue-edit-state" data-ui-notice="">
                <span className="v2-queue-status-pill">{t("Editing")}</span>
                <Button variant="plain" size="none" className="v2-queue-chip" onClick={flow.handleQueueEditCancel}>{t("Cancel")}</Button>
              </div>
            ) : (
              <div className="v2-queue-actions" data-ui-notice="">
                <Tooltip content={t("Send Now")}>
                  <Button variant="plain" size="none" className="v2-queue-act-btn"
                    aria-label={t("Send queued message now")}
                    onClick={() => flow.handleQueuePromote(item.queueId)}>
                    <CornerDownLeft aria-hidden="true" />
                  </Button>
                </Tooltip>
                <Tooltip content={t("Edit queued message")}>
                  <Button variant="plain" size="none" className="v2-queue-edit-btn"
                    data-primary={index === 0 ? 'true' : undefined}
                    aria-label={t("Edit queued message")}
                    onClick={() => flow.handleQueueEditBegin(item.queueId)}>
                    <Pencil aria-hidden="true" /><span>{t("Edit")}</span>
                  </Button>
                </Tooltip>
                <Tooltip content={t("Remove queued message")}>
                  <Button variant="plain" size="none" className="v2-queue-act-btn v2-queue-remove-btn"
                    aria-label={t("Remove queued message")}
                    onClick={() => flow.handleQueueRemove(item.queueId)}>
                    <X aria-hidden="true" />
                  </Button>
                </Tooltip>
              </div>
            )}
          </div>;
        })}
      </div>
      {queue.paused !== null || queue.items.length >= MAX_QUEUED_MESSAGES ? (
        <div data-ui-notice="" className="v2-queue-paused" data-paused={queue.paused !== null || undefined}>
          <span>{queue.paused !== null ? t("Automatic sending is paused") : t("Queue full")}</span>
          <div className="v2-queue-paused-actions">
            {queue.paused !== null ? <Button variant="plain" size="none" className="v2-queue-chip" onClick={flow.handleQueueResume}>{t("Resume")}</Button> : null}
            {!queue.items.some(item => item.steering) ? <Button variant="plain" size="none" className="v2-queue-chip" aria-label={t("Clear queued messages")} onClick={flow.handleQueueClear}>{t("Clear")}</Button> : null}
          </div>
        </div>
      ) : null}
    </section>
  );
}
