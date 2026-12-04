import type { Metadata } from 'next';
import { Hero } from '../../components/marketing/hero';
import { HomeSections } from '../../components/marketing/home-sections';

const description =
  'Track liquidity events and measure whether long-tail Solana pools on PumpSwap and Meteora DAMM v2 stay active as they age. Research analytics powered by the CoinGecko Onchain API.';

export const metadata: Metadata = {
  title: { absolute: 'PoolTrace — Which Solana pools survive after launch?' },
  description,
  alternates: { canonical: '/' },
  openGraph: {
    title: 'PoolTrace — Which Solana pools survive after launch?',
    description,
    url: '/',
    siteName: 'PoolTrace',
    type: 'website',
    images: [
      {
        url: '/og-image.png',
        width: 1200,
        height: 630,
        alt: 'PoolTrace — Which Solana pools survive after launch?',
      },
    ],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'PoolTrace — Which Solana pools survive after launch?',
    description,
    images: ['/og-image.png'],
  },
};

export default function HomePage() {
  return (
    <>
      <Hero />
      <HomeSections />
    </>
  );
}
