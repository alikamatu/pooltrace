export function KpiCard({
  label,
  value,
  hint,
  tone = 'default',
}: {
  label: string;
  value: string;
  hint?: string;
  tone?: 'default' | 'accent' | 'danger';
}) {
  const valueColor =
    tone === 'accent' ? 'text-accent' : tone === 'danger' ? 'text-danger' : 'text-ink';

  return (
    <div className="flex h-full flex-col rounded-lg border border-border bg-surface-raised px-4 py-3">
      <p className="text-[11px] font-medium uppercase tracking-[0.06em] text-muted">
        {label}
      </p>
      <p
        className={`mt-2 font-mono text-[22px] font-medium leading-none tracking-[-0.03em] tabular-nums sm:text-[26px] ${valueColor}`}
      >
        {value}
      </p>
      {hint ? (
        <p className="mt-auto pt-2 text-[12px] leading-4 text-muted">{hint}</p>
      ) : (
        <span className="mt-auto pt-2" />
      )}
    </div>
  );
}
