import { useI18n } from '../i18n';
import { useContext, useLayoutEffect, useMemo, useRef } from 'react';
import { Image as ImageIcon } from 'lucide-react';
import { CodeBlock } from './CodeBlock';
import { MarkdownState } from './context';
import { FigureFrame } from './FigureFrame';
import { sanitizeSvgMarkup } from './sanitizeSvg';

export function SvgBlock({ text }: { readonly text: string }) {
  const { t } = useI18n();
  const { streaming } = useContext(MarkdownState);
  const sanitized = useMemo(() => (streaming ? { ok: false as const } : sanitizeSvgMarkup(text)), [streaming, text]);

  if (streaming || !sanitized.ok) {
    return <CodeBlock text={text} language="svg" />;
  }

  return (
    <FigureFrame
      language="svg"
      highlightLanguage="xml"
      icon={<ImageIcon className="size-3.5" aria-hidden="true" />}
      rawText={text}
      previewLabel={t("SVG preview")}
      enlargeLabel={t("Enlarge SVG")}
      size={{ width: sanitized.width, height: sanitized.height }}
      renderFigure={(full) => <SvgFigure markup={sanitized.markup} full={full} />}
    />
  );
}

function SvgFigure({ markup, full }: { readonly markup: string; readonly full?: boolean }) {
  const { t } = useI18n();
  const host = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const element = host.current;
    if (!element) return;
    element.innerHTML = markup;
    const svg = element.querySelector('svg');
    if (svg && full) {
      svg.style.width = '100%';
      svg.style.height = '100%';
      svg.style.maxWidth = 'none';
      svg.style.maxHeight = 'none';
    }
    return () => { element.replaceChildren(); };
  }, [markup, full]);
  return <div ref={host} role="img" aria-label={t("SVG graphic")} className={full ? 'size-full' : 'v2-svg-stage'} />;
}
