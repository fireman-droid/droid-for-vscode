import { useI18n } from '@droidvisx/chat-ui/i18n';
import { PinwheelIcon } from '@droidvisx/chat-ui/ui/pinwheel-icon';
import { ArrowUpRight, BookOpen, Bug, FlaskConical, Folder, GitCompare, LoaderCircle } from 'lucide-react';
import type { AssistantWebviewState } from '../state/types';
import { Button } from '../ui/button';
import type { ChatPort } from '../host/chatIntent';
import { getWorkspaceSetup, WorkspaceSetup } from './WorkspaceSetup';
import { ConnectionIssue } from './ConnectionIssue';

const starters = [
  {
    label: 'Understand this project',
    description: 'Map entry points & modules',
    tone: 'architecture',
    icon: BookOpen,
    prompt: 'Explain this codebase: identify the main entry points and how the key modules fit together. Do not change files.',
  },
  {
    label: 'Review current changes',
    description: 'Spot bugs & regressions in diff',
    tone: 'review',
    icon: GitCompare,
    prompt: 'Review the current workspace changes for bugs and regressions. Explain your findings without changing files.',
  },
  {
    label: 'Find and fix a bug',
    description: 'Trace root cause & patch safely',
    tone: 'debug',
    icon: Bug,
    prompt: 'Help me diagnose and fix a bug in this codebase. Inspect the relevant files and explain the root cause before making edits.',
  },
  {
    label: 'Write targeted tests',
    description: 'Cover key behavior & edge cases',
    tone: 'test',
    icon: FlaskConical,
    prompt: 'Inspect the recent changes or target module and write focused tests covering the core behavior and edge cases.',
  },
] as const;

export function ChatStartup({ state, blocked, port, onDraftSuggestion }: {
  readonly state: Pick<AssistantWebviewState, 'connection' | 'sessionId' | 'workspaceRoot' | 'settings' | 'modelCatalog' | 'historyStatus'>;
  readonly blocked: boolean;
  readonly port: ChatPort;
  readonly onDraftSuggestion?: (prompt: string) => void;
}) {
  const { t } = useI18n();
  if (blocked) return null;
  const setup = getWorkspaceSetup(state.connection);
  if (setup) return <WorkspaceSetup setup={setup} port={port} />;
  if (state.connection.status === 'unavailable') return <div className="absolute inset-0 grid place-content-center px-6 text-center">
    <ConnectionIssue connection={state.connection} />
  </div>;
  if (state.connection.status !== 'connected' || state.sessionId === null) return <div role="status" className="pointer-events-none absolute inset-0 flex items-center justify-center gap-2 px-6 text-center text-xs text-muted-foreground">
    <LoaderCircle aria-hidden="true" className="size-3.5 shrink-0 animate-spin motion-reduce:animate-none" /><span>{state.connection.status === 'connected' ? t("Restoring session…") : t("Connecting to Droid…")}</span>
  </div>;
  const settings = state.settings;
  const modelId = settings.value?.interactionMode === 'spec'
    ? settings.value.specModeModelId ?? settings.value.modelId : settings.value?.modelId;
  const modelName = state.modelCatalog.items.find((entry) => entry.id === modelId)?.displayName ?? modelId;
  const modelStatus = settings.status === 'loading' ? 'Reading session settings…'
    : settings.status === 'updating' ? `${t('Updating session settings…')}${modelName ? ` · ${modelName}` : ''}`
    : settings.status === 'error' ? settings.message : modelName ?? 'No model reported';
  const ready = settings.status === 'ready';
  const workspaceName = state.workspaceRoot?.replace(/[\\/]+$/, '').split(/[\\/]/).at(-1);
  return <section className="v2-chat-startup" aria-label={t("Start a conversation")}>
    <div className="v2-startup-emblem" aria-hidden="true">
      <PinwheelIcon className="v2-startup-emblem-icon" />
    </div>
    <p className="v2-startup-workspace" title={state.workspaceRoot ?? undefined}>
      <Folder aria-hidden="true" />
      <span className="v2-startup-workspace-name">{workspaceName || t("Your workspace")}</span>
      {ready && modelName ? <>
        <span className="v2-startup-pill-dot" aria-hidden="true" />
        <span className="v2-startup-model">{modelName}</span>
      </> : null}
    </p>
    <h2>{ready ? t("What can I help with?") : t("Getting your session ready")}</h2>
    <p data-ui-notice="" className="v2-startup-description">{state.historyStatus === 'unavailable'
      ? t("Earlier messages are unavailable here. You can continue this session.")
      : t("Ask about your code, or describe a change.")}</p>
    {!ready ? <p data-ui-notice="" role="status" className="v2-startup-description mt-1">{t(modelStatus)}</p> : null}
    {ready && onDraftSuggestion && !blocked ? <>
      <div className="v2-startup-actions">
        {starters.map(({ icon: Icon, ...starter }) => <Button key={t(starter.label)} variant="plain" size="none"
          className="v2-startup-action" title={t("Add this task to the draft")} onClick={() => onDraftSuggestion(starter.prompt)}>
          <span className="v2-startup-action-icon" data-tone={starter.tone} aria-hidden="true">
            <Icon />
          </span>
          <span className="v2-startup-action-copy">
            <span className="v2-startup-action-title">{t(starter.label)}</span>
            <span className="v2-startup-action-desc">{t(starter.description)}</span>
          </span>
          <ArrowUpRight aria-hidden="true" className="v2-startup-action-arrow" />
        </Button>)}
      </div>
      <p data-ui-notice="" className="v2-startup-hints">
        <kbd>@</kbd> <span>{t("reference files")}</span>
        <span className="v2-startup-hint-sep" aria-hidden="true">·</span>
        <kbd>/</kbd> <span>{t("commands")}</span>
      </p>
    </> : null}
  </section>;
}
