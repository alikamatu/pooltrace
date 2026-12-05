import { ArrowDownRight, ArrowUpRight } from 'lucide-react';

export function KpiCard({
  label,
  value,
  hint,
  title,
  tone = 'default',
  direction,
}: {
  label: string;
  value: string;
  hint?: string;
  /** Exact figure shown on hover when `value` is abbreviated. */
  title?: string;
  tone?: 'default' | 'accent' | 'danger';
  /** Flow direction, shown as an icon and a spoken label (never color alone). */
  direction?: 'in' | 'out';
}) {
  const valueColor =
    tone === 'accent' ? 'text-accent' : tone === 'danger' ? 'text-danger' : 'text-ink';
  const Arrow = direction === 'in' ? ArrowUpRight : ArrowDownRight;

  return (
    <div className="flex h-full min-w-0 flex-col rounded-lg border border-border bg-surface-raised px-4 py-3">
      <p className="text-[11px] font-medium uppercase tracking-[0.06em] text-muted">
        {label}
      </p>
      <p
        className={`mt-2 flex items-center gap-1 truncate font-mono text-[22px] font-medium leading-none tracking-[-0.03em] tabular-nums sm:text-[26px] ${valueColor}`}
        title={title}
      >
        {direction ? (
          <>
            <Arrow
              className={`size-5 shrink-0 ${direction === 'in' ? 'text-flow-add' : 'text-flow-remove'}`}
              aria-hidden
            />
            <span className="sr-only">{direction === 'in' ? 'Net inflow' : 'Net outflow'}</span>
          </>
        ) : null}
        <span className="truncate">{value}</span>
      </p>
      {hint ? (
        <p className="mt-auto pt-2 text-[12px] leading-4 text-muted">{hint}</p>
      ) : (
        <span className="mt-auto pt-2" />
      )}
    </div>
  );
}
