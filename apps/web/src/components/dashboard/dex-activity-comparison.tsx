'use client';

import type { DexComparisonResponse } from '@pooltrace/contracts';
import { formatCount, formatPercent, formatRateWithCount, formatUsd, formatUsdCompact } from '../../lib/formatters';
import { dexColor, type DexSeries } from '../charts/dex-series';

const STATUS_LABEL: Record<string, string> = {
  insufficient_sample: 'Small sample',
  no_eligible_pools: 'No pools',
  no_classifiable_pools: 'Nothing classifiable',
};

/**
 * Activity rate per DEX as a bar on a shared 0–100% scale with its 95%
 * interval, beside the counts it rests on. Rows rather than a chart so every
 * figure is readable at phone width and nothing depends on color alone.
 */
export function DexActivityComparison({
  data,
  series,
}: {
  data: DexComparisonResponse;
  series: DexSeries[];
}) {
  const verdict = data.comparisons.find((c) => c.scope === 'allPools');
  const nameOf = new Map(data.dexes.map((d) => [d.dexId, d.dexName]));

  return (
    <div>
      <div className="hidden grid-cols-[minmax(0,1.3fr)_minmax(0,2fr)_repeat(3,minmax(0,1fr))] gap-3 border-b border-border pb-2 text-[11px] font-medium uppercase tracking-[0.06em] text-muted md:grid">
        <span>DEX</span>
        <span>Active pool rate · 95% CI</span>
        <span className="text-right">Active / pools</span>
        <span className="text-right">Median 24h vol</span>
        <span className="text-right">Net LP flow</span>
      </div>
      <ul className="divide-y divide-border">
        {data.dexes.map((d) => {
          const rate = d.activityRate;
          const ci = d.activityRateCi95;
          const status = STATUS_LABEL[d.dataStatus];
          return (
            <li
              key={d.dexId}
              className="grid grid-cols-2 gap-x-3 gap-y-2 py-3 md:grid-cols-[minmax(0,1.3fr)_minmax(0,2fr)_repeat(3,minmax(0,1fr))] md:items-center"
            >
              <div className="col-span-2 flex min-w-0 items-center gap-2 md:col-span-1">
                <span className="size-2.5 shrink-0 rounded-sm" style={{ background: dexColor(series, d.dexId) }} aria-hidden />
                <span className="truncate text-[13px] font-medium text-ink">{d.dexName}</span>
                {status ? (
                  <span className="shrink-0 rounded border border-border px-1 text-[10px] text-muted">{status}</span>
                ) : null}
              </div>
              <div className="col-span-2 md:col-span-1">
                <div className="flex items-center gap-2">
                  <RateBar rate={rate} low={ci?.lowPct ?? null} high={ci?.highPct ?? null} color={dexColor(series, d.dexId)} />
                  <span className="shrink-0 text-right font-mono text-[12px] tabular-nums text-ink">
                    {formatRateWithCount(rate, d.activePools, d.sampleSize)}
                  </span>
                </div>
                <p className="mt-1 font-mono text-[11px] tabular-nums text-muted">
                  {ci ? `${formatPercent(ci.lowPct)}–${formatPercent(ci.highPct)}` : '—'}
                  {` · ${formatCount(d.unclassifiablePools)} unclassifiable`}
                </p>
              </div>
              <Figure label="Active / pools" value={`${formatCount(d.activePools)} / ${formatCount(d.totalPools)}`} />
              <Figure label="Median 24h vol" value={formatUsdCompact(d.medianVolume24hUsd)} title={formatUsd(d.medianVolume24hUsd)} />
              <Figure
                label="Net LP flow"
                value={d.supportsLiquidityEvents ? formatUsdCompact(d.netLpEventFlowUsd) : 'Not tracked'}
                title={d.supportsLiquidityEvents ? formatUsd(d.netLpEventFlowUsd) : 'This DEX has no validated LP-event coverage'}
              />
            </li>
          );
        })}
      </ul>
      {verdict ? (
        <p className="mt-2 border-t border-border pt-3 text-[12px] leading-5 text-muted">
          {(verdict.verdict === 'a_higher' || verdict.verdict === 'b_higher') && verdict.differenceCi95 && verdict.differencePct !== null ? (
            <>
              <span className="font-medium text-ink">
                {nameOf.get(verdict.verdict === 'a_higher' ? verdict.dexA : verdict.dexB)} has the higher active pool rate
              </span>
              , by {Math.abs(verdict.differencePct).toFixed(1)} percentage points (95% CI{' '}
              {Math.min(Math.abs(verdict.differenceCi95.lowPct), Math.abs(verdict.differenceCi95.highPct)).toFixed(1)}–
              {Math.max(Math.abs(verdict.differenceCi95.lowPct), Math.abs(verdict.differenceCi95.highPct)).toFixed(1)}).
            </>
          ) : verdict.verdict === 'no_clear_difference' ? (
            <span className="font-medium text-ink">No clear difference in activity rate between these DEXs.</span>
          ) : (
            <span className="font-medium text-ink">Samples are too small to compare activity rates.</span>
          )}{' '}
          Describes the tracked sample, not each DEX as a whole.
        </p>
      ) : null}
    </div>
  );
}

export function RateBar({
  rate,
  low,
  high,
  color,
  scaleMax = 100,
}: {
  rate: number | null;
  low: number | null;
  high: number | null;
  color: string;
  /** Percent at the right edge of the track. */
  scaleMax?: number;
}) {
  const pos = (v: number) => Math.min(100, (v / scaleMax) * 100);
  return (
    <div
      className="relative h-3 flex-1 rounded-sm bg-surface"
      role="img"
      aria-label={rate === null ? 'No rate' : `Activity rate ${formatPercent(rate)}${low !== null && high !== null ? `, 95% interval ${formatPercent(low)} to ${formatPercent(high)}` : ''}`}
    >
      {rate !== null ? (
        <div className="absolute inset-y-0 left-0 rounded-sm" style={{ width: `${pos(rate)}%`, background: color }} />
      ) : null}
      {low !== null && high !== null ? (
        <div
          className="absolute top-1/2 h-px -translate-y-1/2 bg-ink"
          style={{ left: `${pos(low)}%`, width: `${Math.max(0, pos(high) - pos(low))}%` }}
          aria-hidden
        >
          <span className="absolute -top-1 left-0 h-[9px] w-px bg-ink" />
          <span className="absolute -top-1 right-0 h-[9px] w-px bg-ink" />
        </div>
      ) : null}
    </div>
  );
}

function Figure({ label, value, title }: { label: string; value: string; title?: string }) {
  return (
    <div className="min-w-0 md:text-right">
      <p className="text-[11px] text-muted md:hidden">{label}</p>
      <p className="truncate font-mono text-[13px] tabular-nums text-ink" title={title}>
        {value}
      </p>
    </div>
  );
}
