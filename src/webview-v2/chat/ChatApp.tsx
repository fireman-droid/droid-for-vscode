import { useI18n } from '@droidvisx/chat-ui/i18n';
import { renderMermaid } from '../content/mermaidRenderer';
import { ChatLayout } from '@droidvisx/chat-ui/chat/ChatLayout';
import type { TranscriptHandle } from '@droidvisx/chat-ui/chat/TranscriptView';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useStore } from 'zustand';
import { useShallow } from 'zustand/react/shallow';
import { Plus, Settings2 } from 'lucide-react';
import { createTurnId, type ChatPort } from '../host/chatIntent';
import type { ThemePreference } from '../../shared/protocol/shell';
import { useComposerFlow } from './composer/useComposerFlow';
import { useHostMessageFlow } from '../host/useHostMessageFlow';
import { useConversationTransition } from '../shell/conversationTransition';
import { Button } from '../ui/button';
import { Tooltip } from '../ui/overlays';
import { useWebviewTheme } from '../shell/theme';
import { createChatStore, selectChatShell } from './store';
import { LiveTranscript } from './Transcript';
import { useMessageActions } from './editing/useMessageActions';
import { InteractionPanel } from './InteractionPanel';
import { ComposerHud } from './ComposerHud';
import { QueueBar } from './QueueBar';
import { SessionMenu } from './SessionMenu';
import { useSessionActions } from './sessions/useSessionActions';
import { ComposerControls } from './ComposerControls';
import { useWorkspaceActions } from '../review/useWorkspaceActions';
import { useLocalImageSource } from './images/localImageSource';
import { ContentProvider } from '../content/context';
import { ToolActionsContext } from '../content/toolActions';
import { InlineDiffContext } from '../review/useInlineDiff';
import { SubagentActivityStoreContext, useSubagentPanelFlow } from './subagents/subagentPanelFlow';
import { useWorkingSubagents } from './subagents/useWorkingSubagents';
import { Composer } from './Composer';
import { MAX_TURN_TEXT_LENGTH } from '../../shared/protocol/bounds';
import { appendSelectionQuote } from '@droidvisx/chat-ui/chat/selectionQuote';
import { useBtwPanel } from './btw/useBtwPanel';
import { SideChatSheet } from './SideChatSheet';
import { SubagentPaneBody, SubagentPaneHeader } from './WorkingSubagents';
import { WorkspaceHubPopover } from './WorkspaceHubPopover';
import { getStatusMessage } from '../shell/statusMessage';
import { selectVisibleNotice } from '../host/transientDiagnostic';
import { TransientNotice } from './TransientNotice';
import { isFooterInteraction } from './interactions/interactionPlacement';
import { useMissionControl } from '../mission/useMissionControl';
import { normalizeMissionTaskText } from '../../shared/protocol/missionProtocol';
import { MissionWorkspace } from '../mission/MissionWorkspace';
import { SelectSessionContext } from './thread/messageContexts';
import { useAnswerScroll } from './useAnswerScroll';
import { ConversationWait, SessionRecovery } from './ConnectionFeedback';
import { ConnectionIssue } from './ConnectionIssue';
import { getWorkspaceSetup } from './WorkspaceSetup';
import { AppInfo } from './AppInfo';
import { useAgentChatNavigation } from './AgentNavigation';
import { ModelSourceProvider } from '../models/ModelSourceControl';
import type { ModelSourceRequest } from '../../shared/protocol/modelSourceProtocol';
import { getChatSurfaceCapabilities, type ChatSurfaceRole } from '../../shared/chatSurfacePolicy';

export function ChatApp({ port, role = 'main' }: { readonly port: ChatPort; readonly role?: ChatSurfaceRole }) {
  const { t } = useI18n();
  const [store] = useState(createChatStore);
  const transcript = useRef<TranscriptHandle>(null);
  // Stream text has its own subscriber; controls observe arrivals and domain state.
  useStore(store, useShallow(selectChatShell));
  const state = store.getState().state;
  const noticeOwner = JSON.stringify([state.conversationId, state.sessionId]);
  const [composerNotice, setComposerNotice] = useState<{ owner: string; text: string | null } | null>(null);
  const reportComposerNotice = useCallback((text: string | null) => setComposerNotice({ owner: noticeOwner, text }), [noticeOwner]);
  const composerNoticeText = composerNotice?.owner === noticeOwner ? composerNotice.text : null;
  const agentNavigation = useAgentChatNavigation(state.sessionId, port);
  const childChat = role === 'child';
  const capabilities = getChatSurfaceCapabilities(role);
  const getSequence = useCallback(() => store.getState().state.sequence, [store]);
  const dispatch = store.getState().dispatch;
  const persistTheme = useCallback((preference: ThemePreference) => {
    port.postMessage({ type: 'ui.theme.set', preference });
  }, [port]);
  const postModelSource = useCallback((message: ModelSourceRequest) => port.postMessage(message), [port]);
  const theme = useWebviewTheme(persistTheme);
  const workspace = useWorkspaceActions({ vscode: port, sessionId: state.sessionId, connectionStatus: state.connection.status, dispatch });
  const subagents = useSubagentPanelFlow(port, state.sessionId);
  useWorkingSubagents(state, subagents);
  const images = useLocalImageSource(port, state.sessionId, state.connection.status, state.localImages);
  const content = useMemo(() => ({
    workspaceRoot: state.workspaceRoot,
    theme: theme.resolved,
    renderDiagram: renderMermaid,
    images,
    actions: { openPath: workspace.handleOpenPath },
  }), [state.workspaceRoot, theme.resolved, images, workspace.handleOpenPath]);
  const inlineDiff = useMemo(() => ({
    port, sessionId: state.sessionId, connected: state.connection.status === 'connected',
  }), [port, state.sessionId, state.connection.status]);
  const toolActions = useMemo(() => state.sessionId !== null ? {
    openSubagent: subagents.inspectSubagent,
    ...(state.connection.status === 'connected' ? {
    openPath: workspace.handleOpenPath,
    openFileDiff: workspace.handleOpenFileDiff,
    openReviewTurn: (turnId: string) => port.postMessage({ type: 'review.panel.open', sessionId: state.sessionId!, scopeKind: 'turn', turnId }),
    openTerminalMirror: workspace.handleOpenTerminalMirror,
    } : {}),
  } : {}, [state.sessionId, state.connection.status, workspace.handleOpenPath, workspace.handleOpenFileDiff, workspace.handleOpenReviewTurn, workspace.handleOpenTerminalMirror, subagents.inspectSubagent]);
  const transition = useConversationTransition({
    sequence: state.sequence,
    getSequence,
    historyAvailable: state.historyStatus !== 'unavailable' && state.transcript.length > 0,
    sessionId: state.sessionId,
    connectionStatus: state.connection.status,
  });
  const [navigation, setNavigationState] = useState<{ page: string | null; id: number }>({ page: null, id: 0 });
  const setNavigation = useCallback((page: string | null) => {
    if (!capabilities.navigateSessions && page === 'sessions') return;
    setNavigationState((current) => ({ page, id: current.id + 1 }));
  }, [capabilities.navigateSessions]);
  const ideReconnecting = state.ide.status === 'reconnecting';
  const operationsBlocked = transition.blocking || ideReconnecting;
  const sessions = useSessionActions({
    vscode: port, sessionId: state.sessionId, connectionStatus: state.connection.status,
    transcript: state.transcript, conversationTransitionBlocking: operationsBlocked,
    beginConversationSwitch: transition.beginSwitch,
  });
  const compact = sessions.handleCompact;
  const btw = useBtwPanel(port, state.sessionId, { state: state.btw, available: state.btwAvailable, modelCatalog: state.modelCatalog,
    defaultReasoningEffort: state.settings.value?.interactionMode === 'spec'
      ? state.settings.value.specModeReasoningEffort ?? state.settings.value.reasoningEffort : state.settings.value?.reasoningEffort,
    defaultModelId: state.settings.value?.interactionMode === 'spec'
      ? state.settings.value.specModeModelId ?? state.settings.value.modelId : state.settings.value?.modelId });
  const openBtw = btw.openPanel;
  const askBtw = btw.ask;
  const routes = useMemo(() => ({
    blocked: operationsBlocked,
    compact,
    navigate: setNavigation,
    openBtw,
    askBtw,
    capabilities,
    beforeSend: () => transcript.current?.prepareForSend(),
  }), [operationsBlocked, compact, openBtw, askBtw, setNavigation, capabilities]);
  const composer = useComposerFlow(port, state, dispatch, routes);
  const currentComposer = useRef(composer);
  currentComposer.current = composer;
  const [quoteNotice, setQuoteNotice] = useState<string | null>(null);
  useEffect(() => setQuoteNotice(null), [composer.draft, state.sessionId]);
  const missionControl = useMissionControl(port, createTurnId);
  const openMission = useCallback(() => {
    const task = normalizeMissionTaskText(currentComposer.current.draft);
    missionControl({ type: 'mission.panel.open', target: 'setup', ...(task === undefined ? {} : { task }) });
  }, [missionControl]);
  const quoteIntoChat = useCallback((text: string) => {
    const current = currentComposer.current;
    const next = appendSelectionQuote(current.draft, text, MAX_TURN_TEXT_LENGTH);
    if (next === null) { setQuoteNotice('This selection is too long to add in full. Select less text or remove another quote.'); return; }
    setQuoteNotice(null);
    current.handleDraftChange(next);
    requestAnimationFrame(() => document.querySelector<HTMLTextAreaElement>('[data-composer-input]')?.focus({ preventScroll: true }));
  }, []);
  const messageActions = useMessageActions({
    vscode: port,
    sessionId: state.sessionId,
    connectionStatus: state.connection.status,
    conversationTransitionBlocking: operationsBlocked,
    interactionCount: state.interactions.length,
    turn: state.turn,
    transcript: state.transcript,
  });
  const answer = useAnswerScroll({ state, blocked: transition.blocking, transcript,
    onRespond: messageActions.handleAskUserRespond });
  const host = useHostMessageFlow(port, state, {
    dispatch,
    getSequence,
    observeTransitionMessage: transition.observeHostMessage,
    applyHostTheme: theme.applyHostTheme,
    appendCanvasDraft: composer.appendCanvasDraft,
    settleSend: composer.settleSend,
  });
  const running = state.turn?.status === 'submitting' || state.turn?.status === 'streaming';
  const turnBusy = running || state.turn?.status === 'stopping';
  const notice = selectVisibleNotice(host.transientDiagnostic, state.sessionId, state.turn?.turnId ?? null, turnBusy);
  const statusMessage = getStatusMessage(state, composer.draft);
  const idleStatus = statusMessage && !turnBusy && !ideReconnecting && state.connection.status === 'connected' && statusMessage !== state.connection.message
    ? statusMessage : null;
  const connectionFailed = state.connection.status === 'unavailable' && !getWorkspaceSetup(state.connection) && state.transcript.length > 0;
  const statusNotice = notice || idleStatus || composerNoticeText || connectionFailed ? <>
    {connectionFailed ? <ConnectionIssue connection={state.connection} activeTurn={turnBusy} /> : null}
    {notice ? <TransientNotice key={notice.sequence} diagnostic={notice} embedded /> : null}
    {idleStatus ? <p className="m-0">{t(idleStatus)}</p> : null}
    {composerNoticeText && composerNoticeText !== idleStatus ? <p className="m-0">{t(composerNoticeText)}</p> : null}
  </> : null;
  const sessionActionsDisabled = operationsBlocked || state.connection.status === 'connecting' || state.connection.status === 'idle' ||
    ((running || state.turn?.status === 'stopping') && !state.backgroundTurnsAvailable) || state.interactions.length > 0;
  const interaction = useMemo(() => <InteractionPanel requests={state.interactions} actions={{
    onPermission: messageActions.handlePermissionRespond,
    onAnswer: answer,
    onOpenPlan: (request) => port.postMessage({
      type: 'plan.document.open', sessionId: request.sessionId, turnId: request.turnId, requestId: request.request.requestId,
    }),
  }} />, [state.interactions, messageActions.handlePermissionRespond, answer, port]);
  const footerInteraction = isFooterInteraction(state.interactions[0]);
  const renderEditorSettings = useCallback((owner: string) => <ComposerControls editorOwner={owner} state={state} port={port} blocked={operationsBlocked}
    theme={theme.context} onMissionOpen={capabilities.openMission ? openMission : undefined} missionActive={capabilities.openMission && host.missionWorkspaceRoute === 'detail'} />,
  [state, port, operationsBlocked, theme.context, openMission, host.missionWorkspaceRoute, capabilities.openMission]);
  const activeSession = state.sessions.items.find((item) => item.id === state.sessionId)
    ?? (state.sessionId === null ? undefined : state.sessions.items.find((item) => item.active));
  const activeSessionTitle = activeSession?.title.trim() || t("New chat");
  const runningPeer = capabilities.navigateSessions && activeSession && state.connection.status === 'connected' &&
    (!turnBusy || state.turn?.status === 'submitting')
    ? state.sessions.items.find(item => item.running && item.id !== state.sessionId && item.worktree?.path === activeSession.worktree?.path)
    : undefined;
  const workspaceHub = capabilities.navigateSessions || !childChat ? (
    <WorkspaceHubPopover
      state={state}
      port={port}
      subagents={subagents}
      agentNavigation={agentNavigation?.parentSessionId === state.sessionId ? agentNavigation : null}
      onOpenMission={capabilities.openMission ? openMission : undefined}
      onOpenBtw={state.btwAvailable ? openBtw : undefined}
      disabled={operationsBlocked}
    />
  ) : null;
  return (
    <ModelSourceProvider postMessage={postModelSource}>
    <ContentProvider value={content}>
    <div className="v2-chat-layout flex h-full min-w-0" data-mission-open={capabilities.openMission && host.missionWorkspaceRoute !== null || undefined} data-mission-chat={childChat || host.missionChat || undefined}>
    <ChatLayout data-transition-phase={transition.phase} aria-busy={transition.blocking}
      starfield={theme.resolved === 'dark' ? theme.starfield : 'off'}
      hideNavigation={subagents.inspection !== null}
      header={subagents.inspection ? (
        <SubagentPaneHeader
          inspection={subagents.inspection}
          transcript={state.transcript}
          onClose={subagents.closeInspection}
          onOpenExternal={subagents.openSubagent}
          hub={workspaceHub}
        />
      ) : <>
        <div className="flex min-w-0 flex-1 items-center gap-1.5">
          {!childChat ? <AppInfo /> : null}
          {!childChat && capabilities.navigateSessions ? <SessionMenu
              state={state}
              actions={sessions}
              disabled={sessionActionsDisabled}
              open={navigation.page === 'sessions'}
              openSignal={navigation.id}
              onOpenChange={(open) => setNavigation(open ? 'sessions' : null)}
              triggerTooltip={activeSessionTitle}
              trigger={
                <Button
                  variant="plain"
                  size="none"
                  aria-label={`${activeSessionTitle} · ${t("Sessions")}`}
                  className="inline-flex h-6 min-w-0 max-w-full items-center rounded-[var(--control-radius)] px-1.5 text-[13px] transition-colors hover:bg-[var(--control-surface-hover)] hover:text-foreground data-[state=open]:bg-[var(--control-surface-hover)] data-[state=open]:text-foreground motion-reduce:transition-none"
                >
                  <span className={`min-w-0 truncate ${activeSession ? 'font-medium text-foreground' : 'text-muted-foreground'}`}>
                    {activeSessionTitle}
                  </span>
                </Button>
              }
            /> : null}
        </div>
        <div className="flex shrink-0 items-center gap-1">
          <SessionRecovery state={state} port={port} working={running} onReconnect={sessions.handleRetry}
              phase={transition.phase} handshakeTimedOut={host.showHandshakeNotice}
              blocked={transition.blocking && transition.overlay !== null}
              ideBlocked={transition.blocking || state.connection.status !== 'connected' || running ||
                state.turn?.status === 'stopping' || state.interactions.length > 0 || state.mission !== null} />
          {capabilities.navigateSessions ? <div className="chat-header-actions flex shrink-0 items-center gap-1">
              {host.missionWorkspaceRoute !== null ? <Button variant="outline" size="sm" className="v2-mission-chat-toggle" onClick={() => host.setMissionChat(false)}>{t("Mission")}</Button> : null}
              {workspaceHub}
              <Tooltip content={t("New session")}><Button variant="plain" size="icon-sm" className="chat-header-control text-muted-foreground" aria-label={t("New session")} disabled={sessionActionsDisabled} onClick={sessions.handleNewSession}><Plus /></Button></Tooltip>
              <Tooltip content={t("管理")}><Button variant="plain" size="icon-sm" className="chat-header-control text-muted-foreground" aria-label={t("打开 Droid 管理")} onClick={() => port.postMessage({ type: 'management.open', page: 'general' })}><Settings2 /></Button></Tooltip>
          </div> : null}
        </div>
      </>}
      footer={subagents.inspection ? null : <>
        {footerInteraction ? interaction : null}
        <div className="v2-composer-dock">
        <QueueBar key={`queue:${state.conversationId ?? 'none'}`} queue={state.queue} flow={composer} />
        <ComposerHud state={state} running={running} turnBusy={turnBusy} />
        <div className="v2-composer-panels">
        {runningPeer ? <div role="status" data-ui-notice="" className="flex min-w-0 items-baseline gap-1.5 text-xs text-muted-foreground select-none">
          {t('Running in this workspace:')}
          <Button variant="link" size="none" className="min-w-0 truncate" disabled={sessionActionsDisabled} onClick={() => sessions.handleSelectSession(runningPeer.id)}>
            {runningPeer.title.trim() || runningPeer.id}
          </Button>
        </div> : null}
        </div>
        <Composer key={`composer:${state.conversationId ?? 'none'}`} state={state} port={port} flow={composer} blocked={operationsBlocked} quoteNotice={quoteNotice}
          onNoticeChange={reportComposerNotice}
          capabilities={capabilities}
          onFileSearch={workspace.handleFileSearch} onNavigate={setNavigation} onBtwOpen={openBtw}
          renderInputRow={(input, action) => <ComposerControls input={input} action={action} state={state} port={port} blocked={operationsBlocked} page={navigation.page} navigationId={navigation.id} onPageChange={setNavigation} onCompact={capabilities.compactSession ? compact : undefined} compactPending={sessions.compactPending} theme={theme.context} onNewSession={capabilities.navigateSessions ? sessions.handleNewSession : undefined}
            onMissionOpen={capabilities.openMission ? openMission : undefined} missionActive={capabilities.openMission && host.missionWorkspaceRoute === 'detail'} />} />
        </div>
      </>}
      overlay={<>
      {transition.overlay !== null && state.transcript.length === 0 ? <ConversationWait phase={transition.phase} hasSnapshot={transition.hasSnapshot}
        handshakeTimedOut={host.showHandshakeNotice} connection={state.connection} port={port} /> : null}
      </>}>

        <ToolActionsContext.Provider value={toolActions}>
          <InlineDiffContext.Provider value={inlineDiff}>
            <SubagentActivityStoreContext.Provider value={subagents.activityStore}>
              <SelectSessionContext.Provider value={capabilities.navigateSessions ? sessions.handleSelectSession : null}>
              <div
                aria-hidden={subagents.inspection !== null || undefined}
                className={subagents.inspection ? 'pointer-events-none invisible col-start-1 row-start-1 grid min-h-0 min-w-0 overflow-hidden' : 'col-start-1 row-start-1 grid min-h-0 min-w-0'}
              >
                <LiveTranscript ref={transcript} store={store} port={port} blocked={operationsBlocked} sendSignal={composer.sendSignal} onFork={capabilities.navigateSessions ? sessions.handleForkCurrentSession : undefined}
                  statusNotice={statusNotice}
                  historyEditable={capabilities.editHistory}
                  onEditBegin={composer.queueEditingId === null ? undefined : composer.handleQueueEditCancel}
                  onDraftSuggestion={!operationsBlocked && !composer.draft.trim() && composer.queueEditingId === null && !running && state.interactions.length === 0
                    ? composer.appendCanvasDraft : undefined}
                  onQuote={quoteIntoChat}
                  onBtwQuote={state.btwAvailable ? btw.openWithQuote : undefined}
                  interaction={footerInteraction ? null : interaction}
                  renderEditorSettings={renderEditorSettings} />
              </div>
              {subagents.inspection ? (
                <SubagentPaneBody inspection={subagents.inspection} transcript={state.transcript} onClose={subagents.closeInspection} />
              ) : null}
              </SelectSessionContext.Provider>
            </SubagentActivityStoreContext.Provider>
          </InlineDiffContext.Provider>
        </ToolActionsContext.Provider>
    </ChatLayout>
    {capabilities.openMission && host.missionWorkspaceRoute !== null ? <MissionWorkspace key={state.conversationId} route={host.missionWorkspaceRoute} setup={host.missionSetup} mission={state.missionSnapshot} result={state.missionControlResult} vscode={port}
      inputNeeded={state.mission?.role === 'orchestrator' && state.interactions.length > 0} onShowChat={() => host.setMissionChat(true)} onCatalog={() => missionControl({ type: 'mission.panel.open', target: 'catalog' })} onClose={() => missionControl({ type: 'mission.dismissSetup' })} /> : null}
    {host.missionWorkspaceRoute === null && btw.open && state.btwAvailable && state.sessionId !== null ? <>
      <div aria-hidden="true" className="v2-btw-backdrop" onClick={btw.dismiss} />
      <SideChatSheet key={state.sessionId} state={state.btw} draft={btw.draft} quote={btw.quote} quotes={btw.quotes} notice={btw.notice} width={btw.width}
        modelCatalog={state.modelCatalog} connectionStatus={state.connection.status} images={btw.images} selectedModel={btw.selectedModel}
        reasoning={{ value: btw.selectedReasoningEffort, onChange: btw.setReasoningEffort }}
        onOpenModels={() => { void port.postMessage({ type: 'models.open' }); }}
        onModelChange={btw.setChosenModel} sending={btw.sending}
        onDraftChange={btw.setDraft} onQuoteClear={btw.clearQuote} onQuoteRemove={btw.removeQuote} onWidthChange={btw.setWidth} onAsk={btw.sendDraft} onStop={btw.stop} onDismiss={btw.dismiss} />
    </> : null}
    </div>
    </ContentProvider>
    </ModelSourceProvider>
  );
}
