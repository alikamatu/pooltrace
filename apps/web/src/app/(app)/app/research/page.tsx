import type { Metadata } from 'next';
import { Suspense } from 'react';
import { ResearchReportsView } from '../../../../components/research/research-reports-view';
import { TableSkeleton } from '../../../../components/ui/data-state';

export const metadata: Metadata = {
  title: 'Research Reports',
  description: 'Reproducible Solana liquidity research briefs with live CoinGecko observations, CSV export, and shareable links.',
};

export default function ResearchReportsPage() {
  return (
    <Suspense fallback={<TableSkeleton rows={6} />}>
      <ResearchReportsView />
    </Suspense>
  );
}
