import { BRIDGE_PROTOCOL_VERSION } from '../../../shared/bridgeMessages';
import { MANAGEMENT_VERSION, parseManagementRequest, type ManagementPage } from '../../../shared/protocol/managementPageProtocol';
import { parseModelsRequest } from '../../../shared/protocol/modelManagerProtocol';
import { MODEL_SOURCE_VERSION } from '../../../shared/protocol/modelSourceProtocol';
import { parseClipboardWrite } from '../../../shared/protocol/clipboardProtocol';
import { isStrictRecord } from '../../../shared/validation/strictValidation';
import { getStudioScenario } from '../scenarios';
import { createPanelPreview } from '../panelPreview';
import type { StudioConfig } from '../studioRuntime';
import { createMissionSetupPreview, previewSettings, reviewFilePatches, reviewScope } from './fixtures';
import { createPreviewModelsHandler } from './modelsPreview';
import { createReplyPlayback } from './replyPlayback';
import { createReviewPlayback } from './reviewPlayback';
import { MISSION_BRIDGE_PROTOCOL_VERSION, parseMissionWebviewMessage } from '../../../shared/protocol/missionProtocol';
import { MISSION_CONTROL_PANEL_PROTOCOL_VERSION } from '../../../shared/protocol/missionControlPanelProtocol';
import { parseMissionControlSetupWebviewMessage, type MissionControlSetupSnapshotMessage } from '../../../shared/protocol/missionControlSetupProtocol';

export const PREVIEW_NOTICE = 'Preview only: this action was not executed. No backend is connected.';
export const PREVIEW_VIEWS = ['chat', 'management', 'models', 'mission', 'viewer', 'review', 'btw'] as const;
export type PreviewView = typeof PREVIEW_VIEWS[number];
export function isPreviewView(value: unknown): value is PreviewView {
  return PREVIEW_VIEWS.some(view => view === value);
}

/** In-memory fixture port. There is deliberately no live transport or persisted Host identity. */
export function createPreviewRuntime(config: StudioConfig, callbacks: {
  notice(message: string): void;
  navigate(view: PreviewView, page?: ManagementPage): void;
}) {
  let persistedState: unknown = {};
  let sequence = 0;
  let disposed = false;
  let epoch = 0;
  let landingPage: ManagementPage = 'general';
  const listeners = new Set<(message: unknown) => void>();
  const messages = getStudioScenario(config.scenario).build(() => ++sequence);
  const snapshot = messages.find(message => message.type === 'host.snapshot')!;
  const panels = createPanelPreview(config);
  const settings = previewSettings(config);
  let currentTheme = config.theme;
  let currentSettings = snapshot.settings;
  let missionSetup: MissionControlSetupSnapshotMessage | null = null;
  const emit = (message: unknown, valid: () => boolean = () => true): void => {
    const current = epoch;
    queueMicrotask(() => {
      if (disposed || current !== epoch || !valid()) return;
      for (const listener of listeners) listener(message);
      window.dispatchEvent(new MessageEvent('message', { data: message }));
    });
  };
  const block = () => callbacks.notice(PREVIEW_NOTICE);
  const modelsPreview = createPreviewModelsHandler({
    previewNotice: PREVIEW_NOTICE, block, notice: callbacks.notice, emit,
  });
  const playback = createReplyPlayback(messages, () => ++sequence, emit);
  const reviewModels = settings.reviewQuestion.models.map(({ id, label }) => ({ id, label }));
  const preferredReviewModel = settings.reviewQuestion.modelId ?? settings.reviewQuestion.inheritedModelId;
  const reviewPlayback = createReviewPlayback(reviewModels,
    reviewModels.find(model => model.id === preferredReviewModel)?.id ?? reviewModels[0]?.id ?? null,
    config.scenario === 'failure', emit);
  const replay = () => {
    epoch++;
    persistedState = {};
    missionSetup = null;
    currentTheme = config.theme;
    currentSettings = snapshot.settings;
    modelsPreview.reset();
    reviewPlayback.reset();
    playback.reset();
  };
  const postMessage = (value: unknown): void => {
    if (disposed || !isStrictRecord(value) || typeof value.type !== 'string') return;
    const request = value;
    if (reviewPlayback.handle(request)) return;
    if (playback.handle(request)) return;
    const management = parseManagementRequest(request);
    if (management) {
      const kind = management.action.kind;
      const result = { type: 'management.result', version: MANAGEMENT_VERSION, requestId: management.requestId };
      if (kind === 'ready' || kind === 'settings.read') {
        emit({ ...result, ok: true, settings });
        if (kind === 'ready') emit({ type: 'management.navigate', version: MANAGEMENT_VERSION, page: landingPage });
      } else if (kind === 'sessions.list') emit({ ...result, ok: true, sessions: [
        {
          id: 'preview-session-active',
          title: 'Scenario Studio · Tern UI refinement',
          cwd: '/preview/droid-for-vscode',
          kind: 'chat',
          modifiedTime: new Date(Date.now() - 8 * 60_000).toISOString(),
          messageCount: Math.max(12, snapshot.transcript.length),
          favorite: true,
          archived: false,
          currentFolder: true,
          active: true,
        },
        {
          id: 'preview-session-arch',
          title: 'Review bridge validation & diff hunk dividers',
          cwd: '/preview/droid-for-vscode',
          kind: 'chat',
          modifiedTime: new Date(Date.now() - 95 * 60_000).toISOString(),
          messageCount: 24,
          favorite: false,
          archived: false,
          currentFolder: true,
          active: false,
        },
        {
          id: 'preview-session-exec',
          title: 'pnpm run typecheck && vitest --run',
          cwd: '/preview/droid-for-vscode',
          kind: 'exec',
          modifiedTime: new Date(Date.now() - 5 * 3600_000).toISOString(),
          messageCount: 6,
          favorite: false,
          archived: false,
          currentFolder: true,
          active: false,
        },
        {
          id: 'preview-session-glass',
          title: 'Calibrate frosted glass contrast across Dark and Light',
          cwd: '/preview/design-tokens',
          kind: 'chat',
          modifiedTime: new Date(Date.now() - 2 * 86400_000).toISOString(),
          messageCount: 18,
          favorite: true,
          archived: false,
          currentFolder: false,
          active: false,
        },
      ], nextCursor: null });
      else if (kind === 'missions.list') emit({ ...result, ok: true, missions: [
        {
          catalogId: 'mission-preview-ui',
          title: 'Refactor settings lists and overlay glass surfaces',
          lifecycle: 'running',
          workspaceLabel: 'droid-for-vscode',
          computerLabel: 'Workstation',
          progress: { completed: 3, total: 5 },
          createdAt: '2026-12-22T02:15:00.000Z',
          updatedAt: '2026-12-22T07:45:00.000Z',
          elapsedMs: 1_840_000,
          attached: true,
        },
        {
          catalogId: 'mission-preview-diff',
          title: 'Unify Review workbench typography and hunk separators',
          lifecycle: 'paused',
          workspaceLabel: 'chat-ui',
          computerLabel: 'Workstation',
          progress: { completed: 2, total: 6 },
          createdAt: '2026-12-21T16:40:00.000Z',
          updatedAt: '2026-12-21T18:10:00.000Z',
          elapsedMs: 920_000,
          attached: false,
        },
        {
          catalogId: 'mission-preview-tests',
          title: 'Migrate shared Radix segmented controls and tabs',
          lifecycle: 'completed',
          workspaceLabel: 'droid-for-vscode',
          computerLabel: 'Build Agent',
          progress: { completed: 4, total: 4 },
          createdAt: '2026-12-20T09:05:00.000Z',
          updatedAt: '2026-12-20T10:12:00.000Z',
          elapsedMs: 4_020_000,
          attached: false,
        },
      ] });
      else if (kind === 'automations.list') emit({ ...result, ok: true, automations: [
        {
          id: 'auto-typecheck',
          revision: '1'.repeat(64),
          name: 'Morning typecheck & budget sweep',
          description: 'Run tsc, file line budgets, and report any regressions.',
          prompt: 'Run pnpm run typecheck and pnpm run lint:budgets across all packages.',
          schedule: '0 1 * * *',
          model: '',
          reasoningEffort: '',
          workingDirectory: '/preview/droid-for-vscode',
          targetSessionId: null,
          status: 'active',
          valid: true,
          nextRunAt: '2026-12-23T01:00:00.000Z',
          lastRunAt: '2026-12-22T01:00:00.000Z',
          lastRunStatus: 'success',
          editable: true,
          blockedReason: null,
        },
        {
          id: 'auto-diff-summary',
          revision: '2'.repeat(64),
          name: 'PR diff risk summary',
          description: 'Summarize open diff hunks and test coverage in the fixed target thread.',
          prompt: 'Review uncommitted changes and summarize risk areas cleanly.',
          schedule: '30 10 * * 1',
          model: '',
          reasoningEffort: 'high',
          workingDirectory: '/preview/droid-for-vscode',
          targetSessionId: '11111111-1111-4111-8111-111111111111',
          status: 'running',
          valid: true,
          nextRunAt: '2026-12-28T10:30:00.000Z',
          lastRunAt: '2026-12-22T07:40:00.000Z',
          lastRunStatus: 'running',
          editable: true,
          blockedReason: null,
        },
        {
          id: 'auto-deps-audit',
          revision: '3'.repeat(64),
          name: 'Weekly dependency audit',
          description: 'Inspect outdated workspace packages and summarize changelogs.',
          prompt: 'Check pnpm outdated without modifying lockfiles.',
          schedule: '0 2 * * 5',
          model: '',
          reasoningEffort: '',
          workingDirectory: '',
          targetSessionId: null,
          status: 'paused',
          valid: true,
          nextRunAt: null,
          lastRunAt: '2026-12-18T02:00:00.000Z',
          lastRunStatus: 'success',
          editable: true,
          blockedReason: null,
        },
      ] });
      else if (kind === 'automations.history') emit({
        ...result,
        ok: true,
        automationHistory: {
          id: management.action.id,
          offset: management.action.offset,
          total: 2,
          runs: [
            {
              id: 'run-preview-1',
              status: 'success',
              type: 'run',
              startedAt: '2026-12-22T01:00:00.000Z',
              completedAt: '2026-12-22T01:00:42.000Z',
              error: null,
              modelFallback: null,
              durationMs: 42_000,
              sessionId: '11111111-1111-4111-8111-111111111111',
              delivery: { status: 'delivered', reason: null },
              originalRunId: null,
              isRetry: false,
            },
            {
              id: 'run-preview-0',
              status: 'success',
              type: 'create',
              startedAt: '2026-12-20T09:15:00.000Z',
              completedAt: '2026-12-20T09:15:04.000Z',
              error: null,
              modelFallback: null,
              durationMs: 4_000,
              sessionId: null,
              delivery: null,
              originalRunId: null,
              isRetry: false,
            },
          ],
        },
      });
      else if (kind === 'defaults.read') emit({
        ...result,
        ok: true,
        defaults: {
          values: {
            modelId: 'factory/gpt-5.6',
            reasoningEffort: 'high',
            interactionMode: 'auto',
            autonomyLevel: 'medium',
            specModeModelId: null,
            specModeReasoningEffort: null,
            specSaveDir: null,
            compactionTokenLimit: 160000,
            compactionModel: 'factory/gpt-5.6',
            compactionThresholdCheckEnabled: true,
            subagentAutonomyLevel: 'inherit',
            missionOrchestratorModel: null,
            missionOrchestratorReasoningEffort: null,
            'missionModelSettings.workerModel': 'factory/gpt-5.6',
            'missionModelSettings.workerReasoningEffort': 'high',
            'missionModelSettings.validationWorkerModel': 'factory/claude-opus-4-6',
            'missionModelSettings.validationWorkerReasoningEffort': 'medium',
            'missionModelSettings.skipScrutiny': false,
            'missionModelSettings.skipUserTesting': false,
          },
          models: settings.reviewQuestion.models.map(m => ({ id: m.id, label: m.label, reasoning: ['low', 'medium', 'high'], defaultReasoning: 'high' })),
          locked: {},
          autonomyLevels: ['off', 'low', 'medium', 'high'],
          specDirectories: [{ label: '.factory/specs', value: '.factory/specs' }],
        },
      });
      else if (kind === 'account.read') emit({ ...result, ok: false,
        account: { status: 'unavailable', message: 'Offline preview · no account connected.' } });
      else if (kind === 'session.view') {
        emit({ ...result, ok: true, message: 'Opened the fixed example, not a saved session.' });
        callbacks.navigate('viewer');
      } else {
        block();
        emit({ ...result, ok: false, message: PREVIEW_NOTICE });
      }
      return;
    }
    const modelRequest = parseModelsRequest(request);
    if (modelRequest) {
      modelsPreview.handle(modelRequest.requestId, modelRequest.action);
      return;
    }
    const missionRequest = parseMissionWebviewMessage(request);
    if (missionRequest?.type === 'mission.panel.open' || missionRequest?.type === 'mission.dismissSetup') {
      const setup = missionRequest.type === 'mission.panel.open' && missionRequest.target === 'setup';
      emit({ type: 'missionControl.route', protocolVersion: MISSION_CONTROL_PANEL_PROTOCOL_VERSION, route: setup ? 'new-mission' : 'catalog' });
      if (setup) {
        missionSetup = createMissionSetupPreview(settings, ++sequence, missionRequest.task);
        emit(missionSetup);
        callbacks.notice('Offline Mission setup preview. Draft changes stay in this tab; Start Mission is not connected.');
      } else {
        missionSetup = null;
        if (missionRequest.type === 'mission.panel.open') callbacks.navigate('mission');
      }
      return;
    }
    const draftUpdate = parseMissionControlSetupWebviewMessage(request);
    if (draftUpdate?.type === 'missionControl.setup.update' && missionSetup) {
      if (draftUpdate.setupRevision === missionSetup.setupRevision &&
        draftUpdate.workspaceAuthorityRevision === missionSetup.workspaceAuthorityRevision &&
        draftUpdate.chatOwnerRevision === missionSetup.chatOwnerRevision) {
        missionSetup = { ...missionSetup, draft: draftUpdate.draft, setupRevision: missionSetup.setupRevision + 1, sequence: ++sequence };
      }
      emit(missionSetup);
      return;
    }
    if (missionRequest?.type === 'mission.start') {
      block();
      emit({ type: 'mission.controlResult', protocolVersion: MISSION_BRIDGE_PROTOCOL_VERSION,
        sequence: ++sequence, scope: 'selected-chat', requestId: missionRequest.requestId,
        action: 'start', status: 'rejected', rejectionCode: 'unavailable' });
      return;
    }
    switch (request.type) {
      case 'webview.ready':
        if (request.protocolVersion === BRIDGE_PROTOCOL_VERSION) replay();
        return;
      case 'webview.diagnostic':
      case 'webview.state-applied':
        return;
      case 'ui.locale.read':
        emit({ type: 'ui.locale', preference: 'en', resolved: 'en' });
        return;
      case 'ui.modelSource.read':
      case 'ui.modelSource.set':
        emit({ type: 'ui.modelSource.state', version: MODEL_SOURCE_VERSION,
          mode: request.type === 'ui.modelSource.set' ? request.mode : 'mixed' });
        if (request.type === 'ui.modelSource.set') callbacks.notice('Model filter changed locally for this preview only.');
        return;
      case 'ui.theme.set': {
        const preference = request.preference;
        if (preference === 'auto' || preference === 'light' || preference === 'dark') {
          currentTheme = preference;
        }
        const resolved = currentTheme === 'light' ? 'light' : 'dark';
        emit({ type: 'ui.theme', preference: currentTheme, resolved });
        callbacks.notice('Theme changed locally for this preview only.');
        return;
      }
      case 'session.setting.update': {
        const field = request.field;
        const allowedFields = [
          'interactionMode',
          'autonomyLevel',
          'modelId',
          'reasoningEffort',
          'specModeModelId',
          'specModeReasoningEffort',
        ];
        if (currentSettings.status === 'ready' && typeof field === 'string' && allowedFields.includes(field)) {
          let nextValue = { ...currentSettings.value, [field]: request.value } as typeof currentSettings.value;
          if (field === 'modelId' && typeof request.value === 'string') {
            const catalogModel = snapshot.modelCatalog.status === 'ready'
              ? snapshot.modelCatalog.items.find((item) => item.id === request.value)
              : undefined;
            if (catalogModel && catalogModel.supportedReasoningEfforts.length > 0 && !catalogModel.supportedReasoningEfforts.includes(nextValue.reasoningEffort)) {
              nextValue = { ...nextValue, reasoningEffort: catalogModel.defaultReasoningEffort };
            }
          }
          currentSettings = { status: 'ready', value: nextValue };
          emit({ type: 'session.settings', sequence: ++sequence, sessionId: snapshot.sessionId, settings: currentSettings });
          callbacks.notice('Session setting changed locally for this preview only.');
          return;
        }
        block();
        emit({ type: 'session.settings', sequence: ++sequence, sessionId: snapshot.sessionId, settings: currentSettings });
        return;
      }
      case 'subagent.open':
        callbacks.notice('Opened simulated subagent viewer tab.');
        callbacks.navigate('viewer');
        return;
      case 'management.open':
        landingPage = request.page as ManagementPage;
        callbacks.navigate('management', landingPage);
        return;
      case 'models.open':
        callbacks.navigate('models');
        return;
      case 'review.panel.open':
        callbacks.navigate('review');
        return;
      case 'sessionViewer.ready':
      case 'missionControl.ready':
      case 'missionControl.catalog.request':
        panels.postMessage(request);
        return;
      case 'reviewPanel.ready':
        emit({ type: 'reviewPanel.context', sessionId: reviewScope.sessionId, latestTurnId: reviewScope.turnId,
          valid: true, operation: null, operationPath: reviewScope.files[0]!.path, toolUseId: 'preview-edit' });
        emit({ type: 'review.state', sequence: ++sequence, state: reviewScope });
        return;
      case 'reviewPanel.readFile': {
        const path = typeof request.path === 'string' ? request.path : '';
        const recordedOperations = Object.hasOwn(reviewFilePatches, path) ? reviewFilePatches[path]! : null;
        emit({ type: 'reviewPanel.file', requestId: request.requestId, reviewScopeId: reviewScope.reviewScopeId,
          path, version: 'preview-v1', patch: '', truncated: false,
          error: recordedOperations ? null : PREVIEW_NOTICE,
          recordedOperations: recordedOperations ?? [] });
        return;
      }
      case 'review.listBranches':
        emit({ type: 'review.branches', sequence: ++sequence, sessionId: reviewScope.sessionId,
          requestId: request.requestId, refs: [] });
        callbacks.notice('No Git repository is connected. Only the fixed recorded edit is available.');
        return;
      case 'review.open':
      case 'review.refresh':
        if (request.scopeKind === 'operations' || request.type === 'review.refresh') {
          emit({ type: 'review.state', sequence: ++sequence, state: reviewScope, requestId: request.requestId });
        } else {
          block();
          emit({ type: 'review.operationResult', sequence: ++sequence, sessionId: reviewScope.sessionId,
            reviewScopeId: reviewScope.reviewScopeId, requestId: request.requestId, operation: 'open',
            ok: false, message: PREVIEW_NOTICE });
        }
        return;
      case 'reviewPanel.openNative':
        block();
        emit({ type: 'reviewPanel.error', requestId: request.requestId, message: PREVIEW_NOTICE });
        return;
      case 'reviewPanel.gitStatus':
        emit({ type: 'git.status', sequence: ++sequence, sessionId: reviewScope.sessionId,
          turnId: reviewScope.turnId, branch: null, files: [], unavailableReason: 'no-repository' });
        return;
      case 'review.runAgentReview':
        block();
        emit({ type: 'review.agentReviewState', sequence: ++sequence, sessionId: reviewScope.sessionId,
          reviewScopeId: reviewScope.reviewScopeId, status: 'failed', message: PREVIEW_NOTICE });
        return;
      case 'codeReference.resolve':
        emit({ type: 'codeReference.result', requestId: request.requestId, reference: null });
        return;
      case 'clipboard.write': {
        const copy = parseClipboardWrite(request);
        if (!copy) return;
        if (!navigator.clipboard?.writeText) {
          block(); emit({ type: 'clipboard.result', requestId: copy.requestId, ok: false });
        } else void navigator.clipboard.writeText(copy.text).then(
          () => emit({ type: 'clipboard.result', requestId: copy.requestId, ok: true }),
          () => { block(); emit({ type: 'clipboard.result', requestId: copy.requestId, ok: false }); },
        );
        return;
      }
      default:
        block();
    }
  };
  return {
    getState: () => persistedState,
    setState: (state: unknown) => { persistedState = state; },
    postMessage, postManagement: postMessage, postModelSourceMessage: postMessage,
    subscribe(listener: (message: unknown) => void) { listeners.add(listener); return () => { listeners.delete(listener); }; },
    suspend() { epoch++; playback.cancel(); reviewPlayback.reset(); },
    dispose() { disposed = true; epoch++; playback.cancel(); reviewPlayback.reset(); listeners.clear(); },
    replay,
  };
}
