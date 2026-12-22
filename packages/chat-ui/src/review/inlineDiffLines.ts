import { translate, type TranslationParams } from '../i18n/translate';

export interface InlineDiffLine {
  readonly kind: 'hunk' | 'context' | 'add' | 'remove' | 'note';
  readonly text: string;
  readonly before: number | null;
  readonly after: number | null;
}

type DiffTranslate = (message: string, params?: TranslationParams) => string;
const defaultTranslate: DiffTranslate = (message, params) => translate('en', message, params);

export interface ParsedDiffHunk {
  readonly range: string;
  readonly context: string;
  readonly beforeStart: number;
  readonly beforeCount: number;
  readonly afterStart: number;
  readonly afterCount: number;
}

/** Extracts range metadata and optional heading context from a unified hunk line. */
export function parseDiffHunkHeader(text: string): ParsedDiffHunk | null {
  const match = /^(@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@)(.*)$/.exec(text);
  if (!match) return null;
  return {
    range: match[1]!,
    context: match[6]!.trim(),
    beforeStart: Number(match[2]),
    beforeCount: match[3] === undefined ? 1 : Number(match[3]),
    afterStart: Number(match[4]),
    afterCount: match[5] === undefined ? 1 : Number(match[5]),
  };
}

/** Counts unchanged lines skipped before a hunk; leading file gap is optional. */
export function skippedLinesBeforeHunk(
  previous: ParsedDiffHunk | null,
  current: ParsedDiffHunk,
  includeLeading: boolean,
): number {
  if (!previous) {
    if (!includeLeading) return 0;
    const beforeGap = current.beforeStart > 0 ? current.beforeStart - 1 : Infinity;
    const afterGap = current.afterStart > 0 ? current.afterStart - 1 : Infinity;
    const gap = Math.min(beforeGap, afterGap);
    return Number.isFinite(gap) && gap > 0 ? gap : 0;
  }
  const prevAfterNext = previous.afterStart > 0 ? previous.afterStart + previous.afterCount : 0;
  if (current.afterStart > 0 && prevAfterNext > 0) return Math.max(0, current.afterStart - prevAfterNext);
  const prevBeforeNext = previous.beforeStart > 0 ? previous.beforeStart + previous.beforeCount : 0;
  if (current.beforeStart > 0 && prevBeforeNext > 0) return Math.max(0, current.beforeStart - prevBeforeNext);
  return 0;
}

/** Human-readable locations for a hunk; counts include unchanged context. */
export function formatDiffHunkHeader(text: string, t: DiffTranslate = defaultTranslate): string {
  const match = /^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@(.*)$/.exec(text);
  if (!match) return t(text);
  const range = (startText: string, countText: string | undefined) => {
    const start = Number(startText);
    const count = countText === undefined ? 1 : Number(countText);
    return count === 0 ? t('no lines') : count === 1 ? t('line {line}', { line: start }) : t('lines {start}–{end}', { start, end: start + count - 1 });
  };
  const context = match[5]!.trim();
  const summary = t('Before {before} → After {after}', { before: range(match[1]!, match[2]), after: range(match[3]!, match[4]) });
  return context ? `${summary} · ${context}` : summary;
}

/** Parses Git's unified hunk body, preserving code that itself starts with + or -. */
export function inlineDiffLines(patch: string): readonly InlineDiffLine[] {
  const lines: InlineDiffLine[] = [];
  let before: number | null = null;
  let after: number | null = null;
  for (const line of patch.split('\n')) {
    const hunk = /^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@/.exec(line);
    if (hunk) {
      before = Number(hunk[1]);
      after = Number(hunk[2]);
      lines.push({ kind: 'hunk', text: line, before: null, after: null });
    } else if (line === '@@') {
      before = null;
      after = null;
      lines.push({ kind: 'hunk', text: 'Change excerpt · absolute line positions not recorded', before: null, after: null });
    } else if (line.startsWith('+')) {
      lines.push({ kind: 'add', text: line.slice(1), before: null, after });
      if (after !== null) after += 1;
    } else if (line.startsWith('-')) {
      lines.push({ kind: 'remove', text: line.slice(1), before, after: null });
      if (before !== null) before += 1;
    } else if (line.startsWith(' ')) {
      lines.push({ kind: 'context', text: line.slice(1), before, after });
      if (before !== null) before += 1;
      if (after !== null) after += 1;
    } else if (line.startsWith('\\')) {
      lines.push({ kind: 'note', text: line, before: null, after: null });
    }
  }
  return lines;
}
