import { useI18n } from '@droidvisx/chat-ui/i18n';
import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Link2, RefreshCw, Search } from 'lucide-react';
import { Button } from '../../ui/button';
import { Input } from '../../ui/input';
import { RadioGroup, RadioGroupItem } from '../../ui/controls';
import { ScrollArea } from '@droidvisx/chat-ui/ui/scroll-area';

import {
  type ConfirmedSessionSettings,
  type ModelCatalogItem,
  type ModelCatalogState,
  type SessionReasoningEffort,
  type SessionSettingsState,
} from '../../../shared/protocol/settings';
import { ModelSourceEmpty, useModelSource } from '../../models/ModelSourceControl';
import { matchesModelSource } from '../../../shared/protocol/modelSourceProtocol';
import type { SessionSettingSelection } from './useOptimisticSetting';
import { ChevronDownIcon, SettingsStatus, Stat, formatReasoningLabel } from './shared';

type ModelPopoverProps = {
  readonly id: string;
  readonly modelCatalog: ModelCatalogState;
  readonly disabled: boolean;
  readonly refreshDisabled?: boolean;
  readonly onRefresh?: () => void;
  readonly onUpdate: (
    update: Extract<
      SessionSettingSelection,
      {
        field:
          | 'modelId'
          | 'reasoningEffort'
          | 'specModeModelId'
          | 'specModeReasoningEffort';
      }
    >,
  ) => void;
  /** Closes the popover; the entry row itself opens the manager page. */
  readonly onManageModels: () => void;
  readonly onOpenModels?: () => void;
} & (
  | { readonly settings: SessionSettingsState; readonly selection?: never }
  | { readonly settings?: never; readonly selection: {
    readonly modelId: string | undefined;
    readonly reasoningEffort: SessionReasoningEffort | undefined;
  } }
);

export function ModelPopover({
  id, settings, selection, modelCatalog, disabled, refreshDisabled = disabled,
  onRefresh, onUpdate,
}: ModelPopoverProps): React.JSX.Element {
  const { t } = useI18n();
  const [query, setQuery] = useState('');
  const [editingReasoning, setEditingReasoning] = useState(false);
  const [view, setView] = useState<'root' | 'spec'>('root');
  const listRef = useRef<HTMLDivElement>(null);
  const { mode: sourceMode } = useModelSource();
  const confirmed = settings?.value;
  const isSpecView = settings !== undefined && view === 'spec';
  const specModelOverrideId = confirmed?.specModeModelId ?? null;
  // Inheritance belongs to the footer action; the list marks the actual model.
  const effectiveModelId = isSpecView
    ? (specModelOverrideId ?? confirmed?.modelId)
    : selection?.modelId ?? confirmed?.modelId;
  const rowMatchId = effectiveModelId;
  const scopedReasoning = isSpecView
    ? (confirmed?.specModeReasoningEffort ?? undefined)
    : selection?.reasoningEffort ?? confirmed?.reasoningEffort;
  const usesSessionModel = specModelOverrideId === null;
  const selected =
    modelCatalog.status !== 'ready'
      ? undefined
      : modelCatalog.items.find((item) => item.id === effectiveModelId);
  const goToView = (next: 'root' | 'spec'): void => {
    setView(next);
    setEditingReasoning(false);
    setQuery('');
  };
  const filtered = useMemo(() => {
    if (modelCatalog.status !== 'ready') {
      return [];
    }
    const normalized = query.trim().toLocaleLowerCase();
    return modelCatalog.items.filter(
      (model) =>
        matchesModelSource(model, sourceMode) &&
        (model.displayName.toLocaleLowerCase().includes(normalized) ||
        model.id.toLocaleLowerCase().includes(normalized)),
    );
  }, [modelCatalog, query, sourceMode]);

  const selectEffort = (effort: SessionReasoningEffort | null): void => {
    if (isSpecView) onUpdate({ field: 'specModeReasoningEffort', value: effort });
    else if (effort !== null) onUpdate({ field: 'reasoningEffort', value: effort });
  };

  useLayoutEffect(() => {
    if (editingReasoning || modelCatalog.status !== 'ready' || query.trim()) return;
    const container = listRef.current;
    const active = container?.querySelector<HTMLElement>('[aria-current="true"]');
    if (!container || !active) return;
    const containerRect = container.getBoundingClientRect();
    const activeRect = active.getBoundingClientRect();
    const top = containerRect.height > 0 || activeRect.height > 0
      ? activeRect.top - containerRect.top + container.scrollTop
      : active.offsetTop - container.offsetTop;
    const height = activeRect.height > 0 ? activeRect.height : active.offsetHeight;
    const bottom = top + height;
    if (top < container.scrollTop || bottom > container.scrollTop + container.clientHeight) {
      container.scrollTop = Math.max(0, top - Math.floor((container.clientHeight - height) / 2));
    }
  }, [editingReasoning, modelCatalog.status, rowMatchId, sourceMode, view]);

  if (editingReasoning && selected !== undefined) {
    return (
      <div
        id={id}
        className="dvx-composer-popover dvx-model-popover"
        role="dialog"
        aria-label={t("Reasoning effort")}
      >
        <div className="dvx-model-panel">
          <div className="dvx-panel-head">
            <Button variant="plain" size="none"
              type="button"
              className="dvx-panel-back"
              autoFocus
              onClick={() => setEditingReasoning(false)}
            >
              <ChevronLeftIcon />
              <span className="dvx-panel-title">{t("Back to models")}</span>
            </Button>
          </div>
          <div className="dvx-reasoning-flyout">
            <ReasoningEditor
              model={selected}
              current={scopedReasoning}
              disabled={disabled || selected.disabled}
              {...(isSpecView ? { defaultOptionLabel: 'Model default' } : {})}
              onSelect={selectEffort}
            />
          </div>
          {settings !== undefined ? <SettingsStatus settings={settings} /> : null}
        </div>
      </div>
    );
  }

  return (
    <div
      id={id}
      className="dvx-composer-popover dvx-model-popover"
      role="dialog"
      aria-label={isSpecView ? t("Spec drafting model") : t("Model")}
      aria-busy={modelCatalog.status === 'loading'}
    >
      {modelCatalog.status === 'ready' ? (
        <>
          <div className="dvx-model-panel">
            {isSpecView ? (
              <div className="dvx-panel-head">
                <Button variant="plain" size="none"
                  type="button"
                  className="dvx-panel-back"
                  aria-label={t("Back to model")}
                  onClick={() => goToView('root')}
                >
                  <ChevronLeftIcon />
                  <span className="dvx-panel-title">{t("Spec drafting")}</span>
                </Button>
                {selected && !filtered.some(model => model.id === selected.id) ? <Button variant="plain" size="none"
                  className="dvx-model-edit" aria-label={t('Edit reasoning for {p0}', { p0: selected.displayName })}
                  title={selected.displayName} disabled={disabled || selected.disabled || selected.supportedReasoningEfforts.length === 0}
                  onClick={() => setEditingReasoning(true)}><PencilIcon /></Button> : null}
              </div>
            ) : null}
            <label className="dvx-visually-hidden" htmlFor={`${id}-search`}>{t("Search models")}</label>
            <div className="dvx-model-search-shell">
              <Search aria-hidden="true" />
              <Input
                id={`${id}-search`}
                className="dvx-model-search h-8 rounded-none border-0 bg-transparent p-0 text-xs focus-visible:border-transparent"
                type="search"
                autoFocus
                value={query}
                placeholder={t("Search models")}
                autoComplete="off"
                onChange={(event) => setQuery(event.currentTarget.value)}
              />
            </div>
            <ScrollArea className="dvx-model-scroll" viewportClassName="dvx-model-viewport" viewportRef={listRef}
              nonce={typeof document !== 'undefined' ? document.querySelector<HTMLScriptElement>('script[nonce]')?.nonce : undefined}>
              <div
                className="dvx-model-list"
                role="list"
                aria-label={isSpecView ? t("Spec drafting models") : t("Available models")}
              >
                {filtered.map((model) => {
                  const isSelected = model.id === rowMatchId;
                  const modelLabel = model.displayName;
                  const modelDetails = `${modelLabel} (${model.id}) · ${model.isCustom ? 'BYOK' : t('官方')} · ${t(model.supportsImages ? 'Images' : 'Text only')}${model.supportsImageGeneration ? ` · ${t('Image generation')}` : ''}${model.disabledReason ? ` · ${model.disabledReason}` : ''}`;
                  return (
                    <div
                      key={model.id}
                      className="dvx-model-row"
                      role="listitem"
                      aria-current={isSelected ? 'true' : undefined}
                      title={modelDetails}
                    >
                      <Button variant="plain" size="none"
                        type="button"
                        className="dvx-model-choice"
                        aria-label={`${model.displayName}, ${model.id}`}
                        aria-description={modelDetails}
                        disabled={disabled || model.disabled}
                        onClick={() => {
                          if (isSelected) {
                            return;
                          }
                          onUpdate(
                            isSpecView
                              ? {
                                  field: 'specModeModelId',
                                  value: model.id,
                                }
                              : { field: 'modelId', value: model.id },
                          );
                        }}
                      >
                        <ModelProviderMark model={model} />
                        <span className="dvx-model-name">{modelLabel}</span>
                        {isSelected ? (
                          <span className="dvx-model-effort-suffix">
                            {isSpecView && scopedReasoning === undefined
                              ? t("Default")
                              : t(formatReasoningLabel(scopedReasoning))}
                          </span>
                        ) : null}
                        {model.disabled ? <span className="dvx-model-source">{t("Unavailable")}</span>
                          : model.isCustom && sourceMode === 'mixed' && !isSelected ? <span className="dvx-model-source">BYOK</span> : null}
                      </Button>
                      {isSelected ? (
                        <>
                          <Button variant="plain" size="none"
                            type="button"
                            className="dvx-model-edit"
                            aria-label={t("Edit reasoning for {p0}", { p0: modelLabel })}
                            disabled={
                              disabled || model.disabled || model.supportedReasoningEfforts.length === 0
                            }
                            onClick={() => setEditingReasoning(true)}
                          >
                            <PencilIcon />
                          </Button>
                          <CheckIcon className="dvx-model-check" />
                        </>
                      ) : null}
                    </div>
                  );
                })}
                {filtered.length === 0 ? <ModelSourceEmpty /> : null}
              </div>
            </ScrollArea>
          </div>
        </>
      ) : (
        <ModelCatalogStatus modelCatalog={modelCatalog} current={confirmed ?? null}
          disabled={refreshDisabled} onRefresh={onRefresh} />
      )}
      {modelCatalog.status === 'ready' && settings !== undefined && !isSpecView && <div className="dvx-model-footer">
        {modelCatalog.status === 'ready' && settings !== undefined && !isSpecView ? (
            <Button variant="plain" size="none"
              type="button"
              className="dvx-model-spec-row"
              aria-label={t("Spec drafting")}
              title={t("Spec drafting · {p0}", { p0: specModelOverrideId === null ? t("Same as session") : getModelName(specModelOverrideId, modelCatalog) })}
              disabled={disabled}
              onClick={() => goToView('spec')}
            >
              <span className="dvx-model-spec-row-label">{t("Spec")}</span>
              <span className="dvx-model-spec-row-right">
                <span className="dvx-model-spec-row-value">
                  {specModelOverrideId === null
                    ? t("Session")
                    : getModelName(specModelOverrideId, modelCatalog)}
                </span>
                <ChevronDownIcon />
              </span>
            </Button>
          ) : null}
        <Button variant="plain" size="icon-sm" aria-label={t('Use main model for Spec')}
          className={`dvx-model-spec-link ${usesSessionModel ? 'text-[var(--link-ink)]' : 'text-muted-foreground'}`}
          title={t(usesSessionModel ? 'Spec follows main model' : 'Use main model for Spec')}
          disabled={disabled || !confirmed}
          onClick={() => {
            if (!usesSessionModel) onUpdate({ field: 'specModeModelId', value: null });
          }}>
          <Link2 aria-hidden="true" />
        </Button>
      </div>}
      {settings !== undefined ? <SettingsStatus settings={settings} /> : null}
      {disabled && settings?.status === 'ready' ? (
        <p className="dvx-popover-message" role="status">{t("Model settings can be changed after the current turn.")}</p>
      ) : null}
    </div>
  );
}

function ReasoningEditor({
  model,
  current,
  disabled,
  defaultOptionLabel,
  onSelect,
}: {
  readonly model: ModelCatalogItem;
  readonly current?: SessionReasoningEffort;
  readonly disabled: boolean;
  /** When set, offers a null reset row (used by the spec scope). */
  readonly defaultOptionLabel?: string;
  readonly onSelect: (effort: SessionReasoningEffort | null) => void;
}): React.JSX.Element {
  const { t } = useI18n();
  return (
    <>
      <h3 className="dvx-reasoning-heading">{t("Reasoning effort")}</h3>
      <RadioGroup className="dvx-option-list" aria-label={t("Reasoning")} disabled={disabled}
        value={current ?? 'default'} onValueChange={(value) => onSelect(value === 'default' ? null : value as SessionReasoningEffort)}>
        {defaultOptionLabel !== undefined ? (
          <label
            className="dvx-option-row dvx-reasoning-option"
          >
            <span className="dvx-reasoning-label">{defaultOptionLabel}</span>
            <RadioGroupItem value="default" aria-label={defaultOptionLabel} />
          </label>
        ) : null}
        {model.supportedReasoningEfforts.map((effort) => (
          <label
            key={effort}
            className="dvx-option-row dvx-reasoning-option"
          >
            <span className="dvx-reasoning-label">{t(formatReasoningLabel(effort))}{effort === model.defaultReasoningEffort ? t("(default)") : ''}</span>
            <RadioGroupItem value={effort} aria-label={t(formatReasoningLabel(effort))} />
          </label>
        ))}
      </RadioGroup>
    </>
  );
}

function ModelCatalogStatus({
  modelCatalog,
  current,
  disabled,
  onRefresh,
}: {
  readonly modelCatalog: Exclude<ModelCatalogState, { status: 'ready' }>;
  readonly current: ConfirmedSessionSettings | null;
  readonly disabled: boolean;
  readonly onRefresh?: () => void;
}): React.JSX.Element {
  const { t } = useI18n();
  const message =
    modelCatalog.status === 'loading'
      ? 'Loading available models…'
      : modelCatalog.message;
  return (
    <>
      <div className="dvx-popover-heading">
        <strong>{t("Current model")}</strong>
      </div>
      {current !== null ? (
        <dl className="dvx-current-model">
          <Stat label={t("Model")} value={formatModelId(current.modelId)} />
          <Stat label={t("Reasoning")} value={t(formatReasoningLabel(current.reasoningEffort))} />
        </dl>
      ) : null}
      <p
        className={`dvx-popover-message ${
          modelCatalog.status === 'error' ? 'dvx-error-text' : ''
        }`}
        role={modelCatalog.status === 'error' ? 'alert' : 'status'}
      >
        {message}
      </p>
      {onRefresh !== undefined ? (
        <Button variant="ghost" size="sm" className="mx-2 mb-2"
          disabled={disabled || modelCatalog.status === 'loading'}
          onClick={onRefresh}>
          <RefreshCw aria-hidden="true" />{t("Retry models")}</Button>
      ) : null}
    </>
  );
}

export function getModelName(
  modelId: string | undefined,
  catalog: ModelCatalogState,
): string {
  if (modelId === undefined) {
    return 'Model';
  }
  if (catalog.status !== 'ready') {
    return formatRawModelId(modelId);
  }
  return (
    catalog.items.find((model) => model.id === modelId)?.displayName ??
    formatRawModelId(modelId)
  );
}

function formatRawModelId(modelId: string): string {
  return (
    modelId
      .replace(/^custom:/i, '')
      .split('/')
      .at(-1) || modelId
  );
}

function formatModelId(modelId: string): string {
  const finalSegment = modelId
    .replace(/^custom:/i, '')
    .split('/')
    .at(-1);
  if (finalSegment === undefined || finalSegment.length === 0) {
    return modelId;
  }
  return finalSegment
    .split(/[-_]+/)
    .filter((segment) => segment.length > 0)
    .map((segment) => {
      if (/^gpt(?:\d|$)/i.test(segment)) {
        return segment.toUpperCase();
      }
      return segment.charAt(0).toLocaleUpperCase() + segment.slice(1);
    })
    .join(' ')
    .replace(/^GPT (?=\d)/, 'GPT-');
}

function PencilIcon(): React.JSX.Element {
  return (
    <svg className="dvx-pencil-icon" viewBox="0 0 14 14" fill="none" aria-hidden="true">
      <path
        d="m3 10.75.55-2.25 5.9-5.9a.85.85 0 0 1 1.2 0l.75.75a.85.85 0 0 1 0 1.2l-5.9 5.9-2.25.55a.2.2 0 0 1-.25-.25Z"
        stroke="currentColor"
        strokeWidth="1.1"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function CheckIcon({ className }: { readonly className?: string }): React.JSX.Element {
  return (
    <svg className={className} viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <path
        d="m3.75 8.5 3 3 5.5-6.5"
        stroke="currentColor"
        strokeWidth="1.4"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function ChevronLeftIcon(): React.JSX.Element {
  return (
    <svg className="dvx-chevron-left" viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <path
        d="m9.5 4.5-3.5 3.5 3.5 3.5"
        stroke="currentColor"
        strokeWidth="1.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function ModelProviderMark({ model }: { readonly model: ModelCatalogItem }): React.JSX.Element {
  const haystack = `${model.id} ${model.displayName}`.toLocaleLowerCase();
  const [tone, badge] = /\bclaude\b|anthropic/.test(haystack)
    ? ['anthropic', 'C']
    : /\bgemini\b|google/.test(haystack)
      ? ['google', 'G']
      : /\b(gpt|codex|o[134])\b|openai/.test(haystack)
        ? ['openai', 'O']
        : /\b(deepseek|glm|qwen|kimi)\b/.test(haystack)
          ? ['open', 'D']
          : model.isCustom
            ? ['custom', 'BYOK']
            : ['neutral', 'M'];
  return (
    <span className="dvx-model-mark" data-provider={tone} aria-hidden="true">
      {badge.length > 1 ? '✦' : badge}
    </span>
  );
}
