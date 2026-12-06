'use client';

import type { CohortAnalyticsResponse, CohortCell } from '@pooltrace/contracts';
import { formatCount, formatPercent, formatRateWithCount } from '../../lib/formatters';
import { dexColor, type DexSeries } from '../charts/dex-series';
import { chartColors } from '../charts/chart-theme';
import { RateBar } from '../dashboard/dex-activity-comparison';
import { ChartNote } from '../ui/chart-note';
import { EmptyState } from '../ui/data-state';
import { DATA_STATUS_LABEL } from './cohort-overview';

interface Group {
  label: string;
  data: CohortAnalyticsResponse | undefined;
}

/**
 * Activity rate per age cohort, overall and per DEX, each as a bar on one
 * 0–100% scale with its 95% interval and sample size. Overlapping intervals
 * mean the data cannot tell the two rates apart.
 */
export function ActivityRateChart({
  groups,
  series,
  dexNames,
}: {
  groups: Group[];
  series: DexSeries[];
  dexNames: Map<string, string>;
}) {
  const rows = groups.flatMap((g) => {
    if (!g.data) return [];
    const all: Array<{ key: string; cohort: string; scope: string; color: string; cell: CohortCell }> = [
      { key: `${g.label}-all`, cohort: g.label, scope: 'All DEXs', color: chartColors.inkSecondary, cell: g.data.detail },
    ];
    for (const cell of g.data.byDex) {
      all.push({
        key: `${g.label}-${cell.dexId}`,
        cohort: g.label,
        scope: dexNames.get(cell.dexId ?? '') ?? cell.dexId ?? '—',
        color: dexColor(series, cell.dexId ?? ''),
        cell,
      });
    }
    return all;
  });

  // Rates here are small; a 0–100% track would flatten them. Scale to the widest interval.
  const widest = Math.max(10, ...rows.map((r) => r.cell.activityRateCi95?.highPct ?? r.cell.activityRatePct ?? 0));
  const scaleMax = Math.min(100, Math.ceil(widest / 10) * 10);

  if (rows.length === 0) {
    return <EmptyState compact title="No cohorts to chart" description="Cohort rates appear once pools are old enough and classifiable." />;
  }

  return (
    <div>
      <div className="hidden grid-cols-[6rem_minmax(0,9rem)_minmax(0,1fr)_13rem] gap-3 border-b border-border pb-2 text-[11px] font-medium uppercase tracking-[0.06em] text-muted sm:grid">
        <span>Cohort</span>
        <span>Scope</span>
        <span>Active rate · 95% CI (scale 0–{scaleMax}%)</span>
        <span className="text-right">Rate &amp; sample</span>
      </div>
      <ul className="divide-y divide-border">
        {rows.map((r) => {
          const ci = r.cell.activityRateCi95;
          const weak = r.cell.dataStatus !== 'sufficient';
          return (
            <li key={r.key} className="grid grid-cols-2 items-center gap-x-3 gap-y-1.5 py-2.5 sm:grid-cols-[6rem_minmax(0,9rem)_minmax(0,1fr)_13rem]">
              <span className="text-[12px] font-medium text-ink">{r.cohort}</span>
              <span className="flex min-w-0 items-center gap-1.5 text-[12px] text-ink-secondary">
                <span className="size-2.5 shrink-0 rounded-sm" style={{ background: r.color }} aria-hidden />
                <span className="truncate">{r.scope}</span>
              </span>
              <div className="col-span-2 flex items-center gap-2 sm:col-span-1">
                <RateBar rate={r.cell.activityRatePct} low={ci?.lowPct ?? null} high={ci?.highPct ?? null} color={r.color} scaleMax={scaleMax} />
                <span className="w-24 shrink-0 text-right font-mono text-[11px] tabular-nums text-muted">
                  {ci ? `CI ${formatPercent(ci.lowPct)}–${formatPercent(ci.highPct)}` : '—'}
                </span>
              </div>
              <span className="col-span-2 text-[11px] text-muted sm:col-span-1 sm:text-right">
                <span className="font-mono text-[12px] tabular-nums text-ink">
                  {formatRateWithCount(r.cell.activityRatePct, r.cell.activePools, r.cell.sampleSize)}
                </span>
                <span className="block">
                  {formatCount(r.cell.inactivePools)} inactive
                  {r.cell.unclassifiablePools > 0
                    ? ` · ${formatCount(r.cell.unclassifiablePools)} unclassifiable`
                    : ''}
                </span>
                {weak ? <span className="block">{DATA_STATUS_LABEL[r.cell.dataStatus]}</span> : null}
              </span>
            </li>
          );
        })}
      </ul>
      <ChartNote
        shows="Of the tracked pools at least 7 (or 30) days old, the share that is active right now, overall and per DEX."
        doesNotShow="Survival. A pool that died before PoolTrace discovered it is not in the sample, and one snapshot per pool says nothing about how long it stayed active."
        confidence="The whisker is the 95% Wilson interval. Wide whiskers or a small sample mean the rate could easily be far off; overlapping whiskers mean no reliable difference."
      />
    </div>
  );
}
