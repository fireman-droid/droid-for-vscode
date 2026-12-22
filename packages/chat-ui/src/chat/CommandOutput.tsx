import { useI18n } from '../i18n';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, ChevronDown, ChevronUp, Copy, SquareTerminal } from 'lucide-react';
import { tokenizeCommand } from './commandFormatting';
import { Button } from '../ui/button';
import { useToolActions } from '../content/toolActions';
import { useUiEnvironment } from '../environment';

const OUTPUT_CLAMP_LINES = 12;
const OUTPUT_TAIL_LINES = 10;

export function CommandActions({ command, running }: { readonly command: string; readonly running: boolean }) {
  const { t } = useI18n();
  const actions = useToolActions();
  const { copyText } = useUiEnvironment();
  const [copied, setCopied] = useState(false);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), 1500);
    return () => clearTimeout(timer);
  }, [copied]);
  const copyLabel = copied ? t("Command copied") : t("Copy command");
  return <span className="v2-command-actions">
    {failed ? <span role="alert" className="text-[11px] text-destructive">{t("Could not copy command.")}</span> : null}
    {running && actions.openTerminalMirror ? <Button variant="plain" size="none" className="v2-command-action"
      aria-label={t("View in terminal")} title={t("View in terminal")}
      onClick={() => actions.openTerminalMirror!()}><SquareTerminal aria-hidden="true" /></Button> : null}
    <Button variant="plain" size="none" className="v2-command-action" aria-label={copyLabel} title={copyLabel}
      onClick={() => { void copyText(command).then(() => { setCopied(true); setFailed(false); }, () => setFailed(true)); }}>
      {copied ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />}
    </Button>
  </span>;
}

export function CommandOutput({ command, output, running, visible = true, failed, statusLabel }: {
  readonly command: string;
  readonly output: string | undefined;
  readonly running: boolean;
  readonly visible?: boolean;
  readonly failed?: boolean;
  readonly statusLabel?: string;
}) {
  const { t } = useI18n();
  const tokens = useMemo(() => tokenizeCommand(command), [command]);
  const [outputExpanded, setOutputExpanded] = useState(false);
  const pre = useRef<HTMLPreElement>(null);
  const following = useRef(true);
  useEffect(() => {
    if (visible && running && following.current && pre.current) pre.current.scrollTop = pre.current.scrollHeight;
  }, [visible, running, output]);
  const outputLines = useMemo(() => output === undefined ? [] : output.split('\n'), [output]);
  const canClamp = !running && outputLines.length > OUTPUT_CLAMP_LINES;
  const clamped = canClamp && !outputExpanded;
  const shownOutput = clamped ? outputLines.slice(-OUTPUT_TAIL_LINES).join('\n') : output;
  return <div role="region" aria-label={t("Command and output")} className="v2-command-terminal" data-failed={failed || undefined}>
    <div data-ui-copy-block="" className="v2-command-entry">
      <span aria-hidden="true" className="v2-command-prompt" data-failed={failed || undefined}>{failed ? '×' : '$'}</span>
      <code className="v2-command-code">{tokens.map((token, index) => token.kind === 'text'
        ? token.text : <span key={index} className={`v2-cmd-${token.kind}`}>{token.text}</span>)}</code>
      {statusLabel ? <span data-ui-notice="" className="v2-command-entry-meta" data-failed={failed || undefined}>{statusLabel}</span> : null}
    </div>
    {output !== undefined ? <div className="v2-command-output-shell" data-clamped={clamped || undefined}>
      {canClamp ? <div data-ui-notice="" className="v2-command-more-wrap">
        <Button variant="plain" size="none" className="v2-command-more-pill"
          aria-expanded={outputExpanded}
          aria-label={outputExpanded ? t("Collapse command output") : t("Expand command output")}
          onClick={() => setOutputExpanded(current => !current)}>
          <span>{outputExpanded ? t("Collapse") : t("Expand")}</span>
          {outputExpanded ? <ChevronUp className="size-3" aria-hidden="true" /> : <ChevronDown className="size-3" aria-hidden="true" />}
        </Button>
      </div> : null}
      <pre ref={pre} tabIndex={0} className="v2-command-well outline-none focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-ring"
        onScroll={(event) => { const element = event.currentTarget; following.current = element.scrollHeight - element.scrollTop - element.clientHeight < 8; }}>
        <span data-ui-copy-block="" className="v2-command-output">{shownOutput}</span>
      </pre>
    </div> : null}
    {failed && statusLabel ? <div data-ui-notice="" className="v2-command-foot" data-failed="true">
      <span className="v2-command-foot-dot" aria-hidden="true" />
      <span>{statusLabel}</span>
    </div> : null}
  </div>;
}
