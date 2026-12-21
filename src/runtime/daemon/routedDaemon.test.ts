import { describe, expect, it, vi } from 'vitest';
import type { WindowDaemonPool } from './windowDaemonPool';
import { createRoutedDaemon } from './routedDaemon';

describe('persisted history routing', () => {
  it('reads every history page on metadata without discovering or loading a worker', async () => {
    const getMessages = vi.fn(async () => []);
    const resume = vi.fn();
    const entry = { connection: { droid: { sessions: { getMessages, resume } } } };
    const current = vi.fn(async () => entry);
    const forSession = vi.fn(async () => { throw new Error('worker discovery is forbidden for history'); });
    const pool = { current, forSession, onConnection: vi.fn(() => () => {}) };
    const api = createRoutedDaemon(pool as unknown as WindowDaemonPool);
    await api.sessions.getMessages('history-session', { limit: 100 });
    await api.sessions.getMessages('history-session', { limit: 100, cursor: 'page-1' });
    expect(getMessages.mock.calls).toEqual([
      ['history-session', { limit: 100 }], ['history-session', { limit: 100, cursor: 'page-1' }],
    ]);
    expect(forSession).not.toHaveBeenCalled();
    expect(resume).not.toHaveBeenCalled();
    api.disconnect();
  });

  it('propagates metadata history errors without retrying on a session worker', async () => {
    const failure = new Error('metadata history unavailable');
    const forSession = vi.fn();
    const pool = { current: vi.fn(async () => ({ connection: { droid: {
      sessions: { getMessages: vi.fn(async () => { throw failure; }) },
    } } })), forSession, onConnection: vi.fn(() => () => {}) };
    const api = createRoutedDaemon(pool as unknown as WindowDaemonPool);
    await expect(api.sessions.getMessages('history-session')).rejects.toBe(failure);
    expect(forSession).not.toHaveBeenCalled();
    api.disconnect();
  });
});

describe('btw fork routing', () => {
  it('keeps the fork on the main session daemon', async () => {
    const fork = vi.fn(async () => ({ newSessionId: 'fork-1' }));
    const entry = { connection: { droid: { sessions: { fork } } } };
    const forSession = vi.fn(async () => entry);
    const remember = vi.fn(async () => undefined);
    const pool = { forSession, remember, onConnection: vi.fn(() => () => {}) };
    const api = createRoutedDaemon(pool as unknown as WindowDaemonPool);
    await api.sessions.fork('main-1', {
      title: 'By the Way', tags: [{ name: 'btw-fork' }],
    });
    expect(forSession).toHaveBeenCalledWith('main-1');
    expect(remember).toHaveBeenCalledWith('fork-1', entry);
    api.disconnect();
  });

  it('does not claim other forks or invalid fork responses', async () => {
    const fork = vi.fn(async () => ({ newSessionId: '' }));
    const entry = { connection: { droid: { sessions: { fork } } } };
    const pool = {
      forSession: vi.fn(async () => entry),
      remember: vi.fn(async () => undefined),
      onConnection: vi.fn(() => () => {}),
    };
    const api = createRoutedDaemon(pool as unknown as WindowDaemonPool);
    await api.sessions.fork('main-1', { title: 'Branch' });
    await api.sessions.fork('main-1', { title: 'By the Way', tags: [{ name: 'btw-fork' }] });
    expect(pool.remember).not.toHaveBeenCalled();
    api.disconnect();
  });
});
