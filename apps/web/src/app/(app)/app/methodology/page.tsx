import type { Metadata } from 'next';
import { MethodologyView } from '../../../../components/methodology/methodology-view';

export const metadata: Metadata = {
  title: 'Methodology',
  description: 'Definitions, thresholds, and coverage limits for every figure in PoolTrace.',
};

export default function MethodologyPage() {
  return <MethodologyView />;
}
