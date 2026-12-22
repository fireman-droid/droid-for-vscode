const MAX_STRUCTURED_CHARS = 64_000;
const STANDALONE_HEADING = /^\*\*([^*\n]{1,180})\*\*$/u;
const LIVE_HEADING_OPENING = /^\*\*([^*\n]{1,180})$/u;
const STILL_PREFIX = 'Still ';

export interface ThinkingStep {
  readonly heading: string;
  readonly isTitle: boolean;
  readonly body: readonly string[];
  readonly repeats: number;
}

interface MutableStep {
  heading: string;
  isTitle: boolean;
  body: string[];
  repeats: number;
}

interface RawToken {
  readonly kind: 'title' | 'prose';
  readonly text: string;
}

function cleanStill(text: string): string {
  if (!text.startsWith(STILL_PREFIX)) return text;
  const rest = text.slice(STILL_PREFIX.length);
  if (!/\S/u.test(rest)) return text;
  return /^[a-z]/u.test(rest) ? rest[0]!.toUpperCase() + rest.slice(1) : rest;
}

function saidKey(text: string): string {
  const trimmed = text.trim();
  const withoutStill = trimmed.startsWith(STILL_PREFIX) ? trimmed.slice(STILL_PREFIX.length) : trimmed;
  const normalized = withoutStill.replace(/[.…]+$/u, '').trimEnd();
  return normalized.length === 0 ? '' : normalized[0]!.toLowerCase() + normalized.slice(1);
}

function tokenizeBlocks(text: string, running: boolean): readonly RawToken[] {
  const tokens: RawToken[] = [];
  const blocks = text.split(/\r?\n\s*\r?\n+/u);
  for (let blockIndex = 0; blockIndex < blocks.length; blockIndex++) {
    const lines = blocks[blockIndex]!.split(/\r?\n/u);
    const proseLines: string[] = [];
    const flushProse = () => {
      const joined = proseLines.join('\n').trim();
      proseLines.length = 0;
      if (joined.length > 0) tokens.push({ kind: 'prose', text: joined });
    };
    for (let lineIndex = 0; lineIndex < lines.length; lineIndex++) {
      const trimmed = lines[lineIndex]!.trim();
      if (trimmed.length === 0) continue;
      const heading = STANDALONE_HEADING.exec(trimmed);
      if (heading) {
        flushProse();
        const title = heading[1]!.trim();
        if (title.length > 0) tokens.push({ kind: 'title', text: title });
        continue;
      }
      const isTrailingLine = running && blockIndex === blocks.length - 1 && lineIndex === lines.length - 1;
      const opening = isTrailingLine ? LIVE_HEADING_OPENING.exec(trimmed) : null;
      if (opening) {
        flushProse();
        const title = opening[1]!.trim();
        if (title.length > 0) tokens.push({ kind: 'title', text: title });
        continue;
      }
      proseLines.push(lines[lineIndex]!);
    }
    flushProse();
  }
  return tokens;
}

/**
 * Group structured thinking (`**Heading**` lines and their paragraphs) into a
 * Tern-style Thought Rail. Plain unheaded streams and huge dumps return `null`
 * so `ThinkingBody` stays on its O(1) incremental chunk renderer.
 */
export function parseThinkingSteps(text: string, running = false): readonly ThinkingStep[] | null {
  if (text.length > MAX_STRUCTURED_CHARS || !text.includes('**')) return null;
  const tokens = tokenizeBlocks(text, running);
  if (tokens.length === 0) return null;

  const steps: MutableStep[] = [];
  let currentKey = '';

  for (let i = 0; i < tokens.length; i++) {
    const token = tokens[i]!;
    const liveTail = running && i === tokens.length - 1;
    if (liveTail && token.kind === 'prose' && STILL_PREFIX.startsWith(token.text)) continue;

    const prev = steps.at(-1);
    const key = saidKey(token.text);

    if (token.kind === 'title') {
      const heading = cleanStill(token.text);
      if (prev && prev.isTitle && key.length > 0 && key === currentKey) {
        prev.repeats += 1;
      } else {
        steps.push({ heading, isTitle: true, body: [], repeats: 1 });
        currentKey = key;
      }
      continue;
    }

    const cleaned = cleanStill(token.text);
    if (prev && prev.isTitle) {
      const lastBody = prev.body.at(-1);
      if (!lastBody || saidKey(lastBody) !== key) prev.body.push(cleaned);
    } else if (prev && !prev.isTitle && key.length > 0 && key === currentKey) {
      prev.repeats += 1;
    } else {
      steps.push({ heading: cleaned, isTitle: false, body: [], repeats: 1 });
      currentKey = key;
    }
  }

  const hasTitle = steps.some((step) => step.isTitle);
  if (!hasTitle) return null;
  if (steps.length === 1 && steps[0]!.body.length === 0) return null;
  return steps;
}
