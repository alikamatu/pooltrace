import type { Metadata } from 'next';
import { OverviewView } from '../../../components/dashboard/overview-view';

export const metadata: Metadata = {
  title: 'Overview',
  description: 'Observed activity, reserves, and LP event flow across monitored Solana pools.',
};

export default function AppHomePage() {
  return <OverviewView />;
}
