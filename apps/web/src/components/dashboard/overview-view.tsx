'use client';

import Link from 'next/link';
import { useOverviewQuery } from '../../hooks/use-pooltrace-queries';
import {
  formatPercent,
  formatUsd,
  formatUtcTimestamp,
} from '../../lib/formatters';
import { ErrorPanel, LoadingPanel } from '../ui/data-state';
import { KpiCard } from './kpi-card';

export function OverviewView() {
  const { data, isLoading, isError, error } = useOverviewQuery('solana');

  if (isLoading) {
    return <LoadingPanel label="Loading Solana market overview..." />;
  }

  if (isError || !data) {
    return (
      <ErrorPanel
        title="PoolTrace API unavailable"
        detail={
          error instanceof Error
            ? `${error.message}. Start @pooltrace/api and PostgreSQL to load live observations.`
            : 'Start @pooltrace/api and PostgreSQL to load live observations.'
        }
      />
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-white">
            Solana Market Overview
          </h1>
          <p className="mt-1 text-sm text-zinc-400">
            Observed pool activity, latest reserve totals, and LP event flows
            across monitored Solana DEXs.
          </p>
        </div>
        <div className="text-xs text-zinc-400">
          As of: {formatUtcTimestamp(data.asOf)}
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <KpiCard
          label="Tracked Pools"
          value={String(data.trackedPools)}
          subtext={`${data.classifiablePools} classifiable · ${data.unclassifiablePools} unclassifiable`}
        />
        <KpiCard
          label="7d+ Activity Rate"
          value={formatPercent(data.activityRate7dPlus)}
          subtext="Cross-sectional among classifiable pools aged >= 7d"
        />
        <KpiCard
          label="30d+ Activity Rate"
          value={formatPercent(data.activityRate30dPlus)}
          subtext="Cross-sectional among classifiable pools aged >= 30d"
        />
        <KpiCard
          label="Observed Reserve Total"
          value={formatUsd(data.observedReserveTotalUsd)}
          subtext="Sum of latest observed pool reserves (not market-wide TVL)"
        />
        <KpiCard
          label="Net LP Event Flow"
          value={formatUsd(data.lpEventFlow.netLpEventFlowUsd)}
          subtext={`Adds ${formatUsd(data.lpEventFlow.grossAddsUsd)} / Removals ${formatUsd(data.lpEventFlow.grossRemovalsUsd)}`}
        />
        <KpiCard
          label="Last Successful Sync"
          value={formatUtcTimestamp(data.lastSuccessfulSyncAt)}
          subtext={`${data.lpEventFlow.eventCount} persisted LP events`}
        />
      </div>

      <div className="rounded-lg border border-zinc-800 bg-zinc-900/40 p-4 text-xs text-zinc-400">
        <p className="font-medium text-zinc-200">
          Data freshness & coverage disclosure
        </p>
        <p className="mt-1">{data.coverage.eventHistoryStartNote}</p>
        <p className="mt-1">
          Active thresholds: reserve &gt;= {formatUsd(data.thresholds.reserveUsd)}
          , 24h volume &gt;= {formatUsd(data.thresholds.volume24hUsd)}, 24h
          transactions &gt;= {data.thresholds.transactions24h}.{' '}
          <Link href="/methodology" className="text-emerald-400 hover:underline">
            Read full methodology
          </Link>
        </p>
      </div>
    </div>
  );
}
