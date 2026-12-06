import type { Metadata } from 'next';
import { Suspense } from 'react';
import { LiquidityFlowsView } from '../../../../components/flows/liquidity-flows-view';
import { TableSkeleton } from '../../../../components/ui/data-state';

export const metadata: Metadata = {
  title: 'Liquidity Flows',
  description: 'Observed LP additions, removals, net event flows, and Solscan-linked Solana liquidity events.',
};

export default function LiquidityFlowsPage() {
  return (
    <Suspense fallback={<TableSkeleton rows={8} />}>
      <LiquidityFlowsView />
    </Suspense>
  );
}
