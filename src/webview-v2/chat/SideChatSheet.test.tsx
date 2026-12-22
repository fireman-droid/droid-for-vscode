// @vitest-environment jsdom
import { cleanup, fireEvent, render as renderBase, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { afterEach, expect, it, vi } from 'vitest';
import { EMPTY_SESSION_BTW_STATE, type SessionBtwState } from '../../shared/protocol/btwProtocol';
import { SideChatSheet } from './SideChatSheet';
import type { useBtwImages } from './useBtwImages';

const images: ReturnType<typeof useBtwImages> = {
  images: [], previews: new Map(), notice: null, reading: 0,
  add: vi.fn(), isReading: () => false, remove: vi.fn(), sent: vi.fn(), onPaste: vi.fn(), onDrop: vi.fn(), onDragOver: vi.fn(),
};

afterEach(cleanup);
it('sends quoted side questions without touching main chat and preserves IME input', async () => {
  const user = userEvent.setup();
  const ask = vi.fn();
  function Harness() {
    const [draft, setDraft] = useState('');
    const [quote, setQuote] = useState<string | null>('Selected context');
    return <SideChatSheet state={{ ...EMPTY_SESSION_BTW_STATE, status: 'ready' }} draft={draft} quote={quote} width={320} images={images} onModelChange={vi.fn()}
      onDraftChange={setDraft} onQuoteClear={() => setQuote(null)} onAsk={(text) => { ask(text); setDraft(''); setQuote(null); }} onStop={vi.fn()} onDismiss={vi.fn()} onWidthChange={vi.fn()} />;
  }
  render(<Harness />);
  const input = screen.getByRole('textbox', { name: 'By the Way question' });
  await user.click(screen.getByRole('button', { name: 'View quoted context: Selected context' }));
  expect(screen.getByLabelText('Full quoted text').textContent).toBe('Selected context');
  await user.type(input, 'Explain this part');
  fireEvent.keyDown(input, { key: 'Enter', isComposing: true, keyCode: 229 });
  expect(ask).not.toHaveBeenCalled();
  await user.keyboard('{Enter}');
  expect(ask).toHaveBeenCalledExactlyOnceWith('> Selected context\n\nExplain this part');
  expect((input as HTMLElement).textContent).toBe('');
  expect(screen.queryByRole('button', { name: 'Remove quoted context' })).toBeNull();
});

it('keeps drafting available while a follow-up is queued and preserves stop and resize actions', async () => {
  const user = userEvent.setup();
  const onAsk = vi.fn(), onStop = vi.fn(), onDismiss = vi.fn(), onWidthChange = vi.fn();
  const state: SessionBtwState = { ...EMPTY_SESSION_BTW_STATE, status: 'ready', pendingQuestion: 'Queued follow-up',
    entries: [{ id: 'side-1', question: 'Question', answer: '', state: 'streaming', message: null }] };
  function Harness({ state }: { state: SessionBtwState }) {
    const [draft, setDraft] = useState('');
    return <SideChatSheet state={state} draft={draft} quote={null} width={320} images={images} onModelChange={vi.fn()} onDraftChange={setDraft} onQuoteClear={vi.fn()}
      onAsk={onAsk} onStop={onStop} onDismiss={onDismiss} onWidthChange={onWidthChange} />;
  }
  const view = render(<Harness state={state} />);
  expect(screen.getByText('Queued follow-up')).toBeDefined();
  expect(screen.getByText('Waiting for reply…')).toBeDefined();
  const input = screen.getByRole('textbox') as HTMLTextAreaElement;
  expect(input.getAttribute('contenteditable')).toBe('true');
  await user.type(input, 'Keep this next question{Enter}');
  expect(input.textContent).toBe('Keep this next question');
  expect(onAsk).not.toHaveBeenCalled();
  expect(screen.queryByRole('button', { name: 'Send side question' })).toBeNull();
  await user.click(screen.getByRole('button', { name: 'Stop answer' }));
  expect(onStop).toHaveBeenCalledOnce();
  view.rerender(<Harness state={{ ...state, pendingQuestion: null }} />);
  await user.click(input);
  await user.keyboard('{Enter}');
  expect(onAsk).toHaveBeenCalledExactlyOnceWith('Keep this next question');
  expect(document.activeElement).toBe(input);
  fireEvent.keyDown(screen.getByRole('separator'), { key: 'ArrowLeft' });
  expect(onWidthChange).toHaveBeenCalledWith(336);
  await user.click(screen.getByRole('button', { name: 'Close By the Way' }));
  expect(onDismiss).toHaveBeenCalledOnce();
});

it('closes BTW only from the close button without dismissing on Escape', async () => {
  const user = userEvent.setup();
  const onDismiss = vi.fn();
  render(<textarea aria-label="Main chat draft" />);
  const mainInput = screen.getByRole('textbox', { name: 'Main chat draft' });
  mainInput.focus();
  const view = render(<SideChatSheet state={EMPTY_SESSION_BTW_STATE} draft="" quote={null} width={320} images={images} onModelChange={vi.fn()}
    onDraftChange={vi.fn()} onQuoteClear={vi.fn()} onAsk={vi.fn()} onStop={vi.fn()} onDismiss={onDismiss} onWidthChange={vi.fn()} />);
  const input = screen.getByRole('textbox', { name: 'By the Way question' });
  fireEvent.keyDown(input, { key: 'Escape', isComposing: true });
  mainInput.focus();
  await user.keyboard('{Escape}');
  expect(onDismiss).not.toHaveBeenCalled();
  input.focus();
  await user.keyboard('{Escape}');
  expect(onDismiss).not.toHaveBeenCalled();
  await user.click(screen.getByRole('button', { name: 'Close By the Way' }));
  expect(onDismiss).toHaveBeenCalledOnce();
  view.unmount();
  expect(document.activeElement).toBe(mainInput);
});

it('blocks side questions for unavailable models and images for text-only models', async () => {
  const user = userEvent.setup(), onAsk = vi.fn();
  const model = { id: 'model-1', displayName: 'Text model', supportedReasoningEfforts: ['high'] as const,
    defaultReasoningEffort: 'high' as const, isCustom: false, supportsImages: false, supportsImageGeneration: false,
    disabled: true, disabledReason: 'Account policy' };
  const props = { state: { ...EMPTY_SESSION_BTW_STATE, status: 'ready' as const }, draft: 'Question', quote: null,
    width: 320, images, onModelChange: vi.fn(), onDraftChange: vi.fn(), onQuoteClear: vi.fn(), onAsk,
    onStop: vi.fn(), onDismiss: vi.fn(), onWidthChange: vi.fn(), selectedModel: 'model-1' };
  const { rerender } = render(<SideChatSheet {...props} modelCatalog={{ status: 'ready', items: [model] }} />);
  expect(screen.getByText('Account policy')).toBeDefined();
  await user.click(screen.getByRole('button', { name: 'Send side question' }));
  expect(onAsk).not.toHaveBeenCalled();
  rerender(<SideChatSheet {...props} images={{ ...images, images: [{ id: 'image-1', name: 'image.png', mediaType: 'image/png', dataBase64: 'YQ==' }] }}
    modelCatalog={{ status: 'ready', items: [{ ...model, disabled: false, disabledReason: undefined }] }} />);
  expect(screen.getByText('This model does not support images. Remove the images or choose another model.')).toBeDefined();
  expect(screen.getByRole('button', { name: 'Attach images to side question' }).hasAttribute('disabled')).toBe(true);
  await user.click(screen.getByRole('button', { name: 'Send side question' }));
  expect(onAsk).not.toHaveBeenCalled();
});

it('expands read-only message quotes inline without opening a detached popover', async () => {
  const user = userEvent.setup();
  const state: SessionBtwState = {
    ...EMPTY_SESSION_BTW_STATE,
    status: 'ready',
    entries: [{
      id: 'side-quote',
      question: '> Session ownership remains in the Extension Host.\n\nWhat does this mean?',
      answer: 'Ownership stays in the host process.',
      state: 'complete',
      message: null,
    }],
  };
  render(<SideChatSheet state={state} draft="" quote={null} width={320} images={images} onModelChange={vi.fn()}
    onDraftChange={vi.fn()} onQuoteClear={vi.fn()} onAsk={vi.fn()} onStop={vi.fn()} onDismiss={vi.fn()} onWidthChange={vi.fn()} />);
  const questionRegion = screen.getByRole('region', { name: 'Your question' });
  await user.click(screen.getByRole('button', { name: /^View quoted context:/ }));
  const fullQuote = screen.getByLabelText('Full quoted text');
  expect(fullQuote.textContent).toBe('Session ownership remains in the Extension Host.');
  expect(questionRegion.contains(fullQuote)).toBe(true);
  await user.click(screen.getByRole('button', { name: /^View quoted context:/ }));
  expect(screen.queryByLabelText('Full quoted text')).toBeNull();
});


import { TooltipProvider } from '@droidvisx/chat-ui/ui/overlays';
import type { ReactNode } from 'react';
const render = (node: ReactNode) => renderBase(node, { wrapper: TooltipProvider });
