import { memo, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Brain } from 'lucide-react';
import { useI18n } from '../i18n';
import { useSmoothFollowScroll } from '../navigation/useSmoothFollowScroll';
import { Button } from '../ui/button';
import { cn } from '../ui/cn';
import { ScrollArea } from '../ui/scroll-area';
import { parseThinkingSteps, type ThinkingStep } from './thinkingSteps';

const CHUNK_SIZE = 4_096;
const STREAM_INTERVAL_MS = 100;

interface TextChunk { readonly text: string }
interface ChunkedText { readonly text: string; readonly chunks: readonly TextChunk[] }

/** Keep short emphasis tokens together without running a Markdown parser over
 * the full stream. An unfinished token stays in the mutable final chunk. */
function chunkEnd(text: string, offset: number): number {
  let end = Math.min(text.length, offset + CHUNK_SIZE);
  const candidate = text.slice(offset, Math.min(text.length, end + 184));
  let lastTokenEnd = 0;
  for (const match of candidate.matchAll(/\*\*[^*\n]{1,180}\*\*/gu)) {
    const tokenEnd = match.index + match[0].length;
    if (offset + match.index < end && offset + tokenEnd > end) end = offset + tokenEnd;
    lastTokenEnd = tokenEnd;
  }
  const pending = /\*\*[^*\n]{0,180}$/u.exec(candidate);
  if (pending && pending.index >= lastTokenEnd && pending.index > 0 && offset + pending.index < end)
    end = offset + pending.index;
  if (text[end - 1] === '*' && text[end] === '*') end--;
  if (end < text.length && /[\uD800-\uDBFF]/u.test(text[end - 1]!)) end--;
  return end;
}

/** Only the final chunk changes while thinking grows; source text stays intact. */
function appendChunks(previous: ChunkedText, text: string): ChunkedText {
  const chunks = text.startsWith(previous.text) ? previous.chunks.slice(0, -1) : [];
  let offset = chunks.reduce((length, chunk) => length + chunk.text.length, 0);
  while (offset < text.length) {
    const end = chunkEnd(text, offset);
    chunks.push({ text: text.slice(offset, end) });
    offset = end;
  }
  return { text, chunks };
}

function renderThoughtInline(text: string): ReactNode {
  const parts: ReactNode[] = [];
  let offset = 0;
  for (const match of text.matchAll(/`([^`\n]+)`|\*\*([^*\n]{1,180})\*\*/gu)) {
    if (match.index > offset) parts.push(text.slice(offset, match.index));
    if (match[1] !== undefined) parts.push(<code key={match.index} className="v2-thought-code">{match[1]}</code>);
    else if (match[2] !== undefined) parts.push(<strong key={match.index} className="font-medium">{match[2]}</strong>);
    offset = match.index + match[0].length;
  }
  if (offset < text.length) parts.push(text.slice(offset));
  return parts;
}

const TextChunkView = memo(function TextChunkView({ chunk }: { readonly chunk: TextChunk }) {
  const matches = [...chunk.text.matchAll(/\*\*([^*\n]{1,180})\*\*/gu)];
  const onlyHeadings = matches.length > 0 && chunk.text.replace(/\*\*[^*\n]{1,180}\*\*/gu, '').trim() === '';
  if (onlyHeadings) {
    const headings = matches.map(match => match[1]!).filter((heading, index, all) => index === 0 || heading !== all[index - 1]);
    return <span>{headings.map((heading, index) => <span key={index}>{index > 0 ? '\n' : ''}<strong className="font-medium">{heading}</strong></span>)}</span>;
  }
  const content: ReactNode[] = [];
  let offset = 0;
  for (const match of matches) {
    content.push(chunk.text.slice(offset, match.index), <strong key={match.index} className="font-medium">{match[1]}</strong>);
    offset = match.index + match[0].length;
  }
  content.push(chunk.text.slice(offset));
  return <span>{content}</span>;
});

function ThoughtRail({ steps, running, inline = false }: {
  readonly steps: readonly ThinkingStep[];
  readonly running: boolean;
  readonly inline?: boolean;
}) {
  const [overrides, setOverrides] = useState<ReadonlyMap<number, boolean>>(() => new Map());
  const defaultOpenIndex = useMemo(() => {
    for (let i = steps.length - 1; i >= 0; i--) {
      if (steps[i]!.body.length > 0) return i;
    }
    return -1;
  }, [steps]);
  const single = steps.length === 1;

  return <ol className="v2-thought-rail">
    {steps.map((step, index) => {
      const foldable = !single && step.body.length > 0;
      const open = single ? step.body.length > 0 : foldable ? (overrides.get(index) ?? (running || index === defaultOpenIndex)) : false;
      const isLast = index === steps.length - 1;
      const active = open || (running && isLast);
      const showBrain = inline && index === 0;
      const repeatBadge = step.repeats > 1 ? (
        <span className="v2-thought-step-rep">
          {running && isLast ? <span aria-hidden="true" className="v2-thought-step-ring" /> : null}
          <span className="v2-thought-step-count">×{step.repeats}</span>
        </span>
      ) : null;
      return <li key={index} className="v2-thought-step"
        data-open={active ? 'true' : undefined}
        data-title={step.isTitle ? 'true' : undefined}
        data-single={single ? 'true' : undefined}
        data-brain={showBrain ? 'true' : undefined}>
        {showBrain ? <Brain aria-hidden="true" className="v2-thought-brain" /> : null}
        {foldable ? (
          <Button variant="plain" size="none" aria-expanded={open}
            onClick={() => setOverrides((prev) => new Map(prev).set(index, !open))}
            className="v2-thought-step-head v2-thought-step-trigger flex w-full min-w-0 items-baseline gap-1.5 text-left">
            <span className={cn('v2-thought-step-label min-w-0', open ? 'break-words' : 'truncate')}>{step.heading}</span>
            {repeatBadge}
          </Button>
        ) : (
          <div className="v2-thought-step-head flex min-w-0 items-baseline gap-1.5">
            <span className="v2-thought-step-label min-w-0 break-words">{step.isTitle ? step.heading : renderThoughtInline(step.heading)}</span>
            {repeatBadge}
          </div>
        )}
        {open ? (
          <div className="v2-thought-step-body">
            {step.body.map((paragraph, pIndex) => <p key={pIndex}>{renderThoughtInline(paragraph)}</p>)}
          </div>
        ) : null}
      </li>;
    })}
  </ol>;
}

export const ThinkingBody = memo(function ThinkingBody({ text, running, truncated, inline = false }: {
  readonly text: string;
  readonly running: boolean;
  readonly truncated: boolean;
  readonly inline?: boolean;
}) {
  const { t } = useI18n();
  const latest = useRef(text);
  latest.current = text;
  const [sample, setSample] = useState(text);
  useEffect(() => {
    if (!running) return;
    const timer = setInterval(() => setSample(latest.current), STREAM_INTERVAL_MS);
    return () => clearInterval(timer);
  }, [running]);
  // Finishing or replacing a stream must show its complete current value now.
  const displayed = running && text.startsWith(sample) ? sample : text;
  const steps = useMemo(() => parseThinkingSteps(displayed, running), [displayed, running]);
  const previous = useRef<ChunkedText>({ text: '', chunks: [] });
  const chunks = useMemo(() => {
    if (steps !== null) return [];
    previous.current = appendChunks(previous.current, displayed);
    return previous.current.chunks;
  }, [displayed, steps]);
  // Settled history is read from the start. Only a live stream needs observers
  // and frame-by-frame tail following while the surrounding group opens.
  const { viewportRef, contentRef, followNewest } = useSmoothFollowScroll<HTMLDivElement>(running);
  useEffect(() => followNewest(), [displayed, followNewest]);

  const useScroll = !inline || running || displayed.length > 8_000;
  const inner = (
    <div ref={contentRef} className={steps || inline ? 'min-w-0' : 'whitespace-pre-wrap break-words text-[13px] leading-[1.55]'}>
      {steps ? <ThoughtRail steps={steps} running={running} inline={inline} /> : inline ? (
        <div className="v2-thought-inline-plain">
          <Brain aria-hidden="true" className="v2-thought-brain" />
          <div className="v2-thought-inline-body">
            {/\S/u.test(displayed)
              ? chunks.map((chunk, index) => <TextChunkView key={index} chunk={chunk} />)
              : <p role="status">{running ? t('Waiting for thinking text…') : t('No thinking text returned.')}</p>}
          </div>
        </div>
      ) : /\S/u.test(displayed) ? chunks.map((chunk, index) => <TextChunkView key={index} chunk={chunk} />)
        : <p role="status">{running ? t('Waiting for thinking text…') : t('No thinking text returned.')}</p>}
      {truncated ? <p role="note" className={inline ? 'mt-2 pl-[22px] text-[11px]' : 'mt-2 text-[11px]'}>{t('Thinking reached the local safety limit; later reasoning is not retained.')}</p> : null}
    </div>
  );

  if (!useScroll) {
    return <div className="v2-thinking-detail v2-thinking-inline select-none text-muted-foreground [&_*]:select-none" aria-label={t('Thinking')}>
      {inner}
    </div>;
  }

  return <ScrollArea className={cn('v2-thinking-detail select-none text-muted-foreground [&_*]:select-none', inline && 'v2-thinking-inline')}
    viewportRef={viewportRef} viewportClassName="max-h-64" aria-label={t('Thinking')}>
    {inner}
  </ScrollArea>;
});
