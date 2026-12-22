import { useI18n } from '../i18n';
import { memo, useDeferredValue, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type Key } from 'react';
import { Check, ChevronDown, ChevronRight, Folder, FolderTree, List, Search, SlidersHorizontal } from 'lucide-react';
export interface ReviewFile { readonly path: string; readonly status: string; readonly changeKind?: string; readonly additions: number | null; readonly deletions: number | null }
import { Popover, PopoverContent, PopoverTrigger } from '../ui/overlays';
import { Button } from '../ui/button';
import { Input } from '../ui/input';
import { Checkbox } from '../ui/selection';
import { ToggleGroup, ToggleGroupItem } from '../ui/controls';
import { ResizeHandle } from '../ui/resize-handle';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '../ui/collapsible';
import { useVirtualList } from '../ui/useVirtualList';
import { ScrollArea } from '../ui/scroll-area';
import { ChangeFileIcon } from '../chat/ChangeFileIcon';
type FileRow = { readonly key: string; readonly directory: string; readonly file?: ReviewFile };
type VisibleRow = { readonly key: Key; readonly index: number; readonly start: number };
const fileStatusLabels: Readonly<Record<string, string>> = {
  unreviewed: 'Not reviewed', current: 'Selected', reviewed: 'Reviewed',
  'changed-after-review': 'Changed since review', 'open-only': 'Open only', 'restore-conflict': 'Restore conflict',
};
const visibleStatuses = new Set(['changed-after-review', 'open-only', 'restore-conflict']);
export interface ReviewFileFilters { readonly query: string; readonly unreviewed: boolean }
export function filterReviewFiles<T extends ReviewFile>(files: readonly T[], filters: ReviewFileFilters): T[] {
  const query = filters.query.toLowerCase();
  return files.filter(file => file.path.toLowerCase().includes(query) && (!filters.unreviewed || file.status !== 'reviewed'));
}
export const ReviewFiles = memo(function ReviewFiles({ files, selected, onSelect, filters, onFiltersChange, side = 'left', open = true }: {
  files: readonly ReviewFile[]; selected: string | null; onSelect(path: string): void;
  filters?: ReviewFileFilters; onFiltersChange?(filters: ReviewFileFilters): void;
  side?: 'left' | 'right'; open?: boolean;
}) {
  const { t } = useI18n();
  const [localFilters, setLocalFilters] = useState<ReviewFileFilters>({ query: '', unreviewed: false });
  const { query: filter, unreviewed } = filters ?? localFilters;
  const updateFilters = onFiltersChange ?? setLocalFilters;
  const setFilter = (query: string) => updateFilters({ query, unreviewed });
  const setUnreviewed = (unreviewed: boolean) => updateFilters({ query: filter, unreviewed });
  const [tree, setTree] = useState(side === 'right');
  const [collapsed, setCollapsed] = useState<ReadonlySet<string>>(new Set());
  const [width, setWidth] = useState(260);
  const [maxWidth, setMaxWidth] = useState(440);
  const panel = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    const container = panel.current?.parentElement;
    if (!container) return;
    const narrow = window.matchMedia('(max-width: 700px)');
    const measure = () => setMaxWidth(Math.min(440, Math.floor(container.clientWidth * (narrow.matches ? .8 : .45))));
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(container);
    narrow.addEventListener('change', measure);
    return () => { observer.disconnect(); narrow.removeEventListener('change', measure); };
  }, []);
  const minWidth = Math.min(200, maxWidth);
  const visibleWidth = Math.min(maxWidth, Math.max(minWidth, width));
  const query = useDeferredValue(filter.toLowerCase());
  const previousFilter = useRef({ query, unreviewed, tree });
  const filtered = useMemo(() => filterReviewFiles(files, { query, unreviewed }), [files, query, unreviewed]);
  const groups = useMemo(() => {
    const value = new Map<string, ReviewFile[]>();
    for (const file of filtered) {
      const directory = tree ? file.path.slice(0, file.path.lastIndexOf('/')) : '';
      const key = tree && file.path.includes('/') ? directory : '';
      const rows = value.get(key);
      if (rows) rows.push(file); else value.set(key, [file]);
    }
    return [...value];
  }, [filtered, tree]);
  const groupCounts = useMemo(() => new Map(groups.map(([directory, items]) => [directory, items.length])), [groups]);
  const reviewedCount = useMemo(() => files.filter(file => file.status === 'reviewed').length, [files]);
  const allReviewed = files.length > 0 && reviewedCount === files.length;
  const totals = useMemo(() => {
    let additions = 0, deletions = 0, hasCounts = false;
    for (const file of files) {
      if (file.additions !== null) { additions += file.additions; hasCounts = true; }
      if (file.deletions !== null) { deletions += file.deletions; hasCounts = true; }
    }
    return hasCounts ? { additions, deletions } : null;
  }, [files]);
  const rows = useMemo(() => groups.flatMap(([directory, files]): FileRow[] => [
    ...(directory ? [{ key: `directory:${directory}`, directory }] : []),
    ...(!directory || !collapsed.has(directory) ? files.map((file) => ({ key: `file:${file.path}`, directory, file })) : []),
  ]), [groups, collapsed]);
  const keys = useMemo(() => rows.map((row) => row.key), [rows]);
  const virtual = rows.length > 200;
  const list = useVirtualList({ keys, enabled: virtual, useFlushSync: false, revealKey: selected ? `file:${selected}` : null,
    estimateSize: (index) => {
      const file = rows[index]?.file;
      if (!file) return 28;
      const contentHeight = 18 + (!tree && file.path.includes('/') ? 16 : 0) + (visibleStatuses.has(file.status) ? 16 : 0);
      // Include compact row padding; actual sizes are measured after rendering.
      return Math.max(28, contentHeight + 6);
    } });
  useLayoutEffect(() => {
    if (!selected || !tree) return;
    const directory = selected.slice(0, selected.lastIndexOf('/'));
    setCollapsed((old) => {
      if (!old.has(directory)) return old;
      const next = new Set(old); next.delete(directory); return next;
    });
  }, [selected, tree]);
  useLayoutEffect(() => {
    const previous = previousFilter.current;
    if (previous.query !== query || previous.unreviewed !== unreviewed || previous.tree !== tree) {
      // Replace pending selected-row reconciliation when filters reset the list.
      list.virtualizer.scrollToOffset(0);
      if (list.viewport.current) list.viewport.current.scrollTop = 0;
      previousFilter.current = { query, unreviewed, tree };
    }
  }, [query, unreviewed, tree, virtual, list.viewport, list.virtualizer]);
  // Evaluate the disabled range too, so filtering down to a short list clears
  // the cached virtual scroll offset before the long list is enabled again.
  const virtualItems = list.virtualizer.getVirtualItems();
  const visible: VisibleRow[] = virtual ? virtualItems : rows.map((row, index) => ({ key: row.key, index, start: 0 }));
  const visibleGroups = new Map<string, VisibleRow[]>();
  for (const item of visible) {
    const directory = rows[item.index]!.directory;
    const group = visibleGroups.get(directory);
    if (group) group.push(item); else visibleGroups.set(directory, [item]);
  }
  const rowProps = (item: (typeof visible)[number]) => ({
    'data-index': item.index, 'data-virtual-row': item.index,
    ref: virtual ? list.virtualizer.measureElement : undefined,
    style: { display: 'flow-root', ...(virtual ? { position: 'absolute', top: 0, left: 0, width: '100%', transform: `translateY(${item.start}px)` } : {}) } as CSSProperties,
  });
  return <aside ref={panel} className="review-files" data-side={side} data-open={open ? 'true' : 'false'} aria-hidden={!open || undefined} inert={!open || undefined} aria-label={t("Changed files")} style={{ '--review-files-width': `${visibleWidth}px` } as CSSProperties}>
    <div className="review-files-inner">
    <div className="review-files-head">
      <div data-ui-notice="" className="review-files-title">
        <strong>{unreviewed ? t("Unreviewed files") : t("Changed files")}</strong>
        <span className="review-files-count">{filtered.length === files.length ? files.length : `${filtered.length} / ${files.length}`}</span>
      </div>
      <div className="review-files-head-actions">
        <Popover><PopoverTrigger asChild><Button variant="ghost" size="icon-sm" className="review-files-filter-btn" aria-label={t("File filters")} data-active={unreviewed}><SlidersHorizontal /></Button></PopoverTrigger>
          <PopoverContent className="review-file-options p-1" data-motion="anchored" align="end" sideOffset={4}>
            <label className="review-unreviewed"><Checkbox checked={unreviewed} onCheckedChange={(checked) => setUnreviewed(checked === true)} />{t("Unreviewed only")}</label>
          </PopoverContent>
        </Popover>
        <ToggleGroup type="single" className="review-file-layout" aria-label={t("File layout")} value={tree ? 'tree' : 'list'} onValueChange={(value) => { if (value) setTree(value === 'tree'); }}>
          <ToggleGroupItem className="h-6 w-6 p-1" value="list" aria-label={t("Show flat file list")} title={t("List view")}><List aria-hidden="true" /></ToggleGroupItem>
          <ToggleGroupItem className="h-6 w-6 p-1" value="tree" aria-label={t("Show file tree")} title={t("Tree view")}><FolderTree aria-hidden="true" /></ToggleGroupItem>
        </ToggleGroup>
      </div>
    </div>
    {files.length > 0 ? <div data-ui-notice="" className="review-files-summary">
      <span className="review-files-read" data-all={allReviewed ? 'true' : undefined}>
        <Check aria-hidden="true" /><span>{t('{reviewed} of {total} reviewed', { reviewed: reviewedCount, total: files.length })}</span>
      </span>
      {totals ? <span className="review-file-stats"><i>+{totals.additions}</i><b>−{totals.deletions}</b></span> : null}
    </div> : null}
    <div className="review-files-search-bar">
      <div className="review-file-search"><Search aria-hidden="true" />
        <Input className="h-[26px] rounded-[6px] border-0 bg-[var(--fill-1)] pl-7 text-xs hover:bg-[var(--fill-2)] focus:bg-[var(--fill-2)] focus-visible:outline-none" type="search" aria-label={t("Filter files")} placeholder={t("Filter files")} value={filter} onChange={(event) => setFilter(event.target.value)} />
      </div>
    </div>
    <ScrollArea className="review-file-scroll" viewportClassName="review-file-list" viewportRef={list.viewport}
      aria-label={t("Changed files")} viewportProps={{ onKeyDown: list.onKeyDown, onFocusCapture: list.onFocusCapture, onBlurCapture: list.onBlurCapture }}>
      <div style={virtual ? { position: 'relative', height: list.virtualizer.getTotalSize() } : undefined}>
      {[...visibleGroups].map(([directory, items]) => <Collapsible key={directory} open={!directory || !collapsed.has(directory)} onOpenChange={(open) => setCollapsed((old) => {
        const next = new Set(old); if (open) next.delete(directory); else next.add(directory); return next;
      })}>
        {items.filter((item) => !rows[item.index]!.file).map((item) => <div key={item.key} {...rowProps(item)}><CollapsibleTrigger asChild><Button variant="plain" size="none" className="review-directory" data-count={groupCounts.get(directory)} aria-label={`${collapsed.has(directory) ? t("Expand") : t("Collapse")} ${directory}`}>
          {collapsed.has(directory) ? <ChevronRight aria-hidden="true" /> : <ChevronDown aria-hidden="true" />}<Folder aria-hidden="true" /><span title={directory}>{directory}</span>
        </Button></CollapsibleTrigger></div>)}
        <CollapsibleContent>{items.filter((item) => rows[item.index]!.file).map((item) => {
          const file = rows[item.index]!.file!;
          const basename = file.path.split('/').at(-1)!;
          const directory = file.path.includes('/') ? file.path.slice(0, file.path.lastIndexOf('/')) : '';
          const reviewState = t(fileStatusLabels[file.status] ?? file.status);
          const label = [file.path, reviewState, file.changeKind,
            file.additions === null ? null : t('{count} additions', { count: file.additions }),
            file.deletions === null ? null : t('{count} deletions', { count: file.deletions })].filter(Boolean).join(', ');
          return <div key={item.key} {...rowProps(item)}><Button variant="plain" size="none" className="review-file"
          data-nested={tree && directory ? 'true' : undefined}
          data-review-status={file.status} aria-current={selected === file.path ? 'true' : undefined} aria-label={label} onClick={() => onSelect(file.path)} title={`${file.path}\n${reviewState}`}>
          {file.changeKind ? <span className="review-file-kind" data-kind={file.changeKind} title={file.changeKind} aria-hidden="true">{file.changeKind === 'untracked' ? 'U' : file.changeKind[0]!.toUpperCase()}</span>
            : <ChangeFileIcon path={file.path} />}
          <span className="review-file-name">
            <span className="review-file-basename" title={basename}>{basename}</span>
            {!tree && directory ? <small className="review-file-directory" title={directory}>{directory}</small> : null}
            {visibleStatuses.has(file.status) ? <small className="review-file-review-state">{reviewState}</small> : null}
          </span>
          <span className="review-file-stats"><i>{file.additions === null ? '' : `+${file.additions}`}</i><b>{file.deletions === null ? '' : `−${file.deletions}`}</b></span>
          <Check className="review-file-check" data-reviewed={file.status === 'reviewed' ? 'true' : 'false'} aria-hidden="true" />
        </Button></div>;
        })}</CollapsibleContent>
      </Collapsible>)}
      </div>
      {!filtered.length ? <p data-ui-notice="" className="review-empty">{files.length === 0 ? t("No changed files in this scope.") : t("No matching files.")}
        {files.length > 0 ? <Button variant="link" size="sm" onClick={() => updateFilters({ query: '', unreviewed: false })}>{t("Clear filters")}</Button> : null}
      </p> : null}
    </ScrollArea>
    </div>
    <ResizeHandle edge={side === 'right' ? 'left' : 'right'} value={visibleWidth} min={minWidth} max={maxWidth} defaultValue={260} label={t("Resize file sidebar")} onValueChange={setWidth} />
  </aside>;
});
