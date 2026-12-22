import { describe, expect, it } from 'vitest';
import {
  activityGroupBy,
  summarizeActivityGroup,
  type GroupCandidatePart,
} from './activityGrouping';
import { currentProcessWaiting, presentActivity } from './activityPresentation';

const tool = (
  name = 'Read',
  status = 'completed',
  extra: Record<string, unknown> = {},
): GroupCandidatePart => ({
  type: 'tool-call',
  toolName: name,
  providerMetadata: {
    droidvisx: {
      action: `Run ${name}`,
      status,
      progressCount: 0,
      latestUpdateKind: null,
      target: 'app.ts',
      ...extra,
    },
  },
});
const thinking = (status = 'running'): GroupCandidatePart => ({
  type: 'reasoning',
  text: '',
  status: { type: status },
});
const present = (
  members: readonly GroupCandidatePart[],
  overrides: Partial<Parameters<typeof presentActivity>[0]> = {},
) =>
  presentActivity({
    members,
    messageRunning: false,
    tail: true,
    incomplete: null,
    turnId: 'turn-1',
    waiting: null,
    ...overrides,
  });

describe('Activity state and grouping', () => {
  it('names browser actions in old records and keeps their failures visible in the settled summary', () => {
    const snapshot = tool('browser_snapshot', 'completed', { action: 'Verified the interface', target: undefined });
    const click = tool('browser_click', 'running', { action: 'Verified the interface', target: undefined });
    expect(present([snapshot, click], { messageRunning: true })).toMatchObject({
      action: 'Click element', target: null, running: true, summary: 'Inspect page, Click element',
    });
    const failed = tool('browser_click', 'failed', { action: 'Verified the interface', target: undefined });
    expect(present([snapshot, failed])).toMatchObject({
      action: '2 operations', facts: ['1 failed'], running: false,
    });
  });

  it('includes commands and unknown tools in mixed activity summaries', () => {
    const result = present([tool('Read'), tool('Execute', 'completed', { action: 'Ran a local command' }),
      tool('mcp__design__measure_layout', 'completed', { action: undefined })]);
    expect(result.summary).toBe('1 read, ran 1 command, Measure layout');
    expect(result.action).toBe('3 operations');
  });

  it('retains specific actions extracted from browser input in the group summary', () => {
    const result = present([
      tool('browser_action', 'completed', { action: 'Click element' }),
      tool('browser_action', 'completed', { action: 'Click element' }),
      tool('browser_action', 'completed', { action: 'Scroll page' }),
    ]);
    expect(result.summary).toBe('Click element × 2, Scroll page');
  });

  it('counts repeated Read calls rather than guessed distinct files and keeps grouping boundaries', () => {
    const parts = [
      thinking('complete'),
      tool('Read', 'completed', { filePath: 'app.ts' }),
      tool('Read', 'completed', { filePath: 'app.ts' }),
      tool('Grep'),
    ];
    expect(summarizeActivityGroup(parts)).toMatchObject({
      toolCount: 3,
      countsLabel: '2 reads, 1 search',
    });
    expect(activityGroupBy(parts[0]!)).toBe(
      activityGroupBy({ ...parts[0]!, text: 'More thinking' }),
    );
    for (const part of [
      { type: 'text' },
      { type: 'image' },
      { type: 'data' },
      tool('Execute'),
      tool('Edit'),
      tool('AskUser'),
      tool('Task'),
    ]) {
      expect(activityGroupBy(part)).toBeNull();
    }
    expect(present(parts).action).toBe('2 reads, 1 search');
  });

  it('scopes pending interactions to the current session and active turn', () => {
    const waiting = currentProcessWaiting(
      'session-1',
      { turnId: 'turn-1', status: 'streaming' },
      [
        { sessionId: 'other', turnId: 'turn-1', request: { kind: 'ask-user' } },
        { sessionId: 'session-1', turnId: 'old-turn', request: { kind: 'ask-user' } },
        { sessionId: 'session-1', turnId: 'turn-1', request: { kind: 'permission' } },
      ],
    );
    expect(waiting).toEqual({ turnId: 'turn-1', permissions: 1, questions: 0 });
    expect(present([tool()], { messageRunning: true, waiting })).toMatchObject({
      action: 'Waiting for confirmation',
      running: false,
    });
    expect(present([tool()], { messageRunning: true, waiting, tail: false }).action).toBe(
      '1 read',
    );
    expect(
      present([tool()], { messageRunning: true, waiting, turnId: 'old-turn' }).action,
    ).toBe('Processing');
    expect(
      currentProcessWaiting('session-1', { turnId: 'turn-1', status: 'stopping' }, [
        { sessionId: 'session-1', turnId: 'turn-1', request: { kind: 'permission' } },
      ]),
    ).toBeNull();
  });

  it('keeps parallel tools visible while waiting for an answer without claiming the whole group paused', () => {
    const view = present([tool('Read', 'running'), tool('Grep', 'running')], {
      messageRunning: true,
      waiting: { turnId: 'turn-1', permissions: 0, questions: 1 },
    });
    expect(view).toMatchObject({
      action: 'Waiting for answer',
      running: true,
      target: null,
    });
    expect(view.facts).toContain('2 tools running');
  });

  it('uses actual active thinking and neutral processing instead of inferring a model wait', () => {
    expect(present([thinking()], { messageRunning: true }).action).toBe('Thinking');
    expect(present([thinking('complete'), tool()], { messageRunning: true }).action).toBe(
      'Processing',
    );
    expect(present([tool('Read', 'running')], { messageRunning: true })).toMatchObject({
      action: 'Run Read',
      target: 'app.ts',
      running: true,
    });
  });

  it('preserves failure, stop and snippet truncation facts after completion and stops animation', () => {
    const view = present([
      tool('Read', 'failed'),
      tool('Grep', 'completed', {
        resultPreview: {
          availability: 'available',
          text: 'some matches',
          source: { tool: 'Grep', path: '.', callId: 'grep-1' },
          truncated: true,
        },
      }),
    ]);
    expect(view.action).toBe('1 read, 1 search');
    expect(view.facts).toEqual(['1 failed']);
    expect(view.detailFacts).toEqual(['1 result truncated']);
    const stopped = present([tool('Read', 'running')], { incomplete: 'cancelled' });
    expect(stopped.running).toBe(false);
    expect(stopped.facts).toContain('stopped');
  });

  it('compacts shimmer file paths while retaining full paths in titles', () => {
    const view = present([tool('Read', 'running', { filePath: 'src/webview-v2/chat/ChatApp.tsx', target: 'src/webview-v2/chat/ChatApp.tsx' })], {
      messageRunning: true,
    });
    expect(view).toMatchObject({
      target: 'ChatApp.tsx',
      targetTitle: 'src/webview-v2/chat/ChatApp.tsx',
      latestTarget: 'ChatApp.tsx',
      latestTargetTitle: 'src/webview-v2/chat/ChatApp.tsx',
    });
  });

  it('surfaces explicit reasoning step headings while keeping unheaded prose inside Thinking', () => {
    const headingView = present(
      [{ type: 'reasoning', text: '**Planning**\nChecking edge cases\n\n**Inspecting table streaming**', status: { type: 'running' } }],
      { messageRunning: true },
    );
    expect(headingView).toMatchObject({
      action: 'Thinking',
      target: 'Inspecting table streaming',
      targetTitle: 'Inspecting table streaming',
      latestTarget: 'Inspecting table streaming',
      targetTone: 'thought',
    });

    const stillHeadingView = present(
      [{ type: 'reasoning', text: '**Still checking `markdownStream.ts`', status: { type: 'running' } }],
      { messageRunning: true },
    );
    expect(stillHeadingView).toMatchObject({
      action: 'Thinking',
      target: 'Checking markdownStream.ts',
      targetTone: 'thought',
    });

    const proseView = present(
      [{ type: 'reasoning', text: 'Plain unheaded reasoning body.', status: { type: 'running' } }],
      { messageRunning: true },
    );
    expect(proseView).toMatchObject({
      action: 'Thinking',
      target: null,
      latestTarget: null,
    });
  });

  it('aggregates positive member durations into durationMs and leaves missing durations null', () => {
    const withoutDuration = present([
      { type: 'reasoning', text: 'Inspecting host contract.', status: { type: 'complete' } },
      { type: 'tool-Read', toolCallId: 'read-1', input: { file_path: 'a.ts' }, state: 'output-available' },
    ]);
    expect(withoutDuration.durationMs).toBeNull();

    const withDuration = present([
      {
        type: 'reasoning',
        text: 'Tracing protocol boundary.',
        status: { type: 'complete' },
        providerMetadata: { droidvisx: { durationMs: 2_400 } },
      },
      {
        type: 'tool-Read',
        toolCallId: 'read-2',
        input: { file_path: 'b.ts' },
        state: 'output-available',
        providerMetadata: { droidvisx: { durationMs: 600 } },
      },
      {
        type: 'reasoning',
        text: 'Finalizing check.',
        status: { type: 'complete' },
        providerMetadata: { droidvisx: { durationMs: 3_400 } },
      },
    ]);
    expect(withDuration.durationMs).toBe(6_400);
  });
});
