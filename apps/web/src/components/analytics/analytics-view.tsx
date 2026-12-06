'use client';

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
import { formatCount, formatUtcDay, formatUtcTimestamp } from '../../lib/formatters';
import { dexSeries } from '../charts/dex-series';
import { LpFlowChart } from '../charts/lp-flow-chart';
import { PoolCreationChart } from '../charts/pool-creation-chart';
import { ChartNote } from '../ui/chart-note';
import { ChartSkeleton, EmptyState, ErrorNotice, Panel, TableSkeleton } from '../ui/data-state';
import { PageHeader } from '../ui/page-header';
import { Segmented } from '../ui/segmented';
import { SyncStaleBanner } from '../dashboard/data-freshness';
import { ActivityRateChart } from './activity-rate-chart';
import { CohortOverview } from './cohort-overview';
import { CoverageSummary } from './coverage-summary';
import { DexComparison } from './dex-comparison';
import { ReserveDistributionChart } from './reserve-distribution-chart';
import { VolumeTrendChart } from './volume-trend-chart';

const RANGES = [
  { value: '30', label: '30D' },
  { value: '90', label: '90D' },
  { value: '180', label: '180D' },
] as const;
type Range = (typeof RANGES)[number]['value'];

/**
 * Research view of the tracked sample: activity rates by age, trends over
 * time, reserve structure and the DEX comparison. Every figure comes from
 * the API; this page only lays it out and says how far to trust it.
 */
export function AnalyticsView() {
  const [range, setRange] = useState<Range>('30');
  const days = Number(range);
  const cohort7d = useCohortsQuery({ age: '7d', network: 'solana' });
  const cohort30d = useCohortsQuery({ age: '30d', network: 'solana' });
  const cohort7to30 = useCohortsQuery({ age: '7to30d', network: 'solana' });
  const comparison = useDexComparisonQuery('solana');
  const market = useMarketActivityQuery('solana', days);
  const volume = useVolumeTrendQuery('solana', days);
  const reserves = useReserveDistributionQuery('solana');
  const readiness = useDataReadinessQuery('solana');

  const dexList = reserves.data?.dexes ?? volume.data?.dexes ?? market.data?.dexes ?? [];
  const series = dexSeries(dexList);
  const dexNames = new Map(
    (comparison.data?.dexes ?? []).map((d) => [d.dexId, d.dexName] as const).concat(dexList.map((d) => [d.dexId, d.dexName] as const)),
  );
  const cohortQueries = [cohort7d, cohort30d, cohort7to30];
  const cohortError = cohortQueries.find((q) => q.isError)?.error;
  const m = market.data;

  return (
    <div className="space-y-5">
      <PageHeader
        title="Analytics"
        description="How the Solana pools PoolTrace tracks behave by age, over time and by DEX. Every rate sits beside its sample size, and every chart says what it cannot prove."
        meta={
          comparison.data ? (
            <span className="font-mono text-[12px] tabular-nums">As of {formatUtcTimestamp(comparison.data.asOf)}</span>
          ) : null
        }
      />

      <SyncStaleBanner showDetailsLink />

      <section aria-labelledby="rates-heading" className="space-y-3">
        <h2 id="rates-heading" className="text-[18px] font-semibold tracking-[-0.02em] text-ink">
          Activity Rates By Pool Age
        </h2>
        <CohortOverview
          cohorts={[
            { label: '7d+ activity rate', description: '7 days or more', data: cohort7d.data },
            { label: '30d+ activity rate', description: '30 days or more', data: cohort30d.data },
          ]}
          loading={cohort7d.isLoading || cohort30d.isLoading}
          error={cohortError ? errorMessage(cohortError, 'API error') : null}
          onRetry={() => cohortQueries.forEach((q) => void q.refetch())}
        />
        <Panel
          title="Activity rate by cohort and DEX"
          description="Active pools as a share of classifiable pools in each age range. The 7–30d row separates young survivors from the 30d+ group."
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

      <section aria-labelledby="trends-heading" className="space-y-3">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 id="trends-heading" className="text-[18px] font-semibold tracking-[-0.02em] text-ink">
              Trends Over Time
            </h2>
            <p className="mt-0.5 text-[12px] text-muted">
              {m ? `${formatUtcDay(m.windowStart)} – ${formatUtcDay(m.windowEnd)} · daily, UTC` : 'Daily, UTC'}
            </p>
          </div>
          <Segmented label="Trend range" value={range} options={RANGES} onChange={setRange} />
        </div>

        <div className="grid gap-4 xl:grid-cols-2">
          <Panel title="Pool creation" description="Tracked pools by the day they were created, per DEX.">
            {market.isLoading ? (
              <ChartSkeleton />
            ) : market.isError ? (
              <ErrorNotice title="Unable to load pool creation" detail={errorMessage(market.error, 'API error')} onRetry={() => void market.refetch()} />
            ) : !m || m.poolCreation.poolsInWindow === 0 ? (
              <EmptyState compact title="No pools created in this range" description="Try a longer range." />
            ) : (
              <>
                <PoolCreationChart data={m} series={series} />
                <ChartNote
                  shows="When the pools in PoolTrace's sample launched, and on which DEX."
                  doesNotShow="Network-wide launch counts. Discovery covers selected windows, so a quiet day can mean no discovery run rather than no launches."
                  confidence={`${formatCount(m.poolCreation.poolsInWindow)} pools in range${
                    m.poolCreation.poolsWithUnknownCreation > 0
                      ? `; ${formatCount(m.poolCreation.poolsWithUnknownCreation)} with no known creation time are left out`
                      : ''
                  }.`}
                />
              </>
            )}
          </Panel>

          <Panel
            title="Liquidity added vs removed"
            description="Daily LP deposits above the line, withdrawals below, at price-checked USD."
          >
            {market.isLoading ? (
              <ChartSkeleton />
            ) : market.isError ? (
              <ErrorNotice title="Unable to load LP flow" detail={errorMessage(market.error, 'API error')} onRetry={() => void market.refetch()} />
            ) : !m || m.lpFlow.coveredPools === 0 ? (
              <EmptyState
                compact
                title="No pools with complete LP-event history"
                description="Flows appear once liquidity-event sync completes for supported DEXs."
              />
            ) : (
              <>
                <LpFlowChart days={m.lpFlow.buckets.map((b) => ({ ...b, unvalued: b.unpricedOrExcludedEvents }))} />
                <ChartNote
                  shows="Whether liquidity providers were putting money into tracked pools or taking it out, day by day."
                  doesNotShow="TVL or reserve change: reserves also move with prices and trading. Only PumpSwap and Meteora DAMM v2 have event coverage."
                  confidence={`${formatCount(m.lpFlow.coveredPools)} pools with complete event history${
                    m.lpFlow.uncoveredPools > 0 ? `; ${formatCount(m.lpFlow.uncoveredPools)} not yet covered are left out` : ''
                  }.`}
                />
              </>
            )}
          </Panel>
        </div>

        <Panel title="Trading volume" description="Daily USD volume from stored OHLCV candles, per DEX.">
          {volume.isLoading ? (
            <ChartSkeleton />
          ) : volume.isError ? (
            <ErrorNotice title="Unable to load volume trend" detail={errorMessage(volume.error, 'API error')} onRetry={() => void volume.refetch()} />
          ) : !volume.data || volume.data.poolsWithDailyCandles === 0 ? (
            <EmptyState
              compact
              title="No daily candles in this range"
              description="Volume trends need stored OHLCV candles. Too few pools have them yet to draw a trend."
            />
          ) : (
            <VolumeTrendChart data={volume.data} series={series} />
          )}
        </Panel>
      </section>

      <section aria-labelledby="structure-heading" className="space-y-3">
        <h2 id="structure-heading" className="text-[18px] font-semibold tracking-[-0.02em] text-ink">
          Market Structure
        </h2>
        <Panel title="Reserve distribution" description="Tracked pools by current reserve, per DEX.">
          {reserves.isLoading ? (
            <ChartSkeleton />
          ) : reserves.isError ? (
            <ErrorNotice
              title="Unable to load reserve distribution"
              detail={errorMessage(reserves.error, 'API error')}
              onRetry={() => void reserves.refetch()}
            />
          ) : !reserves.data || reserves.data.poolsWithReserve === 0 ? (
            <EmptyState compact title="No reserves observed yet" description="Reserves appear after the snapshot job runs." />
          ) : (
            <ReserveDistributionChart data={reserves.data} series={series} />
          )}
        </Panel>

        <Panel
          title="DEX comparison"
          description="Every DEX measured with the same rules, with the sample behind each figure and a test of whether gaps are real."
        >
          {comparison.isLoading ? (
            <TableSkeleton rows={6} />
          ) : comparison.isError ? (
            <ErrorNotice
              title="Unable to load DEX comparison"
              detail={errorMessage(comparison.error, 'API error')}
              onRetry={() => void comparison.refetch()}
            />
          ) : !comparison.data || comparison.data.dexes.length === 0 ? (
            <EmptyState compact title="No DEXs to compare yet" description="Comparisons appear after pool discovery persists classifiable pools." />
          ) : (
            <DexComparison data={comparison.data} series={series} />
          )}
        </Panel>
      </section>

      <Panel
        title="Data coverage"
        description="What the analytics above rest on, and the warnings the API raises about the current dataset."
      >
        {readiness.isLoading ? (
          <TableSkeleton rows={4} />
        ) : readiness.isError || !readiness.data ? (
          <ErrorNotice
            title="Unable to load data coverage"
            detail={errorMessage(readiness.error, 'API error')}
            onRetry={() => void readiness.refetch()}
          />
        ) : (
          <CoverageSummary data={readiness.data} dexNames={dexNames} />
        )}
      </Panel>
    </div>
  );
}
