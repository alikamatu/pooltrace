'use client';

import type { DataFreshnessStatus, SyncFreshnessRollup } from '@pooltrace/contracts';
import { useSyncStatusQuery } from '../../hooks/use-pooltrace-queries';
import { formatRelativeTime, formatUtcTimestamp } from '../../lib/formatters';

const STATUS_LABEL: Record<DataFreshnessStatus, string> = {
  fresh: 'Fresh',
  stale: 'Stale',
  unavailable: 'Unavailable',
};

const STATUS_RANK: Record<DataFreshnessStatus, number> = {
  fresh: 0,
  stale: 1,
  unavailable: 2,
};

function worstStatus(feeds: SyncFreshnessRollup[]): DataFreshnessStatus {
  return feeds.reduce<DataFreshnessStatus>(
    (worst, feed) => (STATUS_RANK[feed.status] > STATUS_RANK[worst] ? feed.status : worst),
    'fresh',
  );
}

/**
 * App-wide sync chip. The word Fresh, Stale, or Unavailable is the worst
 * feed on GET /health/sync. The clock is the newest successful run.
 */
export function SyncIndicator({ className = '' }: { className?: string }) {
  const sync = useSyncStatusQuery();
  const feeds = sync.data?.freshness ?? [];
  const status = feeds.length > 0 ? worstStatus(feeds) : null;
  const at = sync.data?.lastSuccessfulSyncAt ?? null;
  const dot =
    sync.isError || status === 'unavailable' || !at
      ? 'bg-border-strong'
      : status === 'stale'
        ? 'bg-warning'
        : 'bg-success';
  const label = status ? STATUS_LABEL[status] : null;
  const text = sync.isLoading
    ? 'Checking sync…'
    : sync.isError || !status
      ? 'Unavailable'
      : at
        ? `${label} · ${formatRelativeTime(at)}`
        : label ?? 'Unavailable';
  const title = feeds
    .map(
      (feed) =>
        `${feed.label}: ${STATUS_LABEL[feed.status]}${
          feed.lastSuccessfulAt ? `, ${formatUtcTimestamp(feed.lastSuccessfulAt)}` : ''
        }`,
    )
    .join('\n');

  return (
    <p
      className={`flex items-center gap-1.5 whitespace-nowrap text-[12px] text-muted ${className}`}
      title={title || undefined}
    >
      <span className={`size-1.5 rounded-full ${dot}`} aria-hidden="true" />
      {text}
    </p>
  );
}
