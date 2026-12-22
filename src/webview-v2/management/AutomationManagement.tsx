import { useEffect, useRef, useState } from 'react';
import { Clock, Plus, RefreshCw, Search } from 'lucide-react';
import { useI18n } from '@droidvisx/chat-ui/i18n';
import { Button } from '@droidvisx/chat-ui/ui/button';
import { ListToolbar } from '@droidvisx/chat-ui/ui/list-toolbar';
import { Pagination } from '@droidvisx/chat-ui/ui/pagination';
import type { AutomationAction, ManagedAutomation } from '../../shared/protocol/automationProtocol';
import type { ManagementState } from './useManagement';
import { ManagementChoice } from './ManagementFields';
import { AutomationEditor } from './AutomationEditor';
import { automationTime } from './AutomationHistory';
import { AutomationDetail, AutomationScheduleSummary } from './AutomationDetail';
import { AutomationActions } from './AutomationActions';
import { MissionListLoading as AutomationListLoading } from './ManagementListLoading';

function statusTone(row: ManagedAutomation): 'active' | 'running' | 'paused' | 'failed' | 'idle' {
  if (!row.valid) return 'failed';
  if (row.status === 'running') return 'running';
  if (row.status === 'active') return 'active';
  if (row.status === 'paused') return 'paused';
  return 'idle';
}

export function AutomationManagement({ state, active }: { state: ManagementState; active: boolean }) {
  const { t, locale } = useI18n();
  const [rows, setRows] = useState<readonly ManagedAutomation[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState('all');
  const [page, setPage] = useState(0);
  const [pageSize, setPageSize] = useState(10);
  const [editor, setEditor] = useState<{ row: ManagedAutomation | null } | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [tab, setTab] = useState('overview');
  const [refreshKey, setRefreshKey] = useState(0);
  const pending = useRef(false);
  const mutation = useRef(false);
  const available = state.settings?.sessionManagementAvailable;
  const disabled = state.busy || loading;
  const load = async () => {
    if (pending.current) return;
    pending.current = true; setLoading(true); setError(null);
    try {
      const result = await state.run({ kind: 'automations.list' });
      if (result.ok && result.automations) { setRows(result.automations); setLoaded(true); setRefreshKey(value => value + 1); }
      else setError(result.message ?? 'Automations could not be loaded.');
    } finally { pending.current = false; setLoading(false); }
  };
  useEffect(() => {
    if (active && available && !loaded && !error && !state.busy && !pending.current) void load();
  }, [active, available, loaded, error, state.busy]);
  const act = async (action: AutomationAction) => {
    if (disabled || pending.current || mutation.current) return;
    mutation.current = true;
    try {
      const result = await state.run(action);
      await load();
      if (result.message) state.setNotice({ ok: result.ok, message: result.message });
      if (result.ok && action.kind === 'automations.delete' && result.message !== 'Automation action cancelled.') setSelected(null);
      if (result.ok && action.kind === 'automations.run') { setSelected(action.id); setTab('history'); }
    } finally { mutation.current = false; }
  };
  const open = (id: string, nextTab = 'overview') => { setSelected(id); setTab(nextTab); };
  const visible = rows.filter(row => (filter === 'all' || (filter === 'paused' ? row.status === 'paused' : ['active', 'running'].includes(row.status)))
    && `${row.name} ${row.description}`.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()));
  const currentPage = Math.min(page, Math.max(0, Math.ceil(visible.length / pageSize) - 1));
  const hasFilter = query.trim() !== '' || filter !== 'all';
  const detail = rows.find(row => row.id === selected);
  if (state.settings && !available) return <div data-ui-notice="" role="status" className="management-list-card management-empty-state">
    <span className="management-empty-icon" aria-hidden="true"><Clock /></span>
    <p className="management-empty-title">{t('Automations require daemon mode.')}</p>
  </div>;
  return <>
    {error && <p role="alert" data-ui-notice="" className="management-caption text-destructive">{t(error)}</p>}
    {selected ? detail
      ? <AutomationDetail row={detail} state={state} active={active && !editor} loading={loading} tab={tab} onTab={setTab}
          onBack={() => setSelected(null)} onRefresh={() => void load()} onEdit={() => setEditor({ row: detail })}
          onAction={action => void act(action)} refreshKey={refreshKey} />
      : <section className="flex flex-col gap-3"><p data-ui-notice="" role="status">{t('Automation is no longer available on this machine. Refresh the list.')}</p>
          <div className="management-actions"><Button variant="plain" disabled={disabled} onClick={() => void load()}>{t('Refresh automations')}</Button>
            <Button variant="plain" disabled={disabled} onClick={() => setSelected(null)}>{t('Back to automations')}</Button></div></section>
      : <section aria-label={t('Automations')}>
        <header className="management-heading"><div><h1 data-ui-notice="">{t('Automations')}</h1><p data-ui-notice="">{t('Local tasks')}</p></div><div className="management-actions">
          <Button variant="plain" size="icon-sm" aria-label={t('Refresh automations')} disabled={disabled || !available}
            onClick={() => void load()}><RefreshCw className={loading ? 'animate-spin motion-reduce:animate-none' : undefined} /></Button>
          <Button variant="outline" size="sm" disabled={disabled || !available} onClick={() => setEditor({ row: null })}><Plus />{t('New automation')}</Button>
        </div></header>
        <p data-ui-notice="" className="management-info-strip">{t('Local schedules need this computer awake, online, and running Droid. Closing this page does not pause them.')}</p>
        <ListToolbar label={t('Search automations')} placeholder={t('Search name or description')} value={query} onChange={value => { setQuery(value); setPage(0); }}>
          <ManagementChoice label={t('Automation status')} value={filter} onChange={value => { setFilter(value); setPage(0); }}
            options={[['all', t('All')], ['active', t('Enabled')], ['paused', t('Paused')]]} />
        </ListToolbar>
        {loading && <p role="status" data-ui-notice="" className="sr-only">{t('Loading automations…')}</p>}
        {((!loaded && loading) || visible.length > 0) && <div className="management-list-card" aria-busy={loading}>
          {!loaded && loading && <AutomationListLoading />}
          {visible.slice(currentPage * pageSize, (currentPage + 1) * pageSize).map(row => {
            const tone = statusTone(row);
            return <div className="management-rich-row" key={row.id}>
              <span className="management-row-tile" data-tone={tone} aria-hidden="true"><Clock /></span>
              <div className="management-rich-main">
                <div className="management-rich-top">
                  <Button variant="plain" size="none" className="management-item-title" disabled={disabled} onClick={() => open(row.id)}>{row.name}</Button>
                  <span data-ui-notice="" className="management-status-pill" data-tone={tone}>{t(row.valid ? row.status : 'Invalid configuration')}</span>
                  {row.blockedReason ? <span data-ui-notice="" className="management-badge-pill">{t('Configuration needs review')}</span> : null}
                  {!row.editable ? <span data-ui-notice="" className="management-badge-pill">{t('Managed elsewhere')}</span> : null}
                </div>
                {row.description ? <p className="management-rich-desc" title={row.description}>{row.description}</p> : null}
                <div className="management-rich-meta" data-ui-notice="">
                  <AutomationScheduleSummary schedule={row.schedule} />
                  <span aria-hidden="true">·</span>
                  <span>{row.status === 'paused' ? t('Schedule paused') : `${t('Next run')}: ${row.nextRunAt ? automationTime(row.nextRunAt, locale) : t('Unknown')}`}</span>
                  <span aria-hidden="true">·</span>
                  <span>{t(row.targetSessionId ? 'Deliver to a fixed session' : 'New session for each run')}</span>
                  {row.lastRunStatus ? <>
                    <span aria-hidden="true">·</span>
                    <span>{t('Latest run')}: {t(row.lastRunStatus)}</span>
                  </> : null}
                </div>
              </div>
              <div className="shrink-0">
                <AutomationActions row={row} disabled={disabled} onAction={action => void act(action)}
                  onEdit={() => setEditor({ row })} onHistory={() => open(row.id, 'history')} />
              </div>
            </div>;
          })}
        </div>}
        {loaded && !visible.length && !error && <div data-ui-notice="" className="management-list-card management-empty-state">
          <span className="management-empty-icon" aria-hidden="true">{hasFilter ? <Search /> : <Clock />}</span>
          <p className="management-empty-title">{t(rows.length ? 'No matching automations' : 'No local automations yet')}</p>
          {hasFilter && <Button variant="outline" size="sm" onClick={() => { setQuery(''); setFilter('all'); setPage(0); }}>{t('Clear filters')}</Button>}
        </div>}
        {loaded && visible.length > 0 && <Pagination label={t('Automation pages')} page={currentPage} pageSize={pageSize} count={visible.length} complete
          loading={loading} disabled={disabled} onPage={setPage} onPageSize={size => { setPageSize(size); setPage(0); }} />}
      </section>}
    {active && editor && <AutomationEditor row={editor.row} state={state} onClose={() => setEditor(null)}
      onSaved={result => {
        setEditor(null);
        if (result.automationId) open(result.automationId);
        void load().then(() => { if (result.message) state.setNotice({ ok: result.ok, message: result.message }); });
      }} />}
  </>;
}
