import { useEffect, useRef, useState } from 'react';
import { useReducedMotion } from '../chat/processPresentation';
import {
  advanceGraphemes,
  CATCH_UP,
  computePacedCut,
  IDLE_WAKE_CHARS,
  INSTANT_SNAP_BACKLOG,
  settleStreamCut,
  STEP_MS,
} from './streamPacer';

function nowMs(): number {
  return typeof performance !== 'undefined' ? performance.now() : Date.now();
}

function isDocumentHidden(): boolean {
  return typeof document !== 'undefined' && document.visibilityState === 'hidden';
}

interface PacerState {
  text: string;
  shown: number;
  lastAt: number;
  carry: number;
  behind: boolean;
}

/**
 * Pace live streaming Markdown text on a 30fps adaptive cadence so uneven SSE
 * chunks flow smoothly instead of jumping into the transcript all at once.
 */
export function useStreamPacer(text: string, streaming: boolean): string {
  const reducedMotion = useReducedMotion();
  const bypass = !streaming || reducedMotion || isDocumentHidden();

  const pacerRef = useRef<PacerState | null>(null);
  if (pacerRef.current === null) {
    pacerRef.current = {
      text,
      shown: text.length,
      lastAt: nowMs(),
      carry: 0,
      behind: false,
    };
  }

  const [, setTick] = useState(0);
  const state = pacerRef.current;

  if (bypass) {
    state.text = text;
    state.shown = text.length;
    state.carry = 0;
    state.behind = false;
  } else if (state.text !== text) {
    if (!text.startsWith(state.text)) {
      state.text = text;
      state.shown = text.length;
      state.carry = 0;
      state.behind = false;
      state.lastAt = nowMs();
    } else {
      state.text = text;
      const backlog = text.length - state.shown;
      if (backlog >= INSTANT_SNAP_BACKLOG) {
        state.shown = text.length;
        state.carry = 0;
        state.behind = false;
      } else if (!state.behind && backlog > 0) {
        const wakeGraphemes = Math.max(IDLE_WAKE_CHARS, Math.ceil(backlog * CATCH_UP));
        const rawCut = advanceGraphemes(text, state.shown, wakeGraphemes);
        const settled = Math.max(state.shown, settleStreamCut(text, rawCut));
        state.shown = settled;
        state.carry = 0;
        const held = settled < rawCut;
        if (!held && settled < text.length) {
          state.behind = true;
          state.lastAt = nowMs();
        } else {
          state.behind = false;
        }
      }
    }
  }

  const active = !bypass && state.behind && state.shown < text.length;

  useEffect(() => {
    if (!active) return;
    let frameId = 0;
    let cancelled = false;

    const step = () => {
      if (cancelled) return;
      const current = pacerRef.current;
      if (!current || !current.behind || current.shown >= current.text.length) return;
      const now = nowMs();
      if (now + 1 >= current.lastAt + STEP_MS) {
        const elapsed = Math.max(STEP_MS, now - current.lastAt);
        const result = computePacedCut(current.text, current.shown, elapsed, current.carry);
        current.lastAt = now;
        current.carry = result.nextCarry;
        const changed = result.nextShown !== current.shown;
        current.shown = result.nextShown;
        if (result.nextShown >= current.text.length || result.held) {
          current.behind = false;
        }
        if (changed) setTick((value) => (value + 1) & 0x7fff_ffff);
        if (!current.behind) return;
      }
      frameId = requestAnimationFrame(step);
    };

    frameId = requestAnimationFrame(step);
    return () => {
      cancelled = true;
      cancelAnimationFrame(frameId);
    };
  }, [active, state.shown, text]);

  if (bypass || state.shown >= text.length) return text;
  return text.slice(0, state.shown);
}
