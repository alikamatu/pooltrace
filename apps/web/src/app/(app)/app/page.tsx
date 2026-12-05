import type { Metadata } from 'next';
import { OverviewView } from '../../../components/dashboard/overview-view';

export const metadata: Metadata = {
  title: 'Market overview',
  description: 'Pools, activity, reserves, volume and LP flow across tracked Solana pools, with daily pool creation, LP flow, DEX comparison and recent activity.',
};

export default function AppHomePage() {
  return <OverviewView />;
}
