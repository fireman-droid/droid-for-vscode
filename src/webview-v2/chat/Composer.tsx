import { useI18n } from '@droidvisx/chat-ui/i18n';
import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { ComposerView, type ComposerLayout } from '@droidvisx/chat-ui/chat/ComposerView';
import type { AssistantWebviewState } from '../state/types';
import type { ChatPort } from '../host/chatIntent';
import type { useComposerFlow } from './composer/useComposerFlow';
import { useCapabilityActions } from './composer/useCapabilityActions';
import { useAttachmentActions } from './attachments/useAttachmentActions';
import { MAX_TURN_TEXT_LENGTH } from '../../shared/protocol/bounds';
import type { SlashNavTarget } from './composer/slashBuiltins';
import { StagedAttachments } from './EditAttachments';
import { useAttachmentIngress } from './useAttachmentIngress';
import { ComposerSuggestions, useComposerSuggestions } from './ComposerSuggestions';
import { formatSelectionQuotes, parseSelectionQuotes } from '@droidvisx/chat-ui/chat/selectionQuote';
import { getChatSurfaceCapabilities, type ChatSurfaceCapabilities } from '../../shared/chatSurfacePolicy';
import { useCodeReferenceDraft } from '@droidvisx/chat-ui/chat/useCodeReferenceDraft';
import { DroidActivity } from '../ui/droid-motion';
import { getContextPercent, hasUsableContextRatio } from './composer/contextPresentation';

export function Composer({ state, port, flow, blocked, quoteNotice, onNoticeChange, renderInputRow, onFileSearch, onNavigate, onBtwOpen, capabilities = getChatSurfaceCapabilities('main') }: {
  readonly state: AssistantWebviewState;
  readonly port: ChatPort;
  readonly flow: ReturnType<typeof useComposerFlow>;
  readonly blocked: boolean;
  readonly quoteNotice?: string | null;
  readonly onNoticeChange?: (notice: string | null) => void;
  readonly renderInputRow: (input: ReactNode, action: ReactNode) => ReactNode;
  readonly onFileSearch: (id: string, query: string) => void;
  readonly onNavigate: (page: SlashNavTarget) => void;
  readonly onBtwOpen: () => void;
  readonly capabilities?: ChatSurfaceCapabilities;
}) {
  const { t } = useI18n();
  const [notice, setNotice] = useState<string | null>(null);
  const attachments = useAttachmentActions(port, state.sessionId, state.connection.status);
  const capabilityActions = useCapabilityActions({ vscode: port, sessionId: state.sessionId, connectionStatus: state.connection.status });
  const disabled = blocked || state.sessionId === null || state.connection.status !== 'connected' || state.interactions.length > 0;
  const ingress = useAttachmentIngress({
    owner: state.sessionId, conversationId: state.conversationId,
    resetKey: `${flow.sendSignal}:${flow.queueEditingId ?? 'composer'}`,
    count: state.attachments.length, disabled, onNotice: setNotice,
    actions: { image: attachments.handleAttachImage, pdf: attachments.handleAttachPdf, text: attachments.handleAttachTextFile, uris: attachments.handleAttachUris, remoteImage: attachments.handleAttachRemoteImage },
  });
  const quote = useMemo(() => parseSelectionQuotes(flow.draft), [flow.draft]);
  const quotePrefixLength = formatSelectionQuotes(quote?.quotes ?? [], '').length;
  const references = useCodeReferenceDraft(quote?.body ?? flow.draft,
    value => flow.handleDraftChange(formatSelectionQuotes(quote?.quotes ?? [], value)),
    MAX_TURN_TEXT_LENGTH - quotePrefixLength, `${state.sessionId}:${flow.sendSignal}:${flow.queueEditingId ?? ''}`);
  const body = references.body;
  const changeBody = references.change;
  const suggestions = useComposerSuggestions({
    state, draft: body, disabled, onChange: changeBody,
    onFileSearch, onAttachPath: attachments.handleAttachPath,
    onCommandsRefresh: capabilityActions.handleCommandsRefresh, onSkillsRefresh: capabilityActions.handleSkillsRefresh,
    onNavigate, onBtwOpen, capabilities,
  });
  useEffect(() => { suggestions.dismiss(); setNotice(null); }, [flow.sendSignal, flow.draftCommand.id]);
  useEffect(() => {
    if (notice === null) return;
    const timer = setTimeout(() => setNotice(null), 5000);
    return () => clearTimeout(timer);
  }, [notice]);
  const reportLayout = useCallback((sample: ComposerLayout) => {
    port.postMessage({ type: 'webview.diagnostic', kind: 'perf-batch', detail: JSON.stringify({ source: 'composer.layout', sessionId: state.sessionId, ...sample }) });
  }, [port, state.sessionId]);
  const running = state.turn?.status === 'submitting' || state.turn?.status === 'streaming' || state.turn?.status === 'stopping';
  const turnRunning = running && state.interactions.length === 0;
  const activeTools = useMemo(() => turnRunning && state.turn?.status !== 'stopping' ? state.transcript.filter((item) =>
    item.kind === 'tool' && item.status === 'running' && item.turnId === state.turn?.turnId) : [], [turnRunning, state.transcript, state.turn?.status, state.turn?.turnId]);
  const waitingForSubagents = activeTools.length > 0 && activeTools.every((item) => item.kind === 'tool' && item.subagent !== undefined &&
    (item.subagent.status === undefined || item.subagent.status === 'running' || item.subagent.status === 'pending'));
  const runningPlaceholder = turnRunning && flow.queueEditingId === null ? <span role="status" aria-label={t('Droid status')} aria-live="polite" className="inline-flex min-w-0 items-center gap-2">
    <DroidActivity phase={state.turn?.status === 'stopping' || state.turn?.compacting ? 'loading' : activeTools.length > 0 ? 'working' : 'thinking'} />
    <span className="truncate">{state.turn?.status === 'stopping' ? t('Stopping…') : state.turn?.compacting ? t("Compacting conversation…") : waitingForSubagents
      ? activeTools.length === 1 ? t('Waiting for subagent…') : t('Waiting for {count} subagents…', { count: activeTools.length })
      : t(state.turn?.activity === 'working' ? 'Droid is working' : 'Droid is responding')}</span>
  </span> : undefined;
  const currentNotice = ingress.preparing > 0 ? 'Preparing attachments…' : notice ?? flow.commandNotice ?? quoteNotice ?? null;
  useEffect(() => {
    onNoticeChange?.(currentNotice);
    return () => onNoticeChange?.(null);
  }, [onNoticeChange, currentNotice]);
  const contextPercent = state.context.value && hasUsableContextRatio(state.context.value) ? getContextPercent(state.context) : null;
  const submit = () => { if (!flow.callbacks.isSendDisabled && !ingress.isPreparing()) void flow.callbacks.onSend(flow.draft); };
  return <ComposerView value={body} codeDraft={references} quotes={quote?.quotes}
    onQuoteRemove={quote ? (index) => { suggestions.dismiss(); flow.handleDraftChange(formatSelectionQuotes(quote.quotes.filter((_, position) => position !== index), quote.body)); } : undefined}
    onChange={suggestions.change}
    onSelectionChange={suggestions.selectionChange}
    onSend={submit} onStop={() => void flow.callbacks.onCancel()} running={running} contextPercent={contextPercent} sendDisabled={flow.callbacks.isSendDisabled || ingress.preparing > 0}
    stopLabel={state.turn?.status === 'stopping' ? 'Retry Stop' : 'Stop'}
    sendLabel={flow.queueEditingId !== null ? 'Save queued message' : state.turn?.status === 'stopping' || flow.queuedCount > 0 ? 'Queue message' : 'Send'}
    placeholder={state.transcript.length ? t("Add a follow up") : t("Ask Droid about your workspace")}
    placeholderContent={runningPlaceholder} maxLength={references.maxLength}
    focusSignal={flow.draftCommand.id} notice={onNoticeChange ? null : currentNotice} onLayout={reportLayout}
    inputReplacement={state.interactions.length ? <p className="min-w-0 flex-1 text-xs text-muted-foreground">{t("Answer Droid’s request to continue.")}</p> : undefined}
    attachments={<StagedAttachments attachments={state.attachments} images={state.attachmentImages} actions={attachments} disabled={disabled} />}
    suggestionsOpen={suggestions.open} onSuggestionsOpenChange={(open) => { if (!open) suggestions.dismiss(); }}
    suggestionsListId={suggestions.listId} activeSuggestionId={suggestions.activeId}
    suggestions={<ComposerSuggestions suggestions={suggestions} state={state} />}
    onKeyDown={(event) => {
      if (suggestions.onKeyDown(event)) { event.preventDefault(); return; }
      if (event.key === 'Escape' && flow.queueEditingId !== null) { event.preventDefault(); flow.handleQueueEditCancel(); }
    }}
    onPaste={ingress.onPaste} onDrop={ingress.onDrop} onDragOver={ingress.onDragOver} renderInputRow={renderInputRow} />;
}
