import type { Metadata } from 'next';
import { PoolDetailView } from '../../../../components/pools/pool-detail-view';

export const metadata: Metadata = {
  title: 'Pool',
};

export default async function PoolDetailPage({
  params,
}: {
  params: Promise<{ network: string; address: string }>;
}) {
  const { network, address } = await params;
  return <PoolDetailView network={network} address={address} />;
}
