import { useI18n } from '../i18n';
import { useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { Check, Code2, Copy } from 'lucide-react';
import { useUiEnvironment } from '../environment';
import { Button } from '../ui/button';
import { CodeSyntax } from './CodeSyntax';
import { MarkdownState } from './context';
import { MediaPreview, type MediaSize } from './MediaPreview';

export function FigureFrame({
  language,
  highlightLanguage,
  icon,
  rawText,
  previewLabel,
  enlargeLabel,
  size,
  renderFigure,
}: {
  readonly language: string;
  readonly highlightLanguage: string;
  readonly icon: ReactNode;
  readonly rawText: string;
  readonly previewLabel: string;
  readonly enlargeLabel: string;
  readonly size: MediaSize | null;
  readonly renderFigure: (full: boolean) => ReactNode;
}) {
  const { t } = useI18n();
  const { copyText } = useUiEnvironment();
  const { streaming } = useContext(MarkdownState);
  const [source, setSource] = useState(false);
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (timer.current !== null) clearTimeout(timer.current); }, []);

  const copySource = () => {
    void copyText(rawText).then(() => {
      setCopied(true);
      if (timer.current !== null) clearTimeout(timer.current);
      timer.current = setTimeout(() => setCopied(false), 1500);
    }, () => {});
  };

  if (source) {
    return (
      <div className="v2-code-block my-3 min-w-0 overflow-hidden rounded-[12px] border border-border">
        <div className="v2-code-body">
          <header data-ui-notice="" data-transcript-selection-exclude="" className="v2-code-toolbar flex min-h-8 select-none items-center justify-between border-b border-border pl-3.5 pr-1.5">
            <span className="inline-flex items-center gap-1.5 text-[11.5px] font-medium tracking-[0.01em] text-muted-foreground">
              {icon}
              <span>{language}</span>
            </span>
            <div className="flex items-center gap-1">
              <Button variant="ghost" size="sm" aria-pressed="true" aria-label={t("Hide source")}
                className="v2-figure-source-toggle h-6 gap-1 rounded-[6px] px-2 text-[11px] font-medium"
                onClick={() => setSource(false)}>
                <Code2 className="size-3.5" aria-hidden="true" />
                <span>{t("Source")}</span>
              </Button>
              <Button variant="ghost" size="sm" aria-label={copied ? t("Copied") : t("Copy code")}
                className="h-6 gap-1 rounded-[6px] px-2 text-[11px] font-normal"
                onClick={copySource}>
                {copied ? <Check className="size-3.5" aria-hidden="true" /> : <Copy className="size-3.5" aria-hidden="true" />}
                <span>{copied ? t("Copied") : t("Copy")}</span>
              </Button>
            </div>
          </header>
          <pre tabIndex={0} role="region" aria-label={t("{p0} code", { p0: language })}
            className="max-h-[480px] max-w-full overflow-auto overscroll-contain bg-transparent px-3.5 py-3 text-[12.5px] leading-[1.62] outline-none focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-ring">
            <CodeSyntax text={rawText} language={highlightLanguage} streaming={streaming} />
          </pre>
        </div>
      </div>
    );
  }

  return (
    <div className="v2-figure-card my-3">
      <Button variant="plain" size="none" aria-label={enlargeLabel} className="v2-figure-trigger" onClick={() => setOpen(true)}>
        {renderFigure(false)}
      </Button>
      <div data-ui-notice="" data-transcript-selection-exclude="" className="v2-figure-pill">
        <Button variant="plain" size="none" className="v2-figure-pill-btn" aria-label={t("View source")} title={t("View source")} onClick={() => setSource(true)}>
          <Code2 aria-hidden="true" />
        </Button>
        <Button variant="plain" size="none" className="v2-figure-pill-btn" aria-label={copied ? t("Copied") : t("Copy code")} title={copied ? t("Copied") : t("Copy code")} onClick={copySource}>
          {copied ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />}
        </Button>
      </div>
      {open ? (
        <MediaPreview label={previewLabel} size={size} onClose={() => setOpen(false)}>
          {renderFigure(true)}
        </MediaPreview>
      ) : null}
    </div>
  );
}
