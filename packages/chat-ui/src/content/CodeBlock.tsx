import { useI18n } from '../i18n';
import { useContext, useEffect, useRef, useState } from 'react';
import { Check, Copy } from 'lucide-react';
import { CodeSyntax } from './CodeSyntax';
import { CodeWrapToggle } from './CodeWrapToggle';
import { Button } from '../ui/button';
import { MarkdownState } from './context';
import { useUiEnvironment } from '../environment';

export function CodeBlock({ text, language }: { readonly text: string; readonly language: string | null }) {
  const { t } = useI18n();
  const { copyText } = useUiEnvironment();
  const { streaming } = useContext(MarkdownState);
  const [copied, setCopied] = useState(false);
  const [copyError, setCopyError] = useState(false);
  const [wrapped, setWrapped] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (timer.current !== null) clearTimeout(timer.current); }, []);
  return <div className="v2-code-block my-3 min-w-0 overflow-hidden rounded-[12px] border border-border">
    <div className="v2-code-body">
    <header data-ui-notice="" data-transcript-selection-exclude="" className="v2-code-toolbar flex min-h-8 select-none items-center justify-between border-b border-border pl-3.5 pr-1.5">
      <span className="v2-code-language text-[11.5px] font-medium tracking-[0.01em] text-muted-foreground">{language ?? 'text'}</span>
      <div className="flex items-center gap-0.5">
      <CodeWrapToggle wrapped={wrapped} onChange={setWrapped} />
      <Button variant="ghost" size="icon-sm" aria-label={copied ? t("Copied") : t("Copy code")} onClick={() => {
        void copyText(text).then(() => {
          setCopied(true); setCopyError(false);
          if (timer.current !== null) clearTimeout(timer.current);
          timer.current = setTimeout(() => setCopied(false), 1500);
        }, () => setCopyError(true));
      }}>{copied ? <Check /> : <Copy />}</Button>
      </div>
    </header>
    <pre tabIndex={0} role="region" data-code-wrap={wrapped || undefined} aria-label={t("{p0} code", { p0: language ?? 'Plain text' })}
      className="max-h-[480px] max-w-full overflow-auto overscroll-contain bg-transparent px-3.5 py-3 text-[12.5px] leading-[1.62] outline-none focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-ring">
      <CodeSyntax text={text} language={language} streaming={streaming} />
    </pre>
    </div>
    {copyError ? <p role="alert" className="px-3.5 py-1.5 text-xs text-destructive">{t("Could not copy code.")}</p> : null}
  </div>;
}
