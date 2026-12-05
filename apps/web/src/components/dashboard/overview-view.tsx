'use client';

import Link from 'next/link';
import { useMemo, useState } from 'react';
import {
  useDexComparisonQuery,
  useMarketActivityQuery,
  useOverviewQuery,
} from '../../hooks/use-pooltrace-queries';
import { errorMessage } from '../../lib/errors';
import {
  formatCount,
  formatPercent,
  formatRelativeTime,
  formatUsd,
  formatUsdCompact,
  formatUtcDay,
  formatUtcTimestamp,
  isStaleTimestamp,
} from '../../lib/formatters';
import { dexSeries } from '../charts/dex-series';
import { LpFlowChart } from '../charts/lp-flow-chart';
import { PoolCreationChart } from '../charts/pool-creation-chart';
import {
  ChartSkeleton,
  EmptyState,
  ErrorNotice,
  KpiSkeleton,
  Panel,
  StaleNotice,
  TableSkeleton,
} from '../ui/data-state';
import { PageHeader } from '../ui/page-header';
import { Segmented } from '../ui/segmented';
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
  const comparison = useDexComparisonQuery(NETWORK);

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
        title="Market overview"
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

      {data && !data.lastSuccessfulSyncAt ? (
        <StaleNotice
          title="No successful sync yet"
          detail="Figures stay blank until the ingestion worker records observations. Unknown amounts are shown as an em dash."
        />
      ) : null}
      {data?.lastSuccessfulSyncAt && isStaleTimestamp(data.lastSuccessfulSyncAt) ? (
        <StaleNotice
          title="Observations may be stale"
          detail={`Last successful sync was ${formatRelativeTime(data.lastSuccessfulSyncAt)}.`}
        />
      ) : null}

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
            value={formatPercent(data?.activity.activityRate)}
            hint={data ? `${formatCount(data.activePools)} of ${formatCount(classifiable)} classifiable pools` : undefined}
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

      <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
        <div>
          <h2 className="text-[15px] font-medium tracking-[-0.01em] text-ink">Activity over time</h2>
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
          title="Liquidity added vs removed"
          description={
            market
              ? `LP events on ${formatCount(market.lpFlow.coveredPools)} pools with complete event history${
                  market.lpFlow.uncoveredPools > 0 ? ` (${formatCount(market.lpFlow.uncoveredPools)} not yet covered)` : ''
                }, valued at price-checked USD.`
              : 'Daily LP additions and removals.'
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

      <div className="space-y-4">
        <Panel
          title="DEX activity comparison"
          description="The same activity definition applied to each DEX's tracked pools, with 95% intervals."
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
