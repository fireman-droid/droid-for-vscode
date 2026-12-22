import { useI18n } from '@droidvisx/chat-ui/i18n';
import { useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { ChevronDown, Plus, X } from 'lucide-react';
import type { SessionInteractionMode } from '../../shared/protocol/settings';
import type { AssistantWebviewState } from '../state/types';
import type { ChatPort } from '../host/chatIntent';
import { useCapabilityActions } from './composer/useCapabilityActions';
import { useAttachmentActions } from './attachments/useAttachmentActions';
import { useOptimisticSettingPick } from './composer/useOptimisticSetting';
import { ContextPopover } from './composer/ContextPopover';
import { LimitsPopover } from './composer/LimitsPopover';
import { ModelPopover, getModelName } from './composer/ModelPopover';
import { SettingsPopover } from './composer/SettingsPopover';
import { MODE_OPTIONS, formatReasoningLabel, type SettingsView } from './composer/shared';
import { ThemeContext, type ThemeContextValue } from '../shell/themeController';
import { Dialog, DialogContent, DialogTitle, Popover, PopoverAnchor, PopoverContent, PopoverTrigger, Tooltip } from '../ui/overlays';
import { RadioGroup, RadioGroupItem } from '../ui/controls';
import { Button } from '../ui/button';

type Panel = 'settings' | 'context' | 'model' | 'limits';

export function ComposerControls({ state, port, blocked, page, navigationId, onPageChange, onCompact, compactPending, theme, onNewSession, onMissionOpen, missionActive, editorOwner, input, action }: {
  readonly state: AssistantWebviewState;
  readonly port: ChatPort;
  readonly blocked: boolean;
  readonly page?: string | null;
  readonly navigationId?: number;
  readonly onPageChange?: (page: string | null) => void;
  readonly onCompact?: () => void;
  readonly compactPending?: boolean;
  readonly theme: ThemeContextValue;
  readonly onNewSession?: () => void;
  readonly onMissionOpen?: () => void;
  readonly missionActive?: boolean;
  readonly editorOwner?: string;
  readonly input?: ReactNode;
  readonly action?: ReactNode;
}) {
  const { t } = useI18n();
  const id = useId();
  const [panel, setPanel] = useState<Panel | null>(null);
  const [view, setView] = useState<SettingsView>('root');
  const frame = useRef<HTMLDivElement>(null);
  const composer = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    composer.current = frame.current?.closest<HTMLElement>('[data-composer-surface]') ?? frame.current;
  }, []);
  const actions = useCapabilityActions({ vscode: port, sessionId: state.sessionId, connectionStatus: state.connection.status });
  const attachments = useAttachmentActions(port, state.sessionId, state.connection.status);
  const disabled = blocked || state.sessionId === null || state.connection.status !== 'connected';
  const settingsDisabled = disabled || state.interactions.length > 0 || state.settings.value === null || state.settings.status === 'updating';
  const { shownMode, shownModelId, effectiveSettings, pickSetting } = useOptimisticSettingPick(state.settings, actions.handleSettingUpdate);
  const confirmed = effectiveSettings.value;
  const mode = missionActive ? 'mission' : shownMode;
  const modeLabel = t(MODE_OPTIONS.find((option) => option.value === mode)?.label ?? 'Mode');
  const modeDescription = MODE_OPTIONS.find((option) => option.value === mode)?.description ?? modeLabel;
  const selectMode = (next: SessionInteractionMode) => {
    if (next === 'mission') onMissionOpen?.();
    else if (next !== confirmed?.interactionMode) pickSetting({ field: 'interactionMode', value: next });
  };
  const override = confirmed?.interactionMode === 'spec' ? confirmed.specModeModelId : null;
  const model = getModelName(override ?? shownModelId, state.modelCatalog);
  const effort = confirmed?.interactionMode === 'spec'
    ? (confirmed.specModeReasoningEffort ?? confirmed.reasoningEffort)
    : confirmed?.reasoningEffort;
  const open = (next: Panel) => {
    setView('root'); setPanel(next);
    if (next === 'context' && panel !== 'context' && !disabled && state.context.status !== 'loading')
      actions.handleContextRefresh();
    if (next === 'limits' && panel !== 'limits') actions.handleLimitsRefresh();
    if (next === 'model' && panel !== 'model' && !disabled &&
      (state.modelCatalog.status === 'error' || state.modelCatalog.status === 'unsupported'))
      actions.handleModelCatalogRefresh();
  };
  const close = () => { setPanel(null); onPageChange?.(null); };
  useEffect(() => {
    if (!page) return;
    // Usage is account-scoped, so `/limits` opens without a live session.
    if (page === 'limits') { open('limits'); return; }
    if (disabled) return;
    if (page === 'model' || page === 'context' || page === 'settings') open(page);
    else if (page === 'mode') open('settings');
    else if (page === 'skills' || page === 'mcp' || page === 'plugins') {
      open('settings'); setView(page);
      if (page === 'skills') actions.handleSkillsRefresh();
      else if (page === 'mcp') actions.handleMcpRefresh();
      else actions.handlePluginsRefresh();
    }
  }, [page, navigationId]);
  const button = (kind: 'settings' | 'model', label: string, children: React.ReactNode, className = '') => {
    return <Popover open={panel === kind} onOpenChange={(value) => value ? open(kind) : close()}>
      {!editorOwner ? <PopoverAnchor virtualRef={composer} /> : null}
      <Tooltip content={label} disabled={panel === kind}>
        <PopoverTrigger asChild><Button variant="ghost" size="sm"
          aria-label={label} disabled={disabled || (kind === 'model' && confirmed === null)}
          className={`h-6 min-w-0 gap-1 px-1.5 text-xs font-normal text-muted-foreground hover:bg-transparent hover:text-foreground active:bg-transparent data-[state=open]:text-foreground ${className}`}>
          {children}
        </Button></PopoverTrigger>
      </Tooltip>
      <PopoverContent side="top"
        align={!editorOwner && kind === 'model' ? 'center' : (kind === 'model' ? 'end' : 'start')}
        sideOffset={editorOwner ? 12 : 16}
        className={`v2-composer-panel overflow-y-auto rounded-[16px] p-0 max-h-[min(520px,var(--radix-popover-content-available-height))] ${
          kind === 'model' ? 'w-[min(372px,calc(100vw-24px))]' : 'w-[min(324px,calc(100vw-24px))]'
        }`}
        data-editor-popup-owner={editorOwner}>
        {kind === 'settings' ? <SettingsPopover id={`${id}-settings`} view={view} settings={effectiveSettings} skills={state.skills} mcp={state.mcp} plugins={state.plugins}
          shownMode={mode ?? confirmed?.interactionMode ?? 'auto'} allowMission={onMissionOpen !== undefined}
          onMissionOpen={onMissionOpen ? () => { close(); onMissionOpen(); } : undefined}
          disabled={settingsDisabled} attachDisabled={disabled || state.interactions.length > 0} onViewChange={setView} onUpdate={pickSetting}
          onSkillsRefresh={actions.handleSkillsRefresh} onSkillToggle={actions.handleSkillToggle}
          onMcpRefresh={actions.handleMcpRefresh} onMcpServerToggle={actions.handleMcpServerToggle} onMcpServerAdd={actions.handleMcpServerAdd}
          onMcpServerRemove={actions.handleMcpServerRemove} mcpAuth={state.mcpAuth} onMcpServerAuthenticate={actions.handleMcpServerAuthenticate}
          onPluginsRefresh={actions.handlePluginsRefresh} onNewSession={onNewSession}
          onAttach={(source) => { close(); ({ files: attachments.handleAttachFiles, editor: attachments.handleAttachEditor, selection: attachments.handleAttachSelection, problems: attachments.handleAttachProblems, 'git-changes': attachments.handleAttachGitChanges })[source](); }} /> : null}
        {kind === 'model' ? <ModelPopover id={`${id}-model`} settings={effectiveSettings} modelCatalog={state.modelCatalog} disabled={settingsDisabled}
          refreshDisabled={disabled} onRefresh={actions.handleModelCatalogRefresh}
          onUpdate={(update) => { pickSetting(update); if (update.field === 'modelId') close(); }} onManageModels={close} onOpenModels={() => port.postMessage({ type: 'models.open' })} /> : null}
      </PopoverContent>
    </Popover>;
  };
  return <ThemeContext.Provider value={theme}><div ref={frame} className={editorOwner ? 'flex min-w-0 flex-1 items-center gap-1' : 'v2-composer-input-row'}>
    {/* `/limits` shares the centered Context Usage dialog form */}
    {editorOwner ? null : <Dialog open={panel === 'limits'} onOpenChange={(value) => value ? open('limits') : close()}>
      <DialogContent centered hideClose overlayClassName="bg-transparent backdrop-blur-none" className="v2-composer-panel" aria-describedby={undefined}>
        <DialogTitle className="sr-only">{t('Usage Limits')}</DialogTitle>
        <LimitsPopover id={`${id}-limits`} account={state.account}
          disabled={state.account?.status === 'loading'} onRefresh={actions.handleLimitsRefresh} onClose={close} embedded />
      </DialogContent>
    </Dialog>}
    {!editorOwner ? button('settings', t('Session controls'), <Plus />, 'v2-composer-add w-6 shrink-0 p-0') : null}
    {input}
    {editorOwner ? (
      <RadioGroup animatedIndicator className="v2-editor-mode-seg" aria-label={t('Mode')} value={mode ?? 'auto'} disabled={settingsDisabled}
        onValueChange={(value) => selectMode(value as SessionInteractionMode)}>
        {MODE_OPTIONS.filter((option) => onMissionOpen !== undefined || option.value !== 'mission').map((option) => (
          <RadioGroupItem key={option.value} className="v2-editor-mode-item" value={option.value}
            aria-label={t(option.label)} title={t(option.description)}
            onClick={() => { if (option.value === 'mission' && mode === 'mission') onMissionOpen?.(); }}>
            {t(option.label)}
          </RadioGroupItem>
        ))}
      </RadioGroup>
    ) : (mode === 'spec' || mode === 'mission') ? (
      <span className="v2-composer-mode-chip" data-mode={mode}>
        <Tooltip content={t(modeDescription)} disabled={panel === 'settings'}>
          <Button variant="plain" size="none" type="button" className="v2-composer-mode-chip-main" disabled={disabled}
            aria-label={t('Mode: {mode}', { mode: modeLabel })}
            onClick={() => (mode === 'mission' && onMissionOpen ? onMissionOpen() : open('settings'))}>
            <span className="v2-composer-mode-chip-dot" aria-hidden="true" />
            <span>{modeLabel}</span>
          </Button>
        </Tooltip>
        {mode === 'spec' || (!missionActive && mode === 'mission') ? (
          <Tooltip content={t('Switch to Auto')}>
            <Button variant="plain" size="none" type="button" className="v2-composer-mode-chip-clear" disabled={settingsDisabled}
              aria-label={t('Switch to Auto')}
              onClick={() => pickSetting({ field: 'interactionMode', value: 'auto' })}>
              <X className="size-3" aria-hidden="true" />
            </Button>
          </Tooltip>
        ) : null}
      </span>
    ) : null}
    <div className={editorOwner ? 'contents' : 'v2-composer-actions'}>
    {!editorOwner ? <Dialog open={panel === 'context'} onOpenChange={(value) => value ? open('context') : close()}>
      <DialogContent centered hideClose overlayClassName="bg-transparent backdrop-blur-none" className="v2-composer-panel" aria-describedby={undefined}>
        <DialogTitle className="sr-only">{t('Context Usage')}</DialogTitle>
        <ContextPopover id={`${id}-context`} context={state.context} tokenUsage={state.tokenUsage}
          disabled={disabled || state.context.status === 'loading'} compactPending={compactPending ?? false}
          onRefresh={actions.handleContextRefresh} onCompact={onCompact} onClose={close} embedded />
      </DialogContent>
    </Dialog> : null}
    {button('model', t('Model: {model}', { model: `${model}${effort ? `, ${t(formatReasoningLabel(effort))}` : ''}${override ? `, ${t('Spec drafting')}` : ''}` }),
      <><span className="truncate">{model}{effort ? <span> {t(formatReasoningLabel(effort))}</span> : null}{override ? ' spec' : ''}</span><ChevronDown className="dvx-select-icon size-3 shrink-0" aria-hidden="true" /></>, editorOwner ? 'max-w-[56%]' : 'v2-composer-model shrink')}
    {action}
    </div>
  </div></ThemeContext.Provider>;
}
