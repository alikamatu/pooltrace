'use client';

import type { OhlcvTimeframe } from '@pooltrace/contracts';
import Link from 'next/link';
import { useState } from 'react';
import {
  usePoolDetailQuery,
  usePoolEventsQuery,
  usePoolOhlcvQuery,
  usePoolSnapshotsQuery,
} from '../../hooks/use-pooltrace-queries';
import {
  formatAgeDays,
  formatUsd,
  formatUtcTimestamp,
  solanaAccountExplorerUrl,
  truncateAddress,
} from '../../lib/formatters';
import { OhlcvChartCard } from '../charts/ohlcv-chart-card';
import { KpiCard } from '../dashboard/kpi-card';
import { LiquidityEventsTable } from '../events/liquidity-events-table';
import { ErrorPanel, LoadingPanel } from '../ui/data-state';
import { StatusBadge } from '../ui/status-badge';

export function PoolDetailView({
  network,
  address,
}: {
  network: string;
  address: string;
}) {
  const [timeframe, setTimeframe] = useState<OhlcvTimeframe>('day');

  const detailQuery = usePoolDetailQuery(network, address);
  const snapshotsQuery = usePoolSnapshotsQuery(network, address);
  const eventsQuery = usePoolEventsQuery(network, address);
  const ohlcvQuery = usePoolOhlcvQuery(network, address, timeframe);

  if (detailQuery.isLoading) {
    return <LoadingPanel label="Loading pool details..." />;
  }

  if (detailQuery.isError || !detailQuery.data) {
    return (
      <ErrorPanel
        title="Pool not found or API unavailable"
        detail={
          detailQuery.error instanceof Error
            ? detailQuery.error.message
            : 'Unable to load pool details.'
        }
      />
    );
  }

  const pool = detailQuery.data;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <Link href="/pools" className="text-xs text-zinc-400 hover:text-white">
            ← Back to Pool Explorer
          </Link>
          <div className="mt-1 flex items-center gap-3">
            <h1 className="text-2xl font-semibold text-white [unicode-bidi:isolate]">
              {pool.name ?? truncateAddress(pool.address, 6)}
            </h1>
            <StatusBadge status={pool.activityStatus} />
          </div>
          <p className="mt-1 font-mono text-xs text-zinc-400">
            {pool.dexName ?? pool.dexId} ·{' '}
            <a
              href={solanaAccountExplorerUrl(pool.address)}
              target="_blank"
              rel="noreferrer"
              className="text-emerald-400 hover:underline"
            >
              {pool.address}
            </a>
          </p>
        </div>
        <div className="text-right text-xs text-zinc-400">
          <p>Created: {formatUtcTimestamp(pool.poolCreatedAt)}</p>
          <p>Last observed: {formatUtcTimestamp(pool.lastSeenAt)}</p>
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <KpiCard
          label="Observed Reserve"
          value={formatUsd(pool.latestSnapshot?.reserveUsd)}
        />
        <KpiCard
          label="24h Volume"
          value={formatUsd(pool.latestSnapshot?.volume24hUsd)}
        />
        <KpiCard
          label="24h Transactions"
          value={pool.transactions24h !== null ? String(pool.transactions24h) : '—'}
        />
        <KpiCard label="Pool Age" value={formatAgeDays(pool.ageDays)} />
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <div className="rounded-lg border border-zinc-800 bg-zinc-900/50 p-4">
          <h2 className="text-sm font-semibold text-white">
            Pool Composition &amp; Token Metadata
          </h2>
          <p className="mt-1 text-xs text-zinc-400">
            {pool.composition?.compositionObservedAt
              ? `Composition observed ${formatUtcTimestamp(pool.composition.compositionObservedAt)}`
              : 'Detailed composition becomes available after individual pool detail refresh.'}
          </p>
          <dl className="mt-3 grid grid-cols-2 gap-3 text-xs">
            <div>
              <dt className="text-zinc-400 [unicode-bidi:isolate]">
                Base Token ({pool.baseToken?.symbol ?? '—'})
              </dt>
              <dd className="mt-0.5 font-mono text-zinc-100">
                {pool.composition?.baseTokenBalance ?? '—'}
              </dd>
              <dd className="text-zinc-400">
                {formatUsd(pool.composition?.baseTokenLiquidityUsd)}
              </dd>
            </div>
            <div>
              <dt className="text-zinc-400 [unicode-bidi:isolate]">
                Quote Token ({pool.quoteToken?.symbol ?? '—'})
              </dt>
              <dd className="mt-0.5 font-mono text-zinc-100">
                {pool.composition?.quoteTokenBalance ?? '—'}
              </dd>
              <dd className="text-zinc-400">
                {formatUsd(pool.composition?.quoteTokenLiquidityUsd)}
              </dd>
            </div>
          </dl>
        </div>

        <div className="rounded-lg border border-zinc-800 bg-zinc-900/50 p-4">
          <h2 className="text-sm font-semibold text-white">
            Valuation &amp; Observed Coverage
          </h2>
          <dl className="mt-3 grid grid-cols-2 gap-3 text-xs">
            <div>
              <dt className="text-zinc-400">FDV (USD)</dt>
              <dd className="mt-0.5 font-mono text-zinc-100">
                {formatUsd(pool.latestSnapshot?.fdvUsd)}
              </dd>
            </div>
            <div>
              <dt className="text-zinc-400">24h Price Change</dt>
              <dd className="mt-0.5 font-mono text-zinc-100">
                {pool.composition?.priceChange24hPct !== null &&
                pool.composition?.priceChange24hPct !== undefined
                  ? `${pool.composition.priceChange24hPct}%`
                  : '—'}
              </dd>
            </div>
            <div>
              <dt className="text-zinc-400">Unique Traders (24h)</dt>
              <dd className="mt-0.5 font-mono text-zinc-100">
                {pool.composition?.uniqueTraders24h !== null &&
                pool.composition?.uniqueTraders24h !== undefined
                  ? String(pool.composition.uniqueTraders24h)
                  : '—'}
              </dd>
            </div>
            <div>
              <dt className="text-zinc-400">Persisted Records</dt>
              <dd className="mt-0.5 font-mono text-zinc-100">
                {pool.counts.snapshots} snaps · {pool.counts.liquidityEvents} LP ·{' '}
                {pool.counts.ohlcvCandles} OHLCV
              </dd>
            </div>
          </dl>
        </div>
      </div>

      <OhlcvChartCard
        candles={ohlcvQuery.data?.data ?? []}
        timeframe={timeframe}
        onTimeframeChange={setTimeframe}
      />

      {eventsQuery.data ? (
        <LiquidityEventsTable eventsResponse={eventsQuery.data} />
      ) : null}

      <div className="rounded-lg border border-zinc-800 bg-zinc-900/50 p-4">
        <h2 className="text-sm font-semibold text-white">
          Observed Snapshot History ({snapshotsQuery.data?.data.length ?? 0})
        </h2>
        <p className="mt-1 text-xs text-zinc-400">
          Immutable snapshots recorded by PoolTrace over time.
        </p>
      </div>
    </div>
  );
}
