'use client';

import {
  Bar,
  BarChart,
  CartesianGrid,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { formatCount, formatUsd, formatUsdAxis, formatUsdCompact, formatUtcDay } from '../../lib/formatters';
import { useReducedMotion } from '../../lib/use-reduced-motion';
import { axisTick, chartColors } from './chart-theme';
import { SeriesLegend } from './dex-series';

interface Row {
  date: string;
  adds: number;
  /** Plotted below zero; tooltip shows the positive amount. */
  removes: number;
  net: number;
  addCount: number;
  removeCount: number;
  unvalued: number;
}

const LEGEND = [
  { key: 'adds', label: 'Liquidity added', color: chartColors.flowAdd },
  { key: 'removes', label: 'Liquidity removed', color: chartColors.flowRemove },
];

/** Round step (1, 2 or 5 × 10^n) giving about `target` intervals over `span`. */
function niceStep(span: number, target: number): number {
  const raw = span / target;
  const pow = 10 ** Math.floor(Math.log10(raw));
  const m = raw / pow;
  return (m <= 1 ? 1 : m <= 2 ? 2 : m <= 5 ? 5 : 10) * pow;
}

/**
 * Ticks and domain for a signed axis that fit the data on each side of zero, instead of
 * mirroring the larger side (which would draw an empty band above or below).
 */
function signedAxis(maxUp: number, maxDown: number): { ticks: number[]; domain: [number, number] } {
  const span = maxUp + maxDown;
  if (span <= 0) return { ticks: [0], domain: [0, 1] };
  const step = niceStep(span, 4);
  // A side smaller than a quarter step gets headroom for its bars but no
  // empty tick band of its own.
  const side = (max: number) => (max < step / 4 ? { n: 0, edge: max * 1.15 } : { n: Math.ceil(max / step), edge: Math.ceil(max / step) * step });
  const up = side(maxUp);
  const down = side(maxDown);
  const ticks = Array.from({ length: up.n + down.n + 1 }, (_, i) => (i - down.n) * step);
  return { ticks, domain: [-down.edge, up.edge] };
}

/** One UTC day of LP flow, as the API reports it (decimal strings). */
export interface LpFlowDay {
  date: string;
  addsUsd: string;
  removesUsd: string;
  addCount: number;
  removeCount: number;
  /** Events with no trusted USD value that day. */
  unvalued: number;
}

/**
 * Daily LP additions (above the axis) against removals (mirrored below), so
 * both magnitudes share one USD scale and the gap between them is the net flow.
 */
export function LpFlowChart({ days }: { days: LpFlowDay[] }) {
  const reducedMotion = useReducedMotion();
  const rows: Row[] = days.map((b) => {
    const adds = Number(b.addsUsd);
    const removed = Number(b.removesUsd);
    return {
      date: b.date,
      adds,
      removes: -removed,
      net: adds - removed,
      addCount: b.addCount,
      removeCount: b.removeCount,
      unvalued: b.unvalued,
    };
  });
  const totals = rows.reduce(
    (t, r) => ({ adds: t.adds + r.adds, removes: t.removes - r.removes, unvalued: t.unvalued + r.unvalued }),
    { adds: 0, removes: 0, unvalued: 0 },
  );
  const net = totals.adds - totals.removes;
  const axis = signedAxis(
    Math.max(0, ...rows.map((r) => r.adds)),
    Math.max(0, ...rows.map((r) => -r.removes)),
  );

  return (
    <div>
      <dl className="grid grid-cols-1 gap-2 border-b border-border pb-3 sm:grid-cols-3 sm:gap-3">
        <Stat label="Added" value={formatUsdCompact(totals.adds)} exact={formatUsd(totals.adds)} swatch={chartColors.flowAdd} />
        <Stat label="Removed" value={formatUsdCompact(totals.removes)} exact={formatUsd(totals.removes)} swatch={chartColors.flowRemove} />
        <Stat label="Net" value={formatUsdCompact(net)} exact={formatUsd(net)} />
      </dl>
      <div className="mt-3">
        <SeriesLegend series={LEGEND} />
      </div>
      <div className="mt-3 h-[220px] w-full">
        <ResponsiveContainer width="100%" height="100%" minWidth={0}>
          <BarChart data={rows} stackOffset="sign" margin={{ top: 4, right: 4, bottom: 0, left: 0 }} barCategoryGap="20%">
            <CartesianGrid stroke={chartColors.grid} vertical={false} strokeWidth={1} />
            <XAxis dataKey="date" tickFormatter={formatUtcDay} tick={axisTick} axisLine={false} tickLine={false} minTickGap={24} />
            <YAxis
              tick={axisTick}
              axisLine={false}
              tickLine={false}
              width={52}
              ticks={axis.ticks}
              domain={axis.domain}
              tickFormatter={(v: number) => (v === 0 ? '$0' : formatUsdAxis(Math.abs(v)))}
            />
            <ReferenceLine y={0} stroke={chartColors.muted} strokeWidth={1} />
            <Tooltip
              cursor={{ fill: chartColors.surface }}
              content={({ active, payload }) => {
                if (!active || !payload?.length) return null;
                const r = payload[0]!.payload as Row;
                return (
                  <div className="rounded-md border border-border bg-surface-raised px-2.5 py-1.5">
                    <p className="text-[11px] text-muted">{formatUtcDay(r.date)} · UTC</p>
                    <TooltipLine color={chartColors.flowAdd} label={`Added (${formatCount(r.addCount)})`} value={formatUsd(r.adds)} />
                    <TooltipLine color={chartColors.flowRemove} label={`Removed (${formatCount(r.removeCount)})`} value={formatUsd(-r.removes)} />
                    <TooltipLine label="Net" value={formatUsd(r.net)} />
                    {r.unvalued > 0 ? (
                      <p className="mt-0.5 text-[11px] text-muted">
                        {formatCount(r.unvalued)} event{r.unvalued === 1 ? '' : 's'} without a trusted USD value
                      </p>
                    ) : null}
                  </div>
                );
              }}
            />
            <Bar
              dataKey="adds"
              name="Added"
              stackId="flow"
              fill={chartColors.flowAdd}
              radius={[3, 3, 0, 0]}
              maxBarSize={28}
              isAnimationActive={!reducedMotion}
            />
            <Bar
              dataKey="removes"
              name="Removed"
              stackId="flow"
              fill={chartColors.flowRemove}
              radius={[3, 3, 0, 0]}
              maxBarSize={28}
              isAnimationActive={!reducedMotion}
            />
          </BarChart>
        </ResponsiveContainer>
      </div>
      {totals.unvalued > 0 ? (
        <p className="mt-2 text-[12px] text-muted">
          {formatCount(totals.unvalued)} event{totals.unvalued === 1 ? '' : 's'} had no trusted USD value and{' '}
          {totals.unvalued === 1 ? 'is' : 'are'} left out of the amounts, so they are lower bounds.
        </p>
      ) : null}
    </div>
  );
}

function Stat({ label, value, exact, swatch }: { label: string; value: string; exact: string; swatch?: string }) {
  return (
    <div className="min-w-0">
      <dt className="flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-[0.06em] text-muted">
        {swatch ? <span className="size-2 rounded-sm" style={{ background: swatch }} aria-hidden /> : null}
        {label}
      </dt>
      <dd className="mt-1 truncate font-mono text-[15px] tabular-nums text-ink" title={exact}>
        {value}
      </dd>
    </div>
  );
}

function TooltipLine({ color, label, value }: { color?: string; label: string; value: string }) {
  return (
    <p className="mt-0.5 flex items-center font-mono text-[12px] tabular-nums text-ink">
      {color ? <span className="mr-1.5 size-2 rounded-sm" style={{ background: color }} aria-hidden /> : <span className="mr-1.5 size-2" />}
      <span className="mr-2 font-sans text-muted">{label}</span>
      {value}
    </p>
  );
}
