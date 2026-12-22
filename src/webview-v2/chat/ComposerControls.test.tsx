// @vitest-environment jsdom
import { useState } from 'react';
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it, vi } from 'vitest';
import { ComposerView } from '@droidvisx/chat-ui/chat/ComposerView';
import { UiEnvironmentProvider } from '@droidvisx/chat-ui/environment';
import { initialAssistantWebviewState } from '../state/initialState';
import type { AssistantWebviewState } from '../state/types';
import { ComposerControls } from './ComposerControls';
import { getContextLabel, getContextPercent, hasUsableContextRatio } from './composer/contextPresentation';

afterEach(cleanup);

it('refreshes context once on every opening from the top hairline, without refreshing again on status updates or while already loading', async () => {
  const user = userEvent.setup();
  const postMessage = vi.fn();
  const state: AssistantWebviewState = { ...initialAssistantWebviewState, sessionId: 'session', connection: { status: 'connected' as const },
    context: { status: 'ready' as const, value: { availability: 'available' as const, used: 10, remaining: 90, limit: 100 } } };
  const props = { port: { postMessage }, blocked: false, theme: { preference: 'auto' as const, resolved: 'light' as const, onPreferenceChange: vi.fn() } };
  function Harness({ current }: { current: AssistantWebviewState }) {
    const [nav, setNav] = useState<{ page: string | null; id: number }>({ page: null, id: 0 });
    const percent = current.context.value && hasUsableContextRatio(current.context.value) ? getContextPercent(current.context) : null;
    return <UiEnvironmentProvider value={{ assistantName: 'Droid', copyText: async () => undefined }}>
      <ComposerView value="" onSend={vi.fn()} contextPercent={percent} contextLabel={getContextLabel(current.context)}
        onContextOpen={() => setNav((c) => ({ page: 'context', id: c.id + 1 }))}
        renderInputRow={(input, action) => (
          <ComposerControls {...props} state={current} page={nav.page} navigationId={nav.id}
            onPageChange={(next) => setNav((c) => ({ page: next, id: c.id + 1 }))} input={input} action={action} />
        )} />
    </UiEnvironmentProvider>;
  }
  const view = render(<Harness current={state} />);
  await user.click(screen.getByRole('button', { name: getContextLabel(state.context) }));
  expect(screen.getByRole('dialog', { name: 'Context Usage' })).toBeDefined();
  expect(postMessage).toHaveBeenCalledExactlyOnceWith({ type: 'session.context.refresh', sessionId: 'session' });
  const loading: AssistantWebviewState = { ...state, context: { ...state.context, status: 'loading' as const } };
  view.rerender(<Harness current={loading} />);
  await user.keyboard('{Escape}');
  await user.click(screen.getByRole('button', { name: getContextLabel(loading.context) }));
  expect(postMessage).toHaveBeenCalledOnce();
  view.rerender(<Harness current={state} />);
  await user.keyboard('{Escape}');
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

it('switches mode from the + menu, shows the non-default active chip, and resets to Auto on clear', async () => {
  const user = userEvent.setup();
  const postMessage = vi.fn();
  const state: AssistantWebviewState = {
    ...initialAssistantWebviewState,
    sessionId: 'session',
    connection: { status: 'connected' as const },
    settings: {
      status: 'ready' as const,
      value: {
        modelId: 'factory/gpt-5.6',
        interactionMode: 'auto' as const,
        autonomyLevel: 'low' as const,
        reasoningEffort: 'low' as const,
        specModeModelId: null,
        specModeReasoningEffort: null,
      },
    },
  };
  const props = { port: { postMessage }, blocked: false, theme: { preference: 'auto' as const, resolved: 'light' as const, onPreferenceChange: vi.fn() }, onMissionOpen: vi.fn() };
  render(<ComposerControls {...props} state={state} />);
  expect(screen.queryByRole('button', { name: /^Mode:/ })).toBeNull();
  expect(screen.queryByRole('button', { name: 'Switch to Auto' })).toBeNull();
  await user.click(screen.getByRole('button', { name: 'Session controls' }));
  const modeGroup = screen.getByRole('radiogroup', { name: 'Mode' });
  await user.click(within(modeGroup).getByRole('radio', { name: 'Spec' }));
  expect(postMessage).toHaveBeenCalledWith({ type: 'session.setting.update', sessionId: 'session', field: 'interactionMode', value: 'spec' });
  await user.keyboard('{Escape}');
  expect(screen.getByRole('button', { name: 'Mode: Spec' })).toBeDefined();
  await user.click(screen.getByRole('button', { name: 'Switch to Auto' }));
  expect(postMessage).toHaveBeenLastCalledWith({ type: 'session.setting.update', sessionId: 'session', field: 'interactionMode', value: 'auto' });
  expect(screen.queryByRole('button', { name: 'Mode: Spec' })).toBeNull();
});
