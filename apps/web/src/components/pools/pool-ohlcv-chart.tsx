'use client';

import type { OhlcvCandleDto, OhlcvTimeframe, PoolDetailDto } from '@pooltrace/contracts';
import { RefreshCw } from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { formatCount, formatUsd, formatUsdAxis, formatUtcTimestamp } from '../../lib/formatters';
import { displayLabel } from '../../lib/pools';
import { useReducedMotion } from '../../lib/use-reduced-motion';
import { axisTick, chartColors } from '../charts/chart-theme';
import { ChartNote } from '../ui/chart-note';
import { ChartSkeleton, EmptyState, ErrorNotice, Panel } from '../ui/data-state';
import { Segmented } from '../ui/segmented';

export const TIMEFRAMES = [
  { value: 'day', label: 'Day' },
  { value: 'hour', label: 'Hour' },
  { value: 'minute', label: 'Minute' },
] as const;

/** Chart ranges per timeframe, as a number of most recent candles (the API's `limit`). */
export const RANGES: Record<OhlcvTimeframe, ReadonlyArray<{ value: string; label: string; candles: number }>> = {
  day: [
    { value: '7', label: '7D', candles: 7 },
    { value: '30', label: '30D', candles: 30 },
    { value: '90', label: '90D', candles: 90 },
    { value: '365', label: '1Y', candles: 365 },
  ],
  hour: [
    { value: '24', label: '24H', candles: 24 },
    { value: '72', label: '3D', candles: 72 },
    { value: '168', label: '7D', candles: 168 },
  ],
  minute: [
    { value: '60', label: '1H', candles: 60 },
    { value: '240', label: '4H', candles: 240 },
    { value: '720', label: '12H', candles: 720 },
  ],
};

export const DEFAULT_RANGE: Record<OhlcvTimeframe, number> = { day: 90, hour: 72, minute: 240 };

const NOUN: Record<OhlcvTimeframe, string> = { day: 'daily', hour: 'hourly', minute: 'minute' };

interface Row {
  time: string;
  close: number;
  high: number;
  low: number;
  volume: number;
}

/** Axis label for a candle time, at the resolution of the timeframe (UTC). */
function tickLabel(iso: string, timeframe: OhlcvTimeframe): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  if (timeframe === 'day') {
    return new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' }).format(d);
  }
  return iso.slice(11, 16);
}

export function PoolOhlcvChart({
  pool,
  candles,
  timeframe,
  onTimeframeChange,
  range,
  onRangeChange,
  loading = false,
  error = null,
  onRetry,
  onFetch,
  fetching = false,
  fetchError = null,
}: {
  pool: PoolDetailDto;
  candles: OhlcvCandleDto[];
  timeframe: OhlcvTimeframe;
  onTimeframeChange: (timeframe: OhlcvTimeframe) => void;
  range: number;
  onRangeChange: (candles: number) => void;
  loading?: boolean;
  error?: string | null;
  onRetry?: () => void;
  /** Fetches this timeframe from CoinGecko, stores it, and returns the series. */
  onFetch?: () => void;
  fetching?: boolean;
  fetchError?: string | null;
}) {
  const reducedMotion = useReducedMotion();
  const rows: Row[] = candles.flatMap((c) => {
    const close = Number(c.closeUsd);
    return Number.isFinite(close)
      ? [{ time: c.candleTime, close, high: Number(c.highUsd), low: Number(c.lowUsd), volume: Number(c.volumeUsd) }]
      : [];
  });
  const sparse = rows.length <= 24;
  const first = rows[0];
  const last = rows[rows.length - 1];
  const totalVolume = rows.reduce((sum, r) => sum + (Number.isFinite(r.volume) ? r.volume : 0), 0);
  const changePct = first && last && first.close > 0 ? ((last.close - first.close) / first.close) * 100 : null;
  const base = displayLabel(pool.baseToken?.symbol) ?? 'the base token';
  const coverage = pool.analytics.coverage;

  const fetchButton = onFetch ? (
    <button
      type="button"
      onClick={onFetch}
      disabled={fetching}
      className="inline-flex h-7 items-center gap-1.5 rounded-md border border-border bg-surface-raised px-2.5 text-[12px] font-medium text-ink hover:bg-surface disabled:text-muted"
    >
      <RefreshCw className={`size-3 ${fetching ? 'animate-spin' : ''}`} aria-hidden="true" />
      {fetching ? 'Fetching…' : rows.length ? 'Update from CoinGecko' : `Fetch ${NOUN[timeframe]} candles`}
    </button>
  ) : null;

  return (
    <Panel
      title="Price and volume history"
      description={
        last
          ? `${formatCount(rows.length)} ${NOUN[timeframe]} candles stored by PoolTrace (UTC). Latest close ${formatUsd(last.close)} at ${formatUtcTimestamp(last.time)}.`
          : `OHLCV candles stored by PoolTrace, in USD (UTC).`
      }
      action={
        <div className="flex flex-wrap items-center gap-2">
          <Segmented
            label="Chart range"
            value={String(range)}
            options={RANGES[timeframe].map((r) => ({ value: r.value, label: r.label }))}
            onChange={(v) => onRangeChange(Number(v))}
          />
          <Segmented label="Candle timeframe" value={timeframe} options={TIMEFRAMES} onChange={onTimeframeChange} />
        </div>
      }
    >
      {error ? <ErrorNotice title="Unable to load candles" detail={error} onRetry={onRetry} /> : null}
      {fetchError ? <ErrorNotice title="CoinGecko fetch failed" detail={fetchError} /> : null}
      {loading ? (
        <ChartSkeleton />
      ) : rows.length === 0 ? (
        <div className="flex flex-col items-center">
          <EmptyState
            compact
            title={`No ${NOUN[timeframe]} candles stored`}
            description="The OHLCV job has not stored this timeframe for this pool yet. Fetch it now from CoinGecko; PoolTrace stores it like any synced candle."
          />
          <div className="-mt-4 pb-6">{fetchButton}</div>
        </div>
      ) : (
        <>
          <dl className="grid grid-cols-1 gap-2 border-b border-border pb-3 sm:grid-cols-3 sm:gap-3">
            <Summary label="Latest close" value={formatUsd(last?.close)} />
            <Summary
              label="Change over range"
              value={changePct === null ? '—' : `${changePct > 0 ? '+' : ''}${changePct.toFixed(2)}%`}
            />
            <Summary label="Volume over range" value={formatUsd(totalVolume)} />
          </dl>
          <p className="mt-3 text-[11px] font-medium uppercase tracking-[0.06em] text-muted">Close, USD</p>
          <div className="mt-1 h-[220px] w-full">
            <ResponsiveContainer width="100%" height="100%" minWidth={0}>
              <LineChart data={rows} syncId="pool-ohlcv" margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
                <CartesianGrid stroke={chartColors.grid} vertical={false} strokeWidth={1} />
                <XAxis dataKey="time" hide />
                <YAxis
                  tick={axisTick}
                  axisLine={false}
                  tickLine={false}
                  width={76}
                  tickFormatter={(value: number) => formatUsdAxis(value)}
                  domain={['auto', 'auto']}
                />
                <Tooltip
                  cursor={{ stroke: chartColors.grid, strokeWidth: 1 }}
                  content={({ active, payload }) => {
                    if (!active || !payload?.length) return null;
                    const row = payload[0]!.payload as Row;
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
                        <p className="font-mono text-[12px] tabular-nums text-ink">
                          <span className="mr-2 font-sans text-muted">Volume</span>
                          {formatUsd(row.volume)}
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
          <p className="mt-3 text-[11px] font-medium uppercase tracking-[0.06em] text-muted">Volume per candle, USD</p>
          <div className="mt-1 h-[96px] w-full">
            <ResponsiveContainer width="100%" height="100%" minWidth={0}>
              <BarChart data={rows} syncId="pool-ohlcv" margin={{ top: 4, right: 8, bottom: 0, left: 0 }}>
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
                  width={76}
                  tickCount={3}
                  domain={[0, 'auto']}
                  tickFormatter={(value: number) => (value === 0 ? '$0' : formatUsdAxis(value))}
                />
                <Tooltip cursor={{ fill: chartColors.surface }} content={() => null} />
                <Bar
                  dataKey="volume"
                  name="Volume"
                  fill={chartColors.inkSecondary}
                  fillOpacity={0.45}
                  radius={[2, 2, 0, 0]}
                  maxBarSize={14}
                  isAnimationActive={!reducedMotion}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
          {onFetch ? <div className="mt-3 flex justify-end">{fetchButton}</div> : null}
        </>
      )}
      <ChartNote
        shows={`How ${base}'s USD price and the pool's traded volume moved, candle by candle, from CoinGecko OHLCV that PoolTrace stored.`}
        doesNotShow="Liquidity or reserve over time. Price can hold steady while a pool drains, and a thin pool's price is easy to move."
        confidence={
          timeframe === 'day'
            ? coverage.dailyCandles === 0
              ? 'No daily candles are stored for this pool yet.'
              : `${formatCount(coverage.dailyCandles)} daily candle${coverage.dailyCandles === 1 ? '' : 's'} stored${
                  coverage.missingDailyCandles > 0
                    ? `, with ${formatCount(coverage.missingDailyCandles)} missing day${coverage.missingDailyCandles === 1 ? '' : 's'} in between`
                    : ', no gaps'
                }. Days with no trades have no candle.`
            : `${NOUN[timeframe][0]!.toUpperCase()}${NOUN[timeframe].slice(1)} candles are fetched on demand, so they only cover what has been requested.`
        }
      />
    </Panel>
  );
}

function Summary({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0">
      <dt className="text-[11px] font-medium uppercase tracking-[0.06em] text-muted">{label}</dt>
      <dd className="mt-1 truncate font-mono text-[15px] tabular-nums text-ink">{value}</dd>
    </div>
  );
}
