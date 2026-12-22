// @vitest-environment jsdom
import { createElement } from 'react';
import { act, cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import {
  advanceGraphemes,
  computePacedCut,
  MIN_STEP,
  settleStreamCut,
  STEP_MS,
} from '../../src/markdown/streamPacer';
import { useStreamPacer } from '../../src/markdown/useStreamPacer';

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

beforeEach(() => {
  vi.stubGlobal('matchMedia', () => ({
    matches: false,
    addEventListener() {},
    removeEventListener() {},
  }));
});

it('skips complete link URLs and table rows, holds partial block markers, and respects graphemes', () => {
  const linkSource = 'Open [Docs](https://example.com/very/long/path) next.';
  const insideUrl = linkSource.indexOf('/very/long');
  expect(settleStreamCut(linkSource, insideUrl)).toBe(linkSource.indexOf(' next.'));

  const tableSource = '| Name | Role |\n| --- | --- |\n| Alice | Eng |\nNext line';
  const insideHeader = tableSource.indexOf('Role');
  expect(settleStreamCut(tableSource, insideHeader)).toBe(tableSource.indexOf('| Alice'));

  const insideRow = tableSource.indexOf('Alice');
  expect(settleStreamCut(tableSource, insideRow)).toBe(tableSource.indexOf('Next line'));

  const pendingMarker = 'Summary\n---';
  expect(settleStreamCut(pendingMarker, pendingMarker.length)).toBe('Summary\n'.length);

  const pendingHashes = '###';
  expect(settleStreamCut(pendingHashes, pendingHashes.length)).toBe(0);

  const emoji = 'Hi 😀👍🏻 end';
  const cut = advanceGraphemes(emoji, 0, 5);
  expect(emoji.slice(0, cut)).toBe('Hi 😀👍🏻');
});

it('catches up proportionally on bursts and respects MIN_STEP', () => {
  const short = 'Hello world!';
  const slow = computePacedCut(short, 0, STEP_MS, 0);
  expect(slow.nextShown).toBeGreaterThanOrEqual(MIN_STEP);
  expect(slow.nextShown).toBeLessThan(short.length);

  const burst = 'x'.repeat(240);
  const fast = computePacedCut(burst, 0, STEP_MS, 0);
  expect(fast.nextShown).toBeGreaterThanOrEqual(30);
});

function PacedProbe({ text, streaming }: { readonly text: string; readonly streaming: boolean }) {
  const shown = useStreamPacer(text, streaming);
  return createElement('div', { 'data-testid': 'paced' }, shown);
}

it('shows initial text immediately, paces medium bursts over rAF, and flushes on settle or reduced motion', () => {
  vi.useFakeTimers();
  let now = 0;
  let rafId = 0;
  const frames = new Map<number, FrameRequestCallback>();
  vi.stubGlobal('performance', { now: () => now });
  vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => {
    const id = ++rafId;
    frames.set(id, cb);
    return id;
  });
  vi.stubGlobal('cancelAnimationFrame', (id: number) => {
    frames.delete(id);
  });

  const stepFrame = (advanceMs: number) => {
    now += advanceMs;
    const pending = [...frames.values()];
    frames.clear();
    act(() => {
      for (const cb of pending) cb(now);
    });
  };

  const initial = 'Start. ';
  const burst = initial + 'This is a paced streaming sentence with several extra characters appended smoothly.';
  const view = render(createElement(PacedProbe, { text: initial, streaming: true }));
  expect(screen.getByTestId('paced').textContent).toBe(initial);

  view.rerender(createElement(PacedProbe, { text: burst, streaming: true }));
  const afterWake = screen.getByTestId('paced').textContent!;
  expect(afterWake.length).toBeGreaterThan(initial.length);
  expect(afterWake.length).toBeLessThan(burst.length);

  stepFrame(40);
  const afterTick = screen.getByTestId('paced').textContent!;
  expect(afterTick.length).toBeGreaterThan(afterWake.length);
  expect(afterTick.length).toBeLessThan(burst.length);

  view.rerender(createElement(PacedProbe, { text: burst, streaming: false }));
  expect(screen.getByTestId('paced').textContent).toBe(burst);

  vi.stubGlobal('matchMedia', () => ({
    matches: true,
    addEventListener() {},
    removeEventListener() {},
  }));
  const rmView = render(createElement(PacedProbe, { text: initial, streaming: true }));
  rmView.rerender(createElement(PacedProbe, { text: burst, streaming: true }));
  expect(screen.getAllByTestId('paced')[1]!.textContent).toBe(burst);
});
