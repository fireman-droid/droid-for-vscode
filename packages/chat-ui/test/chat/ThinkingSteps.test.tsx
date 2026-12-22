// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import { ThinkingBody } from '../../src/chat/ThinkingBody';
import { parseThinkingSteps } from '../../src/chat/thinkingSteps';

afterEach(cleanup);

it('parses standalone heading steps, strips Still prefixes, and merges consecutive repeats', () => {
  const steps = parseThinkingSteps([
    '**Inspecting bridge**',
    '',
    'Still checking `validateHostMessage.ts`.',
    '',
    '**Inspecting bridge**',
    '',
    '**Writing patch**',
    '',
    'Updating `ReplyView.tsx`.',
  ].join('\n'));

  expect(steps).toEqual([
    { heading: 'Inspecting bridge', isTitle: true, body: ['Checking `validateHostMessage.ts`.'], repeats: 2 },
    { heading: 'Writing patch', isTitle: true, body: ['Updating `ReplyView.tsx`.'], repeats: 1 },
  ]);
});

it('falls back to null for plain unheaded prose or adjacent inline bold headings', () => {
  expect(parseThinkingSteps('Plain paragraph one.\n\nPlain paragraph two.')).toBeNull();
  expect(parseThinkingSteps('**Planning****Planning****Verify results**')).toBeNull();
  expect(parseThinkingSteps('Review the current code.\n\n**Keep this exact text**: inline')).toBeNull();
});

it('folds earlier settled steps to clickable triggers while keeping live steps open', () => {
  const text = [
    '**First step**',
    '',
    'Earlier detail about `alpha.ts`.',
    '',
    '**Second step**',
    '',
    'Latest conclusion.',
  ].join('\n');

  const view = render(<ThinkingBody text={text} running={false} truncated={false} />);
  const first = screen.getByRole('button', { name: /First step/ });
  const second = screen.getByRole('button', { name: /Second step/ });
  expect(first.getAttribute('aria-expanded')).toBe('false');
  expect(second.getAttribute('aria-expanded')).toBe('true');
  expect(screen.queryByText(/Earlier detail/)).toBeNull();
  expect(screen.getByText('Latest conclusion.')).toBeTruthy();

  fireEvent.click(first);
  expect(first.getAttribute('aria-expanded')).toBe('true');
  expect(screen.getByText('alpha.ts').tagName).toBe('CODE');

  view.rerender(<ThinkingBody text={text} running truncated={false} />);
  expect(screen.getByRole('button', { name: /First step/ }).getAttribute('aria-expanded')).toBe('true');
  expect(screen.getByRole('button', { name: /Second step/ }).getAttribute('aria-expanded')).toBe('true');
});

it('renders inline single-step thoughts without buttons or rail dots and multi-step inline thoughts with brain axis', () => {
  const single = render(
    <ThinkingBody
      text={['**Inspecting bridge flow**', '', 'Checks one flat reasoning step directly inline.'].join('\n')}
      running={false}
      truncated={false}
      inline
    />,
  );
  expect(screen.queryByRole('button')).toBeNull();
  expect(single.container.querySelector('[data-radix-scroll-area-viewport]')).toBeNull();
  const singleStep = single.container.querySelector('.v2-thought-step');
  expect(singleStep?.getAttribute('data-single')).toBe('true');
  expect(singleStep?.getAttribute('data-brain')).toBe('true');
  expect(singleStep?.querySelector('.v2-thought-brain')).toBeTruthy();
  expect(screen.getByText('Checks one flat reasoning step directly inline.')).toBeTruthy();

  const multi = render(
    <ThinkingBody
      text={['**First pass**', '', '**Second pass**', '', 'Final synthesis.'].join('\n')}
      running={false}
      truncated={false}
      inline
    />,
  );
  const steps = multi.container.querySelectorAll('.v2-thought-step');
  expect(steps).toHaveLength(2);
  expect(steps[0]?.getAttribute('data-brain')).toBe('true');
  expect(steps[0]?.getAttribute('data-single')).toBeNull();
  expect(steps[1]?.getAttribute('data-brain')).toBeNull();
  expect(multi.container.querySelectorAll('.v2-thought-step-chev')).toHaveLength(0);
});
