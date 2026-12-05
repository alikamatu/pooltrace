'use client';

import { useOverviewQuery } from '../../hooks/use-pooltrace-queries';
import { formatRelativeTime, formatUtcTimestamp, isStaleTimestamp } from '../../lib/formatters';

/**
 * "Last updated" for the whole app: the last successful sync the API reports.
 * Shares the overview query cache, so it costs no extra request on the dashboard.
 */
export function SyncIndicator({ className = '' }: { className?: string }) {
  const overview = useOverviewQuery('solana');
  const at = overview.data?.lastSuccessfulSyncAt ?? null;
  const stale = isStaleTimestamp(at);
  const dot = overview.isError || !at ? 'bg-border-strong' : stale ? 'bg-faint' : 'bg-accent';
  const text = overview.isLoading
    ? 'Checking sync…'
    : overview.isError
      ? 'Sync status unavailable'
      : at
        ? `Updated ${formatRelativeTime(at)}`
        : 'No sync yet';

  return (
    <p
      className={`items-center gap-1.5 whitespace-nowrap text-[12px] text-muted ${className}`}
      title={at ? `Last successful sync ${formatUtcTimestamp(at)}` : undefined}
    >
      <span className={`size-1.5 rounded-full ${dot}`} aria-hidden="true" />
      {text}
    </p>
  );
}
