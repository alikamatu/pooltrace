import type { Metadata } from 'next';
import { AnalyticsView } from '../../../../components/analytics/analytics-view';

export const metadata: Metadata = {
  title: 'Analytics',
  description: 'Age cohorts, LP event flows, and DEX comparisons with sample sizes.',
};

export default function AnalyticsPage() {
  return <AnalyticsView />;
}
