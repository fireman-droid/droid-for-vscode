export const STEP_MS = 1000 / 30;
export const MIN_STEP = 3;
export const CATCH_UP = 1 / 8;
export const IDLE_WAKE_CHARS = 12;
export const INSTANT_SNAP_BACKLOG = 2_048;

const MAX_SETTLE_PASSES = 6;
const MARKER_LINE = /^[\t `~\-*+_#>]+$/u;
const NON_MARKER_CHAR = /[^\t `~\-*+_#>]/u;
const PIPE_LINE = /^[ \t]*\|/u;
const TABLE_DELIMITER_LINE = /^\s*\|?(?:\s*:?-+:?\s*\|)+\s*:?-+:?\s*\|?\s*$/u;

const graphemeSegmenter =
  typeof Intl !== 'undefined' && 'Segmenter' in Intl
    ? new Intl.Segmenter(undefined, { granularity: 'grapheme' })
    : null;

function isHighSurrogate(code: number): boolean {
  return code >= 0xd800 && code <= 0xdbff;
}

function isLowSurrogate(code: number): boolean {
  return code >= 0xdc00 && code <= 0xdfff;
}

function clampCharBoundary(text: string, index: number): number {
  if (index <= 0) return 0;
  if (index >= text.length) return text.length;
  if (isLowSurrogate(text.charCodeAt(index)) && isHighSurrogate(text.charCodeAt(index - 1))) {
    return index - 1;
  }
  return index;
}

export function advanceGraphemes(text: string, from: number, count: number): number {
  const start = clampCharBoundary(text, from);
  if (count <= 0 || start >= text.length) return start;
  const tail = text.slice(start);
  if (graphemeSegmenter) {
    let seen = 0;
    for (const part of graphemeSegmenter.segment(tail)) {
      if (seen >= count) return start + part.index;
      seen += 1;
    }
    return text.length;
  }
  let pos = start;
  let seen = 0;
  while (pos < text.length && seen < count) {
    const code = text.codePointAt(pos)!;
    pos += code > 0xffff ? 2 : 1;
    seen += 1;
  }
  return pos;
}

export function countGraphemes(text: string, from = 0): number {
  const start = clampCharBoundary(text, from);
  if (start >= text.length) return 0;
  const tail = text.slice(start);
  if (graphemeSegmenter) {
    let count = 0;
    for (const _ of graphemeSegmenter.segment(tail)) count += 1;
    return count;
  }
  let count = 0;
  for (let pos = start; pos < text.length; ) {
    const code = text.codePointAt(pos)!;
    pos += code > 0xffff ? 2 : 1;
    count += 1;
  }
  return count;
}

function isEscaped(text: string, index: number): boolean {
  let slashes = 0;
  for (let i = index - 1; i >= 0 && text[i] === '\\'; i -= 1) slashes += 1;
  return slashes % 2 === 1;
}

function isInInlineCode(paragraph: string, targetIndex: number): boolean {
  let fenceLen = 0;
  for (let i = 0; i < targetIndex && i < paragraph.length; i += 1) {
    const ch = paragraph[i];
    if (ch === '\\') {
      i += 1;
      continue;
    }
    if (ch !== '`') continue;
    let ticks = 1;
    while (paragraph[i + ticks] === '`') ticks += 1;
    if (fenceLen === 0) fenceLen = ticks;
    else if (ticks === fenceLen) fenceLen = 0;
    i += ticks - 1;
  }
  return fenceLen > 0;
}

function findMatchingOpenBracket(paragraph: string, closeBracket: number): number | null {
  let depth = 0;
  for (let i = closeBracket - 1; i >= 0; i -= 1) {
    const ch = paragraph[i];
    if (isEscaped(paragraph, i)) continue;
    if (ch === ']') depth += 1;
    else if (ch === '[') {
      if (depth === 0) return i;
      depth -= 1;
    }
  }
  return null;
}

function findCompleteLinkEnd(source: string, cut: number): number | null {
  const prevBlank = source.lastIndexOf('\n\n', Math.max(0, cut - 1));
  const paraStart = prevBlank === -1 ? 0 : prevBlank + 2;
  const nextBlank = source.indexOf('\n\n', cut);
  const paraEnd = nextBlank === -1 ? source.length : nextBlank;
  const paragraph = source.slice(paraStart, paraEnd);
  const at = cut - paraStart;
  if (at <= 0 || at >= paragraph.length) return null;

  let closeBracket = -1;
  if (paragraph[at - 1] === ']' && paragraph[at] === '(') {
    closeBracket = at - 1;
  } else {
    const idx = paragraph.lastIndexOf('](', at);
    if (idx !== -1) closeBracket = idx;
  }
  if (closeBracket === -1 || isEscaped(paragraph, closeBracket)) return null;
  if (paragraph[closeBracket + 2] === '<') return null;

  const openBracket = findMatchingOpenBracket(paragraph, closeBracket);
  if (openBracket === null) return null;
  if (isInInlineCode(paragraph, openBracket) || isInInlineCode(paragraph, closeBracket)) return null;

  let depth = 1;
  for (let i = closeBracket + 2; i < paragraph.length; i += 1) {
    const ch = paragraph[i];
    if (ch === '\\') {
      i += 1;
      continue;
    }
    if (ch === '(') depth += 1;
    else if (ch === ')') {
      depth -= 1;
      if (depth === 0) {
        return i >= at ? paraStart + i + 1 : null;
      }
    } else if (ch === ' ' || ch === '\t' || ch === '\n' || ch === '\r') {
      return null;
    }
  }
  return null;
}

function findCompleteTableRowEnd(source: string, cut: number): number | null {
  if (cut <= 0 || cut >= source.length) return null;
  const lineStart = source.lastIndexOf('\n', cut - 1) + 1;
  if (lineStart === cut) return null;
  const nl = source.indexOf('\n', cut);
  if (nl === -1) return null;
  const line = source.slice(lineStart, nl).replace(/\r$/u, '');
  const lineEnd = nl + 1;

  if (PIPE_LINE.test(line)) {
    const nextNl = source.indexOf('\n', lineEnd);
    if (nextNl !== -1) {
      const nextLine = source.slice(lineEnd, nextNl).replace(/\r$/u, '');
      if (TABLE_DELIMITER_LINE.test(nextLine)) return nextNl + 1;
    }
    return lineEnd;
  }

  if (TABLE_DELIMITER_LINE.test(line) && lineStart > 0) {
    const prevStart = source.lastIndexOf('\n', lineStart - 2) + 1;
    const prevLine = source.slice(prevStart, lineStart - 1).replace(/\r$/u, '');
    if (PIPE_LINE.test(prevLine)) return lineEnd;
  }

  return null;
}

function settleMarkerLine(source: string, cut: number): number {
  const lineStart = cut === 0 ? 0 : source.lastIndexOf('\n', cut - 1) + 1;
  if (lineStart === cut) return cut;
  const prefix = source.slice(lineStart, cut);
  if (!MARKER_LINE.test(prefix)) return cut;

  const rest = source.slice(cut);
  const match = NON_MARKER_CHAR.exec(rest);
  if (!match) return lineStart;
  const hitIndex = cut + match.index;
  if (match[0] === '\n') return hitIndex + 1;
  if (match[0] === '\r') {
    return source[hitIndex + 1] === '\n' ? hitIndex + 2 : hitIndex + 1;
  }
  return advanceGraphemes(source, hitIndex, 1);
}

/**
 * Adjust a provisional stream cut so pacing never pauses mid-URL, mid-table
 * row, or on an arriving block-marker-only line.
 */
export function settleStreamCut(source: string, cut: number): number {
  let current = Math.max(0, Math.min(source.length, clampCharBoundary(source, cut)));
  if (current === 0) return 0;

  for (let pass = 0; pass < MAX_SETTLE_PASSES; pass += 1) {
    const jumped = findCompleteTableRowEnd(source, current) ?? findCompleteLinkEnd(source, current);
    if (jumped !== null && jumped > current) {
      current = jumped;
      continue;
    }
    const next = settleMarkerLine(source, current);
    if (next <= current) return next;
    current = next;
  }
  return current;
}

export function computePacedCut(
  source: string,
  shown: number,
  elapsedMs: number,
  carry: number,
): { readonly nextShown: number; readonly nextCarry: number; readonly held: boolean } {
  const clampedShown = Math.max(0, Math.min(source.length, clampCharBoundary(source, shown)));
  if (clampedShown >= source.length) {
    return { nextShown: source.length, nextCarry: 0, held: false };
  }
  const steps = Math.max(1, elapsedMs / STEP_MS);
  const backlog = countGraphemes(source, clampedShown);
  const caught = backlog * (1 - (1 - CATCH_UP) ** steps);
  const owed = Math.max(MIN_STEP * steps, caught) + carry;
  const whole = Math.floor(owed + 1e-9);
  const nextCarry = Math.max(0, owed - whole);
  const n = Math.min(whole, backlog);
  if (n <= 0) return { nextShown: clampedShown, nextCarry, held: false };

  const rawCut = advanceGraphemes(source, clampedShown, n);
  const settled = Math.max(clampedShown, settleStreamCut(source, rawCut));
  const held = settled < rawCut;
  return {
    nextShown: settled,
    nextCarry: settled >= source.length || held ? 0 : nextCarry,
    held,
  };
}
