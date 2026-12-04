import type { PoolActivityStatus } from '@pooltrace/contracts';

const STATUS_STYLES: Record<PoolActivityStatus, string> = {
  active: 'bg-success-soft text-success',
  inactive: 'bg-danger-soft text-danger',
  unclassifiable: 'bg-surface text-muted',
};

const STATUS_LABELS: Record<PoolActivityStatus, string> = {
  active: 'Active',
  inactive: 'Inactive',
  unclassifiable: 'Unclassifiable',
};

export function StatusBadge({ status }: { status: PoolActivityStatus }) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[11px] font-medium ${STATUS_STYLES[status]}`}
    >
      <span className="size-1.5 rounded-full bg-current" aria-hidden="true" />
      {STATUS_LABELS[status]}
    </span>
  );
}
