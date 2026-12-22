import {
  createContext,
  memo,
  useContext,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type HTMLAttributes,
  type ReactNode,
  type RefObject,
} from 'react';
import type { ExtraProps } from 'react-markdown';
import { useReducedMotion } from './processPresentation';

export { rehypeStreamingText } from '../markdown/streamingTree';

interface StreamState {
  readonly running: boolean;
  readonly committedLength: RefObject<number>;
}
const StreamContext = createContext<StreamState>({
  running: false,
  committedLength: { current: 0 },
});

export function StreamingTextBoundary({
  initialLength,
  running,
  children,
}: {
  readonly initialLength: number;
  readonly running: boolean;
  readonly children: ReactNode;
}): React.JSX.Element {
  const reduced = useReducedMotion();
  const committedLength = useRef(initialLength);
  // The watermark follows committed Markdown leaves, not incoming tokens:
  // deferred parsing can be a render behind the authoritative message.
  const value = useMemo(
    () => ({
      running: running && !reduced,
      committedLength,
    }),
    [running, reduced],
  );
  return <StreamContext.Provider value={value}>{children}</StreamContext.Provider>;
}

export function StreamingSpan({
  node,
  children,
  ...props
}: HTMLAttributes<HTMLSpanElement> & ExtraProps): React.JSX.Element {
  const start = node?.properties['data-stream-start'];
  if (typeof start !== 'number' || typeof children !== 'string') {
    return <span {...props}>{children}</span>;
  }
  const end = node?.properties['data-stream-end'];
  return (
    <FadingText
      text={children}
      start={start}
      end={typeof end === 'number' ? end : start}
    />
  );
}

interface TextSegment {
  readonly start: number;
  readonly end: number;
}

interface FadingState {
  readonly text: string;
  readonly settled: number;
  readonly segments: readonly TextSegment[];
}

const MAX_ACTIVE_SEGMENTS = 8;

function alignBoundary(text: string, index: number): number {
  if (index > 0 && index < text.length) {
    const prev = text.charCodeAt(index - 1);
    const curr = text.charCodeAt(index);
    if (prev >= 0xd800 && prev <= 0xdbff && curr >= 0xdc00 && curr <= 0xdfff) {
      return index - 1;
    }
  }
  return index;
}

export const FadingText = memo(function FadingText({
  text,
  start,
  end,
}: {
  readonly text: string;
  readonly start: number;
  readonly end: number;
}): React.JSX.Element {
  const { running, committedLength } = useContext(StreamContext);
  useLayoutEffect(() => {
    committedLength.current = Math.max(committedLength.current, end);
  }, [end, committedLength]);
  const selected =
    typeof window !== 'undefined' && window.getSelection()?.isCollapsed === false;
  const [rendered, setRendered] = useState<FadingState>(() =>
    running && !selected && start >= committedLength.current && text.length > 0
      ? { text, settled: 0, segments: [{ start: 0, end: text.length }] }
      : { text, settled: text.length, segments: [] },
  );
  if (rendered.text !== text) {
    if (running && !selected && text.startsWith(rendered.text) && text.length > rendered.text.length) {
      const segStart = alignBoundary(text, rendered.text.length);
      let nextSettled = Math.min(rendered.settled, segStart);
      const nextSegments = rendered.segments
        .map((seg, index, all) =>
          index === all.length - 1 && seg.end > segStart ? { start: seg.start, end: segStart } : seg,
        )
        .filter((seg) => seg.end > seg.start);
      nextSegments.push({ start: segStart, end: text.length });
      while (nextSegments.length > MAX_ACTIVE_SEGMENTS) {
        const overflow = nextSegments.shift()!;
        nextSettled = Math.max(nextSettled, overflow.end);
      }
      setRendered({ text, settled: nextSettled, segments: nextSegments });
    } else {
      setRendered({ text, settled: text.length, segments: [] });
    }
  } else if ((!running || selected) && (rendered.settled !== text.length || rendered.segments.length > 0)) {
    setRendered({ text, settled: text.length, segments: [] });
  }
  if (!running || selected || rendered.text !== text || rendered.settled >= text.length || rendered.segments.length === 0) {
    return <>{text}</>;
  }
  return (
    <>
      {rendered.settled > 0 ? text.slice(0, rendered.settled) : null}
      {rendered.segments.map((segment) => (
        <span
          key={segment.start}
          className="dvx-stream-in"
          onAnimationEnd={() => {
            if (window.getSelection()?.isCollapsed === false) return;
            setRendered((current) => {
              if (current.settled >= segment.end) return current;
              const nextSettled = Math.max(current.settled, segment.end);
              return {
                text: current.text,
                settled: nextSettled,
                segments: current.segments.filter((item) => item.end > nextSettled),
              };
            });
          }}
        >
          {text.slice(segment.start, segment.end)}
        </span>
      ))}
    </>
  );
});
