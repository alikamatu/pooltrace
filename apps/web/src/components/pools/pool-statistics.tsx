import type { ActiveThresholds, ActivityCriterion, PoolDetailDto, UnclassifiableReason } from '@pooltrace/contracts';
import { Check, Minus, X } from 'lucide-react';
import {
  formatAgeDays,
  formatCount,
  formatUsd,
  formatUsdCompact,
  formatUtcTimestamp,
} from '../../lib/formatters';
import { displayLabel } from '../../lib/pools';
import { KpiCard } from '../dashboard/kpi-card';
import { Panel } from '../ui/data-state';

/** Current market statistics from the latest snapshot. */
export function PoolStatistics({ pool }: { pool: PoolDetailDto }) {
  const snap = pool.latestSnapshot;
  const change = pool.composition?.priceChange24hPct;
  const changeNum = change != null ? Number(change) : null;
  return (
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
      <KpiCard
        label="Reserve"
        tone={snap?.reserveUsd != null ? 'accent' : 'default'}
        value={formatUsdCompact(snap?.reserveUsd)}
        title={formatUsd(snap?.reserveUsd)}
        hint="Latest snapshot"
      />
      <KpiCard label="24h volume" value={formatUsdCompact(snap?.volume24hUsd)} title={formatUsd(snap?.volume24hUsd)} hint="Rolling 24h at snapshot" />
      <KpiCard
        label="24h transactions"
        value={pool.transactions24h != null ? formatCount(pool.transactions24h) : '—'}
        hint={
          snap?.buyCount24h != null && snap.sellCount24h != null
            ? `${formatCount(snap.buyCount24h)} buys · ${formatCount(snap.sellCount24h)} sells`
            : 'Buys and sells unavailable'
        }
      />
      <KpiCard
        label={`${displayLabel(pool.baseToken?.symbol) ?? 'Base'} price`}
        value={formatUsd(snap?.baseTokenPriceUsd)}
        hint={
          changeNum !== null && Number.isFinite(changeNum)
            ? `${changeNum > 0 ? '+' : ''}${changeNum.toFixed(2)}% over 24h`
            : '24h change unavailable'
        }
      />
      <KpiCard
        label="Pool age"
        value={formatAgeDays(pool.ageDays)}
        hint={pool.poolCreatedAt ? `Created ${formatUtcTimestamp(pool.poolCreatedAt)}` : 'Creation time unknown'}
      />
    </div>
  );
}

export function PoolStatisticsSkeleton() {
  return (
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
      {Array.from({ length: 5 }, (_, index) => (
        <div key={index} className="h-[104px] animate-pulse rounded-lg border border-border bg-surface" />
      ))}
    </div>
  );
}

const REASON_TEXT: Record<UnclassifiableReason, string> = {
  no_snapshot: 'PoolTrace has no snapshot of this pool yet.',
  snapshot_expired: 'Its newest snapshot is too old for its 24h figures to describe the last 24 hours.',
  missing_inputs: 'Recent snapshots lack a required input (reserve, 24h volume or buy and sell counts).',
  invalid_inputs: 'A required input in the snapshot is unusable, for example negative or non-numeric.',
};

/**
 * Why the pool has its status: each criterion's observed value against its
 * threshold. Pass or fail comes from the API's classification; nothing is
 * re-decided here.
 */
export function PoolActivityAssessment({
  pool,
  thresholds,
}: {
  pool: PoolDetailDto;
  thresholds: ActiveThresholds | undefined;
}) {
  const a = pool.activity;
  const classified = a.status !== 'unclassifiable';
  const rows: Array<{ key: ActivityCriterion; label: string; value: string; rule: string }> = [
    {
      key: 'reserveUsd',
      label: 'Reserve',
      value: formatUsd(a.inputs.reserveUsd),
      rule: thresholds ? `≥ ${formatUsd(thresholds.reserveUsd)}` : '—',
    },
    {
      key: 'volume24hUsd',
      label: '24h volume',
      value: formatUsd(a.inputs.volume24hUsd),
      rule: thresholds ? `≥ ${formatUsd(thresholds.volume24hUsd)}` : '—',
    },
    {
      key: 'transactions24h',
      label: '24h transactions',
      value: a.inputs.transactions24h === null ? '—' : formatCount(a.inputs.transactions24h),
      rule: thresholds ? `≥ ${formatCount(thresholds.transactions24h)}` : '—',
    },
  ];
  const headline =
    a.status === 'active'
      ? 'Active: it meets all three criteria.'
      : a.status === 'inactive'
        ? `Inactive: it misses ${a.failedCriteria.length} of 3 criteria.`
        : `Unclassifiable. ${a.reason ? REASON_TEXT[a.reason] : ''}`;

  return (
    <Panel
      title="Activity assessment"
      description="A pool is active when its latest valid snapshot meets every threshold at once. This describes its state now, not a forecast."
    >
      <p className="text-[13px] font-medium text-ink">{headline}</p>
      <ul className="mt-3 divide-y divide-border rounded-md border border-border">
        {rows.map((row) => {
          const failed = a.failedCriteria.includes(row.key);
          const state = !classified ? 'unknown' : failed ? 'fail' : 'pass';
          return (
            <li key={row.key} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2 text-[12px] sm:flex-nowrap">
              <CriterionIcon state={state} />
              <span className="w-28 shrink-0 text-ink-secondary sm:w-32">{row.label}</span>
              <span className="min-w-0 flex-1 truncate font-mono tabular-nums text-ink">{row.value}</span>
              <span className="shrink-0 font-mono tabular-nums text-muted">needs {row.rule}</span>
            </li>
          );
        })}
      </ul>
      <p className="mt-3 text-[12px] leading-5 text-muted">
        {a.snapshotObservedAt
          ? `Decided on the snapshot observed ${formatUtcTimestamp(a.snapshotObservedAt)}${
              a.snapshotAgeMinutes !== null ? `, ${formatAgeMinutes(a.snapshotAgeMinutes)} before this page's data cut-off` : ''
            }.${a.usedEarlierSnapshot ? ' A newer snapshot was incomplete, so an earlier one was used.' : ''}`
          : 'No snapshot was recent and complete enough to decide.'}
      </p>
    </Panel>
  );
}

function formatAgeMinutes(minutes: number): string {
  if (minutes < 90) return `${Math.round(minutes)} min`;
  return `${(minutes / 60).toFixed(1)} h`;
}

function CriterionIcon({ state }: { state: 'pass' | 'fail' | 'unknown' }) {
  if (state === 'pass') {
    return (
      <span className="flex size-5 shrink-0 items-center justify-center rounded-full bg-success-soft text-success">
        <Check className="size-3" aria-hidden="true" />
        <span className="sr-only">Meets</span>
      </span>
    );
  }
  if (state === 'fail') {
    return (
      <span className="flex size-5 shrink-0 items-center justify-center rounded-full bg-danger-soft text-danger">
        <X className="size-3" aria-hidden="true" />
        <span className="sr-only">Below threshold</span>
      </span>
    );
  }
  return (
    <span className="flex size-5 shrink-0 items-center justify-center rounded-full bg-surface text-muted">
      <Minus className="size-3" aria-hidden="true" />
      <span className="sr-only">Not assessed</span>
    </span>
  );
}
