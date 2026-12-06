'use client';

import type { VolumeTrendResponse } from '@pooltrace/contracts';
import { Bar, BarChart, CartesianGrid, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { formatCount, formatUsd, formatUsdAxis, formatUsdCompact, formatUtcDay } from '../../lib/formatters';
import { useReducedMotion } from '../../lib/use-reduced-motion';
import { axisTick, chartColors } from '../charts/chart-theme';
import { SeriesLegend, type DexSeries } from '../charts/dex-series';
import { ChartNote } from '../ui/chart-note';

type Row = { date: string; total: number | null; pools: number; partial: boolean } & Record<string, number | string | boolean | null>;

/**
 * Daily traded volume from stored daily candles, stacked by DEX, with the
 * number of pools behind each day in a strip underneath. Volume and pool
 * count have different units, so they get separate axes in separate charts.
 * Days with zero candle observations stay null rather than plotting $0.
 */
export function VolumeTrendChart({ data, series }: { data: VolumeTrendResponse; series: DexSeries[] }) {
  const reducedMotion = useReducedMotion();
  const rows: Row[] = data.buckets.map((b) => {
    const hasData = b.pools > 0;
    const row: Row = {
      date: b.date,
      total: hasData ? Number(b.volumeUsd) : null,
      pools: b.pools,
      partial: b.partial,
    };
    for (const s of series) {
      row[s.key] = hasData ? s.dexIds.reduce((n, id) => n + Number(b.byDex[id] ?? 0), 0) : null;
    }
    return row;
  });
  const total = rows.reduce((n, r) => n + (r.total ?? 0), 0);
  const peak = rows.reduce<Row | null>(
    (best, r) => (r.total !== null && (best === null || (best.total ?? -1) < r.total) ? r : best),
    null,
  );
  const coverage = data.trackedPools > 0 ? (data.poolsWithDailyCandles / data.trackedPools) * 100 : 0;
  const last = series.length - 1;

  return (
    <div>
      <dl className="grid grid-cols-1 gap-2 border-b border-border pb-3 sm:grid-cols-3 sm:gap-3">
        <Stat label="Volume in range" value={formatUsdCompact(total)} exact={formatUsd(total)} />
        <Stat label="Peak day" value={peak && peak.total !== null && peak.total > 0 ? formatUtcDay(peak.date) : '—'} exact={peak && peak.total !== null ? formatUsd(peak.total) : ''} />
        <Stat
          label="Pools with candles"
          value={`${formatCount(data.poolsWithDailyCandles)} of ${formatCount(data.trackedPools)}`}
          exact={`${coverage.toFixed(1)}% of tracked pools`}
        />
      </dl>
      <div className="mt-3">
        <SeriesLegend series={series} />
      </div>
      <div className="mt-3 h-[200px] w-full">
        <ResponsiveContainer width="100%" height="100%" minWidth={0}>
          <BarChart data={rows} syncId="volume-trend" margin={{ top: 4, right: 4, bottom: 0, left: 0 }} barCategoryGap="20%">
            <CartesianGrid stroke={chartColors.grid} vertical={false} strokeWidth={1} />
            <XAxis dataKey="date" hide />
            <YAxis
              tick={axisTick}
              axisLine={false}
              tickLine={false}
              width={52}
              tickFormatter={(v: number) => (v === 0 ? '$0' : formatUsdAxis(v))}
            />
            <Tooltip
              cursor={{ fill: chartColors.surface }}
              content={({ active, payload }) => {
                if (!active || !payload?.length) return null;
                const r = payload[0]!.payload as Row;
                return (
                  <div className="rounded-md border border-border bg-surface-raised px-2.5 py-1.5">
                    <p className="text-[11px] text-muted">
                      {formatUtcDay(r.date)} · UTC{r.partial ? ' · still forming' : ''}
                    </p>
                    {r.pools === 0 ? (
                      <p className="mt-1 text-[12px] text-muted">
                        No stored candle observations for this day.
                      </p>
                    ) : (
                      <>
                        {series.map((s) => (
                          <p key={s.key} className="mt-0.5 flex items-center font-mono text-[12px] tabular-nums text-ink">
                            <span className="mr-1.5 size-2 rounded-sm" style={{ background: s.color }} aria-hidden />
                            <span className="mr-2 font-sans text-muted">{s.label}</span>
                            {formatUsd(Number(r[s.key] ?? 0))}
                          </p>
                        ))}
                        <p className="mt-0.5 text-[11px] text-muted">
                          From {formatCount(r.pools)} pool{r.pools === 1 ? '' : 's'} with a candle
                        </p>
                      </>
                    )}
                  </div>
                );
              }}
            />
            {series.map((s, i) => (
              <Bar
                key={s.key}
                dataKey={s.key}
                name={s.label}
                stackId="volume"
                fill={s.color}
                stroke={chartColors.surfaceRaised}
                strokeWidth={i < last ? 1 : 0}
                radius={i === last ? [3, 3, 0, 0] : [0, 0, 0, 0]}
                maxBarSize={28}
                isAnimationActive={!reducedMotion}
              >
                {rows.map((r) => (
                  <Cell key={r.date} fillOpacity={r.partial ? 0.45 : 1} />
                ))}
              </Bar>
            ))}
          </BarChart>
        </ResponsiveContainer>
      </div>
      <p className="mt-2 text-[11px] font-medium uppercase tracking-[0.06em] text-muted">Pools with a candle that day</p>
      <div className="h-[70px] w-full">
        <ResponsiveContainer width="100%" height="100%" minWidth={0}>
          <BarChart data={rows} syncId="volume-trend" margin={{ top: 4, right: 4, bottom: 0, left: 0 }} barCategoryGap="20%">
            <XAxis dataKey="date" tickFormatter={formatUtcDay} tick={axisTick} axisLine={false} tickLine={false} minTickGap={24} />
            <YAxis tick={axisTick} axisLine={false} tickLine={false} width={52} tickCount={2} allowDecimals={false} />
            <Tooltip cursor={{ fill: chartColors.surface }} content={() => null} />
            <Bar dataKey="pools" fill={chartColors.muted} fillOpacity={0.5} radius={[2, 2, 0, 0]} maxBarSize={28} isAnimationActive={!reducedMotion} />
          </BarChart>
        </ResponsiveContainer>
      </div>
      <ChartNote
        shows="USD traded per day in the pools whose daily OHLCV candles PoolTrace has stored, split by DEX."
        doesNotShow="Market-wide volume. A spike can come from more pools gaining candles rather than more trading, so read it against the pool count underneath."
        confidence={`${formatCount(data.poolsWithDailyCandles)} of ${formatCount(data.trackedPools)} tracked pools (${coverage.toFixed(1)}%) have candles in this range. The latest day is still forming and is drawn lighter.`}
      />
    </div>
  );
}

function Stat({ label, value, exact }: { label: string; value: string; exact: string }) {
  return (
    <div className="min-w-0">
      <dt className="text-[11px] font-medium uppercase tracking-[0.06em] text-muted">{label}</dt>
      <dd className="mt-1 truncate font-mono text-[15px] tabular-nums text-ink" title={exact}>
        {value}
      </dd>
    </div>
  );
}
