'use client';

import Link from 'next/link';
import { useState } from 'react';
import {
  useCohortsQuery,
  useDataReadinessQuery,
  useDexComparisonQuery,
  useMarketActivityQuery,
  useReserveDistributionQuery,
  useVolumeTrendQuery,
} from '../../hooks/use-pooltrace-queries';
import { errorMessage } from '../../lib/errors';
import {
  formatCount,
  formatRateWithCount,
  formatUsd,
  formatUsdCompact,
  formatUtcTimestamp,
} from '../../lib/formatters';
import { ActivityRateChart } from '../analytics/activity-rate-chart';
import { DexComparison } from '../analytics/dex-comparison';
import { ReserveDistributionChart } from '../analytics/reserve-distribution-chart';
import { VolumeTrendChart } from '../analytics/volume-trend-chart';
import { dexColor, dexSeries } from '../charts/dex-series';
import { PoolCreationChart } from '../charts/pool-creation-chart';
import { SyncStaleBanner } from '../dashboard/data-freshness';
import { ChartSkeleton, EmptyState, ErrorNotice, Panel, TableSkeleton } from '../ui/data-state';
import { PageHeader } from '../ui/page-header';
import { Segmented } from '../ui/segmented';

const NETWORK = 'solana';
const RANGES = [
  { value: '30', label: '30D' },
  { value: '90', label: '90D' },
  { value: '180', label: '180D' },
] as const;
type Range = (typeof RANGES)[number]['value'];

export function DexComparisonView() {
  const [range, setRange] = useState<Range>('30');
  const days = Number(range);

  const comparison = useDexComparisonQuery(NETWORK);
  const cohort7d = useCohortsQuery({ age: '7d', network: NETWORK });
  const cohort7to30 = useCohortsQuery({ age: '7to30d', network: NETWORK });
  const cohort30d = useCohortsQuery({ age: '30d', network: NETWORK });
  const market = useMarketActivityQuery(NETWORK, days);
  const volume = useVolumeTrendQuery(NETWORK, days);
  const reserves = useReserveDistributionQuery(NETWORK);
  const readiness = useDataReadinessQuery(NETWORK);

  const dexList = reserves.data?.dexes ?? volume.data?.dexes ?? market.data?.dexes ?? [];
  const series = dexSeries(dexList);
  const dexNames = new Map(
    (comparison.data?.dexes ?? [])
      .map((d) => [d.dexId, d.dexName] as const)
      .concat(dexList.map((d) => [d.dexId, d.dexName] as const)),
  );

  return (
    <div className="space-y-6">
      <PageHeader
        title="DEX Comparison"
        description="Compare PumpSwap and Meteora DAMM v2 side by side under identical thresholds, age windows, and explicit coverage disclosures."
        meta={
          comparison.data ? (
            <span className="font-mono text-[12px] tabular-nums">
              As of {formatUtcTimestamp(comparison.data.asOf)}
            </span>
          ) : null
        }
      />

      <SyncStaleBanner showDetailsLink />

      {/* Side-by-side DEX headline cards */}
      {comparison.isLoading ? (
        <TableSkeleton rows={4} />
      ) : comparison.isError ? (
        <ErrorNotice
          title="Unable to load DEX comparison"
          detail={errorMessage(comparison.error, 'API error')}
          onRetry={() => void comparison.refetch()}
        />
      ) : comparison.data && comparison.data.dexes.length > 0 ? (
        <div className="grid gap-4 lg:grid-cols-2">
          {comparison.data.dexes.map((dex) => {
            const color = dexColor(series, dex.dexId);
            return (
              <section key={dex.dexId} className="card-elevated rounded-2xl p-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <span className="size-3 rounded-sm" style={{ background: color }} aria-hidden />
                    <h2 className="text-[18px] font-semibold tracking-[-0.02em] text-ink">
                      {dex.dexName}
                    </h2>
                  </div>
                  <Link
                    href={`/app/pools?dex=${encodeURIComponent(dex.dexId)}`}
                    className="text-[12px] font-medium text-accent underline-offset-2 hover:underline"
                  >
                    Browse {formatCount(dex.totalPools)} pools →
                  </Link>
                </div>

                <dl className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3">
                  <MiniStat label="Tracked Pools" value={formatCount(dex.totalPools)} />
                  <MiniStat
                    label="Classifiable"
                    value={formatCount(dex.sampleSize)}
                    sub={`${formatCount(dex.unclassifiablePools)} unclassifiable`}
                  />
                  <MiniStat
                    label="Active Rate"
                    value={formatRateWithCount(dex.activityRate, dex.activePools, dex.sampleSize)}
                  />
                  <MiniStat label="Median Reserve" value={formatUsd(dex.medianReserveUsd)} />
                  <MiniStat label="Median 24h Vol" value={formatUsd(dex.medianVolume24hUsd)} />
                  <MiniStat
                    label="Net LP Flow"
                    value={dex.supportsLiquidityEvents ? formatUsdCompact(dex.netLpEventFlowUsd) : 'Not covered'}
                    sub={
                      dex.supportsLiquidityEvents
                        ? `+${formatUsdCompact(dex.grossAddsUsd)} / -${formatUsdCompact(dex.grossRemovalsUsd)}`
                        : undefined
                    }
                  />
                </dl>

                <p className="mt-4 rounded-xl bg-surface px-3.5 py-2.5 text-[12px] leading-5 text-muted">
                  Coverage disclosure: LP events synced for{' '}
                  <span className="font-mono text-ink-secondary">
                    {formatCount(dex.coverage.lpEventsSyncedPools)} / {formatCount(dex.totalPools)}
                  </span>{' '}
                  pools; daily OHLCV synced for{' '}
                  <span className="font-mono text-ink-secondary">
                    {formatCount(dex.coverage.ohlcvSyncedPools)} / {formatCount(dex.totalPools)}
                  </span>{' '}
                  pools.
                </p>
              </section>
            );
          })}
        </div>
      ) : null}

      {/* Full Comparison Matrix & Pairwise Statistical Tests */}
      <Panel
        title="Side-By-Side Metrics & Statistical Verdicts"
        description="Every DEX measured on identical rules, with Wilson 95% confidence intervals and a pairwise difference test."
      >
        {comparison.isLoading ? (
          <TableSkeleton rows={6} />
        ) : !comparison.data || comparison.data.dexes.length === 0 ? (
          <EmptyState compact title="No DEXs to compare yet" description="Run pool discovery to populate DEX metrics." />
        ) : (
          <DexComparison data={comparison.data} series={series} />
        )}
      </Panel>

      {/* Age Cohort Activity by DEX */}
      <Panel
        title="Activity Rate Comparison By Age Cohort"
        description="Compare 7d+, 7–30d, and 30d+ activity rates between PumpSwap and Meteora DAMM v2."
      >
        {cohort7d.isLoading || cohort30d.isLoading || cohort7to30.isLoading ? (
          <TableSkeleton rows={6} />
        ) : (
          <ActivityRateChart
            groups={[
              { label: '7d+', data: cohort7d.data },
              { label: '7–30d', data: cohort7to30.data },
              { label: '30d+', data: cohort30d.data },
            ]}
            series={series}
            dexNames={dexNames}
          />
        )}
      </Panel>

      {/* Time-Windowed Charts */}
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-[18px] font-semibold tracking-[-0.02em] text-ink">
            DEX Trends &amp; Market Structure
          </h2>
          <p className="text-[13px] text-muted">
            Compare launches, reserve distributions, and daily OHLCV trading volume across DEXs.
          </p>
        </div>
        <Segmented label="Time range" value={range} options={RANGES} onChange={setRange} />
      </div>

      <div className="grid gap-4 xl:grid-cols-2">
        <Panel title="Creation Cohort Comparison" description="Tracked pools launched per day, stacked by DEX.">
          {market.isLoading ? (
            <ChartSkeleton />
          ) : !market.data || market.data.poolCreation.poolsInWindow === 0 ? (
            <EmptyState compact title="No launches in range" description="Try a longer observation window." />
          ) : (
            <PoolCreationChart data={market.data} series={series} />
          )}
        </Panel>

        <Panel title="Reserve Distribution By DEX" description="Tracked pools grouped by current reserve bands.">
          {reserves.isLoading ? (
            <ChartSkeleton />
          ) : !reserves.data || reserves.data.poolsWithReserve === 0 ? (
            <EmptyState compact title="No reserves observed yet" description="Snapshots populate this chart." />
          ) : (
            <ReserveDistributionChart data={reserves.data} series={series} />
          )}
        </Panel>
      </div>

      <Panel title="Trading Volume Comparison" description="Daily USD volume from stored OHLCV candles by DEX.">
        {volume.isLoading ? (
          <ChartSkeleton />
        ) : !volume.data || volume.data.poolsWithDailyCandles === 0 ? (
          <EmptyState compact title="No daily candles in range" description="OHLCV sync populates this chart." />
        ) : (
          <VolumeTrendChart data={volume.data} series={series} />
        )}
      </Panel>

      {readiness.data ? (
        <p className="text-[12px] text-muted">
          Dataset readiness warnings and per-DEX sync completeness are tracked live on{' '}
          <Link href="/app/data-coverage" className="font-medium text-accent hover:underline">
            Data Coverage
          </Link>
          .
        </p>
      ) : null}
    </div>
  );
}

function MiniStat({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="rounded-xl bg-surface p-3">
      <dt className="text-[10.5px] font-semibold uppercase tracking-[0.06em] text-muted">{label}</dt>
      <dd className="mt-1 font-mono text-[14px] font-semibold text-ink tabular-nums">{value}</dd>
      {sub ? <dd className="mt-0.5 truncate font-mono text-[11px] text-muted">{sub}</dd> : null}
    </div>
  );
}
