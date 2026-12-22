import { useI18n } from '../i18n';
import { useUiEnvironment } from '../environment';
import { groupSessions } from './sessionGroups';
import { formatRelativeTime } from './relativeTime';
import type { SessionMenuState, SessionActions, SessionSummary } from './sessions';
import { useEffect, useMemo, useRef, useState, type ComponentProps, type ReactNode } from 'react';
import { Archive, ChevronRight, GitBranch, History, LoaderCircle, MessageSquare, Pencil, Plus, Search, Settings2, Star, X } from 'lucide-react';
import { Button } from '../ui/button';
import { Input } from '../ui/input';
import { Popover, PopoverAnchor, PopoverContent, PopoverTrigger } from '../ui/overlays';
import { Collapsible, CollapsibleTrigger, CollapsibleContent } from '../ui/collapsible';
import { ScrollArea } from '../ui/scroll-area';

export function SessionMenu({ state, actions, disabled, open, openSignal, onOpenChange, maxSearchLength, maxTitleLength, trigger, align = 'end', anchorRef }: {
  readonly maxSearchLength?: number;
  readonly maxTitleLength?: number;
  readonly trigger?: ReactNode;
  readonly align?: ComponentProps<typeof PopoverContent>['align'];
  readonly anchorRef?: ComponentProps<typeof PopoverAnchor>['virtualRef'];
  readonly state: SessionMenuState;
  readonly actions: SessionActions;
  readonly disabled: boolean;
  readonly open: boolean;
  readonly openSignal?: number;
  readonly onOpenChange: (open: boolean) => void;
}) {
  const { t } = useI18n();
  const { assistantName } = useUiEnvironment();
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<'all' | 'favorites'>('all');
  const searchInput = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (open) searchInput.current?.focus({ preventScroll: true });
  }, [open, openSignal]);
  const [archived, setArchived] = useState(false);
  const [pending, setPending] = useState(false);
  const pendingRef = useRef(false);
  useEffect(() => {
    pendingRef.current = false;
    setPending(false);
  }, [state.sessions, state.archived]);
  const normalized = search.trim().toLocaleLowerCase();
  const favoriteCount = useMemo(() => state.sessions.items.filter((item) => item.isFavorite).length, [state.sessions.items]);
  const groups = useMemo(() => groupSessions(state.sessions.items.filter((item) =>
    (filter === 'all' || item.isFavorite) &&
    (item.title.toLocaleLowerCase().includes(normalized) || item.id.toLocaleLowerCase().includes(normalized)))), [filter, normalized, state.sessions.items]);
  const catalogIds = useMemo(() => new Set(state.sessions.items.map((item) => item.id)), [state.sessions.items]);
  const archivedEntries = state.archived.items;
  const controlsDisabled = disabled || pending || state.sessions.status === 'loading';
  const runOnce = (action: () => void) => {
    if (controlsDisabled || pendingRef.current) return;
    pendingRef.current = true;
    setPending(true);
    action();
  };
  const select = (id: string) => runOnce(() => { actions.handleSelectSession(id); onOpenChange(false); });
  const searchContent = () => {
    const query = search.trim();
    if (query && !disabled) actions.handleSearchContent?.(query);
  };
  const hasFooter = Boolean(
    actions.handleNewSession ||
    actions.handleManageSessions ||
    (state.worktreeCreateAvailable && actions.handleCreateWorktreeSession),
  );
  return (
    <Popover open={open} onOpenChange={onOpenChange}>
      {anchorRef ? <PopoverAnchor virtualRef={anchorRef} /> : null}
      <PopoverTrigger asChild>{trigger ?? <Button variant="ghost" size="icon-sm" className="data-[state=open]:bg-[var(--control-surface-active)] data-[state=open]:text-foreground" aria-label={t("Sessions")}><History className="size-3.5" /></Button>}</PopoverTrigger>
      <PopoverContent align={align} sideOffset={8} aria-label={t("Session history")} className="v2-composer-panel flex w-[356px] max-w-[calc(100vw-24px)] flex-col overflow-hidden p-0">
        <div className="grid h-10 min-w-0 shrink-0 grid-cols-[16px_minmax(0,1fr)_auto] items-center gap-2 border-b border-[var(--hairline,var(--panel-edge))] px-3 text-muted-foreground">
          <Search aria-hidden="true" className="pointer-events-none size-3.5 justify-self-center" />
          <Input ref={searchInput} className="h-9 min-w-0 appearance-none rounded-none border-0 bg-transparent p-0 text-[12.5px] text-foreground shadow-none outline-none placeholder:text-[12px] focus-visible:border-transparent focus-visible:ring-0" type="search" aria-label={t("Search sessions")} placeholder={actions.handleSearchContent ? t("Search chats · Enter searches content") : t("Search chats")}
            maxLength={maxSearchLength} value={search} onChange={(event) => setSearch(event.target.value)} onKeyDown={(event) => {
            if (event.key === 'Enter' && !event.nativeEvent.isComposing && event.keyCode !== 229) { event.preventDefault(); searchContent(); }
          }} />
          {search ? (
            <Button variant="plain" size="none" type="button" className="dvx-session-clear-btn" aria-label={t("Clear search")} title={t("Clear search")}
              onClick={() => { setSearch(''); searchInput.current?.focus({ preventScroll: true }); }}>
              <X className="size-3" />
            </Button>
          ) : null}
        </div>
        {state.sessions.items.length > 0 ? (
          <div className="dvx-session-filters">
            <div className="dvx-session-filter-pills" role="group" aria-label={t("Sessions")}>
              <Button variant="plain" size="none" type="button" className="dvx-session-filter-pill"
                data-active={filter === 'all' || undefined} aria-pressed={filter === 'all'}
                onClick={() => setFilter('all')}>
                {t("All")} <span className="tabular-nums opacity-70">{state.sessions.items.length}</span>
              </Button>
              <Button variant="plain" size="none" type="button" className="dvx-session-filter-pill"
                data-active={filter === 'favorites' || undefined} aria-pressed={filter === 'favorites'}
                onClick={() => setFilter('favorites')}>
                {t("Starred")} <span className="tabular-nums opacity-70">{favoriteCount}</span>
              </Button>
            </div>
            {search.trim() && actions.handleSearchContent ? (
              <Button variant="plain" size="none" type="button" className="dvx-session-content-btn" disabled={disabled}
                onClick={searchContent}>{t("Search content")}</Button>
            ) : null}
          </div>
        ) : null}
        {state.sessions.message ? <p data-ui-notice="" role={state.sessions.status === 'error' ? 'alert' : 'status'} className="select-none border-b border-[var(--hairline,var(--panel-edge))] px-3 py-1.5 text-[11px] text-muted-foreground">{state.sessions.message}</p> : null}
        {pending || state.sessions.status === 'loading' ? <p data-ui-notice="" role="status" className="select-none border-b border-[var(--hairline,var(--panel-edge))] px-3 py-1.5 text-[11px] text-muted-foreground">{pending ? t("Waiting for {p0}…", { p0: assistantName }) : t("Loading sessions…")}</p> : null}
        <ScrollArea className="dvx-session-scroll" viewportClassName="dvx-session-viewport"
          nonce={typeof document !== 'undefined' ? document.querySelector<HTMLScriptElement>('script[nonce]')?.nonce : undefined}>
          <div className="space-y-1 p-1.5">
            {groups.map((group) => <section key={group.key} aria-label={group.label ? t(group.label) : undefined}>
              <h3 className="px-2.5 pt-1.5 pb-1 text-[10.5px] font-medium tracking-wide text-muted-foreground">{group.label ? t(group.label) : null}</h3>
              {group.items.map((entry) => <SessionRow key={entry.id} entry={entry} maxTitleLength={maxTitleLength} disabled={controlsDisabled} actions={actions} runOnce={runOnce} onSelect={() => select(entry.id)} />)}
            </section>)}
            {groups.length === 0 && state.sessions.status !== 'loading' ? <p data-ui-notice="" className="px-2.5 py-3 text-center text-[12px] text-muted-foreground">{search.trim() ? t("No sessions match your search.") : state.sessions.status === 'ready' ? t("No {p0} sessions found.", { p0: assistantName }) : t("Session history has not loaded yet.")}</p> : null}
          {state.sessionSearch === null ? null : <section aria-label={t("Content matches")} className="space-y-1 border-t border-[var(--hairline,var(--panel-edge))] pt-1.5 text-[12px]">
            <h3 className="px-2.5 font-medium">{t("Content matches · “")}{state.sessionSearch.query}”</h3>
            {state.sessionSearch.status === 'error' ? <p role="alert" className="px-2.5 text-destructive">{state.sessionSearch.message}</p> : state.sessionSearch.items.length === 0 ? <p data-ui-notice="" className="px-2.5 text-muted-foreground">{t("No content matches.")}</p> : state.sessionSearch.items.map((hit) => {
              const body = <><span>{hit.title}</span>{hit.snippet === null ? null : <span className="line-clamp-3 text-[11px] text-muted-foreground">{hit.snippet}</span>}</>;
              return catalogIds.has(hit.id) ? <Button key={hit.id} variant="ghost" className="h-auto w-full flex-col items-start gap-0.5 whitespace-normal rounded-[8px] px-2.5 py-1.5 text-left text-[12px]" disabled={controlsDisabled} onClick={() => select(hit.id)}>{body}</Button>
                : <div key={hit.id} title={t("This session belongs to another workspace")} className="space-y-0.5 px-2.5 py-1.5">{body}<p data-ui-notice="" className="text-[11px] text-muted-foreground">{t("Other workspace")}</p></div>;
            })}
          </section>}
          {actions.handleRefreshArchived ? <Collapsible open={archived} onOpenChange={(open) => {
            setArchived(open);
            if (open && state.archived.status === 'idle') actions.handleRefreshArchived?.();
          }} asChild><section aria-label={t("Archived sessions")} className="mt-1 border-t border-[var(--hairline,var(--panel-edge))] pt-1">
            <CollapsibleTrigger asChild><Button variant="ghost" size="sm" className="h-7 w-full justify-start gap-1.5 rounded-[8px] px-2.5 text-[12px] font-normal text-muted-foreground"><ChevronRight className={`size-3 transition-transform motion-reduce:transition-none ${archived ? 'rotate-90' : ''}`} />{t("Archived")}{state.archived.status === 'ready' && archivedEntries.length ? ` (${archivedEntries.length})` : ''}</Button></CollapsibleTrigger>
            <CollapsibleContent>
              {state.archived.status === 'error' ? <p data-ui-notice="" role="alert" className="select-none px-1.5 py-1 text-[11px] text-destructive">{state.archived.message}</p> : null}
              {state.archived.status === 'loading' || state.archived.status === 'idle' ? <p data-ui-notice="" role="status" className="select-none px-1.5 py-1 text-[11px] text-muted-foreground">{t("Loading archived sessions…")}</p> : null}
              {archivedEntries.map((entry) => <div key={entry.id} className="group flex min-h-6 items-center gap-1.5 px-1.5 text-[11.5px]">
                <span className="min-w-0 flex-1 truncate" title={entry.archivedTime}>{entry.title}</span>
                {actions.handleUnarchiveSession ? <Button variant="ghost" size="sm" className="h-5 px-1.5 text-[10.5px]" aria-label={t("Restore {p0}", { p0: entry.title })} disabled={controlsDisabled || state.archived.status === 'loading'} onClick={() => runOnce(() => actions.handleUnarchiveSession?.(entry.id))}>{t("Restore")}</Button> : null}
              </div>)}
              {state.archived.status === 'ready' && archivedEntries.length === 0 ? <p data-ui-notice="" className="px-1.5 py-1 text-[11px] text-muted-foreground">{t("No archived sessions.")}</p> : null}
            </CollapsibleContent>
          </section></Collapsible> : null}
          </div>
        </ScrollArea>
        {hasFooter ? (
          <div className="dvx-session-footer">
            <div className="flex min-w-0 items-center gap-1">
              {actions.handleNewSession ? (
                <Button variant="plain" size="none" type="button" className="dvx-session-footer-btn dvx-session-footer-primary"
                  disabled={disabled} onClick={() => { actions.handleNewSession?.(); onOpenChange(false); }}>
                  <Plus className="size-3.5" aria-hidden="true" />
                  <span>{t("New chat")}</span>
                </Button>
              ) : null}
              {state.worktreeCreateAvailable && actions.handleCreateWorktreeSession ? (
                <Button variant="plain" size="none" type="button" className="dvx-session-footer-btn"
                  disabled={controlsDisabled} title={t("New session in a worktree…")}
                  onClick={() => runOnce(() => { actions.handleCreateWorktreeSession?.(); onOpenChange(false); })}>
                  <GitBranch className="size-3" aria-hidden="true" />
                  <span>{t("worktree")}</span>
                </Button>
              ) : null}
            </div>
            {actions.handleManageSessions ? (
              <Button variant="plain" size="none" type="button" className="dvx-session-footer-btn"
                onClick={() => { actions.handleManageSessions?.(); onOpenChange(false); }}>
                <Settings2 className="size-3" aria-hidden="true" />
                <span>{t("All sessions")}</span>
              </Button>
            ) : null}
          </div>
        ) : null}
      </PopoverContent>
    </Popover>
  );
}

function SessionRow({ entry, maxTitleLength, disabled, actions, runOnce, onSelect }: {
  readonly maxTitleLength?: number;
  readonly entry: SessionSummary;
  readonly disabled: boolean;
  readonly actions: SessionActions;
  readonly runOnce: (action: () => void) => void;
  readonly onSelect: () => void;
}) {
  const { t, locale } = useI18n();
  const [renaming, setRenaming] = useState(false);
  const [title, setTitle] = useState(entry.title);
  useEffect(() => { setRenaming(false); setTitle(entry.title); }, [entry.title]);
  const submitRename = () => {
    setRenaming(false);
    if (title.trim() && title.trim() !== entry.title) actions.handleRenameSession?.(entry.id, title.trim());
    else setTitle(entry.title);
  };
  const parsedTime = Date.parse(entry.modifiedTime);
  const ageLabel = Number.isFinite(parsedTime) ? formatRelativeTime(parsedTime, Date.now(), locale) : '';
  const metaParts: string[] = [];
  if (entry.active) metaParts.push(t("Current"));
  if (entry.messageCount !== undefined && entry.messageCount > 0) metaParts.push(`${entry.messageCount} ${t("msgs")}`);
  if (entry.worktree) metaParts.push(`${t("worktree")}${entry.worktree.branch ? ` · ${entry.worktree.branch}` : ''}`);
  if (entry.badge) metaParts.push(entry.badge);
  return <div className="v2-session-row group relative flex min-w-0 items-center rounded-[10px] px-0.5 [&_svg]:size-3.5" data-current={entry.active || undefined}>
    {renaming ? <form className="flex w-full gap-1 p-1" onSubmit={(event) => {
      event.preventDefault();
      submitRename();
    }}>
      <Input aria-label={t("Session title")} autoFocus maxLength={maxTitleLength} value={title} onBlur={submitRename} onChange={(event) => setTitle(event.target.value)} onKeyDown={(event) => {
        if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); setRenaming(false); setTitle(entry.title); }
        if (event.key === 'Enter' && (event.nativeEvent.isComposing || event.keyCode === 229)) event.preventDefault();
      }} />
    </form> : <>
      <Button variant="plain" size="none" className={`flex min-h-[44px] min-w-0 flex-1 items-center gap-2.5 rounded-[9px] px-2.5 py-1.5 text-left ${entry.active ? 'text-foreground disabled:opacity-100' : 'text-foreground/90'}`} aria-label={entry.running ? `${entry.title} · ${t("Turn still running.")}` : entry.title} aria-current={entry.active ? 'true' : undefined} title={entry.modifiedTime} disabled={disabled || entry.active} onClick={onSelect}>
        <span className="dvx-session-glyph" aria-hidden="true">
          {entry.running
            ? <LoaderCircle className="size-3.5 shrink-0 motion-safe:animate-spin text-[var(--accent)]" />
            : entry.active
              ? <span className="dvx-session-active-dot" />
              : <MessageSquare className="size-3.5 shrink-0 text-muted-foreground/80" />}
        </span>
        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="flex min-w-0 items-baseline justify-between gap-2">
            <span className={`truncate text-[12.5px] leading-tight ${entry.active ? 'font-medium text-foreground' : 'font-normal'}`}>{entry.title}</span>
            <span className="flex shrink-0 items-center gap-1 transition-opacity duration-150 group-hover:opacity-0 group-focus-within:opacity-0">
              {entry.isFavorite ? <Star className="size-3 shrink-0 fill-amber-400 text-amber-400" aria-hidden="true" /> : null}
              {ageLabel ? <time dateTime={entry.modifiedTime} className="text-[10.5px] tabular-nums text-muted-foreground">{ageLabel}</time> : null}
            </span>
          </span>
          {metaParts.length > 0 ? (
            <span className="truncate text-[11px] leading-tight text-muted-foreground" title={entry.worktree?.path}>
              {metaParts.join(' · ')}
            </span>
          ) : null}
        </span>
      </Button>
      <div className="v2-session-row-actions pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 flex items-center gap-0.5 rounded-[8px] px-1 py-0.5 opacity-0 transition-opacity duration-150 group-hover:pointer-events-auto group-hover:opacity-100 group-focus-within:pointer-events-auto group-focus-within:opacity-100 [&>button]:size-6 [&>button]:rounded-[6px] [&>button]:text-muted-foreground">
      {entry.active ? <>
        {actions.handleRenameSession ? <Button variant="ghost" size="icon-sm" aria-label={t("Rename {p0}", { p0: entry.title })} title={t("Rename")} disabled={disabled} onClick={() => { setTitle(entry.title); setRenaming(true); }}><Pencil /></Button> : null}
        {actions.handleForkSession ? <Button variant="ghost" size="icon-sm" aria-label={t("Fork {p0}", { p0: entry.title })} title={t("Fork chat")} disabled={disabled} onClick={() => runOnce(() => actions.handleForkSession?.(entry.id))}><GitBranch /></Button> : null}
      </> : actions.handleArchiveSession ? <Button variant="ghost" size="icon-sm" aria-label={t("Archive {p0}", { p0: entry.title })} title={t("Archive")} disabled={disabled} onClick={() => runOnce(() => actions.handleArchiveSession?.(entry.id))}><Archive /></Button> : null}
      {actions.handleToggleFavorite ? <Button variant="ghost" size="icon-sm" aria-label={t("Favorite {p0}", { p0: entry.title })} title={entry.isFavorite ? t("Unfavorite") : t("Favorite")} aria-pressed={entry.isFavorite} disabled={disabled} onClick={() => runOnce(() => actions.handleToggleFavorite?.(entry.id, !entry.isFavorite))}><Star className={entry.isFavorite ? 'fill-amber-400 text-amber-400' : undefined} /></Button> : null}
      </div>
    </>}
  </div>;
}
