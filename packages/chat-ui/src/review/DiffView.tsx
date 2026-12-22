import { useI18n } from '../i18n';
import { Fragment, memo, useEffect, useLayoutEffect, useMemo, useRef, type CSSProperties, type RefObject } from 'react';
import { formatDiffHunkHeader, inlineDiffLines, parseDiffHunkHeader, skippedLinesBeforeHunk, type InlineDiffLine, type ParsedDiffHunk } from './inlineDiffLines';
import { useDiffSyntax } from '../syntax/diffSyntax';
import type { DiffSyntaxSource } from '../syntax/syntaxProtocol';
import { DeferredDiffChunk, useDeferredDiff } from './deferredDiff';
import { emphasizeWordRanges, escapeDiffText, wordDiffRanges, type WordRange } from './wordDiff';
import { useSplitDiffSelection } from './splitDiffSelection';
import { useDiffCodeCopy } from './useDiffCodeCopy';
import { useSplitDiffDragScroll } from './splitDiffDragScroll';
import { useDiffQuestion } from './diffQuestion';
import { useDiffReference } from './diffReference';
import { splitDiffRows, type DiffRow } from './splitDiffRows';
export { findDiffChange } from './diffNavigation';
export { splitDiffRows, type DiffRow } from './splitDiffRows';

const Code = memo(function Code({ text, highlighted, changes }: { text: string; highlighted?: string; changes?: () => readonly WordRange[] | undefined }) {
  const html = useMemo(() => {
    const ranges = changes?.();
    return ranges?.length ? emphasizeWordRanges(highlighted ?? escapeDiffText(text), ranges) : highlighted ?? null;
  }, [text, highlighted, changes]);
  return html === null ? <code>{text || ' '}</code> : <code dangerouslySetInnerHTML={{ __html: html || ' ' }} />;
});
type DiffBlock<T> =
  | { index: number; header: string; parsed: ParsedDiffHunk | null; gap: number }
  | { index: number; rows: readonly T[]; changes: readonly number[] };
function diffBlocks<T>(rows: readonly T[], header: (row: T) => string | undefined, changed: (row: T) => boolean, includeLeading: boolean): DiffBlock<T>[] {
  const blocks: DiffBlock<T>[] = [];
  let previousHunk: ParsedDiffHunk | null = null;
  for (let index = 0; index < rows.length;) {
    const text = header(rows[index]!);
    if (text !== undefined) {
      const parsed = parseDiffHunkHeader(text);
      const gap = parsed ? skippedLinesBeforeHunk(previousHunk, parsed, includeLeading) : 0;
      if (parsed) previousHunk = parsed;
      blocks.push({ index: index++, header: text, parsed, gap });
      continue;
    }
    const start = index;
    const changes: number[] = [];
    while (index < rows.length && index - start < 64 && header(rows[index]!) === undefined) {
      if (changed(rows[index]!) && (index === 0 || !changed(rows[index - 1]!))) changes.push(index - start);
      index++;
    }
    blocks.push({ index: start, rows: rows.slice(start, index), changes });
  }
  return blocks;
}
type WordDiffRanges = ReturnType<typeof wordDiffRanges>;
function SplitRow({ row, index, syntax, words, questionSide }: { row: DiffRow; index: number; syntax: ReturnType<typeof useDiffSyntax>; words: WordDiffRanges; questionSide?: 'before' | 'after' }) {
  return <div className="review-split-row" data-diff-row={index} data-diff-before={row.left?.before} data-diff-after={row.right?.after}>{(['left', 'right'] as const).map((side) => {
    const line = row[side];
    return <div key={side} data-side={side} className={`review-diff-cell ${line ? `diff-${line.kind}` : 'diff-empty'}`}>
      <span className="diff-number" aria-hidden>{line && (side === 'left' ? line.before : line.after)}</span>
      <span className="diff-sign" aria-hidden>{line?.kind === 'remove' ? '−' : line?.kind === 'add' ? '+' : ''}</span>
      <div className="review-diff-code" data-question-selected={line && questionSide === (side === 'left' ? 'before' : 'after') || undefined}>{line ? <Code text={line.text} highlighted={syntax.html(line, side === 'left' ? 'before' : 'after')} changes={words.get(line)} /> : null}</div>
    </div>;
  })}</div>;
}
function UnifiedRow({ line, index, syntax, words, questionSide }: { line: InlineDiffLine; index: number; syntax: ReturnType<typeof useDiffSyntax>; words: WordDiffRanges; questionSide?: 'before' | 'after' }) {
  return <div className={`review-unified-row diff-${line.kind}`} data-diff-row={index} data-diff-before={line.before} data-diff-after={line.after}
    data-question-selected={!!questionSide && line.kind !== (questionSide === 'before' ? 'add' : 'remove') || undefined}>
    <span className="diff-number" aria-hidden>{line.before}</span>
    <span className="diff-number" aria-hidden>{line.after}</span>
    <span className="diff-sign" aria-hidden>{line.kind === 'remove' ? '−' : line.kind === 'add' ? '+' : ''}</span>
    <Code text={line.text} highlighted={syntax.html(line, line.kind === 'remove' ? 'before' : 'after')} changes={words.get(line)} />
  </div>;
}

function textColumns(text: string): number {
  if (/^[\x20-\x7e]*$/.test(text)) return text.length;
  let columns = 0;
  for (const character of text) {
    if (character === '\t') columns += 8 - columns % 8;
    // A conservative width for wide/fallback glyphs prevents an offscreen
    // non-ASCII line from being clipped without shaping the entire file.
    else columns += character.codePointAt(0)! > 0x7e ? 2 : 1;
  }
  return columns;
}

function SplitScrollbars({ root, before, after }: { root: RefObject<HTMLDivElement | null>; before: number; after: number }) {
  const { t } = useI18n();
  const scrollbars = useRef<Array<HTMLDivElement | null>>([]);
  useSplitDiffDragScroll(root, scrollbars);
  useEffect(() => {
    const diff = root.current;
    if (!diff) return;
    const scrollCode = (event: WheelEvent) => {
      // Native horizontal gestures over code should move that side's scrollbar
      // too. Vertical wheel input remains with the shared file viewport.
      if (!event.shiftKey && Math.abs(event.deltaX) <= Math.abs(event.deltaY)) return;
      const rectangle = diff.getBoundingClientRect();
      const scrollbar = scrollbars.current[event.clientX < rectangle.left + rectangle.width / 2 ? 0 : 1];
      if (!scrollbar || (event.target instanceof Node && scrollbar.contains(event.target))) return;
      const delta = event.deltaX || event.deltaY;
      const previous = scrollbar.scrollLeft;
      scrollbar.scrollLeft += delta * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? scrollbar.clientWidth : 1);
      if (scrollbar.scrollLeft !== previous) event.preventDefault();
    };
    diff.addEventListener('wheel', scrollCode, { passive: false });
    return () => diff.removeEventListener('wheel', scrollCode);
  }, [root]);
  useLayoutEffect(() => {
    // Native scroll offsets may be clamped after a shorter live edit. Reflect
    // the actual offsets rather than leaving code shifted beyond its text.
    for (const [index, side] of ['before', 'after'].entries())
      root.current?.style.setProperty(`--diff-${side}-scroll`, `${-(scrollbars.current[index]?.scrollLeft ?? 0)}px`);
  }, [root, before, after]);
  return <div className="review-split-scrollbars">{(['before', 'after'] as const).map((side, index) => <div key={side}>
    <div ref={(element) => { scrollbars.current[index] = element; }} className="review-split-scrollbar"
      role="region" aria-label={t("Scroll {p0} code horizontally", { p0: side })} tabIndex={0}
      onScroll={(event) => root.current?.style.setProperty(`--diff-${side}-scroll`, `${-event.currentTarget.scrollLeft}px`)}>
      <div className="review-split-track" style={{ width: `calc(${side === 'before' ? before : after}ch + 16px)` }} />
    </div>
  </div>)}</div>;
}
export const DiffView = memo(function DiffView({ patch, path, split = false, limit, source, questionKey = '', showColumnHeader = false }: {
  patch: string; path: string; split?: boolean; limit?: number; source?: DiffSyntaxSource; questionKey?: string; showColumnHeader?: boolean;
}) {
  const { t } = useI18n();
  const root = useRef<HTMLDivElement>(null);
  const all = useMemo(() => inlineDiffLines(patch), [patch]);
  const lines = useMemo(() => limit === undefined ? all : all.slice(0, limit), [all, limit]);
  const pairedRows = useMemo(() => splitDiffRows(lines), [lines]);
  const words = useMemo(() => wordDiffRanges(pairedRows), [pairedRows]);
  const rows = split ? pairedRows : null;
  const selection = useSplitDiffSelection(root, rows, path);
  const onCopy = useDiffCodeCopy(path, rows, lines);
  const question = useDiffQuestion(root, path, patch, JSON.stringify([path, questionKey, split]), rows, lines);
  const reference = useDiffReference(root, path);
  const blocks = useMemo(() => rows
    ? diffBlocks(rows, (row) => row.header, (row) => row.left?.kind === 'remove' || row.right?.kind === 'add', showColumnHeader)
    : diffBlocks(lines, (line) => line.kind === 'hunk' || line.kind === 'note' ? line.text : undefined, (line) => line.kind === 'add' || line.kind === 'remove', showColumnHeader), [lines, rows, showColumnHeader]);
  const counts = useMemo(() => {
    let additions = 0, deletions = 0;
    for (const line of lines) {
      if (line.kind === 'add') additions++;
      else if (line.kind === 'remove') deletions++;
    }
    return { additions, deletions };
  }, [lines]);
  const columns = useMemo(() => {
    let before = 0, after = 0;
    for (const line of lines) {
      if (line.kind === 'hunk' || line.kind === 'note') continue;
      const width = textColumns(line.text);
      if (line.kind !== 'add') before = Math.max(before, width);
      if (line.kind !== 'remove') after = Math.max(after, width);
    }
    return { before, after };
  }, [lines]);
  const defer = lines.length > 128;
  const observe = useDeferredDiff(root, defer);
  const syntax = useDiffSyntax(lines, path, source);
  return <div ref={root} className="review-diff markdown-content" data-layout={split ? 'split' : 'unified'}
    {...selection}
    onCopy={onCopy}
    style={{ '--diff-code-columns': Math.max(columns.before, columns.after) } as CSSProperties}
    role="region" aria-label={t("Diff for {p0}", { p0: path })} tabIndex={0}>
    {syntax.error ? <p data-ui-notice="" role="status" className="px-3 py-1 text-xs text-muted-foreground">{syntax.error}</p> : null}
    {showColumnHeader ? <div data-ui-notice="" className="review-diff-cols" aria-hidden="true">
      {split ? <>
        <div className="review-diff-col is-before">
          <span className="review-diff-col-sign">−</span>
          <span className="review-diff-col-label">{t("Before")}</span>
          <span className="review-diff-col-count">{t(counts.deletions === 1 ? "{count} deletion" : "{count} deletions", { count: counts.deletions })}</span>
        </div>
        <div className="review-diff-col is-after">
          <span className="review-diff-col-sign">+</span>
          <span className="review-diff-col-label">{t("After")}</span>
          <span className="review-diff-col-count">{t(counts.additions === 1 ? "{count} addition" : "{count} additions", { count: counts.additions })}</span>
        </div>
      </> : <div className="review-diff-col is-unified">
        <span className="review-diff-col-label">{t("Before → After")}</span>
        <span className="review-diff-col-count"><i className="is-add">+{counts.additions}</i><b className="is-del">−{counts.deletions}</b></span>
      </div>}
    </div> : null}
    <div className="review-diff-content" key={`${path}:${split}`}>
      {blocks.map((block) => 'header' in block
        ? (() => {
            if (block.parsed) {
              const hasGap = block.gap > 0;
              const atFileTop = block.parsed.beforeStart <= 1 && block.parsed.afterStart <= 1;
              const context = hasGap || !atFileTop ? block.parsed.context : '';
              if (!hasGap && !context) return null;
              return <div key={block.index} data-ui-notice="" className="review-diff-gap" title={formatDiffHunkHeader(block.header, t)}>
                {hasGap ? <span className="review-diff-gap-count">{t(block.gap === 1 ? "⋯ {count} unmodified line" : "⋯ {count} unmodified lines", { count: block.gap })}</span> : null}
                {context ? <span className="review-hunk-context">{context}</span> : null}
              </div>;
            }
            return <div key={block.index} data-ui-notice="" className="review-diff-gap">
              <span className="review-hunk-context">{formatDiffHunkHeader(block.header, t)}</span>
            </div>;
          })()
        : <DeferredDiffChunk key={block.index} count={block.rows.length} changes={block.changes} defer={defer} observe={observe}
          pinned={!!question && ((question.inlineRow != null && question.inlineRow >= block.index && question.inlineRow < block.index + block.rows.length) || (question.endRow >= block.index && question.endRow < block.index + block.rows.length)) || !!reference && block.rows.some(row => {
            const side = reference.side ?? 'after';
            const line = split ? (row as DiffRow)[side === 'before' ? 'left' : 'right'] : row as InlineDiffLine;
            return line?.[side] != null && line[side]! >= reference.startLine && line[side]! <= reference.endLine;
          })}>
          {() => block.rows.map((row, index) => {
            const rowIndex = block.index + index;
            const questionSide = question && rowIndex >= question.startRow && rowIndex <= question.endRow ? question.side : undefined;
            return <Fragment key={index}>
              {split
                ? <SplitRow row={row as DiffRow} index={rowIndex} syntax={syntax} words={words} questionSide={questionSide} />
                : <UnifiedRow line={row as InlineDiffLine} index={rowIndex} syntax={syntax} words={words} questionSide={questionSide} />}
              {question?.inline && question.inlineRow === rowIndex ? question.inline : null}
            </Fragment>;
          })}
        </DeferredDiffChunk>)}
    </div>
    {split ? <SplitScrollbars key={path} root={root} before={columns.before} after={columns.after} /> : null}
    {question?.floating}
  </div>;
});
