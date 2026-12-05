import type { CohortKey, PoolDetailDto, SnapshotFreshnessStatus } from '@pooltrace/contracts';
import { AlertTriangle } from 'lucide-react';
import { formatCount, formatUtcTimestamp } from '../../lib/formatters';
import { Panel } from '../ui/data-state';

const FRESHNESS_TEXT: Record<SnapshotFreshnessStatus, string> = {
  fresh: 'Fresh: within the expected refresh window.',
  stale: 'Stale: the refresh is overdue, but its 24h figures still overlap the last 24 hours.',
  expired: 'Expired: older than 24 hours, so its 24h figures no longer describe the pool now.',
  missing: 'Missing: no snapshot has been recorded.',
};

const COHORT_TEXT: Record<CohortKey, string> = {
  '7dPlus': '7d+',
  '30dPlus': '30d+',
  '7to30d': '7–30d',
};

/** How much of this pool's history PoolTrace holds, and what limits the numbers above. */
export function PoolDataCoverage({ pool }: { pool: PoolDetailDto }) {
  const { snapshot, coverage, flags, cohorts } = pool.analytics;
  return (
    <Panel title="Data coverage and confidence" description="What PoolTrace has stored for this pool, and the caveats that apply to the figures on this page.">
      <dl className="grid gap-4 text-[12px] sm:grid-cols-3">
        <Block term="Snapshots">
          <p className="font-mono tabular-nums text-ink">{formatCount(snapshot.snapshotCount)} stored</p>
          <p className="text-muted">Latest {formatUtcTimestamp(snapshot.latestObservedAt)}</p>
          <p className="mt-1 text-ink-secondary">{FRESHNESS_TEXT[snapshot.status]}</p>
        </Block>
        <Block term="Liquidity events">
          {coverage.supportsLiquidityEvents ? (
            <>
              <p className="font-mono tabular-nums text-ink">{formatCount(pool.counts.liquidityEvents)} stored</p>
              <p className="text-muted">
                {coverage.eventsLastSyncedAt ? `Synced ${formatUtcTimestamp(coverage.eventsLastSyncedAt)}` : 'Never synced'}
              </p>
              <p className="mt-1 text-ink-secondary">
                {coverage.eventCoverageStartAt
                  ? `History from ${formatUtcTimestamp(coverage.eventCoverageStartAt)}.`
                  : 'Coverage start unknown.'}
              </p>
            </>
          ) : (
            <p className="text-ink-secondary">Not covered for this DEX.</p>
          )}
        </Block>
        <Block term="OHLCV candles">
          <p className="font-mono tabular-nums text-ink">{formatCount(coverage.dailyCandles)} daily</p>
          <p className="text-muted">
            {coverage.firstCandleAt
              ? `${formatUtcTimestamp(coverage.firstCandleAt).slice(0, 10)} to ${formatUtcTimestamp(coverage.lastCandleAt).slice(0, 10)}`
              : 'None stored'}
          </p>
          <p className="mt-1 text-ink-secondary">
            {coverage.missingDailyCandles > 0
              ? `${formatCount(coverage.missingDailyCandles)} day${coverage.missingDailyCandles === 1 ? '' : 's'} without a candle.`
              : coverage.dailyCandles > 0
                ? 'No gaps between the first and last candle.'
                : 'Fetch candles from the price chart.'}
          </p>
        </Block>
      </dl>

      <p className="mt-4 text-[12px] text-ink-secondary">
        {cohorts.length > 0
          ? `Counts toward the ${cohorts.map((c) => COHORT_TEXT[c]).join(' and ')} activity cohort${cohorts.length === 1 ? '' : 's'} on the analytics page.`
          : 'Too young to count toward any age cohort on the analytics page (the youngest starts at 7 days).'}
      </p>

      {flags.length > 0 ? (
        <ul className="mt-3 space-y-1.5">
          {flags.map((flag) => (
            <li key={flag.code} className="flex items-start gap-2 text-[12px] text-ink-secondary">
              <AlertTriangle className="mt-0.5 size-3.5 shrink-0 text-muted" aria-hidden="true" />
              <span>{flag.message}</span>
            </li>
          ))}
        </ul>
      ) : null}
    </Panel>
  );
}

function Block({ term, children }: { term: string; children: React.ReactNode }) {
  return (
    <div className="min-w-0 rounded-md border border-border px-3 py-2.5">
      <dt className="text-[11px] font-medium uppercase tracking-[0.06em] text-muted">{term}</dt>
      <dd className="mt-1 space-y-0.5">{children}</dd>
    </div>
  );
}
