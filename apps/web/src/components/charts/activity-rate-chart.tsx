'use client';

import type { OverviewResponse } from '@pooltrace/contracts';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { formatCount, formatPercent } from '../../lib/formatters';
import { useReducedMotion } from '../../lib/use-reduced-motion';
import { axisTick, ChartTooltip, chartColors } from './chart-theme';

export function ActivityRateChart({ data }: { data: OverviewResponse }) {
  const reducedMotion = useReducedMotion();
  const rows = [
    {
      key: '7d',
      label: `7d+   ${formatPercent(data.activityRate7dPlus)}`,
      rate: data.activityRate7dPlus,
      highlight: true,
    },
    {
      key: '30d',
      label: `30d+  ${formatPercent(data.activityRate30dPlus)}`,
      rate: data.activityRate30dPlus,
      highlight: false,
    },
  ];
  const hasRate = rows.some((row) => row.rate !== null);

  return (
    <div>
      {hasRate ? (
        <div className="h-[148px] w-full">
          <ResponsiveContainer width="100%" height="100%" minWidth={0}>
            <BarChart
              data={rows}
              layout="vertical"
              margin={{ top: 8, right: 12, bottom: 0, left: 4 }}
              barCategoryGap={18}
            >
              <CartesianGrid
                horizontal={false}
                stroke={chartColors.grid}
                strokeWidth={1}
              />
              <XAxis
                type="number"
                domain={[0, 100]}
                ticks={[0, 25, 50, 75, 100]}
                tickFormatter={(value: number) => `${value}%`}
                tick={axisTick}
                axisLine={false}
                tickLine={false}
              />
              <YAxis
                type="category"
                dataKey="label"
                width={108}
                tick={{ ...axisTick, fill: chartColors.inkSecondary, fontSize: 12 }}
                axisLine={false}
                tickLine={false}
              />
              <Tooltip
                cursor={{ fill: '#F6F6F8' }}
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
                radius={[0, 2, 2, 0]}
                barSize={14}
                isAnimationActive={!reducedMotion}
              >
                {rows.map((row) => (
                  <Cell
                    key={row.key}
                    fill={row.highlight ? chartColors.accent : chartColors.ink}
                  />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
      ) : (
        <p className="px-2 py-8 text-center text-[13px] text-muted">
          No classifiable pools are old enough for a 7d or 30d rate.
        </p>
      )}
      <StatusMix
        tracked={data.trackedPools}
        active={data.activePools}
        classifiable={data.classifiablePools}
        unclassifiable={data.unclassifiablePools}
      />
    </div>
  );
}

function StatusMix({
  tracked,
  active,
  classifiable,
  unclassifiable,
}: {
  tracked: number;
  active: number;
  classifiable: number;
  unclassifiable: number;
}) {
  if (tracked <= 0) {
    return null;
  }
  const inactive = Math.max(0, classifiable - active);
  const segments = [
    { key: 'active', label: 'Active', value: active, className: 'bg-success' },
    { key: 'inactive', label: 'Inactive', value: inactive, className: 'bg-danger' },
    {
      key: 'unclassifiable',
      label: 'Unclassifiable',
      value: unclassifiable,
      className: 'bg-border-strong',
    },
  ];

  return (
    <div className="mt-2 border-t border-border px-2 pt-3">
      <div
        className="flex h-1.5 overflow-hidden rounded-full bg-surface"
        role="img"
        aria-label={`Status mix. ${segments.map((segment) => `${formatCount(segment.value)} ${segment.label.toLowerCase()}`).join(', ')}.`}
      >
        {segments.map((segment) => (
          <div
            key={segment.key}
            className={segment.className}
            style={{ width: `${(segment.value / tracked) * 100}%` }}
          />
        ))}
      </div>
      <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1">
        {segments.map((segment) => (
          <li key={segment.key} className="flex items-center gap-1.5 text-[12px] text-muted">
            <span className={`size-1.5 rounded-full ${segment.className}`} aria-hidden="true" />
            <span>{segment.label}</span>
            <span className="font-mono tabular-nums text-ink-secondary">
              {formatCount(segment.value)}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
