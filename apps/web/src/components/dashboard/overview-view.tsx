'use client';

import Link from 'next/link';
import { useOverviewQuery } from '../../hooks/use-pooltrace-queries';
import {
  formatCount,
  formatPercent,
  formatRelativeTime,
  formatUsd,
  formatUtcTimestamp,
  isStaleTimestamp,
} from '../../lib/formatters';
import { errorMessage } from '../../lib/errors';
import { ActivityRateChart } from '../charts/activity-rate-chart';
import {
  EmptyState,
  ErrorNotice,
  KpiSkeleton,
  Panel,
  StaleNotice,
} from '../ui/data-state';
import { PageHeader } from '../ui/page-header';
import { KpiCard } from './kpi-card';

export function OverviewView() {
  const query = useOverviewQuery('solana');
  const data = query.data;
  const flowKnown = Boolean(data && data.lpEventFlow.eventCount > 0);
  const reservesKnown = Boolean(data && data.trackedPools > 0);
  const net = data ? Number(data.lpEventFlow.netLpEventFlowUsd) : Number.NaN;
  const netOutflow = flowKnown && Number.isFinite(net) && net < 0;

  return (
    <div className="space-y-5">
      <PageHeader
        title="Overview"
        description="Observed activity, reserves, and LP event flow across monitored Solana pools."
        meta={
          data ? (
            <div>
              <p className="text-[11px] font-medium uppercase tracking-[0.06em]">
                Last sync
              </p>
              <p className="mt-0.5 font-mono text-[12px] tabular-nums text-ink">
                {formatUtcTimestamp(data.lastSuccessfulSyncAt)}
              </p>
              <p>{formatRelativeTime(data.lastSuccessfulSyncAt)}</p>
            </div>
          ) : null
        }
      />

      {query.isError ? (
        <ErrorNotice
          title="PoolTrace API unavailable"
          detail={errorMessage(query.error, 'Start @pooltrace/api and PostgreSQL to load live observations.')}
          onRetry={() => void query.refetch()}
        />
      ) : null}

      {data && !data.lastSuccessfulSyncAt ? (
        <StaleNotice
          title="No successful sync yet"
          detail="Figures stay blank until the ingestion worker records observations. Unknown amounts are shown as an em dash."
        />
      ) : null}
      {data && data.lastSuccessfulSyncAt && isStaleTimestamp(data.lastSuccessfulSyncAt) ? (
        <StaleNotice
          title="Observations may be stale"
          detail={`Last successful sync was ${formatRelativeTime(data.lastSuccessfulSyncAt)}.`}
        />
      ) : null}

      {query.isLoading ? (
        <KpiSkeleton count={5} />
      ) : (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-5">
          <KpiCard
            label="Tracked pools"
            value={data ? formatCount(data.trackedPools) : '—'}
            hint={
              data
                ? `${formatCount(data.classifiablePools)} classifiable · ${formatCount(data.unclassifiablePools)} unclassifiable`
                : '—'
            }
          />
          <KpiCard
            label="7d+ activity rate"
            tone={data?.activityRate7dPlus != null ? 'accent' : 'default'}
            value={formatPercent(data?.activityRate7dPlus)}
            hint="Classifiable pools aged ≥ 7 days"
          />
          <KpiCard
            label="30d+ activity rate"
            value={formatPercent(data?.activityRate30dPlus)}
            hint="Classifiable pools aged ≥ 30 days"
          />
          <KpiCard
            label="Observed reserves"
            value={formatUsd(reservesKnown ? data?.observedReserveTotalUsd : null)}
            hint="Sum of latest pool snapshots, not market-wide TVL"
          />
          <KpiCard
            label="Net LP event flow"
            tone={netOutflow ? 'danger' : 'default'}
            value={formatUsd(flowKnown ? data?.lpEventFlow.netLpEventFlowUsd : null)}
            hint={
              flowKnown && data
                ? `Adds ${formatUsd(data.lpEventFlow.grossAddsUsd)} · Removals ${formatUsd(data.lpEventFlow.grossRemovalsUsd)}`
                : 'No LP events observed'
            }
          />
        </div>
      )}

      <Panel
        title="Cohort activity rate"
        description="Share of classifiable pools, at least 7 and 30 days old, that meet the active threshold."
      >
        {query.isLoading ? (
          <div className="h-[200px] animate-pulse rounded-lg bg-surface" />
        ) : query.isError || !data || data.trackedPools === 0 ? (
          <EmptyState
            compact
            title={query.isError ? 'Activity rates unavailable' : 'Nothing to chart yet'}
            description={
              query.isError
                ? 'Cohort rates load with the market overview.'
                : 'Cohort rates appear when classifiable Solana pools have been observed.'
            }
          />
        ) : (
          <ActivityRateChart data={data} />
        )}
      </Panel>

      {data ? (
        <p className="max-w-3xl text-[12px] leading-5 text-muted">
          {data.coverage.eventHistoryStartNote} Active when reserve ≥{' '}
          {formatUsd(data.thresholds.reserveUsd)}, 24h volume ≥{' '}
          {formatUsd(data.thresholds.volume24hUsd)}, and 24h transactions ≥{' '}
          {formatCount(data.thresholds.transactions24h)}.{' '}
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
