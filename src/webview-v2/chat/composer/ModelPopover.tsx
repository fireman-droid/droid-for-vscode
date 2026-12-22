import { useI18n } from '@droidvisx/chat-ui/i18n';
import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Layers, LayoutGrid, Link2, RefreshCw, Search } from 'lucide-react';
import { Button } from '../../ui/button';
import { Input } from '../../ui/input';
import { ScrollArea } from '@droidvisx/chat-ui/ui/scroll-area';
import { SelectionIndicator } from '@droidvisx/chat-ui/ui/selection-indicator';

import {
  type ConfirmedSessionSettings,
  type ModelCatalogItem,
  type ModelCatalogState,
  type SessionReasoningEffort,
  type SessionSettingsState,
} from '../../../shared/protocol/settings';
import { ModelSourceEmpty, useModelSource } from '../../models/ModelSourceControl';
import { matchesModelSource } from '../../../shared/protocol/modelSourceProtocol';
import {
  detectModelProvider,
  MODEL_RAIL_ORDER,
  PROVIDER_LABELS,
  ProviderMark,
  toModelRailProvider,
  type ModelRailProvider,
} from '../../models/ProviderMark';
import { FluxEffortSlider, type EffortStep } from './FluxEffortSlider';
import type { SessionSettingSelection } from './useOptimisticSetting';
import { SettingsStatus, Stat, formatReasoningLabel } from './shared';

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
  const [providerFilter, setProviderFilter] = useState<ModelRailProvider | 'all'>('all');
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
    setQuery('');
  };
  const sourceModels = useMemo(() => {
    if (modelCatalog.status !== 'ready') {
      return [];
    }
    return modelCatalog.items.filter((model) => matchesModelSource(model, sourceMode));
  }, [modelCatalog, sourceMode]);
  const availableProviders = useMemo(() => {
    const present = new Set(sourceModels.map((model) => toModelRailProvider(detectModelProvider(model.id, model.displayName))));
    return MODEL_RAIL_ORDER.filter((provider) => present.has(provider));
  }, [sourceModels]);
  const activeProvider =
    providerFilter !== 'all' && availableProviders.includes(providerFilter) ? providerFilter : 'all';
  const filtered = useMemo(() => {
    const normalized = query.trim().toLocaleLowerCase();
    return sourceModels.filter(
      (model) =>
        (activeProvider === 'all' || toModelRailProvider(detectModelProvider(model.id, model.displayName)) === activeProvider) &&
        (model.displayName.toLocaleLowerCase().includes(normalized) ||
          model.id.toLocaleLowerCase().includes(normalized)),
    );
  }, [sourceModels, activeProvider, query]);

  const selectEffort = (effort: SessionReasoningEffort | null): void => {
    if (isSpecView) onUpdate({ field: 'specModeReasoningEffort', value: effort });
    else if (effort !== null) onUpdate({ field: 'reasoningEffort', value: effort });
  };

  const effortSteps = useMemo<readonly EffortStep[]>(() => {
    if (selected === undefined || selected.supportedReasoningEfforts.length === 0 || selected.disabled) {
      return [];
    }
    const steps: EffortStep[] = [];
    if (isSpecView) {
      steps.push({
        value: null,
        effortKey: 'default',
        chipLabel: t('Default').toLocaleLowerCase(),
        ariaLabel: t('Default'),
      });
    }
    for (const effort of selected.supportedReasoningEfforts) {
      const isDefault = effort === selected.defaultReasoningEffort;
      const effortLabel = t(formatReasoningLabel(effort));
      steps.push({
        value: effort,
        effortKey: effort,
        chipLabel: effort === 'xhigh' ? 'xhigh' : effort,
        ariaLabel: isDefault ? `${effortLabel}${t('(default)')}` : effortLabel,
        isDefault,
      });
    }
    return steps;
  }, [isSpecView, selected, t]);

  useLayoutEffect(() => {
    if (modelCatalog.status !== 'ready' || query.trim()) return;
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
  }, [modelCatalog.status, rowMatchId, sourceMode, view]);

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
            <label className="dvx-visually-hidden" htmlFor={`${id}-search`}>{t("Search models")}</label>
            <div className="dvx-model-search-shell" data-has-scope={settings !== undefined || undefined}>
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
              {settings !== undefined ? (
                <div className="dvx-model-scope-tabs" role="group" aria-label={t("Model scope")} data-animated-indicator="" data-indicator-variant="surface">
                  <SelectionIndicator activeSelector="[data-active='true']" variant="surface" />
                  <Button variant="plain" size="none" type="button"
                    className="dvx-model-scope-tab"
                    data-active={!isSpecView || undefined}
                    aria-pressed={!isSpecView}
                    onClick={() => goToView('root')}>
                    {t("Chat")}
                  </Button>
                  <Button variant="plain" size="none" type="button"
                    className="dvx-model-scope-tab"
                    aria-label={t("Spec drafting")}
                    title={t("Spec drafting · {p0}", { p0: specModelOverrideId === null ? t("Same as session") : getModelName(specModelOverrideId, modelCatalog) })}
                    data-active={isSpecView || undefined}
                    aria-pressed={isSpecView}
                    disabled={disabled}
                    onClick={() => goToView('spec')}>
                    <span>{t("Spec")}</span>
                    {!usesSessionModel ? <span className="dvx-model-scope-dot" aria-hidden="true" /> : null}
                  </Button>
                </div>
              ) : null}
            </div>
            {isSpecView ? (
              <div className="dvx-model-spec-strip">
                <span className="dvx-model-spec-strip-label">
                  {usesSessionModel
                    ? t("Following session model")
                    : t("Custom Spec model: {p0}", { p0: getModelName(specModelOverrideId, modelCatalog) })}
                </span>
                <Button variant="plain" size="none" type="button"
                  className="dvx-model-spec-link"
                  aria-label={t("Use main model for Spec")}
                  title={t(usesSessionModel ? "Spec follows main model" : "Use main model for Spec")}
                  disabled={disabled || !confirmed || usesSessionModel}
                  onClick={() => { if (!usesSessionModel) onUpdate({ field: 'specModeModelId', value: null }); }}>
                  <Link2 className="size-3" aria-hidden="true" />
                  <span>{t(usesSessionModel ? "Following" : "Follow session")}</span>
                </Button>
              </div>
            ) : null}
            <div className={availableProviders.length >= 2 ? 'dvx-model-shell' : undefined}>
              {availableProviders.length >= 2 ? (
                <div className="dvx-model-rail" role="toolbar" aria-label={t('Filter by provider')} data-animated-indicator="" data-indicator-variant="surface">
                  <SelectionIndicator activeSelector="[data-active='true']" variant="surface" />
                  <Button variant="plain" size="none" type="button" className="dvx-model-rail-btn"
                    aria-label={t('All providers')} title={t('All providers')} aria-pressed={activeProvider === 'all'}
                    data-active={activeProvider === 'all' || undefined} onClick={() => setProviderFilter('all')}>
                    <Layers className="size-3.5" aria-hidden="true" />
                  </Button>
                  {availableProviders.map((provider) => {
                    const selectedProvider = activeProvider === provider;
                    const label = provider === 'other' ? t('Other') : PROVIDER_LABELS[provider];
                    return (
                      <Button key={provider} variant="plain" size="none" type="button" className="dvx-model-rail-btn"
                        aria-label={label} title={label}
                        aria-pressed={selectedProvider} data-active={selectedProvider || undefined}
                        onClick={() => setProviderFilter(selectedProvider ? 'all' : provider)}>
                        {provider === 'other'
                          ? <LayoutGrid className="size-3.5" aria-hidden="true" />
                          : <ProviderMark provider={provider} size={15} />}
                      </Button>
                    );
                  })}
                </div>
              ) : null}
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
                    const multiplierLabel =
                      !model.isCustom && !model.disabled && model.tokenMultiplier !== undefined
                        ? formatTokenMultiplier(model.tokenMultiplier)
                        : undefined;
                    const modelDetails = `${modelLabel} (${model.id}) · ${model.isCustom ? 'BYOK' : t('官方')}${multiplierLabel !== undefined ? ` · ${multiplierLabel}` : ''} · ${t(model.supportsImages ? 'Images' : 'Text only')}${model.supportsImageGeneration ? ` · ${t('Image generation')}` : ''}${model.disabledReason ? ` · ${model.disabledReason}` : ''}`;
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
                          <span className="dvx-model-meta">
                            {model.disabled ? (
                              <span className="dvx-model-source">{t("Unavailable")}</span>
                            ) : model.isCustom ? (
                              sourceMode === 'mixed' ? (
                                <span className="dvx-model-source">BYOK</span>
                              ) : null
                            ) : multiplierLabel !== undefined ? (
                              <span className="dvx-model-multiplier">{multiplierLabel}</span>
                            ) : null}
                            <span className="dvx-model-check-slot" aria-hidden="true">
                              {isSelected ? <CheckIcon className="dvx-model-check" /> : null}
                            </span>
                          </span>
                        </Button>
                      </div>
                    );
                  })}
                  {filtered.length === 0 ? <ModelSourceEmpty /> : null}
                </div>
              </ScrollArea>
            </div>
            {effortSteps.length > 0 && selected !== undefined ? (
              <FluxEffortSlider
                steps={effortSteps}
                value={isSpecView ? (scopedReasoning ?? null) : (scopedReasoning ?? selected.defaultReasoningEffort)}
                detailLabel={selected.displayName}
                disabled={disabled}
                onSelect={selectEffort}
              />
            ) : null}
          </div>
        </>
      ) : (
        <ModelCatalogStatus modelCatalog={modelCatalog} current={confirmed ?? null}
          disabled={refreshDisabled} onRefresh={onRefresh} />
      )}
      {settings !== undefined ? <SettingsStatus settings={settings} /> : null}
      {disabled && settings?.status === 'ready' ? (
        <p className="dvx-popover-message" role="status">{t("Model settings can be changed after the current turn.")}</p>
      ) : null}
    </div>
  );
}

function formatTokenMultiplier(value: number): string {
  return `×${Number(value.toFixed(3))}`;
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
    <div className="dvx-model-status">
      <div className="dvx-popover-heading" data-ui-notice="">
        <strong>{t("Current model")}</strong>
      </div>
      {current !== null ? (
        <dl className="dvx-current-model" data-ui-notice="">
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
        {t(message)}
      </p>
      {onRefresh !== undefined ? (
        <Button variant="outline" size="sm" className="mx-3 mb-3 gap-1.5"
          disabled={disabled || modelCatalog.status === 'loading'}
          onClick={onRefresh}>
          <RefreshCw aria-hidden="true" className="size-3.5" />{t("Retry models")}</Button>
      ) : null}
    </div>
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

function ModelProviderMark({ model }: { readonly model: ModelCatalogItem }): React.JSX.Element {
  const provider = detectModelProvider(model.id, model.displayName);
  return (
    <span className="dvx-model-brand" data-provider={provider} aria-hidden="true">
      <ProviderMark provider={provider} size={15} />
    </span>
  );
}
