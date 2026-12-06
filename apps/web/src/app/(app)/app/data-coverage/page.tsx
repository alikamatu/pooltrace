import type { Metadata } from 'next';
import { DataCoverageView } from '../../../../components/coverage/data-coverage-view';

export const metadata: Metadata = {
  title: 'Data Coverage',
  description: 'Dataset completeness, per-DEX sync coverage, freshness statuses, and ingestion health for PoolTrace.',
};

export default function DataCoveragePage() {
  return <DataCoverageView />;
}
