import {
  BRIDGE_PROTOCOL_VERSION,
  type ArchivedSessionSummary,
  type ConfirmedSessionSettings,
  type HostSnapshotMessage,
  type HostToWebviewMessage,
  type ModelCatalogItem,
  type SessionSummary,
  type WebviewToHostMessage,
} from '../../shared/bridgeMessages';
import { type ThemePreference } from '../../shared/protocol/shell';
import {
  getStudioScenario,
  isStudioScenarioId,
  type StudioScenarioId,
} from './scenarios';

export const STUDIO_VIEWPORT_WIDTHS = [320, 400, 480, 760] as const;
export type StudioViewportWidth = (typeof STUDIO_VIEWPORT_WIDTHS)[number];

export interface StudioConfig {
  readonly scenario: StudioScenarioId;
  readonly theme: ThemePreference;
  readonly width: StudioViewportWidth;
}

export interface StudioApi {
  readonly getState: () => StudioConfig;
  readonly setScenario: (scenario: StudioScenarioId) => void;
  readonly setTheme: (theme: ThemePreference) => void;
  readonly setWidth: (width: StudioViewportWidth) => void;
  readonly reset: () => void;
}

export interface StudioRuntime {
  getState(): unknown;
  setState(state: unknown): void;
  postMessage(message: WebviewToHostMessage): void;
  getConfig(): StudioConfig;
  configure(config: StudioConfig, resetState?: boolean): void;
  replay(): void;
  emit(message: HostToWebviewMessage): void;
}

interface StudioRuntimeOptions {
  readonly onPostMessage?: (
    message: WebviewToHostMessage,
    emit: (message: HostToWebviewMessage) => void,
  ) => void;
}

const DEFAULT_CONFIG: StudioConfig = {
  scenario: 'full-workflow',
  theme: 'auto',
  width: 480,
};

export function parseStudioConfig(search: string): StudioConfig {
  const params = new URLSearchParams(search);
  const scenarioValue = params.get('scenario');
  const themeValue = params.get('theme');
  const widthValue = Number(params.get('width'));
  return {
    scenario:
      scenarioValue !== null && isStudioScenarioId(scenarioValue)
        ? scenarioValue
        : params.has('longHistory')
          ? 'long-history'
          : DEFAULT_CONFIG.scenario,
    theme:
      themeValue === 'light' || themeValue === 'dark' || themeValue === 'auto'
        ? themeValue
        : DEFAULT_CONFIG.theme,
    width: isStudioViewportWidth(widthValue) ? widthValue : DEFAULT_CONFIG.width,
  };
}

export function writeStudioConfig(config: StudioConfig): void {
  const url = new URL(window.location.href);
  url.searchParams.set('scenario', config.scenario);
  url.searchParams.set('theme', config.theme);
  url.searchParams.set('width', String(config.width));
  url.searchParams.delete('longHistory');
  window.history.replaceState(null, '', url);
}

export function createStudioRuntime(
  initialConfig: StudioConfig,
  options: StudioRuntimeOptions = {},
): StudioRuntime {
  let config = initialConfig;
  let persistedState: unknown = {};
  let sequence = 0;
  let lastSnapshot: HostSnapshotMessage | null = null;
  let currentSessionId: string | null = null;
  let currentSessions: SessionSummary[] = [];
  const defaultArchived = (): ArchivedSessionSummary[] => [
    {
      id: 'studio-archived-1',
      title: 'Legacy sidebar audit',
      modifiedTime: '2026-08-20T16:15:00.000Z',
      archivedTime: '2026-08-20T16:15:00.000Z',
    },
  ];
  let archivedSessions: ArchivedSessionSummary[] = defaultArchived();
  let currentSettings: ConfirmedSessionSettings | null = null;
  let currentCatalog: readonly ModelCatalogItem[] = [];
  const timers = new Set<number>();

  const clearScheduled = (): void => {
    for (const timer of timers) {
      window.clearTimeout(timer);
    }
    timers.clear();
  };

  const emit = (message: HostToWebviewMessage): void => {
    const timer = window.setTimeout(() => {
      timers.delete(timer);
      window.dispatchEvent(new MessageEvent('message', { data: message }));
    });
    timers.add(timer);
  };

  const emitSessionsSnapshot = (): void => {
    if (lastSnapshot === null) return;
    lastSnapshot = {
      ...lastSnapshot,
      sequence: sequence++,
      conversationId: currentSessionId,
      sessionId: currentSessionId,
      sessions: { status: 'ready', items: currentSessions },
      ...(currentSettings !== null ? { settings: { status: 'ready', value: currentSettings } } : {}),
    };
    emit(lastSnapshot);
  };

  const emitTheme = (): void => {
    const resolved = config.theme === 'light' ? 'light' : 'dark';
    document.documentElement.dataset.dvxTheme = resolved;
    document.documentElement.dataset.dvxThemePreference = config.theme;
    document.body.classList.toggle('vscode-light', resolved === 'light');
    document.body.classList.toggle('vscode-dark', resolved === 'dark');
    emit({
      type: 'ui.theme',
      preference: config.theme,
      resolved,
    });
  };

  const replay = (): void => {
    clearScheduled();
    sequence = 0;
    archivedSessions = defaultArchived();
    emitTheme();
    const scenario = getStudioScenario(config.scenario);
    let hasArchivedEvent = false;
    for (const message of scenario.build(() => sequence++)) {
      if (message.type === 'host.snapshot') {
        lastSnapshot = message;
        currentSessionId = message.sessionId;
        currentSessions = [...message.sessions.items];
        currentSettings = message.settings.value;
        currentCatalog = message.modelCatalog.status === 'ready' ? message.modelCatalog.items : [];
      }
      if (message.type === 'session.archived') {
        hasArchivedEvent = true;
        archivedSessions = [...message.archived.items];
      }
      emit(message);
    }
    if (!hasArchivedEvent) {
      emit({ type: 'session.archived', sequence: sequence++, archived: { status: 'ready', items: archivedSessions } });
    }
  };

  const runtime: StudioRuntime = {
    getState: () => persistedState,
    setState: (state) => {
      persistedState = state;
    },
    postMessage: (message) => {
      if (
        message.type === 'webview.ready' &&
        message.protocolVersion === BRIDGE_PROTOCOL_VERSION
      ) {
        replay();
        return;
      }
      if (message.type === 'ui.theme.set') {
        config = { ...config, theme: message.preference };
        emitTheme();
        return;
      }
      if (message.type === 'runtime.retry') {
        replay();
        return;
      }
      if (message.type === 'session.setting.update' && currentSettings !== null && currentSessionId !== null) {
        let next = { ...currentSettings, [message.field]: message.value } as ConfirmedSessionSettings;
        if (message.field === 'modelId') {
          const model = currentCatalog.find((item) => item.id === message.value);
          if (model && model.supportedReasoningEfforts.length > 0 && !model.supportedReasoningEfforts.includes(next.reasoningEffort)) {
            next = { ...next, reasoningEffort: model.defaultReasoningEffort };
          }
        }
        currentSettings = next;
        if (lastSnapshot !== null) {
          lastSnapshot = { ...lastSnapshot, settings: { status: 'ready', value: next } };
        }
        emit({ type: 'session.settings', sessionId: currentSessionId, sequence: sequence++, settings: { status: 'ready', value: next } });
        return;
      }
      if (message.type === 'session.favorite') {
        currentSessions = currentSessions.map((item) => item.id === message.sessionId ? { ...item, isFavorite: message.favorite } : item);
        emitSessionsSnapshot();
        return;
      }
      if (message.type === 'session.rename') {
        currentSessions = currentSessions.map((item) => item.id === message.sessionId ? { ...item, title: message.title } : item);
        emitSessionsSnapshot();
        return;
      }
      if (message.type === 'session.archive') {
        const archivedItem = currentSessions.find((item) => item.id === message.sessionId);
        currentSessions = currentSessions.filter((item) => item.id !== message.sessionId);
        if (archivedItem) {
          archivedSessions = [
            {
              id: archivedItem.id,
              title: archivedItem.title,
              modifiedTime: archivedItem.modifiedTime,
              archivedTime: new Date().toISOString(),
            },
            ...archivedSessions,
          ];
        }
        emit({ type: 'session.archived', sequence: sequence++, archived: { status: 'ready', items: archivedSessions } });
        emitSessionsSnapshot();
        return;
      }
      if (message.type === 'sessions.archivedRefresh') {
        emit({ type: 'session.archived', sequence: sequence++, archived: { status: 'ready', items: archivedSessions } });
        return;
      }
      if (message.type === 'session.unarchive') {
        const restored = archivedSessions.find((item) => item.id === message.sessionId);
        archivedSessions = archivedSessions.filter((item) => item.id !== message.sessionId);
        if (restored) {
          currentSessions = [
            { id: restored.id, title: restored.title, messageCount: 6, modifiedTime: restored.modifiedTime, active: false, isFavorite: false },
            ...currentSessions,
          ];
        }
        emit({ type: 'session.archived', sequence: sequence++, archived: { status: 'ready', items: archivedSessions } });
        emitSessionsSnapshot();
        return;
      }
      if (message.type === 'worktree.createSession') {
        const nextId = `studio-worktree-${sequence + 1}`;
        currentSessionId = nextId;
        currentSessions = [
          {
            id: nextId,
            title: 'New worktree chat',
            messageCount: 0,
            modifiedTime: new Date().toISOString(),
            active: true,
            isFavorite: false,
            worktree: { path: `D:\\workspace\\wt-${sequence + 1}`, branch: `feat/wt-${sequence + 1}` },
          },
          ...currentSessions.map((item) => ({ ...item, active: false })),
        ];
        emitSessionsSnapshot();
        return;
      }
      if (message.type === 'session.select') {
        currentSessionId = message.sessionId;
        currentSessions = currentSessions.map((item) => ({ ...item, active: item.id === message.sessionId }));
        emitSessionsSnapshot();
        return;
      }
      if (message.type === 'session.new') {
        const nextId = `studio-session-${sequence + 1}`;
        currentSessionId = nextId;
        currentSessions = [
          { id: nextId, title: 'New chat', messageCount: 0, modifiedTime: new Date().toISOString(), active: true, isFavorite: false },
          ...currentSessions.map((item) => ({ ...item, active: false })),
        ];
        emitSessionsSnapshot();
        return;
      }
      if (message.type === 'session.search') {
        const normalized = message.query.trim().toLocaleLowerCase();
        const hits = currentSessions
          .filter((item) => item.title.toLocaleLowerCase().includes(normalized))
          .map((item) => ({ id: item.id, title: item.title, modifiedTime: item.modifiedTime, snippet: `Matched "${message.query.trim()}" in preview session.` }));
        emit({ type: 'session.searchResults', sequence: sequence++, search: { status: 'ready', query: message.query, items: hits } });
        return;
      }
      options.onPostMessage?.(message, emit);
    },
    getConfig: () => config,
    configure: (nextConfig, resetState = false) => {
      clearScheduled();
      config = nextConfig;
      if (resetState) {
        persistedState = {};
        sequence = 0;
      }
      emitTheme();
    },
    replay,
    emit,
  };
  runtime.configure(initialConfig);
  return runtime;
}

export function isStudioViewportWidth(value: number): value is StudioViewportWidth {
  return (STUDIO_VIEWPORT_WIDTHS as readonly number[]).includes(value);
}

export function assertStudioScenario(value: string): asserts value is StudioScenarioId {
  if (!isStudioScenarioId(value)) {
    throw new Error(`Unknown Droid Studio scenario: ${value}`);
  }
}

export function assertStudioTheme(value: string): asserts value is ThemePreference {
  if (value !== 'auto' && value !== 'light' && value !== 'dark') {
    throw new Error(`Unknown Droid Studio theme: ${value}`);
  }
}

export function assertStudioWidth(value: number): asserts value is StudioViewportWidth {
  if (!isStudioViewportWidth(value)) {
    throw new Error(`Unsupported Droid Studio width: ${value}`);
  }
}
