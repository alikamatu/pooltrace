'use client';

import type { TooltipContentProps } from 'recharts';
import { formatUsdAxis } from '../../lib/formatters';

export const chartColors = {
  ink: 'var(--ink)',
  accent: 'var(--accent)',
  muted: 'var(--muted)',
  grid: 'var(--border)',
  inkSecondary: 'var(--ink-secondary)',
  background: 'var(--background)',
  surface: 'var(--surface)',
  surfaceRaised: 'var(--surface-raised)',
  flowAdd: 'var(--flow-add)',
  flowRemove: 'var(--flow-remove)',
} as const;

/**
 * Categorical slots, in fixed order. A series keeps its slot for as long as it
 * is on screen; anything past the last slot folds into "Other".
 */
export const seriesSlots = ['var(--series-1)', 'var(--series-2)'] as const;
export const seriesOther = 'var(--series-other)';

export const axisTick = {
  fill: chartColors.muted,
  fontSize: 11,
  fontFamily: 'var(--font-geist-mono), ui-monospace, monospace',
} as const;

type TooltipPayload = TooltipContentProps<number, string>['payload'];

export function ChartTooltip({
  active,
  payload,
  label,
  formatValue = (value: number) => formatUsdAxis(value),
}: {
  active?: boolean;
  payload?: TooltipPayload;
  label?: string | number;
  formatValue?: (value: number, name: string) => string;
}) {
  if (!active || !payload || payload.length === 0) {
    return null;
  }

  return (
    <div className="rounded-md border border-border bg-surface-raised px-2.5 py-1.5">
      {label !== undefined && label !== '' ? (
        <p className="text-[11px] text-muted">{label}</p>
      ) : null}
      <div className="mt-0.5 space-y-0.5">
        {payload.map((entry) => {
          const raw = entry.value;
          const numeric = typeof raw === 'number' ? raw : Number(raw);
          const name = String(entry.name ?? entry.dataKey ?? '');
          return (
            <p
              key={`${name}-${String(entry.dataKey)}`}
              className="font-mono text-[12px] text-ink tabular-nums"
            >
              <span className="mr-2 font-sans text-muted">{name}</span>
              {Number.isFinite(numeric) ? formatValue(numeric, name) : '—'}
            </p>
          );
        })}
      </div>
    </div>
  );
}
