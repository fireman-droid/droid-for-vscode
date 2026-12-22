import { useI18n } from '../i18n';
import { Children, Fragment, isValidElement, memo, useContext, useMemo, useRef, useState, type ComponentProps, type ReactNode } from 'react';
import type { Components } from 'react-markdown';
import type { RootContent } from 'hast';
import { toJsxRuntime } from 'hast-util-to-jsx-runtime';
import { jsx, jsxs } from 'react/jsx-runtime';
import { decodeImagePath, isSafeMarkdownUrl, MAX_IMAGE_PATH_LENGTH } from '../markdown/markdownPolicy';
import { detectPathLink } from '../markdown/pathLink';
import { useLocalImageVisit } from './useLocalImageVisit';
import { CodeBlock } from './CodeBlock';
import { CodeSyntax } from './CodeSyntax';
import { MermaidBlock } from './MermaidBlock';
import { SvgBlock } from './SvgBlock';
import { MarkdownState, useContent } from './context';
import { ImageContent } from './MediaPreview';
import { Button, isTextSelectionClick } from '../ui/button';
import { StreamingSpan, StreamingTextBoundary } from '../chat/streamingText';
import { useParsedMarkdown } from '../markdown/useParsedMarkdown';
import { useMarkdownMount } from '../markdown/useMarkdownMount';
import { useStreamPacer } from '../markdown/useStreamPacer';

function SafeLink({ href, children }: ComponentProps<'a'>) {
  return isSafeMarkdownUrl(href) ? <a href={href} target="_blank" rel="noreferrer noopener" draggable={false}
    className="v2-markdown-link select-text text-link underline underline-offset-[3px]"
    onClick={(event) => { if (isTextSelectionClick(event)) event.preventDefault(); }}>{children}</a> : <span>{children}</span>;
}

function nodeText(node: ReactNode): string {
  if (typeof node === 'string' || typeof node === 'number') return String(node);
  if (Array.isArray(node)) return node.map(nodeText).join('');
  if (isValidElement<{ children?: ReactNode }>(node)) return nodeText(node.props.children);
  return '';
}

function MarkdownPre({ children }: ComponentProps<'pre'>) {
  const { thinking, streaming } = useContext(MarkdownState);
  const child = Array.isArray(children) ? children[0] : children;
  const language = isValidElement<{ className?: string }>(child) ? /language-([\w#+-]+)/u.exec(child.props.className ?? '')?.[1] ?? null : null;
  const text = nodeText(children);
  if (thinking) return <pre className="max-w-full overflow-auto rounded bg-muted p-2"><CodeSyntax text={text} language={language} streaming={streaming} /></pre>;
  if (language === 'mermaid') return <MermaidBlock text={text} />;
  if (language === 'svg') return <SvgBlock text={text} />;
  return <CodeBlock text={text} language={language} />;
}

function InlineCode({ children }: ComponentProps<'code'>) {
  const { t } = useI18n();
  const { actions } = useContent();
  const { thinking } = useContext(MarkdownState);
  const text = nodeText(children);
  const path = actions?.openPath && !thinking ? detectPathLink(text) : null;
  const compact = !path && text.length <= 24 && !/\s/u.test(text);
  return <code className="v2-inline-code rounded-[5px] px-[5.5px] py-[1px] text-[0.88em]" data-nowrap={compact || undefined}>
    {path && actions ? <Button asChild textSelectable variant="plain" size="none" className="hover:underline">
      <a href={`#file:${encodeURIComponent(path.path)}`} draggable={false} className="select-text" title={t("Open {p0}", { p0: path.path })}
        onClick={(event) => { event.preventDefault(); if (!isTextSelectionClick(event)) actions.openPath?.(path); }}>
        {text.split(/(?<=[\\/])/u).map((segment, index, segments) => <Fragment key={index}>{segment}{index < segments.length - 1 ? <wbr /> : null}</Fragment>)}
      </a>
    </Button> : children}
  </code>;
}

function MarkdownImage({ src, alt }: ComponentProps<'img'>) {
  const { t } = useI18n();
  const { thinking } = useContext(MarkdownState);
  if (thinking || typeof src !== 'string' || src.length === 0) return null;
  if (isSafeMarkdownUrl(src) && (src.length > MAX_IMAGE_PATH_LENGTH || /[\u0000-\u001f\u007f]/u.test(src)))
    return <span className="text-xs text-muted-foreground">{t("Image preview unavailable:")} <SafeLink href={src}>{alt || t("Open image")}</SafeLink></span>;
  return <ReferencedImage path={isSafeMarkdownUrl(src) ? src : decodeImagePath(src)} alt={alt ?? ''} />;
}

function ReferencedImage({ path, alt }: { readonly path: string; readonly alt: string }) {
  const { t } = useI18n();
  const { images, actions } = useContent();
  const host = useRef<HTMLSpanElement>(null);
  useLocalImageVisit(host, path, images?.request);
  const image = images?.entries[path];
  const remote = isSafeMarkdownUrl(path);
  const link = remote ? null : detectPathLink(path);
  return <span ref={host}>
    {image?.status === 'ok' && image.mediaType !== null
      ? image.data.length === 0 ? <span role="note">{t("Image preview unavailable")}</span> : <ImageContent src={`data:${image.mediaType};base64,${image.data}`} alt={alt || t("Message image")} />
      : image === undefined && images !== undefined ? <span role="status" className="text-xs text-muted-foreground">{t("Loading image…")}</span>
        : remote ? <span className="text-xs text-muted-foreground">{t("Image preview unavailable:")} <SafeLink href={path}>{alt || t("Open image")}</SafeLink>{image?.status === 'too-large' ? t("(too large)") : image?.status === 'unsupported' ? t("(unsupported source or format)") : ''}</span>
          : <span className="text-xs text-muted-foreground">{alt ? `${alt}: ` : ''}{link && actions?.openPath ? <Button textSelectable variant="plain" size="none" className="text-link hover:underline" onClick={() => actions.openPath?.(link)}>{path}</Button> : <code>{path}</code>}{image?.status === 'too-large' ? t("(too large to preview)") : image?.status === 'unsupported' ? t("(not a previewable image)") : ''}</span>}
  </span>;
}

function MarkdownParagraph({ children }: ComponentProps<'p'>) {
  const nodes = Children.toArray(children);
  const imageNodes = nodes.filter((node) => isValidElement(node) && node.type === MarkdownImage);
  const onlyImages = imageNodes.length >= 2 && nodes.every((node) =>
    (isValidElement(node) && node.type === MarkdownImage) || (typeof node === 'string' && node.trim() === ''));
  if (onlyImages) return <div className="v2-md-image-grid my-2.5">{imageNodes}</div>;
  return <p>{children}</p>;
}

const components: Components = {
  a: SafeLink, p: MarkdownParagraph, pre: MarkdownPre, code: InlineCode, img: MarkdownImage, span: StreamingSpan,
  table: ({ children }) => <div className="v2-markdown-table my-3 max-w-full overflow-x-auto"><table className="w-full border-collapse">{children}</table></div>,
};

const ParsedNode = memo(function ParsedNode({ node }: { readonly node: RootContent }) {
  return toJsxRuntime(node, { Fragment, components, ignoreInvalidStyle: true, jsx, jsxs, passKeys: true, passNode: true });
});

export const Markdown = memo(function Markdown({ text, streaming = false, thinking = false }: {
  readonly text: string;
  readonly streaming?: boolean;
  readonly thinking?: boolean;
}) {
  const { t } = useI18n();
  const displayed = useStreamPacer(text, streaming);
  const parsed = useParsedMarkdown(displayed, thinking, streaming);
  const mounted = useMarkdownMount(parsed.nodes, parsed.background, displayed);
  const pending = parsed.pending || mounted.pending;
  const [initialLength] = useState(displayed.length);
  const renderingStream = streaming || pending;
  const markdownState = useMemo(() => ({ streaming: renderingStream, thinking }), [renderingStream, thinking]);
  const typography = thinking
    ? 'text-[13px] leading-[1.625] [&_p]:my-1.5 [&_ul]:my-2 [&_ul]:list-disc [&_ul]:pl-5 [&_ol]:my-2 [&_ol]:list-decimal [&_ol]:pl-5 [&_li]:my-1 [&_blockquote]:my-2 [&_blockquote]:pl-3 [&_h1]:my-3 [&_h1]:text-base [&_h2]:my-3 [&_h2]:font-semibold [&_h3]:my-2 [&_h3]:font-semibold'
    : 'markdown-prose';
  return <MarkdownState.Provider value={markdownState}>
    <StreamingTextBoundary initialLength={initialLength} running={renderingStream}>
    <div aria-busy={pending || undefined} data-markdown-pending={pending || undefined} className={`markdown-content min-w-0 break-words ${typography}`}>
      {mounted.nodes.map((node, index) => <ParsedNode key={index} node={node} />)}
      {pending && !streaming ? <div role="status" className="py-2 text-xs text-muted-foreground">{t("Preparing reply…")}</div> : null}
    </div>
    </StreamingTextBoundary>
  </MarkdownState.Provider>;
});
