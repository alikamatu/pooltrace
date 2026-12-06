import { ArrowDownRight, ArrowUpRight } from 'lucide-react';

export function KpiCard({
  label,
  value,
  hint,
  title,
  tone = 'default',
  direction,
  wrap = false,
}: {
  label: string;
  value: string;
  hint?: string;
  /** Exact figure shown on hover when `value` is abbreviated. */
  title?: string;
  tone?: 'default' | 'accent' | 'danger';
  /** Flow direction, shown as an icon and a spoken label (never color alone). */
  direction?: 'in' | 'out';
  /** Keep a long value, such as a rate with its denominator, on screen. */
  wrap?: boolean;
}) {
  const valueColor =
    tone === 'accent' ? 'text-accent' : tone === 'danger' ? 'text-danger' : 'text-ink';
  const Arrow = direction === 'in' ? ArrowUpRight : ArrowDownRight;

  return (
    <div className="card-elevated flex h-full min-w-0 flex-col rounded-2xl px-5 py-4">
      <p className="text-[11px] font-semibold uppercase tracking-[0.06em] text-muted">
        {label}
      </p>
      <p
        className={`mt-2 flex items-center gap-1 font-mono font-medium tracking-[-0.03em] tabular-nums ${
          wrap
            ? 'text-[15px] leading-snug'
            : 'truncate text-[22px] leading-none sm:text-[26px]'
        } ${valueColor}`}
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
        <span className={wrap ? '' : 'truncate'}>{value}</span>
      </p>
      {hint ? (
        <p className="mt-auto pt-2 text-[12px] leading-4 text-muted">{hint}</p>
      ) : (
        <span className="mt-auto pt-2" />
      )}
    </div>
  );
}
