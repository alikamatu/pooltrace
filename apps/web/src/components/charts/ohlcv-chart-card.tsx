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
import { EmptyPanel } from '../ui/data-state';

export function OhlcvChartCard({
  candles,
  timeframe,
  onTimeframeChange,
}: {
  candles: OhlcvCandleDto[];
  timeframe: OhlcvTimeframe;
  onTimeframeChange: (tf: OhlcvTimeframe) => void;
}) {
  const chartData = candles.map((c) => ({
    time: c.candleTime.slice(0, 10),
    close: Number(c.closeUsd),
    volume: Number(c.volumeUsd),
  }));

  return (
    <div className="rounded-lg border border-zinc-800 bg-zinc-900/50 p-4">
      <div className="mb-4 flex items-center justify-between">
        <div>
          <h2 className="text-sm font-semibold text-white">
            OHLCV Price Series (USD)
          </h2>
          <p className="text-xs text-zinc-400">
            Trading price and volume series only; not historical reserve TVL.
          </p>
        </div>
        <div className="flex gap-1">
          {(['day', 'hour', 'minute'] as const).map((tf) => (
            <button
              key={tf}
              type="button"
              onClick={() => onTimeframeChange(tf)}
              className={`rounded px-2.5 py-1 text-xs capitalize ${
                timeframe === tf
                  ? 'bg-zinc-700 text-white'
                  : 'bg-zinc-900 text-zinc-400 hover:text-white'
              }`}
            >
              {tf}
            </button>
          ))}
        </div>
      </div>

      {chartData.length === 0 ? (
        <EmptyPanel
          title="No OHLCV candles persisted yet"
          description="Run the OHLCV ingestion job to populate historical candles for this pool."
        />
      ) : (
        <div className="h-64 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={chartData}>
              <CartesianGrid stroke="#27272a" strokeDasharray="3 3" />
              <XAxis dataKey="time" stroke="#a1a1aa" fontSize={11} />
              <YAxis stroke="#a1a1aa" fontSize={11} />
              <Tooltip
                contentStyle={{
                  backgroundColor: '#18181b',
                  borderColor: '#3f3f46',
                  fontSize: '12px',
                }}
              />
              <Line
                type="monotone"
                dataKey="close"
                stroke="#34d399"
                strokeWidth={2}
                dot={false}
              />
            </LineChart>
          </ResponsiveContainer>
        </div>
      )}
    </div>
  );
}
