import { useI18n } from '../i18n';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Check, Copy, GitBranch, LoaderCircle, RotateCcw } from 'lucide-react';
import { Button } from '../ui/button';
import { Tooltip } from '../ui/overlays';
import { MessageTimestamp } from './MessageTimestamp';
import { useUiEnvironment } from '../environment';
export function ReplyView({ children, replyText, running = false, completedAt, regenerate, fork, readOnly = false, diagnosticOnly = false, label, showTimestamp = true, revealActions = true }: {
  readonly children: ReactNode; readonly replyText?: string; readonly running?: boolean;
  readonly completedAt?: number; readonly regenerate?: () => void; readonly fork?: () => void;
  readonly readOnly?: boolean; readonly diagnosticOnly?: boolean; readonly label?: string; readonly showTimestamp?: boolean;
  readonly revealActions?: boolean;
}) {
  const { t } = useI18n();
  const { copyText, assistantName } = useUiEnvironment();
  const [copied, setCopied] = useState(false);
  const [copyError, setCopyError] = useState(false);
  const reset = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (reset.current) clearTimeout(reset.current); }, []);
  const showActions = replyText !== undefined && !running && (!diagnosticOnly || replyText.length > 0);
  const hasTimestamp = completedAt !== undefined && completedAt > 0 && !Number.isNaN(new Date(completedAt).getTime());
  const showTime = showTimestamp && !running && !diagnosticOnly && replyText !== undefined && hasTimestamp;
  const reveal = revealActions ? 'always' : 'hover';
  const pinned = !revealActions && (copied || copyError);
  return <div className="v2-assistant-reply relative flex min-w-0 flex-col gap-1.5" aria-label={label ?? assistantName}>
    {children}
    {showActions || showTime ? (
      <div data-transcript-selection-exclude="" data-reveal={reveal} data-pinned={pinned || undefined} className="v2-reply-footer flex min-h-[22px] select-none items-center gap-1 text-[11px] text-muted-foreground">
        {showActions ? <div className="v2-reply-actions flex items-center gap-0.5 [&_button]:size-[22px] [&_button]:p-0 [&_svg]:size-[13px]">
        <Tooltip content={copied ? t("Copied reply") : t("Copy reply")}>
          <Button variant="ghost" size="icon-sm" aria-label={copied ? t("Copied reply") : t("Copy reply")} disabled={!replyText} onClick={() => {
            void copyText(replyText).then(() => {
              setCopied(true); setCopyError(false);
              if (reset.current) clearTimeout(reset.current);
              reset.current = setTimeout(() => setCopied(false), 1500);
            }, () => setCopyError(true));
          }}>{copied ? <Check /> : <Copy />}</Button>
        </Tooltip>
        {!readOnly && regenerate ? <ReplyAction label={t("Regenerate response")} busyLabel={t("Regenerating response")} action={regenerate}><RotateCcw /></ReplyAction> : null}
        {!readOnly && fork ? <ReplyAction label={t("Fork chat")} busyLabel={t("Forking chat")} action={fork}><GitBranch /></ReplyAction> : null}
        </div> : null}
        {showActions && showTime ? <span aria-hidden="true" className="v2-reply-sep">·</span> : null}
        {showTime ? <MessageTimestamp completedAt={completedAt ?? null} /> : null}
        {copyError ? <span role="alert" className="text-destructive">{t("Could not copy reply.")}</span> : null}
      </div>
    ) : null}
  </div>;
}
function ReplyAction({ label, busyLabel, action, children }: { readonly label: string; readonly busyLabel: string; readonly action: () => void; readonly children: ReactNode }) {
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!busy) return;
    const timer = setTimeout(() => setBusy(false), 8000);
    return () => clearTimeout(timer);
  }, [busy]);
  return <Tooltip content={busy ? busyLabel : label}><Button variant="ghost" size="icon-sm" aria-label={busy ? busyLabel : label} disabled={busy} aria-busy={busy} onClick={() => { setBusy(true); action(); }}>
    {busy ? <LoaderCircle className="motion-safe:animate-spin" /> : children}
  </Button></Tooltip>;
}
