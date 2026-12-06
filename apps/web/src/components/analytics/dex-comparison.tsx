import type { CohortKey, DexComparisonItem, DexComparisonResponse, DexPairComparison } from '@pooltrace/contracts';
import type { ReactNode } from 'react';
import { formatCount, formatPercent, formatRateWithCount, formatUsd, formatUsdCompact } from '../../lib/formatters';
import { dexColor, type DexSeries } from '../charts/dex-series';
import { ChartNote } from '../ui/chart-note';

const SCOPE_LABEL: Record<DexPairComparison['scope'], string> = {
  allPools: 'All tracked pools',
  '7dPlus': 'Pools 7d+ old',
  '30dPlus': 'Pools 30d+ old',
  '7to30d': 'Pools 7–30d old',
};

const VERDICT_LABEL: Record<DexPairComparison['verdict'], string> = {
  a_higher: 'Clear difference',
  b_higher: 'Clear difference',
  no_clear_difference: 'No clear difference',
  insufficient_data: 'Not enough data',
};

function cohortCell(item: DexComparisonItem, key: CohortKey) {
  return item.cohorts.find((c) => c.cohort === key) ?? null;
}

function share(value: number | null): string {
  return value === null ? '—' : `${(value * 100).toFixed(0)}%`;
}

/**
 * The DEXs side by side on identical definitions, every rate beside its
 * sample, then the pairwise tests that say whether a gap is real.
 */
export function DexComparison({ data, series }: { data: DexComparisonResponse; series: DexSeries[] }) {
  const dexes = data.dexes;
  const nameOf = new Map(dexes.map((d) => [d.dexId, d.dexName]));
  const rows: Array<{ label: string; hint?: string; cell: (d: DexComparisonItem) => ReactNode }> = [
    { label: 'Tracked pools', cell: (d) => formatCount(d.totalPools) },
    {
      label: 'Active pool rate',
      hint: '95% CI · n',
      cell: (d) => (
        <>
          {formatRateWithCount(d.activityRate, d.activePools, d.sampleSize)}
          <Sub>
            {d.activityRateCi95 ? `${formatPercent(d.activityRateCi95.lowPct)}–${formatPercent(d.activityRateCi95.highPct)}` : '—'}
            {` · ${formatCount(d.unclassifiablePools)} unclassifiable`}
          </Sub>
        </>
      ),
    },
    ...(['7dPlus', '30dPlus'] as const).map((key) => ({
      label: key === '7dPlus' ? '7d+ activity rate' : '30d+ activity rate',
      hint: 'n',
      cell: (d: DexComparisonItem) => {
        const c = cohortCell(d, key);
        return (
          <>
            {formatRateWithCount(c?.activityRatePct, c?.activePools, c?.sampleSize)}
            <Sub>
              {c ? `${formatCount(c.inactivePools)} inactive · ${formatCount(c.unclassifiablePools)} unclassifiable` : '—'}
              {c && !c.sampleAdequate ? ' · small sample' : ''}
            </Sub>
          </>
        );
      },
    })),
    { label: 'Median reserve', cell: (d) => formatUsd(d.medianReserveUsd) },
    { label: 'Median 24h volume', cell: (d) => formatUsd(d.medianVolume24hUsd) },
    {
      label: 'LP added / removed',
      cell: (d) =>
        d.supportsLiquidityEvents ? (
          <>
            {formatUsdCompact(d.grossAddsUsd)} / {formatUsdCompact(d.grossRemovalsUsd)}
            <Sub>net {formatUsdCompact(d.netLpEventFlowUsd)}</Sub>
          </>
        ) : (
          'Not covered'
        ),
    },
    {
      label: 'Coverage',
      hint: 'LP events · OHLCV',
      cell: (d) => (
        <>
          {share(d.coverage.lpEventsSyncedShare)} · {share(d.coverage.ohlcvSyncedShare)}
          <Sub>
            {formatCount(d.coverage.lpEventsSyncedPools)}/{formatCount(d.totalPools)} ·{' '}
            {formatCount(d.coverage.ohlcvSyncedPools)}/{formatCount(d.totalPools)} pools
          </Sub>
        </>
      ),
    },
  ];

  return (
    <div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[520px] border-collapse text-left text-[13px]">
          <thead>
            <tr className="border-b border-border">
              <th className="h-9 pr-3 text-[11px] font-medium uppercase tracking-[0.04em] text-muted">Metric</th>
              {dexes.map((d) => (
                <th key={d.dexId} className="h-9 px-3 text-right font-medium text-ink">
                  <span className="inline-flex items-center gap-1.5">
                    <span className="size-2.5 rounded-sm" style={{ background: dexColor(series, d.dexId) }} aria-hidden />
                    {d.dexName}
                  </span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.label} className="border-b border-border last:border-0">
                <td className="py-2 pr-3 align-top text-[12px] text-ink-secondary">
                  {row.label}
                  {row.hint ? <span className="block text-[11px] text-muted">{row.hint}</span> : null}
                </td>
                {dexes.map((d) => (
                  <td key={d.dexId} className="px-3 py-2 text-right align-top font-mono tabular-nums text-ink">
                    {row.cell(d)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {data.comparisons.length > 0 ? (
        <div className="mt-5">
          <h3 className="text-[12px] font-medium text-ink">Is the difference in activity rate real?</h3>
          <ul className="mt-2 divide-y divide-border rounded-md border border-border">
            {data.comparisons.map((c) => (
              <li key={`${c.scope}-${c.dexA}-${c.dexB}`} className="grid gap-1 px-3 py-2.5 sm:grid-cols-[10rem_9rem_minmax(0,1fr)] sm:items-baseline sm:gap-3">
                <span className="text-[12px] font-medium text-ink">{SCOPE_LABEL[c.scope]}</span>
                <span
                  className={`w-fit rounded border border-border px-1.5 text-[11px] font-medium ${
                    c.verdict === 'a_higher' || c.verdict === 'b_higher' ? 'text-ink' : 'text-muted'
                  }`}
                >
                  {VERDICT_LABEL[c.verdict]}
                </span>
                <span className="text-[12px] leading-5 text-ink-secondary">{explain(c, nameOf, dexes)}</span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      <ChartNote
        shows="Each DEX's tracked pools measured with the same activity rule, LP-flow valuation and medians."
        doesNotShow="Which DEX is better overall. These are the pools PoolTrace discovered, not every pool on each DEX, and the 30d+ cohorts are only about 30 days old."
        confidence="A difference is called only when both DEXs have at least 30 classifiable pools and the 95% interval of the gap excludes zero."
      />
    </div>
  );
}

function activeCount(dexes: DexComparisonItem[], dexId: string, scope: DexPairComparison['scope']): number | null {
  const item = dexes.find((dex) => dex.dexId === dexId);
  if (!item) return null;
  if (scope === 'allPools') return item.activePools;
  return item.cohorts.find((cell) => cell.cohort === scope)?.activePools ?? null;
}

function explain(c: DexPairComparison, nameOf: Map<string, string>, dexes: DexComparisonItem[]): string {
  const a = nameOf.get(c.dexA) ?? c.dexA;
  const b = nameOf.get(c.dexB) ?? c.dexB;
  const rates = `${a} ${formatRateWithCount(c.rateAPct, activeCount(dexes, c.dexA, c.scope), c.sampleSizeA)} vs ${b} ${formatRateWithCount(c.rateBPct, activeCount(dexes, c.dexB, c.scope), c.sampleSizeB)}`;
  const ci = c.differenceCi95
    ? `; gap ${c.differencePct?.toFixed(1)} pp, 95% CI ${c.differenceCi95.lowPct.toFixed(1)} to ${c.differenceCi95.highPct.toFixed(1)} pp`
    : '';
  if (c.verdict === 'a_higher' || c.verdict === 'b_higher') {
    return `${c.verdict === 'a_higher' ? a : b} is higher: ${rates}${ci}.`;
  }
  if (c.verdict === 'no_clear_difference') {
    return `The interval includes zero, so the data cannot separate them: ${rates}${ci}.`;
  }
  return `At least one side has fewer than 30 classifiable pools: ${rates}.`;
}

function Sub({ children }: { children: ReactNode }) {
  return <span className="block text-[11px] text-muted">{children}</span>;
}
