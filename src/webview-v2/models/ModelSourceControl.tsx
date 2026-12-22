import { useI18n } from '@droidvisx/chat-ui/i18n';
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { MODEL_SOURCE_VERSION, isModelSourceMode, matchesModelSource, parseModelSourceState,
  type ModelSourceMode, type ModelSourceRequest } from '../../shared/protocol/modelSourceProtocol';
import { ToggleGroup, ToggleGroupItem } from '../ui/controls';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../ui/selection';

const LABELS: Record<ModelSourceMode, string> = { official: '官方', byok: 'BYOK', mixed: '全部' };
const ModelSourceContext = createContext({ mode: 'mixed' as ModelSourceMode,
  error: undefined as string | undefined, setMode: (_mode: ModelSourceMode) => {} });

export function ModelSourceProvider({ children, postMessage }: {
  readonly children: ReactNode;
  readonly postMessage: (message: ModelSourceRequest) => void;
}) {
  const [state, setState] = useState<{ mode: ModelSourceMode; error?: string }>({ mode: 'mixed' });
  useEffect(() => {
    const receive = (event: MessageEvent<unknown>) => {
      const message = parseModelSourceState(event.data);
      if (message) setState({ mode: message.mode, ...(message.error === undefined ? {} : { error: message.error }) });
    };
    window.addEventListener('message', receive);
    postMessage({ type: 'ui.modelSource.read', version: MODEL_SOURCE_VERSION });
    return () => window.removeEventListener('message', receive);
  }, [postMessage]);
  const setMode = useCallback((mode: ModelSourceMode) => {
    postMessage({ type: 'ui.modelSource.set', version: MODEL_SOURCE_VERSION, mode });
  }, [postMessage]);
  return <ModelSourceContext.Provider value={{ mode: state.mode, error: state.error, setMode }}>{children}</ModelSourceContext.Provider>;
}

export const useModelSource = () => useContext(ModelSourceContext);

export function ModelSourceSelect({ disabled }: { disabled?: boolean }) {
  const { locale, t } = useI18n();
  const { mode, setMode, error } = useModelSource();
  const sep = locale.startsWith('zh') ? '：' : ': ';
  return <div>
    <Select value={mode} disabled={disabled} onValueChange={value => { if (isModelSourceMode(value)) setMode(value); }}>
      <SelectTrigger aria-label={t('模型来源')}><span>{t('模型来源')}{sep}<SelectValue /></span></SelectTrigger>
      <SelectContent className="management-menu" align="end">{(['official', 'byok', 'mixed'] as const).map(value =>
        <SelectItem value={value} key={value}>{t(LABELS[value])}</SelectItem>)}</SelectContent>
    </Select>
    {error && <p role="alert" className="text-xs text-destructive">{error}</p>}
  </div>;
}

export function ModelSourceControl({ models, className = '', compact = false }: {
  readonly models?: readonly { readonly id: string; readonly isCustom?: boolean }[];
  readonly className?: string;
  readonly compact?: boolean;
}) {
  const { t } = useI18n();
  const { mode, setMode, error } = useModelSource();
  return <div className={`min-w-0 space-y-1.5 ${className}`}>
    <ToggleGroup type="single" value={mode} animatedIndicator indicatorVariant={compact ? 'underline' : 'surface'} aria-label={t("模型来源")} className={compact ? 'flex gap-4' : 'flex w-full gap-1 rounded-md border border-border bg-muted/40 p-1'}
      onValueChange={(value) => { if (isModelSourceMode(value)) setMode(value); }}>
      {(['official', 'byok', 'mixed'] as const).map((value) => {
        const count = models?.filter((model) => matchesModelSource(model, value)).length;
        return <ToggleGroupItem key={value} value={value} aria-label={count === undefined ? t('{name} models', { name: t(LABELS[value]) }) : t('{name} models, {count}', { name: t(LABELS[value]), count })}
          className={compact ? 'h-7 min-w-0 rounded-none bg-transparent px-0 text-[11px] hover:bg-transparent active:bg-transparent data-[state=on]:bg-transparent' : 'h-7 min-w-0 flex-1 gap-1 px-2 text-xs'}>
          {t(LABELS[value])}{compact || count === undefined ? null : <span className="text-[10px] text-muted-foreground">{count}</span>}
        </ToggleGroupItem>;
      })}
    </ToggleGroup>
    {error ? <p role="alert" className="text-xs text-destructive">{error}</p> : null}
  </div>;
}

export function ModelSourceEmpty() {
  const { t } = useI18n();
  const { mode } = useModelSource();
  return <div role="status" className="space-y-1 px-3 py-2 text-xs text-muted-foreground">
    <p>{mode === 'mixed' ? t("没有匹配的模型。") : t("此范围内没有匹配的{p0}模型。", { p0: t(LABELS[mode]) })}</p>
  </div>;
}
