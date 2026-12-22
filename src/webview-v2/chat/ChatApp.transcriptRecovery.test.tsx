// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { UiEnvironmentProvider } from '@droidvisx/chat-ui/environment';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { HostSnapshotMessage, HostToWebviewMessage, ToolActivityMessage, ToolTranscriptItem } from '../../shared/bridgeMessages';
import { initialAssistantWebviewState } from '../state/initialState';
import { ChatApp } from './ChatApp';
import type { ChatSurfaceRole } from '../../shared/chatSurfacePolicy';
import { AGENT_CHAT_PROTOCOL_VERSION, type AgentChatNavigationMessage } from '../../shared/protocol/agentChatProtocol';
import { TooltipProvider } from '../ui/overlays';

const sessionId = 'session-recovery';
const turnId = 'turn-recovery';
const draft = 'Keep this unsent follow-up';
const answer = 'The terminal check has finished. Here is the explanation.';
const question = { kind: 'user' as const, id: 'question', messageId: 'message-1', text: 'Run checks and explain the result.' };
const command: ToolTranscriptItem = {
  kind: 'tool', id: 'terminal-row', turnId, toolUseId: 'terminal-1', toolName: 'Execute',
  action: 'Run checks', status: 'running', progressCount: 0, latestUpdateKind: null,
  detailKind: 'command', detail: 'pnpm check', outputTail: 'Running checks…',
};
const scrollToDescriptor = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'scrollTo');
const rangeRectsDescriptor = Object.getOwnPropertyDescriptor(Range.prototype, 'getClientRects');

beforeEach(() => {
  vi.stubGlobal('matchMedia', () => ({ matches: true, addEventListener() {}, removeEventListener() {} }));
  // JSDOM has no layout. Give the real virtualizer a viewport and one measured
  // turn, retaining the production ChatApp, message bridge and row rendering.
  vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockImplementation(function (this: HTMLElement) {
    return this.getAttribute('aria-label') === 'Chat transcript' ? 640 : this.hasAttribute('data-index') ? 300 : 0;
  });
  vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(480);
  vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(640);
  vi.spyOn(HTMLElement.prototype, 'scrollHeight', 'get').mockReturnValue(640);
  Object.defineProperty(HTMLElement.prototype, 'scrollTo', {
    configurable: true, value(this: HTMLElement, options: ScrollToOptions) { this.scrollTop = options.top ?? 0; },
  });
  Object.defineProperty(Range.prototype, 'getClientRects', { configurable: true, value: () => [] });
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  if (scrollToDescriptor) Object.defineProperty(HTMLElement.prototype, 'scrollTo', scrollToDescriptor);
  else Reflect.deleteProperty(HTMLElement.prototype, 'scrollTo');
  if (rangeRectsDescriptor) Object.defineProperty(Range.prototype, 'getClientRects', rangeRectsDescriptor);
  else Reflect.deleteProperty(Range.prototype, 'getClientRects');
});

function snapshot(overrides: Partial<HostSnapshotMessage> = {}): HostSnapshotMessage {
  const initial = initialAssistantWebviewState;
  return {
    type: 'host.snapshot', sequence: 1, conversationId: 'conversation-recovery', sessionId,
    connection: { status: 'connected' }, turn: { turnId, status: 'streaming' },
    sessions: { status: 'ready', items: [{ id: overrides.sessionId ?? sessionId, title: 'Current session', messageCount: 1,
      modifiedTime: '2026-09-21T00:00:00.000Z', active: true, isFavorite: false }] },
    settings: initial.settings, context: initial.context, modelCatalog: initial.modelCatalog,
    transcript: [question], historyStatus: 'complete', truncated: false, interactions: [],
    ide: { status: 'connected', canReconnect: true, message: 'Native IDE tools are connected.' },
    ...overrides,
  };
}

function tool(sequence: number, status: ToolActivityMessage['status']): ToolActivityMessage {
  const { id: _id, kind: _kind, ...fields } = command;
  return { ...fields, type: 'tool.activity', sequence, sessionId, status,
    ...(status === 'failed' ? { errorMessage: 'The command exited with code 1.' } : {}),
  };
}

function receive(message: HostToWebviewMessage | AgentChatNavigationMessage) {
  act(() => window.dispatchEvent(new MessageEvent('message', { data: message })));
}

function mountChat(role: ChatSurfaceRole = 'main') {
  const port = { postMessage: vi.fn(), getState: () => ({ draft }), setState: vi.fn() };
  render(<UiEnvironmentProvider value={{ assistantName: 'Droid', copyText: async () => undefined }}>
    <TooltipProvider><ChatApp port={port} role={role} /></TooltipProvider>
  </UiEnvironmentProvider>);
  return port;
}

describe('ChatApp transcript delivery recovery', () => {
  it('marks a recovered rewind and requests reconnect without another file restore', async () => {
    const port = mountChat();
    receive(snapshot({ turn: { turnId, status: 'completed' } }));
    await screen.findByText(question.text);
    receive({ type: 'turn.editResendRejected', sequence: 2, sessionId, messageId: 'message-1', reason: 'resume-failed' });
    await screen.findByText('The rewind completed. Reconnect this conversation without processing files again or sending a message.');
    fireEvent.click(screen.getByRole('button', { name: 'Edit message and resend from here' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Reconnect conversation' }));
    await waitFor(() => expect(port.postMessage).toHaveBeenCalledWith(expect.objectContaining({
      type: 'turn.editResend', sessionId, messageId: 'message-1', text: question.text,
    })));
    const request = port.postMessage.mock.calls.map(([message]) => message).find(message => message.type === 'turn.editResend');
    expect(request).not.toHaveProperty('restoreFiles');
    expect(port.postMessage.mock.calls.some(([message]) => message.type === 'turn.send')).toBe(false);
  });

  it('places restore receipts and running or failed status in one region without changing the draft', async () => {
    mountChat();
    receive(snapshot({ turn: { turnId, status: 'completed' } }));
    await screen.findByText(question.text);
    const receipt = 'Droid restored 3 file(s) and deleted 1 newly created file(s).';
    receive({ type: 'rewind.result', sequence: 2, sessionId, messageId: 'message-1',
      files: { restoredCount: 3, deletedCount: 1, failedRestoreCount: 0, failedDeleteCount: 0 } });
    await screen.findByText(receipt);
    const status = screen.getByRole('status', { name: 'Droid status' });
    expect(within(status).getByText(receipt)).toBeTruthy();
    expect(screen.getAllByText(receipt)).toHaveLength(1);
    const input = screen.getByRole('textbox', { name: 'Message Droid' });
    expect(input.textContent).toBe(draft);
    expect(input.closest('form')!.textContent).not.toContain(receipt);
    receive(snapshot({ sequence: 3, turn: { turnId: 'resumed-turn', status: 'streaming' } }));
    receive({ ...tool(4, 'running'), turnId: 'resumed-turn' });
    await waitFor(() => expect(within(input.closest('.v2-composer-dock')!).getByText('Working')).toBeTruthy());
    expect(input.closest('form')!.textContent).not.toContain('Working');
    expect(within(status).getByText(receipt)).toBeTruthy();
    receive({ type: 'turn.state', sequence: 5, sessionId, turnId: 'resumed-turn', status: 'failed' });
    await waitFor(() => expect(within(status).getByText('Reply failed. No error details are available.')).toBeTruthy());
    expect(within(input.closest('.v2-composer-dock')!).queryByText('Working')).toBeNull();
    receive(snapshot({ sequence: 6, sessionId: 'next-session', conversationId: 'next-conversation', turn: null }));
    await waitFor(() => expect(screen.queryByText(receipt)).toBeNull());
    expect(screen.queryByText('Reply failed. No error details are available.')).toBeNull();
  });

  it('keeps a connected child chat usable without exposing parent actions when navigation is absent or removed', async () => {
    const port = mountChat('child');
    receive(snapshot({ turn: { turnId, status: 'completed' } }));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Send' }).hasAttribute('disabled')).toBe(false));
    expect(screen.queryByRole('button', { name: 'New session' })).toBeNull();

    receive({ type: 'agent.chat.navigation', protocolVersion: AGENT_CHAT_PROTOCOL_VERSION,
      parentSessionId: 'parent-session', currentKey: 'child-key',
      agents: [{ key: 'child-key', title: 'Child work', role: 'worker', status: 'completed' }],
    });
    receive({ type: 'agent.chat.navigation', protocolVersion: AGENT_CHAT_PROTOCOL_VERSION,
      parentSessionId: 'parent-session', currentKey: null, agents: [],
    });
    expect(screen.queryByRole('button', { name: 'New session' })).toBeNull();
    const editor = screen.getByRole('textbox', { name: 'Message Droid' });
    port.postMessage.mockClear();
    for (const command of ['/new', '/compact', '/sessions']) {
      fireEvent.input(editor, { target: { textContent: command } });
      fireEvent.click(screen.getByRole('button', { name: 'Send' }));
      await screen.findByText('Return to the main chat to switch sessions, start a new task, or compact the conversation.');
    }
    expect(port.postMessage.mock.calls.some(([message]) =>
      ['session.new', 'session.compact', 'session.select', 'turn.send'].includes(message.type))).toBe(false);

    fireEvent.input(editor, { target: { textContent: 'Continue the child task' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));
    await waitFor(() => expect(port.postMessage).toHaveBeenCalledWith({
      type: 'turn.send', sessionId, turnId: expect.any(String), text: 'Continue the child task',
    }));
    const sent = port.postMessage.mock.calls.map(([message]) => message).find((message) => message.type === 'turn.send');
    receive({ type: 'turn.state', sequence: 2, sessionId, turnId: sent.turnId, status: 'streaming' });
    fireEvent.click(await screen.findByRole('button', { name: 'Stop' }));
    expect(port.postMessage).toHaveBeenCalledWith({ type: 'turn.stop', sessionId, turnId: sent.turnId });
  });

  it.each(['completed', 'failed'] as const)('renders follow-up prose after a %s terminal tool', async (status) => {
    mountChat();
    receive(snapshot());
    await screen.findByText(question.text);
    receive(tool(2, 'running'));
    await screen.findByRole('button', { name: /Run checks/ });
    receive(tool(3, status));
    receive({ type: 'assistant.delta', sequence: 4, sessionId, turnId, delta: answer });
    await waitFor(() => expect(screen.getAllByText(answer)).toHaveLength(1));
    expect(screen.getByRole('button', { name: 'Stop' })).toBeTruthy();
    receive({ type: 'turn.state', sequence: 5, sessionId, turnId, status: 'completed' });
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Stop' })).toBeNull());
    expect(screen.getAllByText(answer)).toHaveLength(1);
    const process = screen.getByRole('button', { name: 'Process: Execution history' });
    fireEvent.click(process);
    await waitFor(() => expect(screen.getAllByRole('button', { name: /^Run checks/ })).toHaveLength(1));
    expect((screen.getByRole('textbox', { name: 'Message Droid' }) as HTMLElement).textContent).toBe(draft);
  });

  it('recovers missed prose from an authoritative snapshot without duplicating the reply or command', async () => {
    mountChat();
    receive(snapshot());
    await screen.findByText(question.text);
    receive(tool(2, 'running'));
    await screen.findByRole('button', { name: /Run checks/ });
    receive(tool(3, 'completed'));
    // The assistant delta at sequence 4 never reached this page.
    receive({ type: 'turn.state', sequence: 5, sessionId, turnId, status: 'completed' });
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Stop' })).toBeNull());
    expect(screen.queryByText(answer)).toBeNull();
    const recovered = snapshot({ sequence: 6, turn: { turnId, status: 'completed' }, transcript: [
      question, { ...command, status: 'completed' }, { kind: 'assistant', id: 'recovered-answer', turnId, text: answer },
    ] });
    receive(recovered);
    await waitFor(() => expect(screen.getAllByText(answer)).toHaveLength(1));
    receive({ ...recovered, sequence: 7 });
    receive({ type: 'assistant.delta', sequence: 4, sessionId, turnId, delta: answer });
    await act(async () => { await new Promise<void>((resolve) => requestAnimationFrame(() => resolve())); });
    await waitFor(() => expect(screen.getAllByText(answer)).toHaveLength(1));
    const history = screen.getByRole('button', { name: 'Process: Execution history' });
    expect(history.textContent).toContain('ran 1 command');
    fireEvent.click(history);
    await waitFor(() => expect(screen.getAllByRole('button', { name: /^Run checks/ })).toHaveLength(1));
    expect((screen.getByRole('textbox', { name: 'Message Droid' }) as HTMLElement).textContent).toBe(draft);
  });

  it('restores a pending question from a snapshot alone and answers its original request once', async () => {
    const user = userEvent.setup();
    const port = mountChat();
    const waiting = snapshot({ transcript: [question, { ...command, status: 'completed' }], interactions: [{
      sessionId, turnId, request: { kind: 'ask-user', requestId: 'scope-question', toolCallId: 'ask-1',
        questions: [{ index: 0, topic: 'Scope', question: 'Which scope should I check next?',
          options: ['Current file', 'All files'], multiSelect: false }],
      },
    }] });
    receive(waiting);
    await screen.findByText('Which scope should I check next?');
    receive({ ...waiting, sequence: 2 });
    await user.click(screen.getByRole('radio', { name: 'Current file' }));
    expect(screen.getAllByText('Which scope should I check next?')).toHaveLength(1);
    await user.dblClick(screen.getByRole('button', { name: 'Submit answers' }));
    expect(port.postMessage.mock.calls.map(([message]) => message).filter((message) => message.type === 'ask-user.respond')).toEqual([{
      type: 'ask-user.respond', sessionId, turnId, requestId: 'scope-question', cancelled: false,
      answers: [{ index: 0, answer: 'Current file' }],
    }]);
  });

  it('routes subagent inspection from transcript or header hub into full-pane view and independent tabs without an above-composer dock', async () => {
    const user = userEvent.setup();
    const port = mountChat();
    const taskRow: ToolTranscriptItem = {
      kind: 'tool', id: 'task-row', turnId, toolUseId: 'subagent-1', toolName: 'Task',
      action: 'Delegated focused work', status: 'running', progressCount: 0, latestUpdateKind: null,
      subagent: { type: 'explore', description: 'Inventory current chat surfaces', status: 'running' },
    };
    receive(snapshot({
      transcript: [question, taskRow],
      queue: {
        items: [{ queueId: 'queued-1', text: 'Follow up after inspection', attachments: [] }],
        paused: null,
      },
    }));
    const openTask = await screen.findByRole('button', { name: /Inventory current chat surfaces/ });
    expect(screen.queryByRole('region', { name: 'Agents' })).toBeNull();
    expect(screen.queryByText('1 Agent')).toBeNull();
    expect(screen.getByRole('region', { name: 'Queued messages' })).toBeTruthy();
    expect(port.postMessage).toHaveBeenCalledWith({
      type: 'subagent.panel', sessionId, open: true,
    });
    port.postMessage.mockClear();

    await user.click(screen.getByRole('button', { name: 'Workspace overview' }));
    const openInTab = await screen.findByRole('button', { name: 'Open Inventory current chat surfaces in tab' });
    await user.click(openInTab);
    expect(port.postMessage).toHaveBeenCalledWith({
      type: 'subagent.open', sessionId, turnId, toolUseId: 'subagent-1',
    });

    port.postMessage.mockClear();
    fireEvent.click(openTask);
    await screen.findByRole('dialog');
    expect(screen.queryByRole('region', { name: 'Queued messages' })).toBeNull();
    expect(port.postMessage).toHaveBeenCalledWith({
      type: 'subagent.inspect', sessionId, turnId, toolUseId: 'subagent-1',
    });
    expect(port.postMessage.mock.calls.some(([message]) => message.type === 'agent.chat.open')).toBe(false);
    fireEvent.click(screen.getByRole('button', { name: 'Close subagent view' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.getByRole('region', { name: 'Queued messages' })).toBeTruthy();
  });

  it('links to the running workspace peer without sending, ignoring a different worktree', async () => {
    const port = mountChat();
    const current = snapshot().sessions.items[0]!;
    receive(snapshot({ turn: null, sessions: { status: 'ready', items: [current,
      { ...current, active: false, running: true, id: 'other-tree', title: 'Separate checkout', worktree: { path: '/other', branch: 'other' } },
      { ...current, active: false, running: true, id: 'peer', title: 'Running peer' },
    ] } }));
    const peer = await screen.findByRole('button', { name: 'Running peer' });
    expect(screen.queryByRole('button', { name: 'Separate checkout' })).toBeNull();
    fireEvent.click(peer);
    expect(port.postMessage).toHaveBeenCalledWith({ type: 'session.select', sessionId: 'peer' });
    expect(port.postMessage.mock.calls.some(([message]) => message.type === 'turn.send')).toBe(false);
  });

  it('opens the session menu from the active session title in the header', async () => {
    const user = userEvent.setup();
    const port = mountChat();
    receive(snapshot({
      turn: { turnId, status: 'completed' },
      sessions: { status: 'ready', items: [
        { id: sessionId, title: 'Current session', messageCount: 1, modifiedTime: '2026-09-21T00:00:00.000Z', active: true, isFavorite: false },
        { id: 'older-session', title: 'Older chat', messageCount: 2, modifiedTime: '2026-09-20T00:00:00.000Z', active: false, isFavorite: false },
      ] },
    }));
    const trigger = await screen.findByRole('button', { name: 'Current session · Sessions' });
    await user.click(trigger);
    const dialog = await screen.findByRole('dialog', { name: 'Session history' });
    await user.click(within(dialog).getByRole('button', { name: 'Older chat' }));
    expect(port.postMessage).toHaveBeenCalledWith({ type: 'session.select', sessionId: 'older-session' });
  });
});
