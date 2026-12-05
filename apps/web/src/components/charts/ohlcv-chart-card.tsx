'use client';

import type { OhlcvCandleDto, OhlcvTimeframe } from '@pooltrace/contracts';
import { RefreshCw } from 'lucide-react';
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { formatUsd, formatUsdAxis, formatUtcTimestamp } from '../../lib/formatters';
import { useReducedMotion } from '../../lib/use-reduced-motion';
import { ChartSkeleton, EmptyState, ErrorNotice, Panel } from '../ui/data-state';
import { Segmented } from '../ui/segmented';
import { axisTick, chartColors } from './chart-theme';

const TIMEFRAMES = [
  { value: 'day', label: 'Day' },
  { value: 'hour', label: 'Hour' },
  { value: 'minute', label: 'Minute' },
] as const;

const TIMEFRAME_NOUN: Record<OhlcvTimeframe, string> = { day: 'daily', hour: 'hourly', minute: 'minute' };

/** Axis label for a candle time, at the resolution of the timeframe (UTC). */
function tickLabel(iso: string, timeframe: OhlcvTimeframe): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  if (timeframe === 'day') {
    return new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' }).format(d);
  }
  return iso.slice(11, 16);
}

export function OhlcvChartCard({
  candles,
  timeframe,
  onTimeframeChange,
  loading = false,
  error = null,
  onRetry,
  onFetch,
  fetching = false,
  fetchError = null,
}: {
  candles: OhlcvCandleDto[];
  timeframe: OhlcvTimeframe;
  onTimeframeChange: (timeframe: OhlcvTimeframe) => void;
  loading?: boolean;
  error?: string | null;
  onRetry?: () => void;
  /** Fetches this timeframe from CoinGecko, stores it, and returns the series. */
  onFetch?: () => void;
  fetching?: boolean;
  fetchError?: string | null;
}) {
  const reducedMotion = useReducedMotion();
  const chartData = candles.flatMap((candle) => {
    const close = Number(candle.closeUsd);
    return Number.isFinite(close) ? [{ time: candle.candleTime, close, high: Number(candle.highUsd), low: Number(candle.lowUsd) }] : [];
  });
  const sparse = chartData.length <= 24;
  const last = chartData[chartData.length - 1];

  const fetchButton = onFetch ? (
    <button
      type="button"
      onClick={onFetch}
      disabled={fetching}
      className="inline-flex h-7 items-center gap-1.5 rounded-md border border-border bg-surface-raised px-2.5 text-[12px] font-medium text-ink hover:bg-surface disabled:text-muted"
    >
      <RefreshCw className={`size-3 ${fetching ? 'animate-spin' : ''}`} aria-hidden="true" />
      {fetching ? 'Fetching…' : chartData.length ? 'Update' : `Fetch ${TIMEFRAME_NOUN[timeframe]} candles`}
    </button>
  ) : null;

  return (
    <Panel
      title="Price history"
      description={
        last
          ? `Close in USD, ${TIMEFRAME_NOUN[timeframe]} candles (UTC). Latest ${formatUsd(last.close)} at ${formatUtcTimestamp(last.time)}.`
          : 'Close in USD from OHLCV candles (UTC). A trading series, not historical reserve.'
      }
      action={
        <div className="flex flex-wrap items-center gap-2">
          {chartData.length ? fetchButton : null}
          <Segmented label="OHLCV timeframe" value={timeframe} options={TIMEFRAMES} onChange={onTimeframeChange} />
        </div>
      }
    >
      {error ? <ErrorNotice title="Unable to load candles" detail={error} onRetry={onRetry} /> : null}
      {fetchError ? <ErrorNotice title="CoinGecko fetch failed" detail={fetchError} /> : null}
      {loading ? (
        <ChartSkeleton />
      ) : chartData.length === 0 ? (
        <div className="flex flex-col items-center">
          <EmptyState
            compact
            title={`No ${TIMEFRAME_NOUN[timeframe]} candles stored`}
            description="The OHLCV job has not stored this timeframe for this pool yet. Fetch it now from CoinGecko; PoolTrace stores it like any synced candle."
          />
          <div className="-mt-4 pb-6">{fetchButton}</div>
        </div>
      ) : (
        <div className="h-[260px] w-full">
          <ResponsiveContainer width="100%" height="100%" minWidth={0}>
            <LineChart data={chartData} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
              <CartesianGrid stroke={chartColors.grid} vertical={false} strokeWidth={1} />
              <XAxis
                dataKey="time"
                tick={axisTick}
                axisLine={false}
                tickLine={false}
                minTickGap={28}
                tickFormatter={(value: string) => tickLabel(value, timeframe)}
              />
              <YAxis
                tick={axisTick}
                axisLine={false}
                tickLine={false}
                width={72}
                tickFormatter={(value: number) => formatUsdAxis(value)}
                domain={['auto', 'auto']}
              />
              <Tooltip
                cursor={{ stroke: chartColors.grid, strokeWidth: 1 }}
                content={({ active, payload }) => {
                  if (!active || !payload?.length) return null;
                  const row = payload[0]!.payload as (typeof chartData)[number];
                  return (
                    <div className="rounded-md border border-border bg-surface-raised px-2.5 py-1.5">
                      <p className="text-[11px] text-muted">{formatUtcTimestamp(row.time)}</p>
                      <p className="mt-0.5 font-mono text-[12px] tabular-nums text-ink">
                        <span className="mr-2 font-sans text-muted">Close</span>
                        {formatUsd(row.close)}
                      </p>
                      <p className="font-mono text-[11px] tabular-nums text-muted">
                        H {formatUsd(row.high)} · L {formatUsd(row.low)}
                      </p>
                    </div>
                  );
                }}
              />
              <Line
                type="linear"
                dataKey="close"
                name="Close"
                stroke={chartColors.accent}
                strokeWidth={2}
                dot={sparse ? { r: 3, fill: chartColors.accent, stroke: chartColors.surfaceRaised, strokeWidth: 2 } : false}
                activeDot={{ r: 4, fill: chartColors.accent, stroke: chartColors.surfaceRaised, strokeWidth: 2 }}
                isAnimationActive={!reducedMotion}
              />
            </LineChart>
          </ResponsiveContainer>
        </div>
      )}
    </Panel>
  );
}
