import {
  formatRelativeTime,
  formatUtcTimestamp,
  isStaleTimestamp,
} from '../../lib/formatters';

export function Freshness({
  observedAt,
  label = 'Freshness',
}: {
  observedAt: string | null | undefined;
  label?: string;
}) {
  const known = Boolean(observedAt);
  const stale = isStaleTimestamp(observedAt);
  const dot = !known ? 'bg-border-strong' : stale ? 'bg-warning' : 'bg-success';
  const status = !known
    ? 'Unavailable'
    : stale
      ? `Stale · ${formatRelativeTime(observedAt)}`
      : `Fresh · ${formatRelativeTime(observedAt)}`;

  return (
    <div className="text-left sm:text-right">
      <p className="text-[11px] font-medium uppercase tracking-[0.06em] text-muted">
        {label}
      </p>
      <p className="mt-1 flex items-center gap-1.5 text-[13px] text-ink sm:justify-end">
        <span className={`size-1.5 rounded-full ${dot}`} aria-hidden="true" />
        {status}
      </p>
      <p className="mt-0.5 font-mono text-[11px] tabular-nums text-muted">
        {formatUtcTimestamp(observedAt)}
      </p>
    </div>
  );
}
