'use client';

import { usePoolSnapshotsQuery } from '../../hooks/use-pooltrace-queries';
import { errorMessage } from '../../lib/errors';
import { formatCount, formatUsd, formatUtcTimestamp } from '../../lib/formatters';
import { EmptyState, ErrorNotice, Panel, TableSkeleton } from '../ui/data-state';

/** Every stored observation of the pool, newest first. */
export function PoolSnapshotHistory({ network, address }: { network: string; address: string }) {
  const query = usePoolSnapshotsQuery(network, address);
  return (
    <Panel title="Snapshot history" description="Each row is one immutable observation PoolTrace recorded; current statistics come from the newest." bleed>
      {query.isLoading ? (
        <TableSkeleton rows={4} />
      ) : query.isError ? (
        <div className="p-4">
          <ErrorNotice
            title="Unable to load snapshots"
            detail={errorMessage(query.error, 'Snapshot request failed.')}
            onRetry={() => void query.refetch()}
          />
        </div>
      ) : !query.data || query.data.data.length === 0 ? (
        <EmptyState compact title="No snapshots yet" description="Reserve and volume observations appear after the snapshot job runs." />
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[720px] border-collapse text-left text-[13px]">
            <thead>
              <tr className="border-b border-border text-[11px] font-medium uppercase tracking-[0.04em] text-muted">
                <th className="h-9 px-4 font-medium">Observed (UTC)</th>
                <th className="h-9 px-3 text-right font-medium">Reserve</th>
                <th className="h-9 px-3 text-right font-medium">24h volume</th>
                <th className="h-9 px-3 text-right font-medium">Base price</th>
                <th className="h-9 pr-4 pl-3 text-right font-medium">Buys / sells</th>
              </tr>
            </thead>
            <tbody>
              {query.data.data.map((snapshot) => (
                <tr key={snapshot.id} className="border-b border-border last:border-0">
                  <td className="h-10 px-4 font-mono text-[12px] tabular-nums text-ink-secondary">
                    {formatUtcTimestamp(snapshot.observedAt)}
                  </td>
                  <td className="h-10 px-3 text-right font-mono text-[12px] tabular-nums text-ink">{formatUsd(snapshot.reserveUsd)}</td>
                  <td className="h-10 px-3 text-right font-mono text-[12px] tabular-nums text-ink">{formatUsd(snapshot.volume24hUsd)}</td>
                  <td className="h-10 px-3 text-right font-mono text-[12px] tabular-nums text-ink">{formatUsd(snapshot.baseTokenPriceUsd)}</td>
                  <td className="h-10 pr-4 pl-3 text-right font-mono text-[12px] tabular-nums text-ink-secondary">
                    {formatCount(snapshot.buyCount24h)} / {formatCount(snapshot.sellCount24h)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Panel>
  );
}
