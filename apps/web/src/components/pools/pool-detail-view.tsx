'use client';

import type { OhlcvTimeframe, PoolDetailDto, TokenSummary } from '@pooltrace/contracts';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { ExternalLink } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { ApiStatusError, poolTraceApi } from '../../lib/api-client';
import {
  usePoolDetailQuery,
  usePoolEventsQuery,
  usePoolOhlcvQuery,
  usePoolSnapshotsQuery,
} from '../../hooks/use-pooltrace-queries';
import {
  formatAgeDays,
  formatCount,
  formatUsd,
  formatUsdCompact,
  formatUtcTimestamp,
  solanaAccountExplorerUrl,
  truncateAddress,
} from '../../lib/formatters';
import { errorMessage } from '../../lib/errors';
import { displayLabel, poolPairLabel } from '../../lib/pools';
import { OhlcvChartCard } from '../charts/ohlcv-chart-card';
import { KpiCard } from '../dashboard/kpi-card';
import { LiquidityEventsTable } from '../events/liquidity-events-table';
import { CopyButton } from '../ui/copy-button';
import {
  ChartSkeleton,
  EmptyState,
  ErrorNotice,
  Panel,
  TableSkeleton,
} from '../ui/data-state';
import { Freshness } from '../ui/freshness';
import { StatusBadge } from '../ui/status-badge';

export function PoolDetailView({
  network,
  address,
}: {
  network: string;
  address: string;
}) {
  const [chosenTimeframe, setTimeframe] = useState<OhlcvTimeframe | null>(null);
  const queryClient = useQueryClient();
  const detailQuery = usePoolDetailQuery(network, address);
  const snapshotsQuery = usePoolSnapshotsQuery(network, address);
  const eventsQuery = usePoolEventsQuery(network, address);
  // Young pools have at most a handful of daily candles; start them on hourly.
  const ageDays = detailQuery.data?.ageDays ?? null;
  const timeframe: OhlcvTimeframe = chosenTimeframe ?? (ageDays !== null && ageDays < 7 ? 'hour' : 'day');
  const ohlcvQuery = usePoolOhlcvQuery(network, address, timeframe, detailQuery.isSuccess);
  const fetchCandles = useMutation({
    mutationFn: (tf: OhlcvTimeframe) => poolTraceApi.getPoolOhlcv(network, address, tf, true),
    onSuccess: (data, tf) => {
      queryClient.setQueryData(['pool-ohlcv', network, address, tf], data);
      void queryClient.invalidateQueries({ queryKey: ['pool-detail', network, address] });
    },
  });

  if (detailQuery.isLoading) {
    return <DetailSkeleton />;
  }

  if (detailQuery.isError || !detailQuery.data) {
    const notFound = detailQuery.error instanceof ApiStatusError && detailQuery.error.status === 404;
    return (
      <div className="space-y-5">
        <Link href="/app/pools" className="text-[12px] text-muted hover:text-ink">
          Pools
        </Link>
        <div>
          <h1 className="text-[22px] font-medium tracking-[-0.02em] text-ink">
            {notFound ? 'Pool not tracked' : 'Pool unavailable'}
          </h1>
          <p className="mt-1 break-all font-mono text-[12px] text-muted">{address}</p>
        </div>
        {notFound ? (
          <Panel title="Not in PoolTrace" description="Only pools found by discovery sync have a detail page.">
            <EmptyState
              compact
              title="PoolTrace does not track a pool at this address"
              description="Check the address, or search the explorer by token pair."
            />
            <div className="-mt-4 flex justify-center pb-6">
              <Link
                href="/app/pools"
                className="inline-flex h-8 items-center rounded-md border border-border bg-surface-raised px-3 text-[12px] font-medium text-ink hover:bg-surface"
              >
                Open the pool explorer
              </Link>
            </div>
          </Panel>
        ) : (
          <ErrorNotice
            title="Unable to load this pool"
            detail={errorMessage(detailQuery.error, 'Unable to load pool details.')}
            onRetry={() => void detailQuery.refetch()}
          />
        )}
      </div>
    );
  }

  const pool = detailQuery.data;
  const pair = poolPairLabel(pool);
  const reserveKnown = pool.latestSnapshot?.reserveUsd != null;
  const compositionDescription = pool.composition?.compositionObservedAt
    ? `Base and quote balances observed ${formatUtcTimestamp(pool.composition.compositionObservedAt)}.`
    : 'Base and quote tokens, with the latest observed price.';

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <Link href="/app/pools" className="text-[12px] text-muted hover:text-ink">
            Pools
          </Link>
          <div className="mt-2 flex flex-wrap items-center gap-2.5">
            <h1 className="text-[22px] font-medium tracking-[-0.02em] text-ink [unicode-bidi:isolate]">
              {pair}
            </h1>
            <StatusBadge status={pool.activityStatus} />
          </div>
          <p className="mt-1 text-[13px] text-ink-secondary">
            {pool.dexName ?? pool.dexId}
            <span className="px-1.5 text-faint" aria-hidden="true">
              ·
            </span>
            Created {formatUtcTimestamp(pool.poolCreatedAt)}
          </p>
          <div className="mt-2 flex flex-wrap items-center gap-1">
            <code className="max-w-full overflow-x-auto font-mono text-[12px] text-muted">
              {pool.address}
            </code>
            <CopyButton value={pool.address} label="Copy" />
            <a
              href={solanaAccountExplorerUrl(pool.address)}
              target="_blank"
              rel="noreferrer"
              className="inline-flex h-6 items-center gap-1 rounded-md px-1.5 text-[12px] font-medium text-muted hover:bg-surface hover:text-ink"
            >
              Solscan
              <ExternalLink className="size-3" aria-hidden="true" />
            </a>
          </div>
        </div>
        <Freshness observedAt={pool.latestSnapshot?.observedAt ?? pool.lastSeenAt} label="Last data update" />
      </div>

      <StatGrid pool={pool} accentReserve={reserveKnown} />

      <OhlcvChartCard
        candles={ohlcvQuery.data?.data ?? []}
        timeframe={timeframe}
        onTimeframeChange={(tf) => {
          fetchCandles.reset();
          setTimeframe(tf);
        }}
        loading={ohlcvQuery.isLoading}
        onFetch={() => fetchCandles.mutate(timeframe)}
        fetching={fetchCandles.isPending}
        fetchError={fetchCandles.isError ? errorMessage(fetchCandles.error, 'CoinGecko request failed.') : null}
        error={
          ohlcvQuery.isError
            ? errorMessage(ohlcvQuery.error, 'Unable to load candles.')
            : null
        }
        onRetry={() => void ohlcvQuery.refetch()}
      />

      {eventsQuery.isLoading ? (
        <Panel title="LP add / remove history">
          <ChartSkeleton />
        </Panel>
      ) : eventsQuery.isError ? (
        <ErrorNotice
          title="Unable to load liquidity events"
          detail={errorMessage(eventsQuery.error, 'Event request failed.')}
          onRetry={() => void eventsQuery.refetch()}
        />
      ) : eventsQuery.data ? (
        <LiquidityEventsTable eventsResponse={eventsQuery.data} />
      ) : null}

      <Panel title="Token composition" description={compositionDescription}>
        <div className="grid gap-3 sm:grid-cols-2">
          <TokenCard
            role="Base"
            token={pool.baseToken}
            priceUsd={pool.latestSnapshot?.baseTokenPriceUsd}
            balance={pool.composition?.baseTokenBalance}
            liquidityUsd={pool.composition?.baseTokenLiquidityUsd}
          />
          <TokenCard
            role="Quote"
            token={pool.quoteToken}
            priceUsd={pool.latestSnapshot?.quoteTokenPriceUsd}
            balance={pool.composition?.quoteTokenBalance}
            liquidityUsd={pool.composition?.quoteTokenLiquidityUsd}
          />
        </div>
        <dl className="mt-4 grid grid-cols-2 gap-3 border-t border-border pt-4 text-[12px] sm:grid-cols-4">
          <div>
            <dt className="text-[11px] font-medium uppercase tracking-[0.04em] text-muted">
              FDV
            </dt>
            <dd className="mt-1 font-mono tabular-nums text-ink">
              {formatUsd(pool.latestSnapshot?.fdvUsd)}
            </dd>
          </div>
          <div>
            <dt className="text-[11px] font-medium uppercase tracking-[0.04em] text-muted">
              Locked LP
            </dt>
            <dd className="mt-1 font-mono tabular-nums text-ink">
              {pool.composition?.lockedLiquidityPct != null
                ? `${Number(pool.composition.lockedLiquidityPct).toFixed(1)}%`
                : '—'}
            </dd>
          </div>
          <div>
            <dt className="text-[11px] font-medium uppercase tracking-[0.04em] text-muted">
              24h change / traders
            </dt>
            <dd className="mt-1 font-mono tabular-nums text-ink">
              {pool.composition?.priceChange24hPct != null
                ? `${pool.composition.priceChange24hPct}%`
                : '—'}{' '}
              <span className="text-muted">
                · {formatCount(pool.composition?.uniqueTraders24h)}
              </span>
            </dd>
          </div>
          <div>
            <dt className="text-[11px] font-medium uppercase tracking-[0.04em] text-muted">
              Persisted coverage
            </dt>
            <dd className="mt-1 font-mono tabular-nums text-ink-secondary">
              {formatCount(pool.counts.snapshots)} snaps ·{' '}
              {formatCount(pool.counts.liquidityEvents)} LP ·{' '}
              {formatCount(pool.counts.ohlcvCandles)} OHLCV
            </dd>
          </div>
        </dl>
      </Panel>

      <Panel
        title="Snapshot history"
        description="Immutable observations recorded by PoolTrace."
        bleed
      >
        {snapshotsQuery.isLoading ? (
          <TableSkeleton rows={4} />
        ) : snapshotsQuery.isError ? (
          <div className="p-4">
            <ErrorNotice
              title="Unable to load snapshots"
              detail={errorMessage(snapshotsQuery.error, 'Snapshot request failed.')}
              onRetry={() => void snapshotsQuery.refetch()}
            />
          </div>
        ) : !snapshotsQuery.data || snapshotsQuery.data.data.length === 0 ? (
          <EmptyState
            compact
            title="No snapshots yet"
            description="Reserve and volume observations appear after the snapshot job runs."
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[720px] border-collapse text-left text-[13px]">
              <thead>
                <tr className="border-b border-border text-[11px] font-medium uppercase tracking-[0.04em] text-muted">
                  <th className="h-9 px-4 font-medium">Observed</th>
                  <th className="h-9 px-3 text-right font-medium">Reserve</th>
                  <th className="h-9 px-3 text-right font-medium">24h volume</th>
                  <th className="h-9 px-3 text-right font-medium">Base price</th>
                  <th className="h-9 pr-4 pl-3 text-right font-medium">Buys / sells</th>
                </tr>
              </thead>
              <tbody>
                {snapshotsQuery.data.data.map((snapshot) => (
                  <tr key={snapshot.id} className="border-b border-border last:border-0">
                    <td className="h-10 px-4 font-mono text-[12px] tabular-nums text-ink-secondary">
                      {formatUtcTimestamp(snapshot.observedAt)}
                    </td>
                    <td className="h-10 px-3 text-right font-mono text-[12px] tabular-nums text-ink">
                      {formatUsd(snapshot.reserveUsd)}
                    </td>
                    <td className="h-10 px-3 text-right font-mono text-[12px] tabular-nums text-ink">
                      {formatUsd(snapshot.volume24hUsd)}
                    </td>
                    <td className="h-10 px-3 text-right font-mono text-[12px] tabular-nums text-ink">
                      {formatUsd(snapshot.baseTokenPriceUsd)}
                    </td>
                    <td className="h-10 pr-4 pl-3 text-right font-mono text-[12px] tabular-nums text-ink-secondary">
                      {formatCount(snapshot.buyCount24h)} / {formatCount(snapshot.sellCount24h)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>
    </div>
  );
}

function StatGrid({
  pool,
  accentReserve = false,
}: {
  pool: PoolDetailDto | null;
  accentReserve?: boolean;
}) {
  const snap = pool?.latestSnapshot;
  const change = pool?.composition?.priceChange24hPct;
  return (
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
      <KpiCard
        label="Reserve"
        tone={accentReserve ? 'accent' : 'default'}
        value={formatUsdCompact(snap?.reserveUsd)}
        title={formatUsd(snap?.reserveUsd)}
        hint="Latest snapshot"
      />
      <KpiCard
        label="24h volume"
        value={formatUsdCompact(snap?.volume24hUsd)}
        title={formatUsd(snap?.volume24hUsd)}
      />
      <KpiCard
        label="24h transactions"
        value={pool?.transactions24h != null ? formatCount(pool.transactions24h) : '—'}
        hint={
          snap?.buyCount24h != null && snap.sellCount24h != null
            ? `${formatCount(snap.buyCount24h)} buys · ${formatCount(snap.sellCount24h)} sells`
            : undefined
        }
      />
      <KpiCard
        label={`${displayLabel(pool?.baseToken?.symbol) ?? 'Base'} price`}
        value={formatUsd(snap?.baseTokenPriceUsd)}
        hint={change != null && Number.isFinite(Number(change)) ? `${Number(change) > 0 ? '+' : ''}${Number(change).toFixed(2)}% over 24h` : undefined}
      />
      <KpiCard
        label="Pool age"
        value={formatAgeDays(pool?.ageDays)}
        hint={pool?.poolCreatedAt ? `Created ${formatUtcTimestamp(pool.poolCreatedAt)}` : undefined}
      />
    </div>
  );
}

function TokenCard({
  role,
  token,
  priceUsd,
  balance,
  liquidityUsd,
}: {
  role: string;
  token: TokenSummary | null;
  priceUsd: string | null | undefined;
  balance?: string | null;
  liquidityUsd?: string | null;
}) {
  return (
    <div className="rounded-lg border border-border px-3 py-3">
      <p className="text-[11px] font-medium uppercase tracking-[0.06em] text-muted">
        {role}
      </p>
      <div className="mt-2 flex items-center gap-2.5">
        <TokenMark token={token} />
        <div className="min-w-0">
          <p className="truncate text-[15px] font-medium text-ink [unicode-bidi:isolate]">
            {displayLabel(token?.symbol) ?? '—'}
          </p>
          <p className="truncate text-[12px] text-muted [unicode-bidi:isolate]">
            {displayLabel(token?.name) ?? '—'}
          </p>
        </div>
      </div>
      <div className="mt-3 flex flex-wrap items-baseline justify-between gap-2 font-mono text-[12px] tabular-nums">
        <span className="text-ink-secondary">{formatUsd(priceUsd)}</span>
        {liquidityUsd != null ? (
          <span className="text-ink">{formatUsd(liquidityUsd)} liq</span>
        ) : null}
      </div>
      {balance != null ? (
        <p className="mt-0.5 truncate font-mono text-[11px] tabular-nums text-muted">
          Balance: {balance}
        </p>
      ) : null}
      <div className="mt-1 flex flex-wrap items-center gap-1">
        <span className="font-mono text-[12px] text-muted">
          {token ? truncateAddress(token.address, 6) : '—'}
        </span>
        {token ? <CopyButton value={token.address} label="Copy" /> : null}
      </div>
    </div>
  );
}

function TokenMark({ token }: { token: TokenSummary | null }) {
  const [failed, setFailed] = useState(false);
  const symbol = displayLabel(token?.symbol)?.slice(0, 1) ?? '?';
  if (!token?.imageUrl || failed) {
    return (
      <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-surface text-[11px] font-medium text-muted">
        {symbol}
      </span>
    );
  }
  return (
    <img
      src={token.imageUrl}
      alt=""
      width={28}
      height={28}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className="size-7 shrink-0 rounded-full bg-surface object-cover"
    />
  );
}

function DetailSkeleton() {
  return (
    <div className="space-y-5" role="status" aria-live="polite">
      <span className="sr-only">Loading pool</span>
      <div className="h-4 w-16 animate-pulse rounded bg-surface" />
      <div className="h-8 w-48 animate-pulse rounded bg-surface" />
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        {Array.from({ length: 5 }, (_, index) => (
          <div key={index} className="h-[104px] animate-pulse rounded-lg border border-border bg-surface" />
        ))}
      </div>
      <div className="h-[300px] animate-pulse rounded-lg border border-border bg-surface" />
    </div>
  );
}
