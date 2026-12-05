'use client';

import type { DexComparisonItem, LiquidityEventDto } from '@pooltrace/contracts';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { formatPercent, formatUsd, formatUsdAxis } from '../../lib/formatters';
import { useReducedMotion } from '../../lib/use-reduced-motion';
import { ChartSkeleton, EmptyState, Panel } from '../ui/data-state';
import { axisTick, ChartTooltip, chartColors } from './chart-theme';

function finiteOrNull(value: string | null | undefined): number | null {
  if (value === null || value === undefined || value === '') {
    return null;
  }
  const num = Number(value);
  return Number.isFinite(num) ? num : null;
}

export function DexActivityChart({
  dexes,
  loading,
  failed = false,
}: {
  dexes: DexComparisonItem[] | undefined;
  loading: boolean;
  failed?: boolean;
}) {
  const reducedMotion = useReducedMotion();
  const rows = (dexes ?? []).map((dex) => ({
    name: dex.dexName,
    rate: dex.activityRate,
  }));
  const hasRate = rows.some((row) => row.rate !== null);

  return (
    <Panel
      title="Activity rate by DEX"
      description="Classifiable pools on each monitored DEX."
    >
      {loading ? (
        <ChartSkeleton />
      ) : failed ? (
        <p className="px-2 py-10 text-center text-[13px] text-muted">
          This comparison could not be loaded.
        </p>
      ) : !hasRate ? (
        <EmptyState
          compact
          title="No DEX activity rates yet"
          description="Rates appear after pool discovery persists classifiable pools."
        />
      ) : (
        <div className="h-[240px] w-full">
          <ResponsiveContainer width="100%" height="100%" minWidth={0}>
            <BarChart data={rows} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
              <CartesianGrid stroke={chartColors.grid} vertical={false} strokeWidth={1} />
              <XAxis
                dataKey="name"
                tick={{ ...axisTick, fontFamily: 'var(--font-geist-sans), sans-serif' }}
                axisLine={false}
                tickLine={false}
                interval={0}
              />
              <YAxis
                tick={axisTick}
                axisLine={false}
                tickLine={false}
                width={40}
                domain={[0, 100]}
                tickFormatter={(value: number) => `${value}%`}
              />
              <Tooltip
                cursor={{ fill: chartColors.surface }}
                content={(props) => (
                  <ChartTooltip
                    active={props.active}
                    payload={props.payload}
                    label={props.label}
                    formatValue={(value) => formatPercent(value)}
                  />
                )}
              />
              <Bar
                dataKey="rate"
                name="Activity rate"
                fill={chartColors.accent}
                radius={[2, 2, 0, 0]}
                maxBarSize={36}
                isAnimationActive={!reducedMotion}
              />
            </BarChart>
          </ResponsiveContainer>
        </div>
      )}
    </Panel>
  );
}

export function DexFlowChart({
  dexes,
  loading,
  failed = false,
}: {
  dexes: DexComparisonItem[] | undefined;
  loading: boolean;
  failed?: boolean;
}) {
  const reducedMotion = useReducedMotion();
  const rows = (dexes ?? [])
    .filter((dex) => dex.supportsLiquidityEvents)
    .map((dex) => ({
      name: dex.dexName,
      adds: finiteOrNull(dex.grossAddsUsd),
      removes: finiteOrNull(dex.grossRemovalsUsd),
    }));
  const hasFlow = rows.some((row) => row.adds !== null || row.removes !== null);

  return (
    <Panel
      title="LP event flow"
      description="Gross adds and removals on DEXs with liquidity-event coverage."
      action={<FlowLegend />}
    >
      {loading ? (
        <ChartSkeleton />
      ) : failed ? (
        <p className="px-2 py-10 text-center text-[13px] text-muted">
          LP flow could not be loaded.
        </p>
      ) : !hasFlow ? (
        <EmptyState
          compact
          title="No LP flow yet"
          description="Adds and removals appear for PumpSwap and Meteora DAMM v2 after event sync."
        />
      ) : (
        <div className="h-[240px] w-full">
          <ResponsiveContainer width="100%" height="100%" minWidth={0}>
            <BarChart data={rows} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
              <CartesianGrid stroke={chartColors.grid} vertical={false} strokeWidth={1} />
              <XAxis
                dataKey="name"
                tick={{ ...axisTick, fontFamily: 'var(--font-geist-sans), sans-serif' }}
                axisLine={false}
                tickLine={false}
                interval={0}
              />
              <YAxis
                tick={axisTick}
                axisLine={false}
                tickLine={false}
                width={56}
                domain={[0, 'auto']}
                tickFormatter={(value: number) => formatUsdAxis(value)}
              />
              <Tooltip
                cursor={{ fill: chartColors.surface }}
                content={(props) => (
                  <ChartTooltip
                    active={props.active}
                    payload={props.payload}
                    label={props.label}
                    formatValue={(value) => formatUsd(value)}
                  />
                )}
              />
              <Bar
                dataKey="adds"
                name="Adds"
                fill={chartColors.accent}
                radius={[2, 2, 0, 0]}
                maxBarSize={28}
                isAnimationActive={!reducedMotion}
              />
              <Bar
                dataKey="removes"
                name="Removals"
                fill={chartColors.ink}
                radius={[2, 2, 0, 0]}
                maxBarSize={28}
                isAnimationActive={!reducedMotion}
              />
            </BarChart>
          </ResponsiveContainer>
        </div>
      )}
    </Panel>
  );
}

export function LpEventChart({ events }: { events: LiquidityEventDto[] }) {
  const reducedMotion = useReducedMotion();
  const buckets = new Map<string, { day: string; adds: number | null; removes: number | null }>();

  for (const event of events) {
    const day = event.blockTimestamp.slice(0, 10);
    const bucket = buckets.get(day) ?? { day, adds: null, removes: null };
    const volume = finiteOrNull(event.effectiveUsd);
    if (volume !== null) {
      if (event.kind === 'add') {
        bucket.adds = (bucket.adds ?? 0) + volume;
      } else {
        bucket.removes = (bucket.removes ?? 0) + volume;
      }
    }
    buckets.set(day, bucket);
  }

  const rows = [...buckets.values()]
    .filter((row) => row.adds !== null || row.removes !== null)
    .sort((a, b) => a.day.localeCompare(b.day));

  if (rows.length === 0) {
    return (
      <EmptyState
        compact
        title="No priced LP events yet"
        description="Add and remove bars appear when events have a trusted USD value."
      />
    );
  }

  return (
    <div>
      <div className="mb-2 flex justify-end px-2">
        <FlowLegend />
      </div>
      <div className="h-[220px] w-full">
        <ResponsiveContainer width="100%" height="100%" minWidth={0}>
          <BarChart data={rows} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
            <CartesianGrid stroke={chartColors.grid} vertical={false} strokeWidth={1} />
            <XAxis
              dataKey="day"
              tick={axisTick}
              axisLine={false}
              tickLine={false}
              minTickGap={24}
              tickFormatter={(value: string) => value.slice(5)}
            />
            <YAxis
              tick={axisTick}
              axisLine={false}
              tickLine={false}
              width={56}
              domain={[0, 'auto']}
              tickFormatter={(value: number) => formatUsdAxis(value)}
            />
            <Tooltip
              cursor={{ fill: chartColors.surface }}
              content={(props) => (
                <ChartTooltip
                  active={props.active}
                  payload={props.payload}
                  label={props.label}
                  formatValue={(value) => formatUsd(value)}
                />
              )}
            />
            <Bar
              dataKey="adds"
              name="Adds"
              fill={chartColors.flowAdd}
              radius={[2, 2, 0, 0]}
              maxBarSize={18}
              isAnimationActive={!reducedMotion}
            />
            <Bar
              dataKey="removes"
              name="Removals"
              fill={chartColors.flowRemove}
              radius={[2, 2, 0, 0]}
              maxBarSize={18}
              isAnimationActive={!reducedMotion}
            />
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}

function FlowLegend() {
  return (
    <div className="flex items-center gap-3 text-[12px] text-muted">
      <span className="inline-flex items-center gap-1.5">
        <i className="size-2 rounded-[2px] bg-flow-add" aria-hidden="true" />
        Adds
      </span>
      <span className="inline-flex items-center gap-1.5">
        <i className="size-2 rounded-[2px] bg-flow-remove" aria-hidden="true" />
        Removals
      </span>
    </div>
  );
}
