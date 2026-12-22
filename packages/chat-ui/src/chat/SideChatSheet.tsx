import { useI18n } from '../i18n';
import { useEffect, useRef, type CSSProperties, type PointerEvent } from 'react';
import { ArrowUp, Clock3, MessageSquare, X } from 'lucide-react';
import { AnswerStopButton } from './AnswerStopButton';
import type { SideChatProps } from './sideChat';
import { useUiEnvironment } from '../environment';
import { formatSelectionQuotes, parseSelectionQuotes } from './selectionQuote';
import { useSmoothFollowScroll } from '../navigation/useSmoothFollowScroll';
import { Button } from '../ui/button';
import { DroidActivity } from '../ui/droid-motion';
import type { InlineInputHandle } from '../ui/inline-input';
import { PinwheelIcon } from '../ui/pinwheel-icon';
import { QuoteChips } from './QuoteChips';
import { PROGRESS_LABELS, SideReply } from './SideReply';
import { ReferencedText } from './CodeReferenceChips';
import { CodeReferenceInput } from './CodeReferenceInput';
import { useCodeReferenceDraft } from './useCodeReferenceDraft';

export function SideChatSheet({ state, draft, quote, quotes, notice, width, onDraftChange, onQuoteClear, onQuoteRemove, onWidthChange, onDismiss, onAsk, onStop, maxTextLength,
  attachments, composerActions, composerStatus, headerActions, hasAttachments = false, sendDisabled = false, onPaste, onDrop, onDragOver, renderImages }: SideChatProps) {
  const { t } = useI18n();
  const { assistantName } = useUiEnvironment();
  const panel = useRef<HTMLElement>(null);
  const input = useRef<InlineInputHandle>(null);
  const composer = useRef<HTMLDivElement>(null);
  const opener = useRef(document.activeElement);
  const resize = useRef<{ id: number; x: number; width: number } | null>(null);
  const activeEntry = state.entries.find((entry) => entry.state === 'streaming');
  const streaming = activeEntry !== undefined;
  const unavailable = state.status === 'unsupported' || state.status === 'error';
  const canAsk = !unavailable && state.pendingQuestion === null;
  const preparing = state.status === 'preparing';
  const activeProgress = activeEntry ? (activeEntry.progress ?? (activeEntry.answer ? 'answering' : 'waiting')) : undefined;
  const runningStatus = state.stopping && streaming
    ? { label: t('Stopping…'), phase: 'loading' as const }
    : preparing
      ? { label: t('Preparing'), phase: 'loading' as const }
      : activeProgress
        ? {
            label: t(PROGRESS_LABELS[activeProgress]),
            phase: activeProgress === 'waiting' ? ('loading' as const) : activeProgress === 'thinking' ? ('thinking' as const) : ('working' as const),
          }
        : undefined;
  const composeHint = state.pendingQuestion !== null ? t('Continue drafting') : null;
  const quotedContext = quotes ?? (quote ? [quote] : []);
  const removeQuote = onQuoteRemove ?? (quotes === undefined ? onQuoteClear : undefined);
  const quotePrefix = formatSelectionQuotes(quotedContext, '');
  const maxLength = Math.max(0, maxTextLength - quotePrefix.length);
  const canSend = canAsk && !sendDisabled && (Boolean(draft.trim()) || hasAttachments) && draft.length <= maxLength;
  const showStop = streaming && (!canSend || state.stopping);
  const references = useCodeReferenceDraft(draft, onDraftChange, maxLength);
  const pendingQuote = state.pendingQuestion ? parseSelectionQuotes(state.pendingQuestion) : null;
  const pendingBody = pendingQuote?.body ?? state.pendingQuestion;
  const follow = useSmoothFollowScroll<HTMLDivElement>();
  useEffect(() => { follow.followNewest(); }, [follow.followNewest, state.entries, state.pendingQuestion]);
  useEffect(() => {
    input.current?.focus({ preventScroll: true });
    return () => { if (opener.current instanceof HTMLElement && opener.current.isConnected) opener.current.focus({ preventScroll: true }); };
  }, []);
  useEffect(() => {
    const escape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.isComposing || event.defaultPrevented) return;
      const insidePanel = event.target instanceof Node && panel.current?.contains(event.target);
      if (insidePanel && event.target instanceof Element && event.target.closest('[data-radix-popper-content-wrapper]')) return;
      if (!insidePanel && event.target !== document.body && event.target !== document.documentElement) return;
      event.preventDefault();
      onDismiss();
    };
    window.addEventListener('keydown', escape);
    return () => window.removeEventListener('keydown', escape);
  }, [onDismiss]);
  const clampWidth = (next: number) => Math.min(520, Math.max(220, next), Math.max(220, window.innerWidth - 160));
  const stopResize = (event: PointerEvent<HTMLDivElement>) => {
    if (resize.current?.id !== event.pointerId) return;
    resize.current = null;
    event.currentTarget.releasePointerCapture(event.pointerId);
  };
  const send = () => {
    if (!canAsk || sendDisabled || (!draft.trim() && !hasAttachments) || draft.length > maxLength) return;
    onAsk(formatSelectionQuotes(quotedContext, draft.trim()));
    follow.followNewest(true);
    input.current?.focus({ preventScroll: true });
  };
  return <aside ref={panel} aria-label={t("By the Way side chat")} data-webview-overlay=""
    className="v2-btw-panel v2-chat-surface"
    style={{ '--btw-width': `${width}px` } as CSSProperties}>
    <div aria-hidden="true" className="v2-btw-grabber"><span /></div>
    <div role="separator" aria-label={t("Resize By the Way panel")} aria-orientation="vertical" aria-valuemin={220} aria-valuemax={520} aria-valuenow={width} tabIndex={0}
      className="v2-btw-resizer"
      onPointerDown={(event) => { resize.current = { id: event.pointerId, x: event.clientX, width: panel.current!.getBoundingClientRect().width }; event.currentTarget.setPointerCapture(event.pointerId); }}
      onPointerMove={(event) => { if (resize.current?.id === event.pointerId) onWidthChange(clampWidth(resize.current.width + resize.current.x - event.clientX)); }}
      onPointerUp={stopResize} onPointerCancel={stopResize} onKeyDown={(event) => {
        if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') { event.preventDefault(); onWidthChange(clampWidth(width + (event.key === 'ArrowLeft' ? 16 : -16))); }
      }} />
    <header className="v2-btw-header">
      <div className="v2-btw-heading">
        <h2>BTW</h2>
      </div>
      {headerActions}
      <Button variant="ghost" size="icon-sm" aria-label={t("Close By the Way")} title={t("Close side conversation")} onClick={onDismiss}><X /></Button>
    </header>
    <div ref={follow.viewportRef} aria-label={t("Side conversation")} className="v2-btw-viewport">
      <div ref={follow.contentRef} className="v2-btw-transcript">
        {state.entries.length === 0 && !unavailable ? <div data-ui-notice="" className="v2-btw-empty">
          <MessageSquare className="v2-btw-empty-mark" aria-hidden="true" />
          <p>{t("A question on the side.")}</p>
          <span>{t("Explore a detail without interrupting your main conversation.")}</span>
        </div> : null}
        {state.entries.map((entry) => {
          const parsed = parseSelectionQuotes(entry.question);
          return <article key={entry.id} className="v2-btw-turn">
            <div className="v2-btw-question">
                <div role="region" aria-label={t("Your question")} tabIndex={0} className="v2-btw-question-content">
                  {parsed ? <QuoteChips quotes={parsed.quotes} className="mb-2" /> : null}
                  {entry.images?.length ? renderImages?.(entry.images) : null}
                  <div className="select-text"><ReferencedText text={parsed?.body ?? entry.question} /></div>
                </div>
            </div>
            <div aria-label={t("{p0} answer", { p0: assistantName })} className="v2-btw-answer">
              <div data-ui-notice="" className="v2-btw-author"><PinwheelIcon aria-hidden="true" />{assistantName}</div>
              <SideReply entry={entry} />
            </div>
            {entry.message ? <p role="alert" className="v2-btw-error">{entry.message}</p> : null}
          </article>;
        })}
      </div>
    </div>
    <footer className="v2-btw-footer">
      {state.pendingQuestion !== null ? <div className="v2-btw-queued" role="status">
        <Clock3 aria-hidden="true" /><div className="min-w-0 flex-1 space-y-1">
          <div><span>{t("Next question")}</span><p data-ui-copy-content=""><ReferencedText text={pendingBody ?? ''} /></p></div>
          {pendingQuote ? <QuoteChips quotes={pendingQuote.quotes} /> : null}
        </div>
      </div> : null}
      {state.message ? <p role="alert" className="v2-btw-error">{state.message}</p> : null}
      {state.pendingImages?.length ? renderImages?.(state.pendingImages) : null}
      <div ref={composer} data-composer-surface="" data-has-status={Boolean(composerStatus) || undefined} className="v2-btw-composer" onDrop={onDrop} onDragOver={onDragOver}>
        {composerStatus ? <div className="v2-btw-composer-status">{composerStatus}</div> : null}
        <div className="v2-btw-compose-content">
        {attachments}
        <QuoteChips quotes={quotedContext} previewAnchor={composer} onRemove={removeQuote ? (index) => { removeQuote(index); input.current?.focus({ preventScroll: true }); } : undefined} className="mb-2" />
        <div className="v2-btw-editor">
          <CodeReferenceInput ref={input} draft={references} className="dvx-btw-input v2-btw-input" disabled={unavailable}
            aria-label={t("By the Way question")} placeholder={runningStatus ? undefined : state.entries.length ? t("Ask a follow-up…") : t("Ask a side question…")}
            onPaste={onPaste}
            onKeyDown={(event) => { if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing && event.keyCode !== 229) { event.preventDefault(); send(); } }} />
          {runningStatus ? <p role="status" aria-live="polite" data-ui-notice="" className="v2-btw-input-placeholder"><DroidActivity phase={runningStatus.phase} /><span className="truncate" title={runningStatus.label}>{runningStatus.label}</span></p> : null}
        </div>
        </div>
        {notice ? <p role="status" className="mt-1 text-[11px] leading-4 text-muted-foreground">{notice}</p> : null}
        {composerActions && composeHint ? <div data-ui-notice="" className="v2-btw-compose-hint">{composeHint}</div> : null}
        <div className="v2-btw-compose-actions">
          {composerActions}
          {!composerActions ?
          <span data-ui-notice="" className="v2-btw-compose-hint">{maxLength - draft.length < 200 ? t("{p0} left", { p0: maxLength - draft.length })
            : composeHint}</span> : null}
          {showStop ? <AnswerStopButton className="v2-btw-send" stopping={state.stopping} onStop={onStop} />
            : <Button size="icon-sm" variant="plain" className="v2-btw-send" aria-label={t(streaming ? 'Queue follow-up' : 'Send side question')}
              title={t(streaming ? 'Send after the current answer · Enter' : 'Send · Enter')} disabled={!canSend} onClick={send}><ArrowUp className="size-3.5" /></Button>}
        </div>
      </div>
    </footer>
  </aside>;
}
