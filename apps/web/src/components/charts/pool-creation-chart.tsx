'use client';

import type { MarketActivityResponse } from '@pooltrace/contracts';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { formatCount, formatUtcDay } from '../../lib/formatters';
import { useReducedMotion } from '../../lib/use-reduced-motion';
import { axisTick, chartColors } from './chart-theme';
import { SeriesLegend, type DexSeries } from './dex-series';

type Row = { date: string; total: number } & Record<string, number | string>;

export function PoolCreationChart({
  data,
  series,
}: {
  data: MarketActivityResponse;
  series: DexSeries[];
}) {
  const reducedMotion = useReducedMotion();
  const rows: Row[] = data.poolCreation.buckets.map((b) => {
    const row: Row = { date: b.date, total: b.total };
    for (const s of series) {
      row[s.key] = s.dexIds.reduce((n, id) => n + (b.byDex[id] ?? 0), 0);
    }
    return row;
  });
  const last = series.length - 1;

  return (
    <div>
      <SeriesLegend series={series} />
      <div className="mt-3 h-[220px] w-full">
        <ResponsiveContainer width="100%" height="100%" minWidth={0}>
          <BarChart data={rows} margin={{ top: 4, right: 4, bottom: 0, left: 0 }} barCategoryGap="20%">
            <CartesianGrid stroke={chartColors.grid} vertical={false} strokeWidth={1} />
            <XAxis
              dataKey="date"
              tickFormatter={formatUtcDay}
              tick={axisTick}
              axisLine={false}
              tickLine={false}
              minTickGap={24}
            />
            <YAxis
              allowDecimals={false}
              tick={axisTick}
              axisLine={false}
              tickLine={false}
              width={32}
            />
            <Tooltip
              cursor={{ fill: chartColors.surface }}
              content={({ active, payload, label }) => {
                if (!active || !payload?.length) return null;
                const row = payload[0]!.payload as Row;
                return (
                  <div className="rounded-md border border-border bg-surface-raised px-2.5 py-1.5">
                    <p className="text-[11px] text-muted">{formatUtcDay(String(label))} · UTC</p>
                    <p className="mt-0.5 font-mono text-[12px] tabular-nums text-ink">
                      <span className="mr-2 font-sans text-muted">Pools created</span>
                      {formatCount(row.total)}
                    </p>
                    {series.map((s) => (
                      <p key={s.key} className="flex items-center font-mono text-[12px] tabular-nums text-ink">
                        <span className="mr-1.5 size-2 rounded-sm" style={{ background: s.color }} aria-hidden />
                        <span className="mr-2 font-sans text-muted">{s.label}</span>
                        {formatCount(Number(row[s.key] ?? 0))}
                      </p>
                    ))}
                  </div>
                );
              }}
            />
            {series.map((s, i) => (
              <Bar
                key={s.key}
                dataKey={s.key}
                name={s.label}
                stackId="dex"
                fill={s.color}
                stroke={chartColors.surfaceRaised}
                strokeWidth={1}
                radius={i === last ? [3, 3, 0, 0] : 0}
                maxBarSize={28}
                isAnimationActive={!reducedMotion}
              />
            ))}
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}
