import type { SessionSummary } from './sessions';

export type SessionGroupBy = 'time' | 'worktree' | 'none';
export type SessionSortBy = 'updated' | 'messages' | 'title';

interface SessionGroup<T extends SessionSummary> {
  readonly key: string;
  readonly label: string | null;
  readonly items: readonly T[];
}

const DAY_MS = 86_400_000;
type TimeBucket = 'today' | 'yesterday' | 'week' | 'older';
const TIME_BUCKETS: readonly { readonly key: TimeBucket; readonly label: string }[] = [
  { key: 'today', label: 'Today' },
  { key: 'yesterday', label: 'Yesterday' },
  { key: 'week', label: 'Previous 7 days' },
  { key: 'older', label: 'Older' },
];

function timeBucket(stamp: number, startOfToday: number): TimeBucket {
  if (stamp >= startOfToday) return 'today';
  if (stamp >= startOfToday - DAY_MS) return 'yesterday';
  if (stamp >= startOfToday - 7 * DAY_MS) return 'week';
  return 'older';
}

function compareSessions(a: SessionSummary, b: SessionSummary, sortBy: SessionSortBy): number {
  if (sortBy === 'messages') {
    return (b.messageCount ?? 0) - (a.messageCount ?? 0) || modifiedStamp(b) - modifiedStamp(a);
  }
  if (sortBy === 'title') {
    return a.title.localeCompare(b.title);
  }
  return modifiedStamp(b) - modifiedStamp(a);
}

/** Favorites first, then relative-time, worktree, or flat groups sorted by the active criterion. */
export function groupSessions<T extends SessionSummary>(
  items: readonly T[],
  now = new Date(),
  options?: { readonly groupBy?: SessionGroupBy; readonly sortBy?: SessionSortBy },
): readonly SessionGroup<T>[] {
  const sortBy = options?.sortBy ?? 'updated';
  const groupBy = options?.groupBy ?? 'time';
  const sorted = [...items].sort((a, b) => compareSessions(a, b, sortBy));
  if (groupBy === 'none') {
    return sorted.length > 0 ? [{ key: 'all', label: null, items: sorted }] : [];
  }
  if (groupBy === 'worktree') {
    const groups: SessionGroup<T>[] = [];
    const main: T[] = [];
    const byWorktree = new Map<string, { label: string; items: T[] }>();
    for (const session of sorted) {
      if (!session.worktree) {
        main.push(session);
        continue;
      }
      const key = session.worktree.path || session.worktree.branch || 'worktree';
      const label = session.worktree.branch || session.worktree.path;
      const existing = byWorktree.get(key);
      if (existing === undefined) byWorktree.set(key, { label, items: [session] });
      else existing.items.push(session);
    }
    if (main.length > 0) groups.push({ key: 'main', label: 'Main workspace', items: main });
    for (const [key, entry] of byWorktree) {
      groups.push({ key: `worktree:${key}`, label: entry.label, items: entry.items });
    }
    return groups;
  }
  const groups: SessionGroup<T>[] = [];
  const favorites = sorted.filter((session) => session.isFavorite);
  if (favorites.length > 0) groups.push({ key: 'favorites', label: 'Favorites', items: favorites });
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const buckets = new Map<TimeBucket, T[]>();
  for (const session of sorted) {
    if (session.isFavorite) continue;
    const bucket = timeBucket(modifiedStamp(session), startOfToday);
    const members = buckets.get(bucket);
    if (members === undefined) buckets.set(bucket, [session]);
    else members.push(session);
  }
  for (const { key, label } of TIME_BUCKETS) {
    const members = buckets.get(key);
    if (members !== undefined) groups.push({ key, label, items: members });
  }
  return groups;
}

function modifiedStamp(session: SessionSummary): number {
  const stamp = Date.parse(session.modifiedTime);
  return Number.isNaN(stamp) ? 0 : stamp;
}
