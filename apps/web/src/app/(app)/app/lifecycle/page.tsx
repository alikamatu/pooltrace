import type { Metadata } from 'next';
import { LifecycleView } from '../../../../components/lifecycle/lifecycle-view';

export const metadata: Metadata = {
  title: 'Lifecycle Intelligence',
  description: 'Cohort activity analysis, descriptive lifecycle stages, and early liquidity behavior for Solana pools.',
};

export default function LifecyclePage() {
  return <LifecycleView />;
}
