'use client';

import type { MarketActivityResponse } from '@pooltrace/contracts';
import Link from 'next/link';
import { useMemo, useState } from 'react';
import {
  useCohortsQuery,
  useDataReadinessQuery,
  useDexComparisonQuery,
  useLiquidityFlowQuery,
  useMarketActivityQuery,
  useOverviewQuery,
  useVolumeTrendQuery,
} from '../../hooks/use-pooltrace-queries';
import { errorMessage } from '../../lib/errors';
import {
  formatCount,
  formatRateWithCount,
  formatUsd,
  formatUsdCompact,
  formatUtcDay,
  formatUtcTimestamp,
} from '../../lib/formatters';
import { ActivityRateChart } from '../analytics/activity-rate-chart';
import { CohortOverview } from '../analytics/cohort-overview';
import { VolumeTrendChart } from '../analytics/volume-trend-chart';
import { dexSeries } from '../charts/dex-series';
import { PoolCreationChart } from '../charts/pool-creation-chart';
import { SyncStaleBanner } from '../dashboard/data-freshness';
import { ChartSkeleton, EmptyState, ErrorNotice, Panel, TableSkeleton } from '../ui/data-state';
import { PageHeader } from '../ui/page-header';
import { Segmented } from '../ui/segmented';

const NETWORK = 'solana';

const COHORT_GRANULARITY = [
  { value: 'daily', label: 'Daily' },
  { value: 'weekly', label: 'Weekly' },
  { value: 'monthly', label: 'Monthly' },
] as const;
type Granularity = (typeof COHORT_GRANULARITY)[number]['value'];

function isoWeekKey(dateStr: string): string {
  const d = new Date(`${dateStr}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return dateStr;
  const day = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() - day + 1);
  return `Week of ${formatUtcDay(d.toISOString().slice(0, 10))}`;
}

function monthKey(dateStr: string): string {
  const d = new Date(`${dateStr}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return dateStr;
  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(d);
}

function groupCreationBuckets(
  buckets: MarketActivityResponse['poolCreation']['buckets'],
  granularity: Granularity,
): Array<{ label: string; total: number; byDex: Record<string, number> }> {
  const map = new Map<string, { label: string; total: number; byDex: Record<string, number> }>();
  for (const b of buckets) {
    const key =
      granularity === 'daily'
        ? formatUtcDay(b.date)
        : granularity === 'weekly'
          ? isoWeekKey(b.date)
          : monthKey(b.date);
    const existing = map.get(key) ?? { label: key, total: 0, byDex: {} };
    existing.total += b.total;
    for (const [dexId, count] of Object.entries(b.byDex)) {
      existing.byDex[dexId] = (existing.byDex[dexId] ?? 0) + count;
    }
    map.set(key, existing);
  }
  return [...map.values()].filter((row) => row.total > 0).reverse();
}

/**
 * PoolTrace's signature research page: how Solana pools behave as they age,
 * across creation cohorts, descriptive lifecycle stages, matured early LP flows,
 * and age-based activity rates.
 */
export function LifecycleView() {
  const [granularity, setGranularity] = useState<Granularity>('weekly');
  const overview = useOverviewQuery(NETWORK);
  const cohort7d = useCohortsQuery({ age: '7d', network: NETWORK });
  const cohort30d = useCohortsQuery({ age: '30d', network: NETWORK });
  const cohort7to30 = useCohortsQuery({ age: '7to30d', network: NETWORK });
  const comparison = useDexComparisonQuery(NETWORK);
  const market = useMarketActivityQuery(NETWORK, 90);
  const volume = useVolumeTrendQuery(NETWORK, 30);
  const liquidityFlow = useLiquidityFlowQuery(NETWORK);
  const readiness = useDataReadinessQuery(NETWORK);

  const dexList = market.data?.dexes ?? volume.data?.dexes ?? [];
  const series = dexSeries(dexList);
  const dexNames = new Map(
    (comparison.data?.dexes ?? [])
      .map((d) => [d.dexId, d.dexName] as const)
      .concat(dexList.map((d) => [d.dexId, d.dexName] as const)),
  );

  const cohortQueries = [cohort7d, cohort30d, cohort7to30];
  const cohortError = cohortQueries.find((q) => q.isError)?.error;

  const groupedCreation = useMemo(
    () => groupCreationBuckets(market.data?.poolCreation.buckets ?? [], granularity),
    [market.data?.poolCreation.buckets, granularity],
  );

  const allAges = readiness.data?.ageProfiles.find((p) => p.dexId === null);
  const newlyLaunched = allAges?.buckets.find((b) => b.key === 'lt1d')?.pools ?? null;
  const mature30d = cohort30d.data?.totalPools ?? null;

  const aggregates = liquidityFlow.data?.aggregates ?? [];
  const first7dAgg = aggregates.find((a) => a.dexId === null && a.window === 'first7d');
  const first30dAgg = aggregates.find((a) => a.dexId === null && a.window === 'first30d');
  const flowWindows = [
    ...(first7dAgg
      ? [
          {
            label: 'First 7 Days After Launch',
            note: 'Only pools aged ≥ 7d with complete LP-event pagination covering the launch week.',
            data: first7dAgg,
          },
        ]
      : []),
    ...(first30dAgg
      ? [
          {
            label: 'First 30 Days After Launch',
            note: 'Only pools aged ≥ 30d with complete LP-event pagination covering the launch month.',
            data: first30dAgg,
          },
        ]
      : []),
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Lifecycle Intelligence"
        description="How Solana liquidity pools behave as they age — grouping pools by creation cohorts, descriptive lifecycle stages, matured age-window activity rates, and early LP flows."
        meta={
          cohort7d.data ? (
            <span className="font-mono text-[12px] tabular-nums">
              As of {formatUtcTimestamp(cohort7d.data.asOf)}
            </span>
          ) : null
        }
      />

      <SyncStaleBanner showDetailsLink />

      {/* B. Age-Based Activity Analysis */}
      <section aria-labelledby="age-analysis-heading" className="space-y-3">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div>
            <h2 id="age-analysis-heading" className="text-[18px] font-semibold tracking-[-0.02em] text-ink">
              Age-Based Activity Analysis
            </h2>
            <p className="text-[13px] text-muted">
              Cross-sectional activity rates for matured cohorts. Every percentage shows its classifiable denominator.
            </p>
          </div>
          <Link
            href="/app/methodology"
            className="text-[12px] font-medium text-accent underline-offset-2 hover:underline"
          >
            Activity thresholds
          </Link>
        </div>

        <CohortOverview
          cohorts={[
            { label: '7d+ Activity Rate', description: '7 days or more', data: cohort7d.data },
            { label: '30d+ Activity Rate', description: '30 days or more', data: cohort30d.data },
          ]}
          loading={cohort7d.isLoading || cohort30d.isLoading}
          error={cohortError ? errorMessage(cohortError, 'Unable to load cohorts.') : null}
          onRetry={() => cohortQueries.forEach((q) => void q.refetch())}
        />

        <Panel
          title="Activity Rate By Cohort And DEX"
          description="Separates young survivors (7–30d) from pools past the 30-day mark across each tracked DEX."
        >
          {cohortQueries.some((q) => q.isLoading) ? (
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
      </section>

      {/* C. Descriptive Lifecycle Stages */}
      <section aria-labelledby="stages-heading" className="space-y-3">
        <div>
          <h2 id="stages-heading" className="text-[18px] font-semibold tracking-[-0.02em] text-ink">
            Descriptive Lifecycle Stages
          </h2>
          <p className="text-[13px] text-muted">
            Current-state population categories from persisted observations — descriptive classifications, not survival forecasts.
          </p>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-5">
          {[
            {
              stage: 'Newly Launched',
              count: newlyLaunched,
              definition: 'Created within the last 24 hours (< 1d).',
              href: '/app/pools?age=lt1',
            },
            {
              stage: 'Active',
              count: overview.data?.activePools ?? null,
              definition: 'Meets all three current activity gates.',
              href: '/app/pools?status=active',
              accent: true,
            },
            {
              stage: 'Low Activity',
              count: overview.data?.activity.inactive ?? null,
              definition: 'Valid snapshot, misses ≥ 1 activity threshold.',
              href: '/app/pools?status=inactive',
            },
            {
              stage: 'Unclassifiable',
              count: overview.data?.unclassifiablePools ?? null,
              definition: 'Missing or expired (>24h) snapshot inputs.',
              href: '/app/pools?status=unclassifiable',
            },
            {
              stage: 'Mature (30d+)',
              count: mature30d,
              definition: 'Has reached the 30-day age observation window.',
              href: '/app/pools?age=d30',
            },
          ].map((item) => (
            <Link
              key={item.stage}
              href={item.href}
              className="card-elevated flex flex-col rounded-2xl p-5"
            >
              <p className="text-[11px] font-semibold tracking-[0.06em] text-muted uppercase">
                {item.stage}
              </p>
              <p
                className={`mt-2 font-mono text-[26px] font-semibold tracking-[-0.03em] tabular-nums ${
                  item.accent ? 'text-accent' : 'text-ink'
                }`}
              >
                {item.count === null ? '—' : formatCount(item.count)}
              </p>
              <p className="mt-2 text-[12px] leading-5 text-muted">{item.definition}</p>
            </Link>
          ))}
        </div>
      </section>

      {/* A. Creation Cohort Overview */}
      <section aria-labelledby="cohorts-heading" className="space-y-3">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 id="cohorts-heading" className="text-[18px] font-semibold tracking-[-0.02em] text-ink">
              Creation Cohort Breakdown
            </h2>
            <p className="text-[13px] text-muted">
              Group tracked pools by launch period (last 90 days, UTC) alongside population totals.
            </p>
          </div>
          <Segmented
            label="Cohort period"
            value={granularity}
            options={COHORT_GRANULARITY}
            onChange={setGranularity}
          />
        </div>

        <div className="grid gap-4 xl:grid-cols-2">
          <Panel
            title="Pools Created By Launch Day"
            description={
              market.data
                ? `${formatCount(market.data.poolCreation.poolsInWindow)} tracked pools launched in the last 90 days.`
                : 'Tracked pools by creation day.'
            }
          >
            {market.isLoading ? (
              <ChartSkeleton />
            ) : !market.data || market.data.poolCreation.poolsInWindow === 0 ? (
              <EmptyState compact title="No pools in this window" description="Run pool discovery to populate launch cohorts." />
            ) : (
              <PoolCreationChart data={market.data} series={series} />
            )}
          </Panel>

          <Panel
            title={`${granularity[0]!.toUpperCase()}${granularity.slice(1)} Creation Cohorts`}
            description="Counts of discovered pools launched in each period, split by DEX."
            bleed
          >
            {market.isLoading ? (
              <TableSkeleton rows={6} />
            ) : groupedCreation.length === 0 ? (
              <EmptyState compact title="No creation cohorts" description="Creation periods appear after pool discovery runs." />
            ) : (
              <div className="max-h-[300px] overflow-auto">
                <table className="w-full border-collapse text-left text-[13px]">
                  <thead className="sticky top-0 bg-surface-raised">
                    <tr className="border-b border-border text-[11px] font-medium uppercase tracking-[0.04em] text-muted">
                      <th className="h-9 px-5 font-medium">Cohort Period</th>
                      <th className="h-9 px-3 text-right font-medium">Created</th>
                      {series.map((s) => (
                        <th key={s.key} className="h-9 px-3 text-right font-medium">
                          {s.label}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {groupedCreation.slice(0, 14).map((row) => (
                      <tr key={row.label} className="border-b border-border/60 last:border-0">
                        <td className="h-9 px-5 font-medium text-ink">{row.label}</td>
                        <td className="h-9 px-3 text-right font-mono tabular-nums text-ink">
                          {formatCount(row.total)}
                        </td>
                        {series.map((s) => {
                          const count = s.dexIds.reduce((n, id) => n + (row.byDex[id] ?? 0), 0);
                          return (
                            <td
                              key={s.key}
                              className="h-9 px-3 text-right font-mono tabular-nums text-ink-secondary"
                            >
                              {formatCount(count)}
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Panel>
        </div>
      </section>

      {/* D. Early Liquidity Investigation */}
      <section aria-labelledby="early-lp-heading" className="space-y-3">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div>
            <h2 id="early-lp-heading" className="text-[18px] font-semibold tracking-[-0.02em] text-ink">
              Early Liquidity Investigation
            </h2>
            <p className="text-[13px] text-muted">
              First-7-day and first-30-day LP additions and removals — strictly limited to matured pools with complete event history.
            </p>
          </div>
          <Link
            href="/app/liquidity-flows"
            className="text-[12px] font-medium text-accent underline-offset-2 hover:underline"
          >
            Open Liquidity Flows
          </Link>
        </div>

        {liquidityFlow.isLoading ? (
          <TableSkeleton rows={3} />
        ) : liquidityFlow.isError ? (
          <ErrorNotice
            title="Unable to load early liquidity flows"
            detail={errorMessage(liquidityFlow.error, 'API error')}
            onRetry={() => void liquidityFlow.refetch()}
          />
        ) : (
          <div className="grid gap-4 lg:grid-cols-2">
            {flowWindows.map((win) => (
              <Panel key={win.label} title={win.label} description={win.note}>
                <dl className="grid grid-cols-3 gap-3">
                  <div className="rounded-xl bg-surface p-3.5">
                    <dt className="text-[11px] font-semibold uppercase tracking-[0.06em] text-muted">
                      LP Added
                    </dt>
                    <dd
                      className="mt-1 font-mono text-[17px] font-semibold text-flow-add tabular-nums"
                      title={formatUsd(win.data.totals.adds.usd)}
                    >
                      {win.data.coveredPools > 0 ? formatUsdCompact(win.data.totals.adds.usd) : '—'}
                    </dd>
                    <dd className="mt-0.5 text-[11px] text-muted">
                      {formatCount(win.data.totals.adds.count)} events
                    </dd>
                  </div>
                  <div className="rounded-xl bg-surface p-3.5">
                    <dt className="text-[11px] font-semibold uppercase tracking-[0.06em] text-muted">
                      LP Removed
                    </dt>
                    <dd
                      className="mt-1 font-mono text-[17px] font-semibold text-flow-remove tabular-nums"
                      title={formatUsd(win.data.totals.removes.usd)}
                    >
                      {win.data.coveredPools > 0 ? formatUsdCompact(win.data.totals.removes.usd) : '—'}
                    </dd>
                    <dd className="mt-0.5 text-[11px] text-muted">
                      {formatCount(win.data.totals.removes.count)} events
                    </dd>
                  </div>
                  <div className="rounded-xl bg-surface p-3.5">
                    <dt className="text-[11px] font-semibold uppercase tracking-[0.06em] text-muted">
                      Net LP Flow
                    </dt>
                    <dd
                      className="mt-1 font-mono text-[17px] font-semibold text-ink tabular-nums"
                      title={formatUsd(win.data.totals.netUsd)}
                    >
                      {win.data.coveredPools > 0 ? formatUsdCompact(win.data.totals.netUsd) : '—'}
                    </dd>
                    <dd className="mt-0.5 text-[11px] text-muted">
                      {formatCount(win.data.coveredPools)} covered / {formatCount(Math.max(0, win.data.maturePools - win.data.coveredPools))} uncovered
                    </dd>
                  </div>
                </dl>
              </Panel>
            ))}
          </div>
        )}
      </section>

      {/* Volume Evolution */}
      <Panel
        title="Trading Volume Evolution"
        description="Daily USD volume from stored OHLCV candles alongside daily contributing pool counts."
      >
        {volume.isLoading ? (
          <ChartSkeleton />
        ) : !volume.data || volume.data.poolsWithDailyCandles === 0 ? (
          <EmptyState
            compact
            title="No daily candles stored yet"
            description="Volume trends require persisted daily OHLCV candles."
          />
        ) : (
          <VolumeTrendChart data={volume.data} series={series} />
        )}
      </Panel>

      {/* E. Research Questions */}
      <section aria-labelledby="questions-heading" className="space-y-3">
        <div>
          <h2 id="questions-heading" className="text-[18px] font-semibold tracking-[-0.02em] text-ink">
            Research Questions To Investigate
          </h2>
          <p className="text-[13px] text-muted">
            Jump directly from live cohort metrics into filtered views to test each hypothesis against on-chain observations.
          </p>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          {[
            {
              q: 'Do pools with stronger early trading activity remain active more often?',
              reading: overview.data
                ? `Currently ${formatRateWithCount(overview.data.activity.activityRate, overview.data.activePools, overview.data.classifiablePools)} clear all three gates.`
                : 'Inspect active pools filtered by age and 24h volume.',
              href: '/app/pools?status=active&age=d7to30&sort=volume24hUsd&order=desc',
              cta: 'Inspect Active 7–30d Pools',
            },
            {
              q: 'Which creation cohorts hold the most currently active pools?',
              reading: cohort7d.data
                ? `7d+ cohort currently sits at ${formatRateWithCount(cohort7d.data.activityRate, cohort7d.data.activePools, cohort7d.data.classifiablePools)}.`
                : 'Compare 7–30d against 30d+ pools.',
              href: '/app/pools?age=d30&sort=reserveUsd&order=desc',
              cta: 'Inspect 30d+ Pools',
            },
            {
              q: 'How do liquidity additions and removals differ by DEX?',
              reading: comparison.data
                ? comparison.data.dexes
                    .map((d) => `${d.dexName}: net ${formatUsdCompact(d.netLpEventFlowUsd)}`)
                    .join(' · ')
                : 'Compare PumpSwap and Meteora DAMM v2 side by side.',
              href: '/app/dex-comparison',
              cta: 'Open DEX Comparison',
            },
            {
              q: 'Where are the largest liquidity withdrawals happening?',
              reading: 'Audit event-time removals with Solscan transaction links and price-check verification.',
              href: '/app/liquidity-flows?kind=remove',
              cta: 'Investigate LP Removals',
            },
          ].map((item) => (
            <Link
              key={item.q}
              href={item.href}
              className="card-elevated flex flex-col justify-between rounded-2xl p-5"
            >
              <div>
                <h3 className="text-[15px] font-semibold tracking-[-0.015em] text-ink">{item.q}</h3>
                <p className="mt-2 text-[13px] leading-6 text-ink-secondary">{item.reading}</p>
              </div>
              <p className="mt-4 text-[12.5px] font-medium text-accent">{item.cta} →</p>
            </Link>
          ))}
        </div>
      </section>
    </div>
  );
}
