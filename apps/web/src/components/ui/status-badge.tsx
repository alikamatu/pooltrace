import type { PoolActivityStatus } from '@pooltrace/contracts';

const STATUS_STYLES: Record<PoolActivityStatus, string> = {
  active: 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300',
  inactive: 'border-zinc-700 bg-zinc-800/70 text-zinc-300',
  unclassifiable: 'border-amber-500/40 bg-amber-500/10 text-amber-300',
};

export function StatusBadge({ status }: { status: PoolActivityStatus }) {
  return (
    <span
      className={`inline-flex items-center rounded border px-2 py-0.5 text-xs font-medium capitalize ${STATUS_STYLES[status]}`}
    >
      {status}
    </span>
  );
}
