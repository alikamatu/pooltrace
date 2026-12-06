'use client';

import type { ReserveDistributionResponse } from '@pooltrace/contracts';
import { Bar, BarChart, CartesianGrid, ReferenceArea, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { formatCount, formatUsd, formatUsdCompact, formatUtcTimestamp } from '../../lib/formatters';
import { useReducedMotion } from '../../lib/use-reduced-motion';
import { axisTick, chartColors } from '../charts/chart-theme';
import { SeriesLegend, type DexSeries } from '../charts/dex-series';
import { ChartNote } from '../ui/chart-note';

type Row = { label: string; pools: number; reserveUsd: number; belowFloor: boolean } & Record<string, number | string | boolean>;

/**
 * How many tracked pools sit in each reserve band, stacked by DEX. Bands
 * below the activity reserve floor are shaded: no pool there can count as
 * active, whatever its trading.
 */
export function ReserveDistributionChart({ data, series }: { data: ReserveDistributionResponse; series: DexSeries[] }) {
  const reducedMotion = useReducedMotion();
  const rows: Row[] = data.buckets.map((b) => {
    const row: Row = {
      label: b.label,
      pools: b.pools,
      reserveUsd: Number(b.reserveUsd),
      belowFloor: b.maxUsd !== null && b.maxUsd <= data.activeMinReserveUsd,
    };
    for (const s of series) row[s.key] = s.dexIds.reduce((n, id) => n + (b.byDex[id] ?? 0), 0);
    return row;
  });
  const below = rows.filter((r) => r.belowFloor);
  const belowPools = below.reduce((n, r) => n + r.pools, 0);
  const top10Count = data.poolsWithReserve > 0 ? Math.ceil(data.poolsWithReserve * 0.1) : 0;
  const last = series.length - 1;

  return (
    <div>
      <dl className="grid grid-cols-2 gap-3 border-b border-border pb-3 sm:grid-cols-4">
        <Stat label="Median reserve" value={formatUsd(data.medianReserveUsd)} />
        <Stat label="Total observed" value={formatUsdCompact(data.totalReserveUsd)} exact={formatUsd(data.totalReserveUsd)} />
        <Stat
          label="Held by top 10%"
          value={data.top10PctShare === null ? '—' : `${data.top10PctShare.toFixed(1)}%`}
          sub={data.top10PctShare !== null ? `top ${formatCount(top10Count)} / ${formatCount(data.poolsWithReserve)} pools` : undefined}
        />
        <Stat
          label={`Below ${formatUsdCompact(data.activeMinReserveUsd)}`}
          value={`${formatCount(belowPools)} of ${formatCount(data.poolsWithReserve)}`}
        />
      </dl>
      <div className="mt-3">
        <SeriesLegend series={series} />
      </div>
      <div className="mt-3 h-[220px] w-full">
        <ResponsiveContainer width="100%" height="100%" minWidth={0}>
          <BarChart data={rows} margin={{ top: 16, right: 4, bottom: 0, left: 0 }} barCategoryGap="18%">
            <CartesianGrid stroke={chartColors.grid} vertical={false} strokeWidth={1} />
            {below.length > 0 ? (
              <ReferenceArea
                x1={below[0]!.label}
                x2={below[below.length - 1]!.label}
                fill={chartColors.surface}
                fillOpacity={1}
                ifOverflow="extendDomain"
                label={{
                  value: `Below the ${formatUsdCompact(data.activeMinReserveUsd)} activity floor`,
                  position: 'insideTop',
                  fill: chartColors.muted,
                  fontSize: 11,
                }}
              />
            ) : null}
            <XAxis dataKey="label" tick={axisTick} axisLine={false} tickLine={false} interval={0} />
            <YAxis tick={axisTick} axisLine={false} tickLine={false} width={36} allowDecimals={false} />
            <Tooltip
              cursor={{ fill: chartColors.surface }}
              content={({ active, payload }) => {
                if (!active || !payload?.length) return null;
                const r = payload[0]!.payload as Row;
                return (
                  <div className="rounded-md border border-border bg-surface-raised px-2.5 py-1.5">
                    <p className="text-[11px] text-muted">Reserve {r.label}</p>
                    {series.map((s) => (
                      <p key={s.key} className="mt-0.5 flex items-center font-mono text-[12px] tabular-nums text-ink">
                        <span className="mr-1.5 size-2 rounded-sm" style={{ background: s.color }} aria-hidden />
                        <span className="mr-2 font-sans text-muted">{s.label}</span>
                        {formatCount(Number(r[s.key]))} pools
                      </p>
                    ))}
                    <p className="mt-0.5 text-[11px] text-muted">Holding {formatUsd(r.reserveUsd)} in total</p>
                  </div>
                );
              }}
            />
            {series.map((s, i) => (
              <Bar
                key={s.key}
                dataKey={s.key}
                name={s.label}
                stackId="pools"
                fill={s.color}
                stroke={chartColors.surfaceRaised}
                strokeWidth={i < last ? 1 : 0}
                radius={i === last ? [3, 3, 0, 0] : [0, 0, 0, 0]}
                maxBarSize={56}
                isAnimationActive={!reducedMotion}
              />
            ))}
          </BarChart>
        </ResponsiveContainer>
      </div>
      <div className="mt-3 grid gap-2 sm:grid-cols-2">
        {data.byDex.map((d) => (
          <p key={d.dexId} className="text-[12px] text-ink-secondary">
            <span className="font-medium text-ink">{d.dexName}</span>: median {formatUsd(d.medianReserveUsd)} across{' '}
            {formatCount(d.poolsWithReserve)} pools, {formatUsdCompact(d.totalReserveUsd)} in total.
          </p>
        ))}
      </div>
      <ChartNote
        shows="Where tracked pools' current reserves sit. Most launches hold very little; a few pools hold most of the liquidity."
        doesNotShow="Reserve history or network TVL. Each pool contributes its latest snapshot, and reserve moves with token prices as well as deposits."
        confidence={`${formatCount(data.poolsWithReserve)} pools with a reserve${
          data.poolsWithoutReserve > 0 ? `, ${formatCount(data.poolsWithoutReserve)} without` : ''
        }${data.observedAt ? `, observed ${formatUtcTimestamp(data.observedAt.earliest)} to ${formatUtcTimestamp(data.observedAt.latest)}` : ''}.`}
      />
    </div>
  );
}

function Stat({ label, value, exact, sub }: { label: string; value: string; exact?: string; sub?: string }) {
  return (
    <div className="min-w-0">
      <dt className="text-[11px] font-medium uppercase tracking-[0.06em] text-muted">{label}</dt>
      <dd className="mt-1 truncate font-mono text-[15px] tabular-nums text-ink" title={exact}>
        {value}
      </dd>
      {sub ? <dd className="mt-0.5 truncate font-mono text-[11px] tabular-nums text-muted">{sub}</dd> : null}
    </div>
  );
}
