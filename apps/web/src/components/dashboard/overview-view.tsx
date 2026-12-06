'use client';

import Link from 'next/link';
import { useMemo, useState } from 'react';
import {
  useDexComparisonQuery,
  useGlobalLiquidityEventsQuery,
  useMarketActivityQuery,
  useOverviewQuery,
  usePoolsQuery,
  useVolumeTrendQuery,
} from '../../hooks/use-pooltrace-queries';
import { errorMessage } from '../../lib/errors';
import {
  formatCount,
  formatPercent,
  formatRateWithCount,
  formatRelativeTime,
  formatUsd,
  formatUsdCompact,
  formatUtcDay,
  formatUtcTimestamp,
} from '../../lib/formatters';
import { poolHref, poolPairLabel } from '../../lib/pools';
import { VolumeTrendChart } from '../analytics/volume-trend-chart';
import { dexSeries } from '../charts/dex-series';
import { LpFlowChart } from '../charts/lp-flow-chart';
import { PoolCreationChart } from '../charts/pool-creation-chart';
import {
  ChartSkeleton,
  EmptyState,
  ErrorNotice,
  KpiSkeleton,
  Panel,
  TableSkeleton,
} from '../ui/data-state';
import { PageHeader } from '../ui/page-header';
import { Segmented } from '../ui/segmented';
import { DataFreshness, SyncStaleBanner } from './data-freshness';
import { DexActivityComparison } from './dex-activity-comparison';
import { KpiCard } from './kpi-card';
import { RecentActivityFeed } from './recent-activity-feed';

const NETWORK = 'solana';
const RANGES = [
  { value: '7', label: '7D' },
  { value: '30', label: '30D' },
  { value: '90', label: '90D' },
] as const;
type Range = (typeof RANGES)[number]['value'];

export function OverviewView() {
  const [range, setRange] = useState<Range>('30');
  const overview = useOverviewQuery(NETWORK);
  const activity = useMarketActivityQuery(NETWORK, Number(range));
  const volume = useVolumeTrendQuery(NETWORK, Number(range));
  const comparison = useDexComparisonQuery(NETWORK);
  const topActivePools = usePoolsQuery({
    network: NETWORK,
    status: 'active',
    sort: 'volume24hUsd',
    order: 'desc',
    limit: 5,
  });
  const largeRemovals = useGlobalLiquidityEventsQuery({
    network: NETWORK,
    kind: 'remove',
    limit: 5,
  });

  const data = overview.data;
  const market = activity.data;
  const series = useMemo(
    () => dexSeries(market?.dexes ?? [...(comparison.data?.dexes ?? [])].sort((a, b) => a.dexId.localeCompare(b.dexId))),
    [market?.dexes, comparison.data?.dexes],
  );

  const flowKnown = Boolean(data && data.lpEventFlow.eventCount > 0);
  const net = data ? Number(data.lpEventFlow.netLpEventFlowUsd) : Number.NaN;
  const classifiable = data?.classifiablePools ?? 0;
  const anyFailed = overview.isError || activity.isError || comparison.isError;
  const firstError = overview.error ?? activity.error ?? comparison.error;

  return (
    <div className="space-y-5">
      <PageHeader
        title="Market Overview"
        description="PoolTrace follows new Solana liquidity pools from creation, classifies which are still actively traded, and measures their reserves, volume and LP flow from stored observations."
        meta={
          data ? (
            <div>
              <p className="text-[11px] font-medium uppercase tracking-[0.06em]">Last sync</p>
              <p className="mt-0.5 font-mono text-[12px] tabular-nums text-ink">
                {formatUtcTimestamp(data.lastSuccessfulSyncAt)}
              </p>
              <p>{formatRelativeTime(data.lastSuccessfulSyncAt)}</p>
            </div>
          ) : null
        }
      />

      {anyFailed ? (
        <ErrorNotice
          title="PoolTrace API unavailable"
          detail={errorMessage(firstError, 'Start @pooltrace/api and PostgreSQL to load live observations.')}
          onRetry={() => {
            void overview.refetch();
            void activity.refetch();
            void comparison.refetch();
          }}
        />
      ) : null}

      <SyncStaleBanner />

      {overview.isLoading ? (
        <KpiSkeleton count={6} />
      ) : (
        <div className="grid grid-cols-2 gap-3 md:grid-cols-3 2xl:grid-cols-6">
          <KpiCard
            label="Total pools"
            value={data ? formatCount(data.trackedPools) : '—'}
            hint={data ? `${data.coverage.eventSupportedDexIds.length} DEXs with LP-event coverage` : undefined}
          />
          <KpiCard
            label="Active pools"
            tone={data && data.activePools > 0 ? 'accent' : 'default'}
            value={data ? formatCount(data.activePools) : '—'}
            hint={data ? `${formatCount(data.activity.inactive)} inactive · ${formatCount(data.unclassifiablePools)} unclassifiable` : undefined}
          />
          <KpiCard
            label="Active pool rate"
            wrap
            value={
              data
                ? formatRateWithCount(data.activity.activityRate, data.activePools, classifiable)
                : '—'
            }
          />
          <KpiCard
            label="Observed reserves"
            value={formatUsdCompact(data && data.trackedPools > 0 ? data.observedReserveTotalUsd : null)}
            title={formatUsd(data?.observedReserveTotalUsd)}
            hint="Sum of latest pool snapshots, not network TVL"
          />
          <KpiCard
            label="24h volume"
            value={formatUsdCompact(data && data.volume24h.poolsCounted > 0 ? data.volume24h.totalUsd : null)}
            title={formatUsd(data?.volume24h.totalUsd)}
            hint={
              data
                ? data.volume24h.poolsWithoutVolume > 0
                  ? `${formatCount(data.volume24h.poolsCounted)} pools with a fresh snapshot`
                  : `All ${formatCount(data.volume24h.poolsCounted)} pools, latest snapshots`
                : undefined
            }
          />
          <KpiCard
            label="Net LP flow"
            value={formatUsdCompact(flowKnown ? data?.lpEventFlow.netLpEventFlowUsd : null)}
            title={formatUsd(flowKnown ? data?.lpEventFlow.netLpEventFlowUsd : null)}
            direction={flowKnown && Number.isFinite(net) && net !== 0 ? (net > 0 ? 'in' : 'out') : undefined}
            hint={
              flowKnown && data
                ? `Added ${formatUsdCompact(data.lpEventFlow.grossAddsUsd)} · removed ${formatUsdCompact(data.lpEventFlow.grossRemovalsUsd)}`
                : 'No LP events observed'
            }
          />
        </div>
      )}

      {data && data.trackedPools > 0 ? (
        <Panel
          title="Active vs Inactive Pool Distribution"
          description={`Classification across all ${formatCount(data.trackedPools)} tracked Solana pools. Unclassifiable pools are excluded from the activity-rate denominator.`}
          action={
            <Link
              href="/app/lifecycle"
              className="text-[12px] font-medium text-accent underline-offset-2 hover:underline"
            >
              Lifecycle Intelligence
            </Link>
          }
        >
          {(() => {
            const total = data.trackedPools;
            const activePct = (data.activePools / total) * 100;
            const inactivePct = (data.activity.inactive / total) * 100;
            const unknownPct = (data.unclassifiablePools / total) * 100;
            return (
              <div className="space-y-3">
                <div className="flex h-3 overflow-hidden rounded-full bg-surface">
                  <span className="h-full bg-success" style={{ width: `${activePct}%` }} />
                  <span className="h-full bg-danger/80" style={{ width: `${inactivePct}%` }} />
                  <span className="h-full bg-border-strong" style={{ width: `${unknownPct}%` }} />
                </div>
                <div className="grid grid-cols-1 gap-2 text-[12.5px] sm:grid-cols-3">
                  <p className="flex items-center gap-2 text-ink">
                    <span className="size-2.5 rounded-full bg-success" aria-hidden />
                    <span>
                      <strong>Active:</strong> {formatPercent(activePct)} ({formatCount(data.activePools)} / {formatCount(total)})
                    </span>
                  </p>
                  <p className="flex items-center gap-2 text-ink-secondary">
                    <span className="size-2.5 rounded-full bg-danger/80" aria-hidden />
                    <span>
                      <strong>Inactive:</strong> {formatPercent(inactivePct)} ({formatCount(data.activity.inactive)} / {formatCount(total)})
                    </span>
                  </p>
                  <p className="flex items-center gap-2 text-muted">
                    <span className="size-2.5 rounded-full bg-border-strong" aria-hidden />
                    <span>
                      <strong>Unclassifiable:</strong> {formatPercent(unknownPct)} ({formatCount(data.unclassifiablePools)} / {formatCount(total)})
                    </span>
                  </p>
                </div>
              </div>
            );
          })()}
        </Panel>
      ) : null}

      <DataFreshness />

      <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
        <div>
          <h2 className="text-[18px] font-semibold tracking-[-0.02em] text-ink">Activity Over Time</h2>
          <p className="mt-0.5 text-[12px] text-muted">
            {market ? `${formatUtcDay(market.windowStart)} – ${formatUtcDay(market.windowEnd)} · daily, UTC` : 'Daily, UTC'}
          </p>
        </div>
        <Segmented label="Time range" value={range} options={RANGES} onChange={setRange} />
      </div>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        <Panel
          title="Pool creation"
          description={
            market
              ? `${formatCount(market.poolCreation.poolsInWindow)} tracked pools created in this range. Tracked pools are a filtered sample, not every launch.`
              : 'Tracked pools by creation day.'
          }
        >
          {activity.isLoading ? (
            <ChartSkeleton />
          ) : !market ? (
            <EmptyState compact title="Pool creation unavailable" description="Loads with market activity." />
          ) : market.poolCreation.poolsInWindow === 0 ? (
            <EmptyState compact title="No pools created in this range" description="Try a longer range, or run pool discovery." />
          ) : (
            <PoolCreationChart data={market} series={series} />
          )}
        </Panel>

        <Panel
          title="Liquidity Added vs Removed"
          description={
            market
              ? `LP events on ${formatCount(market.lpFlow.coveredPools)} pools with complete event history${
                  market.lpFlow.uncoveredPools > 0 ? ` (${formatCount(market.lpFlow.uncoveredPools)} not yet covered)` : ''
                }, valued at price-checked USD.`
              : 'Daily LP additions and removals.'
          }
          action={
            <Link
              href="/app/liquidity-flows"
              className="text-[12px] font-medium text-accent underline-offset-2 hover:underline"
            >
              Liquidity Flows
            </Link>
          }
        >
          {activity.isLoading ? (
            <ChartSkeleton />
          ) : !market ? (
            <EmptyState compact title="LP flow unavailable" description="Loads with market activity." />
          ) : market.lpFlow.coveredPools === 0 ? (
            <EmptyState
              compact
              title="No pools with complete LP-event history"
              description="Flows appear once liquidity-event sync completes for supported DEXs."
            />
          ) : (
            <LpFlowChart
              days={market.lpFlow.buckets.map((b) => ({ ...b, unvalued: b.unpricedOrExcludedEvents }))}
            />
          )}
        </Panel>
      </div>

      <Panel title="Trading Volume Trend" description="Daily USD volume from stored OHLCV candles across tracked DEXs.">
        {volume.isLoading ? (
          <ChartSkeleton />
        ) : !volume.data || volume.data.poolsWithDailyCandles === 0 ? (
          <EmptyState
            compact
            title="No daily candles in this range"
            description="Volume trends appear as daily OHLCV candles are persisted."
          />
        ) : (
          <VolumeTrendChart data={volume.data} series={series} />
        )}
      </Panel>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        <Panel
          title="Most Active Pools"
          description="Active pools ranked by latest observed 24h trading volume."
          action={
            <Link
              href="/app/pools?status=active&sort=volume24hUsd&order=desc"
              className="text-[12px] font-medium text-muted underline-offset-2 hover:text-ink hover:underline"
            >
              All active pools
            </Link>
          }
          bleed
        >
          {topActivePools.isLoading ? (
            <TableSkeleton rows={5} />
          ) : !topActivePools.data || topActivePools.data.data.length === 0 ? (
            <EmptyState compact title="No active pools" description="Active pools appear once fresh snapshots clear all three gates." />
          ) : (
            <ul className="divide-y divide-border/70">
              {topActivePools.data.data.map((pool) => (
                <li key={pool.id}>
                  <Link
                    href={poolHref(pool.networkId, pool.address)}
                    className="flex items-center justify-between gap-3 px-5 py-3 hover:bg-surface/60"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-[13.5px] font-medium text-ink [unicode-bidi:isolate]">
                        {poolPairLabel(pool)}
                      </p>
                      <p className="text-[12px] text-muted">{pool.dexName ?? pool.dexId}</p>
                    </div>
                    <div className="shrink-0 text-right font-mono text-[12.5px] tabular-nums">
                      <p className="text-ink">{formatUsdCompact(pool.latestSnapshot?.volume24hUsd)} vol</p>
                      <p className="text-[11px] text-muted">{formatUsdCompact(pool.latestSnapshot?.reserveUsd)} res</p>
                    </div>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Panel>

        <Panel
          title="Recent Liquidity Removals"
          description="Latest persisted LP withdrawal events across supported DEXs."
          action={
            <Link
              href="/app/liquidity-flows?kind=remove"
              className="text-[12px] font-medium text-muted underline-offset-2 hover:text-ink hover:underline"
            >
              Inspect removals
            </Link>
          }
          bleed
        >
          {largeRemovals.isLoading ? (
            <TableSkeleton rows={5} />
          ) : !largeRemovals.data || largeRemovals.data.data.length === 0 ? (
            <EmptyState compact title="No LP removals recorded" description="Withdrawal events appear here once event sync runs." />
          ) : (
            <ul className="divide-y divide-border/70">
              {largeRemovals.data.data.map((ev) => (
                <li key={ev.id}>
                  <Link
                    href={poolHref(NETWORK, ev.poolAddress)}
                    className="flex items-center justify-between gap-3 px-5 py-3 hover:bg-surface/60"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-[13.5px] font-medium text-ink [unicode-bidi:isolate]">
                        {ev.poolName ?? ev.poolAddress.slice(0, 12)}
                      </p>
                      <p className="text-[12px] text-muted">
                        {ev.dexName ?? ev.dexId} · {formatRelativeTime(ev.blockTimestamp)}
                      </p>
                    </div>
                    <div className="shrink-0 text-right font-mono text-[12.5px] tabular-nums">
                      <p className="text-flow-remove">
                        {ev.effectiveUsd ? `-${formatUsdCompact(ev.effectiveUsd)}` : 'Unvalued'}
                      </p>
                      <p className="text-[11px] text-muted">{formatUtcTimestamp(ev.blockTimestamp)}</p>
                    </div>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>

      <div className="space-y-4">
        <Panel
          title="DEX activity comparison"
          description="The same activity definition applied to each DEX's tracked pools, with 95% intervals."
          action={
            <Link
              href="/app/dex-comparison"
              className="text-[12px] font-medium text-accent underline-offset-2 hover:underline"
            >
              DEX Comparison
            </Link>
          }
        >
          {comparison.isLoading ? (
            <TableSkeleton rows={3} />
          ) : !comparison.data || comparison.data.dexes.length === 0 ? (
            <EmptyState compact title="No DEXs to compare yet" description="Rates appear after pool discovery persists classifiable pools." />
          ) : (
            <DexActivityComparison data={comparison.data} series={series} />
          )}
        </Panel>

        <Panel
          title="Recent pool activity"
          description="Newest pool launches and LP events across tracked pools."
          action={
            <Link
              href="/app/pools"
              className="text-[12px] font-medium text-muted underline-offset-2 hover:text-ink hover:underline"
            >
              Browse all pools
            </Link>
          }
          bleed
        >
          {activity.isLoading ? (
            <TableSkeleton rows={6} />
          ) : !market || market.recentActivity.length === 0 ? (
            <EmptyState compact title="No recent activity" description="Pool creations and LP events appear here as they are ingested." />
          ) : (
            <RecentActivityFeed items={market.recentActivity} network={NETWORK} series={series} />
          )}
        </Panel>
      </div>

      {data ? (
        <p className="max-w-3xl text-[12px] leading-5 text-muted">
          {data.coverage.eventHistoryStartNote} A pool is active when reserve ≥ {formatUsd(data.thresholds.reserveUsd)}, 24h
          volume ≥ {formatUsd(data.thresholds.volume24hUsd)} and 24h transactions ≥ {formatCount(data.thresholds.transactions24h)}.{' '}
          <Link
            href="/app/methodology"
            className="text-ink underline decoration-border-strong underline-offset-2 hover:decoration-ink"
          >
            Methodology
          </Link>
        </p>
      ) : null}
    </div>
  );
}
