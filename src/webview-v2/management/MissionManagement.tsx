import { useI18n } from '@droidvisx/chat-ui/i18n';
import { useEffect, useState } from 'react';
import { Flag, Plus, RefreshCw, Search } from 'lucide-react';
import type { MissionControlCatalogFilter, MissionControlCatalogRow } from '../../shared/protocol/missionControlPanelProtocol';
import { formatLifecycle, lifecycleTone, matchesFilter } from '../mission/catalogPresentation';
import { Button } from '../ui/button';
import { Progress } from '../ui/progress';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '../ui/selection';
import { ManagementChoice } from './ManagementFields';
import type { ManagementState } from './useManagement';
import { DefaultsSettings } from './DefaultsSettings';
import { MissionListLoading } from './ManagementListLoading';
import { ListToolbar } from '@droidvisx/chat-ui/ui/list-toolbar';
import { Pagination } from '@droidvisx/chat-ui/ui/pagination';

const createdTime = new Intl.DateTimeFormat('zh-CN', { year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false });

const toneMap = { active: 'running', attention: 'paused', paused: 'paused', done: 'completed', muted: 'idle' } as const;

export function MissionManagement({ state, active }: { state: ManagementState; active: boolean }) {
  const { t } = useI18n();
  const [section, setSection] = useState('history');
  const [rows, setRows] = useState<readonly MissionControlCatalogRow[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<MissionControlCatalogFilter>('all');
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(0);
  const [pageSize, setPageSize] = useState(10);
  const load = () => {
    setLoading(true); setError(null);
    void state.run({ kind: 'missions.list' }).then(result => {
      setLoaded(true); setLoading(false);
      if (result.ok && result.missions) setRows(result.missions);
      else setError(result.message || '任务目录读取失败');
    });
  };
  useEffect(() => { if (active && section === 'history' && state.settings && !state.busy && !loaded && !loading) load(); }, [active, section, state.settings, state.busy, loaded, loading]);
  const visible = rows.filter(row => matchesFilter(row, filter)
    && `${row.title} ${row.workspaceLabel}`.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()));
  const currentPage = Math.min(page, Math.max(0, Math.ceil(visible.length / pageSize) - 1));
  const pageRows = visible.slice(currentPage * pageSize, (currentPage + 1) * pageSize);
  const pending = loading || !loaded;
  const hasFilter = query.trim() !== '' || filter !== 'all';
  return <section aria-label={t("Mission 管理")}><header className="management-heading"><h1>{t("Missions")}</h1>{section === 'history' && <div className="management-actions">
    <Button variant="plain" size="icon-sm" aria-label={t("刷新 Missions")} disabled={state.busy || pending} onClick={load}><RefreshCw className={pending ? 'animate-spin motion-reduce:animate-none' : undefined} /></Button>
    <Button variant="outline" size="sm" disabled={state.busy} onClick={() => void state.run({ kind: 'missions.new' })}><Plus />{t("新建任务")}</Button>
  </div>}</header>
    <Tabs value={section} onValueChange={value => { setSection(value); state.setNotice(null); }} className="management-page-tabs">
      <TabsList animatedIndicator indicatorVariant="surface" aria-label={t("Missions 页面")}><TabsTrigger value="history">{t("任务列表")}</TabsTrigger><TabsTrigger value="defaults">{t("默认设置")}</TabsTrigger></TabsList>
      <TabsContent value="defaults" forceMount hidden={section !== 'defaults'}><DefaultsSettings state={state} scope="missions" active={active && section === 'defaults'} /></TabsContent>
      <TabsContent value="history" forceMount hidden={section !== 'history'}>
    <ListToolbar label={t('搜索任务')} placeholder={t('搜索标题或仓库')} value={query} onChange={value => { setQuery(value); setPage(0); }}>
      <ManagementChoice label={t('Mission 状态')} value={filter} onChange={v => { setFilter(v as MissionControlCatalogFilter); setPage(0); }} options={[[ 'all', t('全部任务') ], ['running', t('进行中')], ['paused', t('已暂停')], ['completed', t('已完成')]]} />
    </ListToolbar>
    {error && <p role="alert" className="management-caption text-destructive">{t(error)}</p>}
    {pending && <p role="status" className="sr-only">{t("正在读取任务…")}</p>}
    {(!loaded || pageRows.length > 0) && <div className="management-list-card" role="region" aria-label={t("任务列表")} aria-busy={pending}>
      {!loaded && <MissionListLoading />}
      {pageRows.map(row => {
        const tone = toneMap[lifecycleTone(row.lifecycle)];
        return <div className="management-rich-row" key={row.catalogId}>
          <span className="management-row-tile" data-tone={tone} aria-hidden="true"><Flag /></span>
          <div className="management-rich-main">
            <div className="management-rich-top">
              <Button variant="plain" size="none" className="management-item-title" title={row.title} disabled={state.busy}
                onClick={() => void state.run({ kind: 'missions.open', id: row.catalogId })}>{row.title}</Button>
              <span data-ui-notice="" className="management-status-pill" data-tone={tone}>{t(formatLifecycle(row.lifecycle))}</span>
            </div>
            <div className="management-rich-meta" data-ui-notice="">
              <span title={row.workspaceLabel}>{row.workspaceLabel}</span>
              <span aria-hidden="true">·</span>
              <span title={row.computerLabel}>{row.computerLabel}</span>
              {row.createdAt ? <>
                <span aria-hidden="true">·</span>
                <time dateTime={row.createdAt} title={createdTime.format(new Date(row.createdAt))}>{createdTime.format(new Date(row.createdAt))}</time>
              </> : null}
            </div>
          </div>
          <div className="management-rich-aside">
            {row.progress ? <div className="management-mission-progress">
              <Progress value={row.progress.completed} max={Math.max(1, row.progress.total)}
                data-complete={row.progress.total > 0 && row.progress.completed >= row.progress.total ? 'true' : undefined}
                aria-label={t("{p0}的进度", { p0: row.title })}
                aria-valuetext={row.progress.total === 0 ? '尚未生成任务计划' : `已完成 ${row.progress.completed} 项，共 ${row.progress.total} 项`} />
              <span>{row.progress.completed}/{row.progress.total}</span>
            </div> : <span data-ui-notice="" className="management-badge-pill">{t("No plan yet")}</span>}
          </div>
        </div>;
      })}
    </div>}
    {!pending && !error && visible.length === 0 && <div data-ui-notice="" className="management-list-card management-empty-state">
      <span className="management-empty-icon" aria-hidden="true">{hasFilter ? <Search /> : <Flag />}</span>
      <p className="management-empty-title">{t("没有匹配的任务")}</p>
      {hasFilter && <Button variant="outline" size="sm" onClick={() => { setQuery(''); setFilter('all'); setPage(0); }}>{t("Clear filters")}</Button>}
    </div>}
    {loaded && visible.length > 0 && <Pagination label={t('任务分页')} page={currentPage} pageSize={pageSize} count={visible.length} complete
      loading={loading} disabled={state.busy || pending} onPage={setPage} onPageSize={size => { setPageSize(size); setPage(0); }} />}
      </TabsContent>
    </Tabs>
  </section>;
}
