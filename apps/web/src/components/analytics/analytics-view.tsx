'use client';

import type { CohortAnalyticsResponse, DexComparisonItem } from '@pooltrace/contracts';
import { DexActivityChart, DexFlowChart } from '../charts/comparison-charts';
import { KpiCard } from '../dashboard/kpi-card';
import {
  useCohortsQuery,
  useDexComparisonQuery,
} from '../../hooks/use-pooltrace-queries';
import { errorMessage } from '../../lib/errors';
import {
  formatCount,
  formatPercent,
  formatUsd,
  formatUtcTimestamp,
} from '../../lib/formatters';
import {
  EmptyState,
  ErrorNotice,
  KpiSkeleton,
  Panel,
  TableSkeleton,
} from '../ui/data-state';
import { PageHeader } from '../ui/page-header';

function cohortHint(
  data: CohortAnalyticsResponse | undefined,
  failed: boolean,
): string {
  if (failed || !data) {
    return '—';
  }
  if (data.classifiablePools === 0) {
    return 'No classifiable pools in this cohort';
  }
  return `${formatCount(data.activePools)} active / ${formatCount(data.classifiablePools)} classifiable · ${formatCount(data.unclassifiablePools)} unclassifiable`;
}

export function AnalyticsView() {
  const cohort7d = useCohortsQuery({ age: '7d', network: 'solana' });
  const cohort30d = useCohortsQuery({ age: '30d', network: 'solana' });
  const dexComparison = useDexComparisonQuery('solana');
  const cohortsLoading = cohort7d.isLoading || cohort30d.isLoading;
  const cohortsFailed = cohort7d.isError || cohort30d.isError;

  return (
    <div className="space-y-5">
      <PageHeader
        title="Analytics"
        description="Age cohorts, then PumpSwap against Meteora DAMM v2 on the same rules."
        meta={
          dexComparison.data ? (
            <span className="font-mono text-[12px] tabular-nums">
              As of {formatUtcTimestamp(dexComparison.data.asOf)}
            </span>
          ) : null
        }
      />

      {cohortsFailed ? (
        <ErrorNotice
          title="Unable to load cohort analytics"
          detail={errorMessage(cohort7d.error ?? cohort30d.error, 'API error')}
          onRetry={() => {
            void cohort7d.refetch();
            void cohort30d.refetch();
          }}
        />
      ) : null}

      {cohortsLoading ? (
        <KpiSkeleton count={2} />
      ) : (
        <div className="grid gap-3 sm:grid-cols-2">
          <KpiCard
            label="7d+ cohort activity rate"
            value={
              cohort7d.isError ? '—' : formatPercent(cohort7d.data?.activityRate)
            }
            hint={cohortHint(cohort7d.data, cohort7d.isError)}
          />
          <KpiCard
            label="30d+ cohort activity rate"
            tone={cohort30d.data?.activityRate != null ? 'accent' : 'default'}
            value={
              cohort30d.isError ? '—' : formatPercent(cohort30d.data?.activityRate)
            }
            hint={cohortHint(cohort30d.data, cohort30d.isError)}
          />
        </div>
      )}

      {cohort7d.data?.caveat ? (
        <p className="max-w-3xl text-[12px] leading-5 text-muted">{cohort7d.data.caveat}</p>
      ) : null}

      <DexActivityChart
        dexes={dexComparison.data?.dexes}
        loading={dexComparison.isLoading}
        failed={dexComparison.isError}
      />
      <DexFlowChart
        dexes={dexComparison.data?.dexes}
        loading={dexComparison.isLoading}
        failed={dexComparison.isError}
      />

      <Panel
        title="DEX comparison"
        description="Sample sizes sit beside the rates so a small cohort cannot look like a market."
        bleed
      >
        {dexComparison.isLoading ? (
          <TableSkeleton />
        ) : dexComparison.isError ? (
          <div className="p-4">
            <ErrorNotice
              title="Unable to load DEX comparison"
              detail={errorMessage(dexComparison.error, 'API error')}
              onRetry={() => void dexComparison.refetch()}
            />
          </div>
        ) : !dexComparison.data || dexComparison.data.dexes.length === 0 ? (
          <EmptyState
            title="No DEX datasets synced"
            description="Run DEX registry sync and pool discovery to compare PumpSwap and Meteora DAMM v2."
          />
        ) : (
          <DexTable dexes={dexComparison.data.dexes} />
        )}
      </Panel>

      {dexComparison.data?.coverageNote ? (
        <p className="max-w-3xl text-[12px] leading-5 text-muted">
          {dexComparison.data.coverageNote}
        </p>
      ) : null}
    </div>
  );
}

function DexTable({ dexes }: { dexes: DexComparisonItem[] }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[980px] border-collapse text-left text-[13px]">
        <thead>
          <tr className="border-b border-border text-[11px] font-medium uppercase tracking-[0.04em] text-muted">
            <th className="h-9 px-4 font-medium">DEX</th>
            <th className="h-9 px-3 font-medium">LP events</th>
            <th className="h-9 px-3 text-right font-medium">Pools</th>
            <th className="h-9 px-3 text-right font-medium">Classifiable</th>
            <th className="h-9 px-3 text-right font-medium">Active</th>
            <th className="h-9 px-3 text-right font-medium">Activity rate</th>
            <th className="h-9 px-3 text-right font-medium">Median reserve</th>
            <th className="h-9 px-3 text-right font-medium">Median 24h vol</th>
            <th className="h-9 pr-4 pl-3 text-right font-medium">Net LP flow</th>
          </tr>
        </thead>
        <tbody>
          {dexes.map((item) => {
            const net = item.netLpEventFlowUsd === null ? null : Number(item.netLpEventFlowUsd);
            const netClass =
              net !== null && Number.isFinite(net) && net < 0 ? 'text-danger' : 'text-ink';
            return (
              <tr key={item.dexId} className="border-b border-border last:border-0 hover:bg-surface">
                <td className="h-10 px-4 font-medium text-ink">{item.dexName}</td>
                <td className="h-10 px-3 text-[12px] text-muted">
                  {item.supportsLiquidityEvents ? 'Covered' : 'Not covered'}
                </td>
                <td className="h-10 px-3 text-right font-mono tabular-nums text-ink">
                  {formatCount(item.totalPools)}
                </td>
                <td className="h-10 px-3 text-right font-mono tabular-nums text-ink">
                  {formatCount(item.classifiablePools)}
                </td>
                <td className="h-10 px-3 text-right font-mono tabular-nums text-ink">
                  {formatCount(item.activePools)}
                </td>
                <td className="h-10 px-3 text-right font-mono tabular-nums text-ink">
                  {formatPercent(item.activityRate)}
                </td>
                <td className="h-10 px-3 text-right font-mono tabular-nums text-ink">
                  {formatUsd(item.medianReserveUsd)}
                </td>
                <td className="h-10 px-3 text-right font-mono tabular-nums text-ink">
                  {formatUsd(item.medianVolume24hUsd)}
                </td>
                <td className={`h-10 pr-4 pl-3 text-right font-mono tabular-nums ${netClass}`}>
                  {formatUsd(item.netLpEventFlowUsd)}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
