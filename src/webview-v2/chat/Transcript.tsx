import { useI18n } from '@droidvisx/chat-ui/i18n';
import { memo, useCallback, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState, type ComponentProps, type ReactNode, type Ref } from 'react';
import { useStore } from 'zustand';
import type { ChatStore } from './store';
import { useMessageEditor } from './editing/useMessageEditor';
import { useMessageActions } from './editing/useMessageActions';
import { useAttachmentActions } from './attachments/useAttachmentActions';
import type { ChatPort } from '../host/chatIntent';
import type { AssistantWebviewState } from '../state/types';
import { QuestionCard } from './QuestionCard';
import { createTranscriptSelector } from './transcript/transcriptGroups';
import { matchesAssistantTurn, replyOperationsLive, resolveAssistantStatus } from './transcript/transcriptStatus';
import { currentProcessWaiting } from './transcript/activityPresentation';
import { AssistantReply } from './AssistantReply';
import { useEditAttachmentIngress } from './useEditAttachmentIngress';
import { getHistoryNotice } from '../shell/statusMessage';
import { createPlanAnchorSelector, isPlanLive } from './transcript/planAnchor';
import { createOperationSummarySelector, summarizeReplyOperations } from './operationSummary';
import { ChatStartup } from './ChatStartup';
import { createTranscriptMessagesSelector, createTranscriptStructureSelector } from './transcriptProjection';
import { useTranscriptReceipt } from './useTranscriptReceipt';
import { MissionWorkers } from './MissionWorkers';
import { historyWindowTranscript } from '../../shared/transcript/historyWindowTranscript';

import { TranscriptView, type TranscriptHandle } from '@droidvisx/chat-ui/chat/TranscriptView';
export const LiveTranscript = memo(function LiveTranscript({ store, ...props }: { readonly store: ChatStore } & Omit<ComponentProps<typeof Transcript>, 'state'>) {
  const state = useStore(store, (value) => value.state);
  useTranscriptReceipt(state, props.port);
  return <Transcript state={state} {...props} />;
});

export function Transcript({
  state,
  port,
  blocked,
  sendSignal,
  onFork,
  renderEditorSettings,
  onQuote,
  onBtwQuote,
  interaction,
  statusNotice,
  onEditBegin,
  onDraftSuggestion,
  historyEditable = true,
  ref,
}: {
  readonly state: AssistantWebviewState;
  readonly port: ChatPort;
  readonly blocked: boolean;
  readonly sendSignal: number;
  readonly onFork: (() => void) | undefined;
  readonly renderEditorSettings?: (owner: string) => ReactNode;
  readonly onQuote?: (text: string) => void;
  readonly onBtwQuote?: (text: string) => void;
  readonly interaction?: ReactNode;
  readonly statusNotice?: ReactNode;
  readonly onEditBegin?: () => void;
  readonly onDraftSuggestion?: (prompt: string) => void;
  readonly historyEditable?: boolean;
  readonly ref?: Ref<TranscriptHandle>;
}) {
  const { t } = useI18n();
  const items = useMemo(() => historyWindowTranscript(state.history, state.transcript), [state.history, state.transcript]);
  const needsTailRebase = useMemo(() => {
    if (!state.history || state.history.hasNewer || state.history.tailAnchor || !state.truncated) return false;
    const ids = new Set(state.transcript.flatMap(item => item.kind === 'user' && item.messageId ? [item.messageId] : []));
    return !state.history.items.some(item => item.kind === 'user' && item.messageId && ids.has(item.messageId));
  }, [state.history, state.transcript, state.truncated]);
  const historyNotice = getHistoryNotice(state.historyStatus, state.history?.truncated ?? state.truncated);
  const running = !state.history?.hasNewer && (state.turn?.status === 'submitting' || state.turn?.status === 'streaming');
  const view = useRef<TranscriptHandle>(null);
  const stopFollowing = useCallback(() => view.current?.stopFollowing(), []);
  useImperativeHandle(ref, () => ({
    stopFollowing,
    scrollToBottom: () => view.current?.scrollToBottom(),
    prepareForSend: () => view.current?.prepareForSend(),
  }), [stopFollowing]);
  const pausedTurn = state.turn?.status === 'stopping' || state.turn?.status === 'interrupted'
    ? state.turn.turnId : null;
  useLayoutEffect(() => {
    if (pausedTurn !== null) stopFollowing();
  }, [pausedTurn, stopFollowing]);
  const reportLayout = useCallback((detail: string) => port.postMessage({ type: 'webview.diagnostic', kind: 'perf-batch', detail }), [port]);
  const attachments = useAttachmentActions(port, state.sessionId, state.connection.status);
  const actions = useMessageActions({
    vscode: port,
    sessionId: state.sessionId,
    connectionStatus: state.connection.status,
    conversationTransitionBlocking: blocked,
    interactionCount: state.interactions.length,
    turn: state.turn,
    transcript: items,
  });
  const editor = useMessageEditor({
    conversationId: state.conversationId,
    sendSignal,
    rejection: state.editResendRejection,
    onBegin: () => { stopFollowing(); onEditBegin?.(); },
    onStageBegin: attachments.handleEditStageBegin,
    onStageCancel: attachments.handleEditStageCancel,
    onRequestRewindInfo: actions.handleRequestRewindInfo,
    onResend: actions.handleEditResend,
  });
  const canResend =
    historyEditable && editor.draft?.phase !== 'resending' && !blocked && !running && state.turn?.status !== 'stopping' &&
    state.connection.status === 'connected' && state.sessionId !== null &&
    state.interactions.length === 0 && state.settings.status !== 'updating';
  const currentStage = state.editAttachments?.messageId === editor.draft?.messageId ? state.editAttachments : null;
  const attachmentsDisabled = blocked || state.connection.status !== 'connected' || state.sessionId === null;
  const ingress = useEditAttachmentIngress({
    editor, conversationId: state.conversationId, actions: attachments,
    count: currentStage?.attachments.length ?? 0,
    disabled: attachmentsDisabled || currentStage === null,
  });
  const edit = {
    stage: currentStage, images: state.attachmentImages, actions: attachments,
    disabled: attachmentsDisabled, impact: state.rewindInfo, rejection: state.editResendRejection,
    settings: editor.draft?.phase === 'editing' ? renderEditorSettings?.(editor.draft.messageId) : null,
    ...ingress,
  };
  const selectors = useMemo(() => ({ transcript: createTranscriptSelector(), operations: createOperationSummarySelector(),
    plans: createPlanAnchorSelector(), structure: createTranscriptStructureSelector(), messages: createTranscriptMessagesSelector() }), [state.conversationId]);
  const { descriptors, replyTails, replyTimestamps } = useMemo(() => selectors.transcript(items), [items, selectors]);
  const plans = useMemo(() => selectors.plans(items), [items, selectors]);
  const [planChoices, setPlanChoices] = useState<{ conversationId: string | null; values: ReadonlyMap<string, boolean> } | null>(null);
  const currentPlanChoices = planChoices?.conversationId === state.conversationId ? planChoices.values : null;
  const togglePlan = useCallback((id: string, expanded: boolean) => {
    stopFollowing();
    setPlanChoices((previous) => ({
      conversationId: state.conversationId,
      values: new Map(previous?.conversationId === state.conversationId ? previous.values : []).set(id, expanded),
    }));
  }, [state.conversationId, stopFollowing]);
  const operationSummaries = useMemo(() => selectors.operations(items), [items, selectors]);
  const replySummaries = useMemo(() => summarizeReplyOperations(operationSummaries, descriptors), [operationSummaries, descriptors]);
  const { turns } = useMemo(() => selectors.structure(descriptors), [descriptors, selectors]);
  const byId = useMemo(() => new Map(descriptors.map((item) => [item.kind === 'user' ? item.item.id : item.id, item])), [descriptors]);
  const pendingReplyRow = useMemo(() => running || state.turn?.status === 'stopping'
    ? ([...turns].reverse().find((row) => row.messageIds.some((id) => {
      const descriptor = byId.get(id)!;
      return descriptor.kind === 'assistant' && matchesAssistantTurn(descriptor.items, descriptor.turnId, state.turn?.turnId);
    })) ?? turns.at(-1))?.id : undefined, [running, state.turn?.status, state.turn?.turnId, turns, byId]);
  const waiting = useMemo(() => currentProcessWaiting(state.sessionId, state.turn, state.interactions), [state.sessionId, state.turn, state.interactions]);
  const lastReplyId = [...replyTails.keys()].at(-1);
  const pendingIds = useMemo(() => new Set(turns.find((row) => row.id === pendingReplyRow)?.messageIds ?? []), [turns, pendingReplyRow]);
  const messages = useMemo(() => selectors.messages(descriptors, replyTails, pendingIds), [descriptors, replyTails, pendingIds, selectors]);
  return <TranscriptView ref={view} messages={messages} conversationId={state.conversationId} sessionKey={state.sessionId}
    paging={state.history && state.sessionId ? { ...state.history, hasOlder: state.history.hasOlder || needsTailRebase, onRequest: direction => {
      if (state.sessionId && state.history) port.postMessage({ type: 'history.navigate',
        sessionId: state.sessionId, version: state.history.version, revision: state.history.revision, direction });
    } } : undefined}
    pauseAutoFollow={editor.draft?.phase === 'editing'}
    sendSignal={sendSignal} reportLayout={reportLayout} onQuote={onQuote} onBtwQuote={onBtwQuote}
    historyNotice={historyNotice ? t(historyNotice) : undefined}
    leadingContent={items.length === 0 ? <ChatStartup state={state} blocked={blocked} port={port} onDraftSuggestion={onDraftSuggestion} /> : null}
    trailingContent={<>{state.mission?.role === 'orchestrator' ? <MissionWorkers key={state.sessionId} mission={state.missionSnapshot}
      result={state.missionControlResult} port={port} disabled={blocked || state.connection.status !== 'connected'} /> : null}
      {interaction}</>}
    statusContent={statusNotice ? <div role="status" aria-label={t('Droid status')} aria-live="polite"
      className="grid min-w-0 gap-1 py-1 text-xs text-muted-foreground [overflow-wrap:anywhere]">
      {statusNotice}
    </div> : null}
    renderMessage={(id, presentation) => {
      const message = byId.get(id)!;
      if (message.kind === 'user') {
        const plan = plans.get(message.item.id);
        const expanded = plan && currentPlanChoices?.get(plan.anchorToolUseId);
        return <QuestionCard item={message.item} images={message.images} editor={editor} edit={edit}
          placeholder={presentation.placeholder} placeholderHeight={presentation.placeholderHeight} canResend={canResend} editAvailable={historyEditable}
          plan={plan} planRunning={plan !== undefined && isPlanLive(plan, running, state.turn?.turnId ?? null)}
          planChoice={plan && expanded !== undefined ? { id: plan.anchorToolUseId, expanded } : null} onPlanToggle={togglePlan} />;
      }
      const replyPending = pendingIds.has(id);
      const isPendingTail = replyPending && message.id === lastReplyId;
      const activeTurn =
        isPendingTail && state.turn !== null
          ? { ...state.turn, turnId: message.turnId }
          : state.turn;
      const activeWaiting =
        isPendingTail && waiting !== null
          ? { ...waiting, turnId: message.turnId }
          : waiting;
      const status = resolveAssistantStatus(message.items, message.turnId, activeTurn);
      const summary = replySummaries.get(message.id);
      const operationsLive = replyOperationsLive(status, replyPending,
        state.turn?.turnId === message.turnId && state.turn.status === 'stopping');
      return <AssistantReply descriptor={message} status={status} waiting={activeWaiting} replyText={replyPending ? undefined : replyTails.get(message.id)}
        operationSummary={summary} operationsLive={operationsLive} isLatest={message.id === lastReplyId} onInteract={stopFollowing}
        completedAt={replyPending || status.type === 'running' ? undefined : replyTimestamps.get(message.id)}
        regenerate={message.id === lastReplyId && canResend && actions.regenerateAnchor !== null ? actions.handleRegenerate : undefined}
        fork={message.id === lastReplyId && canResend ? onFork : undefined} />;
    }} />;
}
