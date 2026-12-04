'use client';

import type { OhlcvCandleDto, OhlcvTimeframe } from '@pooltrace/contracts';
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { formatUsd, formatUsdAxis } from '../../lib/formatters';
import { useReducedMotion } from '../../lib/use-reduced-motion';
import { ChartSkeleton, EmptyState, ErrorNotice, Panel } from '../ui/data-state';
import { Segmented } from '../ui/segmented';
import { axisTick, ChartTooltip, chartColors } from './chart-theme';

const TIMEFRAMES = [
  { value: 'day', label: 'Day' },
  { value: 'hour', label: 'Hour' },
  { value: 'minute', label: 'Minute' },
] as const;

export function OhlcvChartCard({
  candles,
  timeframe,
  onTimeframeChange,
  loading = false,
  error = null,
  onRetry,
}: {
  candles: OhlcvCandleDto[];
  timeframe: OhlcvTimeframe;
  onTimeframeChange: (timeframe: OhlcvTimeframe) => void;
  loading?: boolean;
  error?: string | null;
  onRetry?: () => void;
}) {
  const reducedMotion = useReducedMotion();
  const chartData = candles.flatMap((candle) => {
    const close = Number(candle.closeUsd);
    if (!Number.isFinite(close)) {
      return [];
    }
    return [
      {
        time: candle.candleTime.slice(0, 16).replace('T', ' '),
        close,
      },
    ];
  });

  return (
    <Panel
      title="Price"
      description="OHLCV close in USD. A trading series, not historical reserve."
      action={
        <Segmented
          label="OHLCV timeframe"
          value={timeframe}
          options={TIMEFRAMES}
          onChange={onTimeframeChange}
        />
      }
    >
      {error ? (
        <ErrorNotice title="Unable to load candles" detail={error} onRetry={onRetry} />
      ) : null}
      {loading ? (
        <ChartSkeleton />
      ) : chartData.length === 0 ? (
        <EmptyState
          compact
          title="No candles yet"
          description="Daily, hourly, and minute closes appear after the OHLCV ingestion job persists this pool."
        />
      ) : (
        <div className="h-[260px] w-full">
          <ResponsiveContainer width="100%" height="100%" minWidth={0}>
            <LineChart data={chartData} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
              <CartesianGrid
                stroke={chartColors.grid}
                vertical={false}
                strokeWidth={1}
              />
              <XAxis
                dataKey="time"
                tick={axisTick}
                axisLine={false}
                tickLine={false}
                minTickGap={28}
                tickFormatter={(value: string) => value.slice(5, 10)}
              />
              <YAxis
                tick={axisTick}
                axisLine={false}
                tickLine={false}
                width={64}
                tickFormatter={(value: number) => formatUsdAxis(value)}
                domain={['auto', 'auto']}
              />
              <Tooltip
                cursor={{ stroke: chartColors.grid, strokeWidth: 1 }}
                content={(props) => (
                  <ChartTooltip
                    active={props.active}
                    payload={props.payload}
                    label={props.label}
                    formatValue={(value) => formatUsd(value)}
                  />
                )}
              />
              <Line
                type="monotone"
                dataKey="close"
                name="Close"
                stroke={chartColors.accent}
                strokeWidth={1.5}
                dot={false}
                activeDot={{ r: 3, fill: chartColors.accent, stroke: chartColors.background, strokeWidth: 1 }}
                isAnimationActive={!reducedMotion}
              />
            </LineChart>
          </ResponsiveContainer>
        </div>
      )}
    </Panel>
  );
}
