import type { Metadata } from 'next';
import { DexComparisonView } from '../../../../components/dex/dex-comparison-view';

export const metadata: Metadata = {
  title: 'DEX Comparison',
  description: 'Side-by-side comparison of PumpSwap and Meteora DAMM v2 on identical activity rules and coverage disclosures.',
};

export default function DexComparisonPage() {
  return <DexComparisonView />;
}
