import { useI18n } from '../i18n';
import { useContext, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { GitFork } from 'lucide-react';
import { adoptDiagramStyles, reapplyInlineStyles, type MermaidOutcome } from '../markdown/diagramStyles';
import { CodeBlock } from './CodeBlock';
import { MarkdownState, useContent } from './context';
import { FigureFrame } from './FigureFrame';
import type { MediaSize } from './MediaPreview';

export function MermaidBlock({ text }: { readonly text: string }) {
  const { t } = useI18n();
  const { streaming } = useContext(MarkdownState);
  const { theme, renderDiagram } = useContent();
  const [outcome, setOutcome] = useState<MermaidOutcome | null>(null);
  const [size, setSize] = useState<MediaSize | null>(null);
  useEffect(() => {
    if (streaming || !renderDiagram) return;
    let cancelled = false;
    const timer = setTimeout(() => {
      void renderDiagram(text, theme).then((result) => { if (!cancelled) setOutcome(result); });
    }, 180);
    return () => { cancelled = true; clearTimeout(timer); };
  }, [text, streaming, theme, renderDiagram]);
  if (streaming || outcome?.ok !== true) return <>
    <CodeBlock text={text} language="mermaid" />
    {outcome?.ok === false ? <p role="status" className="text-xs text-muted-foreground">{t("Diagram could not be rendered; showing the source.")}</p> : null}
  </>;
  return (
    <FigureFrame
      language="mermaid"
      highlightLanguage="mermaid"
      icon={<GitFork className="size-3.5" aria-hidden="true" />}
      rawText={text}
      previewLabel={t("Diagram preview")}
      enlargeLabel={t("Enlarge diagram")}
      size={size}
      renderFigure={(full) => <DiagramFigure svg={outcome.svg} css={outcome.css} full={full} onSize={full ? undefined : setSize} />}
    />
  );
}

function DiagramFigure({ svg, css, full, onSize }: { readonly svg: string; readonly css: string; readonly full?: boolean; readonly onSize?: (size: MediaSize) => void }) {
  const { t } = useI18n();
  const host = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const element = host.current!;
    element.innerHTML = svg;
    reapplyInlineStyles(element);
    const release = adoptDiagramStyles(css);
    const figure = element.querySelector('svg');
    if (figure) {
      const box = figure.viewBox.baseVal;
      onSize?.({ width: box.width || 800, height: box.height || 600 });
      if (full) {
        figure.style.maxWidth = 'none';
        figure.style.width = '100%';
        figure.style.height = '100%';
      }
    }
    return () => { release(); element.replaceChildren(); };
  }, [svg, css, full, onSize]);
  return <div ref={host} role="img" aria-label={t("Mermaid diagram")} className="size-full [&>svg]:max-w-full" />;
}
