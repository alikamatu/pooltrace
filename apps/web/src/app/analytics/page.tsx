'use client';

import { KpiCard } from '../../components/dashboard/kpi-card';
import { EmptyPanel, ErrorPanel, LoadingPanel } from '../../components/ui/data-state';
import {
  useCohortsQuery,
  useDexComparisonQuery,
} from '../../hooks/use-pooltrace-queries';
import { formatPercent, formatUsd } from '../../lib/formatters';

export default function AnalyticsPage() {
  const cohort7d = useCohortsQuery({ age: '7d', network: 'solana' });
  const cohort30d = useCohortsQuery({ age: '30d', network: 'solana' });
  const dexComparison = useDexComparisonQuery('solana');

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-white">
          Cohort & DEX Analytics
        </h1>
        <p className="mt-1 text-sm text-zinc-400">
          Age-based cross-sectional activity rates and comparable Solana DEX
          metrics with explicit sample sizes.
        </p>
      </div>

      {cohort7d.isLoading || cohort30d.isLoading ? (
        <LoadingPanel label="Loading cohort analytics..." />
      ) : cohort7d.isError || cohort30d.isError ? (
        <ErrorPanel
          title="Unable to load cohort analytics"
          detail="Ensure @pooltrace/api is running and reachable."
        />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2">
          <KpiCard
            label="7d+ Cohort Activity Rate"
            value={formatPercent(cohort7d.data?.activityRate)}
            subtext={`${cohort7d.data?.activePools ?? 0} active / ${cohort7d.data?.classifiablePools ?? 0} classifiable (${cohort7d.data?.unclassifiablePools ?? 0} unclassifiable)`}
          />
          <KpiCard
            label="30d+ Cohort Activity Rate"
            value={formatPercent(cohort30d.data?.activityRate)}
            subtext={`${cohort30d.data?.activePools ?? 0} active / ${cohort30d.data?.classifiablePools ?? 0} classifiable (${cohort30d.data?.unclassifiablePools ?? 0} unclassifiable)`}
          />
        </div>
      )}

      <div className="space-y-3">
        <h2 className="text-lg font-semibold text-white">DEX Comparison</h2>
        {dexComparison.isLoading ? (
          <LoadingPanel label="Loading DEX comparison..." />
        ) : dexComparison.isError ? (
          <ErrorPanel title="Unable to load DEX comparison" />
        ) : !dexComparison.data || dexComparison.data.dexes.length === 0 ? (
          <EmptyPanel
            title="No DEX datasets synced yet"
            description="Run DEX registry sync and pool discovery to compare PumpSwap and Meteora DAMM v2."
          />
        ) : (
          <div className="overflow-x-auto rounded-lg border border-zinc-800 bg-zinc-900/40">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-zinc-800 bg-zinc-900/70 text-zinc-400">
                <tr>
                  <th className="px-4 py-3">DEX</th>
                  <th className="px-4 py-3">LP Events</th>
                  <th className="px-4 py-3">Total Pools</th>
                  <th className="px-4 py-3">Classifiable</th>
                  <th className="px-4 py-3">Active</th>
                  <th className="px-4 py-3">Activity Rate</th>
                  <th className="px-4 py-3">Median Reserve</th>
                  <th className="px-4 py-3">Median 24h Vol</th>
                  <th className="px-4 py-3">Net LP Flow</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-800/70">
                {dexComparison.data.dexes.map((item) => (
                  <tr key={item.dexId}>
                    <td className="px-4 py-3 font-medium text-white">
                      {item.dexName}
                    </td>
                    <td className="px-4 py-3 text-zinc-300">
                      {item.supportsLiquidityEvents ? 'Supported' : 'Not covered'}
                    </td>
                    <td className="px-4 py-3 text-zinc-200">{item.totalPools}</td>
                    <td className="px-4 py-3 text-zinc-200">
                      {item.classifiablePools}
                    </td>
                    <td className="px-4 py-3 text-zinc-200">{item.activePools}</td>
                    <td className="px-4 py-3 text-zinc-200">
                      {formatPercent(item.activityRate)}
                    </td>
                    <td className="px-4 py-3 text-zinc-200">
                      {formatUsd(item.medianReserveUsd)}
                    </td>
                    <td className="px-4 py-3 text-zinc-200">
                      {formatUsd(item.medianVolume24hUsd)}
                    </td>
                    <td className="px-4 py-3 text-zinc-200">
                      {formatUsd(item.netLpEventFlowUsd)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
