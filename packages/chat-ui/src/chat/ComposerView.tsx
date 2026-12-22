import { useI18n } from '../i18n';
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ClipboardEventHandler, type DragEventHandler, type KeyboardEventHandler, type ReactNode } from 'react';
import { ArrowUp, Square } from 'lucide-react';
import { Button } from '../ui/button';
import { Textarea } from '../ui/input';
import { Popover, PopoverAnchor, Tooltip } from '../ui/overlays';
import { useUiEnvironment } from '../environment';
import { measureComposerInput } from './measureComposerInput';
import { QuoteChips } from './QuoteChips';
import { CodeReferenceInput } from './CodeReferenceInput';
import type { useCodeReferenceDraft } from './useCodeReferenceDraft';
import type { InlineInputHandle } from '../ui/inline-input';

export interface ComposerViewProps {
  readonly value: string;
  readonly codeDraft?: ReturnType<typeof useCodeReferenceDraft>;
  readonly onChange: (value: string, cursor: number) => void;
  readonly onSelectionChange?: (value: string, start: number, end: number) => void;
  readonly onSend: () => void;
  readonly onStop?: () => void;
  readonly running?: boolean;
  readonly contextPercent?: number | null;
  readonly contextLabel?: string;
  readonly contextDisabled?: boolean;
  readonly onContextOpen?: () => void;
  readonly sendDisabled?: boolean;
  readonly sendLabel?: string;
  readonly stopLabel?: string;
  readonly placeholder?: string;
  readonly placeholderContent?: ReactNode;
  readonly maxLength?: number;
  readonly focusSignal?: number;
  readonly quote?: string;
  readonly onQuoteClear?: () => void;
  readonly quotes?: readonly string[];
  readonly onQuoteRemove?: (index: number) => void;
  readonly notice?: string | null;
  readonly inputReplacement?: ReactNode;
  readonly attachments?: ReactNode;
  readonly suggestions?: ReactNode;
  readonly suggestionsOpen?: boolean;
  readonly onSuggestionsOpenChange?: (open: boolean) => void;
  readonly suggestionsListId?: string;
  readonly activeSuggestionId?: string;
  readonly onKeyDown?: KeyboardEventHandler<HTMLElement>;
  readonly onPaste?: ClipboardEventHandler<HTMLElement>;
  readonly onDrop?: DragEventHandler;
  readonly onDragOver?: DragEventHandler;
  readonly renderInputRow?: (input: ReactNode, action: ReactNode) => ReactNode;
  readonly onLayout?: (sample: ComposerLayout) => void;
}

export interface ComposerLayout {
  readonly width: number;
  readonly previousHeight: number;
  readonly height: number;
  readonly previousMultiline: boolean;
  readonly multiline: boolean;
}

export function ComposerView({
  value, codeDraft, onChange, onSelectionChange, onSend, onStop, running, contextPercent = null, contextLabel, contextDisabled, onContextOpen, sendDisabled, sendLabel = 'Send', stopLabel = 'Stop', placeholder, placeholderContent,
  maxLength, focusSignal = 0, quote, onQuoteClear, quotes, onQuoteRemove, notice, inputReplacement, attachments,
  suggestions, suggestionsOpen = false, onSuggestionsOpenChange, suggestionsListId, activeSuggestionId,
  onKeyDown, onPaste, onDrop, onDragOver, renderInputRow, onLayout,
}: ComposerViewProps) {
  const { t } = useI18n();
  const { assistantName } = useUiEnvironment();
  const quotedContext = quotes ?? (quote ? [quote] : []);
  const removeQuote = onQuoteRemove ?? (quotes === undefined ? onQuoteClear : undefined);
  const input = useRef<HTMLTextAreaElement>(null);
  const richInput = useRef<InlineInputHandle>(null);
  const composing = useRef(false);
  const selectionChange = () => {
    const editor = richInput.current ?? input.current;
    if (editor && !composing.current) onSelectionChange?.(editor.value, editor.selectionStart, editor.selectionEnd);
  };
  const compositionStart = () => { composing.current = true; onSuggestionsOpenChange?.(false); };
  const compositionEnd = () => { composing.current = false; };
  const widths = useRef({ row: 0, input: 0 });
  const rich = codeDraft !== undefined;
  const focusInput = () => (richInput.current ?? input.current)?.focus({ preventScroll: true });
  const surface = useRef<HTMLFormElement>(null);
  const [expanded, setExpanded] = useState(false);
  useLayoutEffect(() => {
    if (value.length === 0) setExpanded(false);
  }, [value, focusSignal]);
  useEffect(() => {
    if (focusSignal > 0) focusInput();
  }, [focusSignal]);
  const resize = useCallback(() => {
    const element = richInput.current?.element ?? input.current;
    if (element === null) return;
    const row = element.closest<HTMLElement>('.v2-composer-input-row') ?? element.parentElement!;
    const { multiline, height, scrollable } = measureComposerInput(row, element, expanded, value);
    const previousHeight = element.getBoundingClientRect().height;
    const previousMultiline = row.dataset.multiline === 'true';
    if (row.dataset.multiline !== String(multiline)) row.dataset.multiline = String(multiline);
    if (element.style.height !== `${height}px`) element.style.height = `${height}px`;
    element.style.overflowY = scrollable ? 'auto' : 'hidden';
    widths.current = { row: row.getBoundingClientRect().width, input: element.getBoundingClientRect().width };
    if (previousMultiline !== multiline || Math.abs(previousHeight - height) > 0.5)
      onLayout?.({ width: row.clientWidth, previousHeight, height, previousMultiline, multiline });
  }, [value, expanded, onLayout]);
  useLayoutEffect(() => {
    const element = richInput.current?.element ?? input.current;
    if (element === null) return;
    const row = element.closest<HTMLElement>('.v2-composer-input-row') ?? element.parentElement!;
    if (!rich) resize();
    const observer = new ResizeObserver(() => {
      if (row.getBoundingClientRect().width === widths.current.row && element.getBoundingClientRect().width === widths.current.input) return;
      resize();
    });
    observer.observe(row);
    observer.observe(element);
    return () => observer.disconnect();
  }, [resize, rich, inputReplacement, placeholder, assistantName]);
  const submit = () => { if (!sendDisabled) onSend(); };
  const keyDown: KeyboardEventHandler<HTMLElement> = event => {
    if (event.nativeEvent.isComposing || event.keyCode === 229) return;
    onKeyDown?.(event);
    if (event.defaultPrevented) return;
    if (event.key === 'Enter' && event.shiftKey && !expanded && value.length === 0) {
      event.preventDefault(); setExpanded(true); return;
    }
    if (event.key === 'Enter' && !event.shiftKey) { event.preventDefault(); submit(); }
  };
  const showPlaceholderContent = placeholderContent != null && !expanded;
  const inputPlaceholder = showPlaceholderContent ? undefined : (placeholder ?? t("Message {p0}", { p0: assistantName }));
  const inputField = codeDraft ? <CodeReferenceInput draft={codeDraft} ref={richInput} data-composer-input="" aria-label={t("Message {p0}", { p0: assistantName })}
      aria-autocomplete={suggestionsListId ? 'list' : undefined} aria-controls={suggestionsOpen ? suggestionsListId : undefined}
      aria-activedescendant={suggestionsOpen ? activeSuggestionId : undefined}
      placeholder={inputPlaceholder} onChange={onChange} onKeyDown={keyDown} onPaste={onPaste} onContentLayout={resize}
      onSelect={selectionChange} onCompositionStart={compositionStart} onCompositionEnd={compositionEnd}
      className="min-h-[20px] max-h-42 rounded-none border-0 bg-transparent p-0 text-[13px] leading-[20px]" />
    : <Textarea variant="plain" ref={input} data-composer-input="" data-empty={!value || undefined} aria-label={t("Message {p0}", { p0: assistantName })}
    aria-autocomplete={suggestionsListId ? 'list' : undefined}
    aria-controls={suggestionsOpen ? suggestionsListId : undefined} aria-activedescendant={suggestionsOpen ? activeSuggestionId : undefined}
    placeholder={inputPlaceholder} rows={1} maxLength={maxLength} value={value}
    onChange={(event) => onChange(event.target.value, event.target.selectionStart)}
    onSelect={selectionChange} onCompositionStart={compositionStart} onCompositionEnd={compositionEnd}
    onKeyDown={keyDown}
    onPaste={onPaste} className="min-h-[20px] max-h-42 resize-none rounded-none border-0 bg-transparent p-0 text-[13px] leading-[20px] focus-visible:ring-0" />;
  const editor = inputReplacement != null ? <div className="v2-composer-replacement">{inputReplacement}</div>
    : <div className="v2-composer-editor">
      {inputField}
      {showPlaceholderContent ? <div data-ui-notice="" className="v2-composer-placeholder">{placeholderContent}</div> : null}
    </div>;
  const clampedPercent = contextPercent !== null ? Math.min(100, Math.max(0, contextPercent)) : null;
  const hairlineLabel = contextLabel ?? (clampedPercent !== null ? `${Math.round(clampedPercent)}%` : t('Context Usage'));
  const action = running && onStop
    ? <Tooltip content={t(stopLabel)}><Button size="icon-sm" variant="plain" className="v2-composer-send" aria-label={t(stopLabel)} onClick={onStop}><Square className="size-3 fill-current" /></Button></Tooltip>
    : <Tooltip content={t(sendLabel)}><Button size="icon-sm" variant="plain" className="v2-composer-send" type="submit" aria-label={t(sendLabel)} disabled={sendDisabled}><ArrowUp className="size-3.5" /></Button></Tooltip>;
  return <Popover open={suggestionsOpen} onOpenChange={onSuggestionsOpenChange}>
    <PopoverAnchor asChild>
      <form ref={surface} data-composer-surface="" className="v2-chat-composer" onDrop={onDrop} onDragEnter={onDragOver} onDragOver={onDragOver}
        onSubmit={(event) => { event.preventDefault(); submit(); }}>
        <ComposerHairline percent={clampedPercent} running={running} label={hairlineLabel} disabled={contextDisabled} onOpen={onContextOpen} />
        {inputReplacement == null ? <>
          <QuoteChips quotes={quotedContext} previewAnchor={surface} onRemove={removeQuote ? (index) => { removeQuote(index); focusInput(); } : undefined} className="px-3 pt-2" />
          {attachments}
        </> : null}
        {renderInputRow ? renderInputRow(editor, action) : <div className="v2-composer-input-row">{editor}{action}</div>}
        {notice ? <p data-ui-notice="" role="status" className="select-none px-3 text-xs text-muted-foreground">{t(notice)}</p> : null}
      </form>
    </PopoverAnchor>
    {suggestionsOpen ? suggestions : null}
  </Popover>;
}

function ComposerHairline({
  percent, running, label, disabled, onOpen,
}: {
  readonly percent: number | null;
  readonly running?: boolean;
  readonly label?: string;
  readonly disabled?: boolean;
  readonly onOpen?: () => void;
}) {
  if (!onOpen && percent === null && !running) return null;
  const warn = (percent !== null && percent >= 85) || undefined;
  const content = (
    <>
      <span className="dvx-composer-hairline-track">
        {percent !== null ? <span className="dvx-composer-hairline-fill" style={{ width: `${percent}%` }} /> : null}
      </span>
      {percent !== null ? (
        <span className="dvx-composer-hairline-label"
          style={{ left: `clamp(14px, ${percent}%, calc(100% - 14px))` }}>
          {Math.round(percent)}%
        </span>
      ) : null}
    </>
  );
  if (onOpen) {
    return (
      <Tooltip content={label} side="top" sideOffset={6} disabled={!label}>
        <button type="button" className="dvx-composer-hairline dvx-composer-hairline-btn"
          aria-label={label} disabled={disabled} onClick={onOpen}
          data-running={running || undefined} data-warn={warn}>
          {content}
        </button>
      </Tooltip>
    );
  }
  return (
    <div aria-hidden="true" className="dvx-composer-hairline"
      data-running={running || undefined} data-warn={warn}>
      {content}
    </div>
  );
}
