'use client';

import type { DataFreshnessStatus, SyncFreshnessRollup } from '@pooltrace/contracts';
import Link from 'next/link';
import { useDataReadinessQuery, useDexesQuery, useSyncStatusQuery } from '../../hooks/use-pooltrace-queries';
import { errorMessage } from '../../lib/errors';
import { formatCount, formatRelativeTime, formatUtcTimestamp } from '../../lib/formatters';
import { ErrorNotice, StaleNotice } from '../ui/data-state';

const STATUS_LABEL: Record<DataFreshnessStatus, string> = {
  fresh: 'Fresh',
  stale: 'Stale',
  unavailable: 'Unavailable',
};

const STATUS_STYLE: Record<DataFreshnessStatus, string> = {
  fresh: 'bg-success-soft text-success',
  stale: 'bg-warning-soft text-warning',
  unavailable: 'border border-border bg-surface text-muted',
};

function windowLabel(minutes: number): string {
  if (minutes < 120) return `${minutes}m`;
  const hours = Math.round(minutes / 60);
  if (hours < 48) return `${hours}h`;
  return `${Math.round(hours / 24)}d`;
}

function StatusBadge({ status }: { status: DataFreshnessStatus }) {
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full px-1.5 py-0.5 text-[10px] font-medium ${STATUS_STYLE[status]}`}
    >
      <span className="size-1.5 rounded-full bg-current" aria-hidden="true" />
      {STATUS_LABEL[status]}
    </span>
  );
}

/**
 * Compact banner shown on Overview and Analytics whenever one or more sync
 * feeds are stale or unavailable. Renders nothing when every feed is fresh.
 */
export function SyncStaleBanner({ showDetailsLink = false }: { showDetailsLink?: boolean }) {
  const sync = useSyncStatusQuery();
  const feeds = sync.data?.freshness ?? [];
  const stale = feeds.filter((f) => f.status === 'stale');
  const unavailable = feeds.filter((f) => f.status === 'unavailable');

  if (sync.isLoading || sync.isError || (stale.length === 0 && unavailable.length === 0)) {
    return null;
  }

  const parts: string[] = [];
  if (stale.length > 0) {
    parts.push(`${stale.map((f) => f.label).join(', ')} older than expected refresh window`);
  }
  if (unavailable.length > 0) {
    parts.push(`${unavailable.map((f) => f.label).join(', ')} has no successful sync yet`);
  }
  const latest = sync.data?.lastSuccessfulSyncAt
    ? ` Last successful sync: ${formatUtcTimestamp(sync.data.lastSuccessfulSyncAt)} (${formatRelativeTime(sync.data.lastSuccessfulSyncAt)}).`
    : '';

  return (
    <StaleNotice
      title={unavailable.length > 0 && stale.length === 0 ? 'Some sync feeds are unavailable' : 'Data freshness warning'}
      detail={`${parts.join('; ')}.${latest}`}
      action={
        showDetailsLink ? (
          <Link
            href="/app#freshness-heading"
            className="inline-flex h-7 items-center rounded-md border border-border bg-surface-raised px-2.5 text-[12px] font-medium text-ink hover:bg-background"
          >
            Sync details
          </Link>
        ) : undefined
      }
    />
  );
}

function FeedRow({ feed }: { feed: SyncFreshnessRollup }) {
  const counts =
    feed.id === 'liquidityEvents' || feed.id === 'ohlcv'
      ? `${formatCount(feed.failedResources)} failed · ${formatCount(feed.emptyResources)} empty`
      : null;
  return (
    <li className="grid grid-cols-1 gap-1 border-b border-border py-2.5 last:border-b-0 sm:grid-cols-[minmax(0,1.2fr)_5.5rem_minmax(0,1fr)] sm:items-center sm:gap-3">
      <div className="flex min-w-0 items-center gap-2">
        <span className="text-[13px] text-ink">{feed.label}</span>
        <StatusBadge status={feed.status} />
      </div>
      <span className="font-mono text-[12px] tabular-nums text-ink-secondary">
        {feed.lastSuccessfulAt ? formatRelativeTime(feed.lastSuccessfulAt) : 'No successful run'}
      </span>
      <span className="font-mono text-[11px] tabular-nums text-muted">
        {formatUtcTimestamp(feed.lastSuccessfulAt)}
        <span className="block">
          {feed.status === 'unavailable'
            ? 'No valid observation'
            : `Within ${windowLabel(feed.expectedWindowMinutes)} is fresh`}
          {counts ? ` · ${counts}` : ''}
        </span>
      </span>
    </li>
  );
}

/**
 * Sync clocks and coverage counts. Status words come from the API rollup;
 * coverage counts come from data readiness. This component does not decide
 * whether a feed is stale.
 */
export function DataFreshness() {
  const sync = useSyncStatusQuery();
  const readiness = useDataReadinessQuery('solana');
  const dexes = useDexesQuery('solana');

  const names = new Map((dexes.data?.data ?? []).map((dex) => [dex.dexId, dex.name] as const));
  const eventDexNames = (dexes.data?.data ?? [])
    .filter((dex) => dex.supportsLiquidityEvents)
    .map((dex) => dex.name);
  const coverage = readiness.data?.coverage ?? [];
  const tracked = coverage.reduce((sum, row) => sum + row.totalPools, 0);
  const withCandles = coverage.reduce((sum, row) => sum + row.ohlcv.poolsWithCandles, 0);
  const missingCandles = coverage.reduce((sum, row) => sum + row.ohlcv.missingDailyCandles, 0);
  const freshness = readiness.data?.snapshotFreshness.find((row) => row.dexId === null);
  const missingSnapshots = freshness ? freshness.missing + freshness.expired : null;

  return (
    <section aria-labelledby="freshness-heading" className="rounded-2xl bg-surface-raised px-5 py-4 shadow-card">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="freshness-heading" className="text-[15px] font-semibold tracking-[-0.015em] text-ink">
          Data Freshness
        </h2>
        <p className="text-[11px] text-muted">Fresh is inside the expected window. Stale is older. Unavailable has no successful sync.</p>
      </div>

      {sync.isError ? (
        <div className="mt-3">
          <ErrorNotice
            title="Sync status unavailable"
            detail={errorMessage(sync.error, 'The sync status endpoint did not respond.')}
            onRetry={() => void sync.refetch()}
          />
        </div>
      ) : sync.isLoading || !sync.data ? (
        <p className="mt-3 text-[12px] text-muted">Checking synchronization…</p>
      ) : (
        <ul className="mt-2">
          {sync.data.freshness.map((feed) => (
            <FeedRow key={feed.id} feed={feed} />
          ))}
        </ul>
      )}

      <dl className="mt-3 grid gap-3 border-t border-border pt-3 text-[12px] sm:grid-cols-3">
        <div>
          <dt className="text-[11px] font-medium uppercase tracking-[0.06em] text-muted">OHLCV coverage</dt>
          <dd className="mt-1 font-mono tabular-nums text-ink">
            {readiness.data ? `${formatCount(withCandles)} / ${formatCount(tracked)} pools` : '—'}
          </dd>
          <dd className="mt-0.5 text-muted">
            {readiness.data
              ? `${formatCount(missingCandles)} missing daily candles inside stored ranges`
              : 'Coverage counts unavailable'}
          </dd>
        </div>
        <div>
          <dt className="text-[11px] font-medium uppercase tracking-[0.06em] text-muted">Missing observations</dt>
          <dd className="mt-1 text-ink-secondary">
            {missingSnapshots === null
              ? '—'
              : `${formatCount(missingSnapshots)} pools without a current snapshot`}
          </dd>
          <dd className="mt-0.5 text-muted">
            {readiness.data
              ? `${formatCount(Math.max(0, tracked - withCandles))} pools have no stored daily candles`
              : 'Snapshot and candle gaps load with data readiness'}
          </dd>
        </div>
        <div>
          <dt className="text-[11px] font-medium uppercase tracking-[0.06em] text-muted">Supported DEXs</dt>
          <dd className="mt-1 text-ink-secondary">
            {coverage.length === 0
              ? '—'
              : coverage
                  .map((row) => names.get(row.dexId) ?? row.dexId)
                  .join(', ')}
          </dd>
          <dd className="mt-0.5 text-muted">
            {eventDexNames.length > 0
              ? `LP events are validated for ${eventDexNames.join(' and ')}.`
              : 'LP events are validated for supported DEXs.'}
          </dd>
        </div>
      </dl>
    </section>
  );
}
