// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it, vi } from 'vitest';
import { initialAssistantWebviewState } from '../state/initialState';
import { ComposerControls } from './ComposerControls';
import { getContextLabel } from './composer/contextPresentation';

afterEach(cleanup);

it('refreshes context once on every opening, without refreshing again on status updates or while already loading', async () => {
  const user = userEvent.setup();
  const postMessage = vi.fn();
  const state = { ...initialAssistantWebviewState, sessionId: 'session', connection: { status: 'connected' as const },
    context: { status: 'ready' as const, value: { availability: 'available' as const, used: 10, remaining: 90, limit: 100 } } };
  const props = { port: { postMessage }, blocked: false, theme: { preference: 'auto' as const, resolved: 'light' as const, onPreferenceChange: vi.fn() } };
  const view = render(<ComposerControls {...props} state={state} />);
  await user.click(screen.getByRole('button', { name: 'Session controls' }));
  await user.click(screen.getByRole('button', { name: getContextLabel(state.context) }));
  expect(postMessage).toHaveBeenCalledExactlyOnceWith({ type: 'session.context.refresh', sessionId: 'session' });
  const loading = { ...state, context: { ...state.context, status: 'loading' as const } };
  view.rerender(<ComposerControls {...props} state={loading} />);
  await user.keyboard('{Escape}');
  await user.click(screen.getByRole('button', { name: 'Session controls' }));
  await user.click(screen.getByRole('button', { name: getContextLabel(loading.context) }));
  expect(postMessage).toHaveBeenCalledOnce();
  view.rerender(<ComposerControls {...props} state={state} />);
  await user.keyboard('{Escape}');
  await user.click(screen.getByRole('button', { name: 'Session controls' }));
  await user.click(screen.getByRole('button', { name: getContextLabel(state.context) }));
  expect(postMessage).toHaveBeenCalledTimes(2);
});

it('keeps ModelPopover open when adjusting reasoning effort and updates optimistically', async () => {
  const user = userEvent.setup();
  const postMessage = vi.fn();
  const state = {
    ...initialAssistantWebviewState,
    sessionId: 'session',
    connection: { status: 'connected' as const },
    settings: {
      status: 'ready' as const,
      value: {
        modelId: 'factory/gpt-5.6',
        interactionMode: 'auto' as const,
        autonomyLevel: 'medium' as const,
        reasoningEffort: 'low' as const,
        specModeModelId: null,
        specModeReasoningEffort: null,
      },
    },
    modelCatalog: {
      status: 'ready' as const,
      items: [
        {
          id: 'factory/gpt-5.6',
          displayName: 'GPT-5.6',
          supportedReasoningEfforts: ['low', 'high'] as const,
          defaultReasoningEffort: 'high' as const,
          isCustom: false,
          supportsImages: true,
          supportsImageGeneration: false,
          disabled: false,
          tokenMultiplier: 1.3,
        },
        {
          id: 'factory/claude-opus-4-6',
          displayName: 'Claude Opus 4.6',
          supportedReasoningEfforts: ['low', 'high'] as const,
          defaultReasoningEffort: 'low' as const,
          isCustom: false,
          supportsImages: true,
          supportsImageGeneration: false,
          disabled: false,
          tokenMultiplier: 2,
        },
      ],
    },
  };
  const props = { port: { postMessage }, blocked: false, theme: { preference: 'auto' as const, resolved: 'dark' as const, onPreferenceChange: vi.fn() } };
  render(<ComposerControls {...props} state={state} />);
  await user.click(screen.getByRole('button', { name: 'Model: GPT-5.6, Low' }));
  const slider = screen.getByRole('slider', { name: 'Reasoning' });
  expect(slider.getAttribute('aria-valuetext')).toBe('Low');
  slider.focus();
  await user.keyboard('{ArrowRight}');
  expect(postMessage).toHaveBeenCalledWith({ type: 'session.setting.update', sessionId: 'session', field: 'reasoningEffort', value: 'high' });
  expect(screen.getByRole('dialog', { name: 'Model' })).toBeDefined();
  expect(screen.getByRole('slider', { name: 'Reasoning' }).getAttribute('aria-valuetext')).toBe('High(default)');
  await user.click(screen.getByRole('button', { name: 'Claude Opus 4.6, factory/claude-opus-4-6' }));
  expect(screen.queryByRole('dialog', { name: 'Model' })).toBeNull();
});
