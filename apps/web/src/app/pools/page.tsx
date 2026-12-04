import type { Metadata } from 'next';
import { Suspense } from 'react';
import { PoolExplorerView } from '../../components/pools/pool-explorer-view';
import { TableSkeleton } from '../../components/ui/data-state';

export const metadata: Metadata = {
  title: 'Pools',
};

export default function PoolsPage() {
  return (
    <Suspense
      fallback={
        <div className="space-y-4">
          <div className="h-12 w-48 animate-pulse rounded-md bg-surface" />
          <div className="overflow-hidden rounded-lg border border-border">
            <TableSkeleton />
          </div>
        </div>
      }
    >
      <PoolExplorerView />
    </Suspense>
  );
}
