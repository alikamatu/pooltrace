import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { AppShell } from '../components/layout/app-shell';
import { QueryProvider } from '../components/layout/query-provider';
import '../styles/globals.css';

export const metadata: Metadata = {
  title: 'PoolTrace — Solana Liquidity Intelligence',
  description:
    'Track liquidity. Measure activity. Solana DEX pool analytics powered by the CoinGecko Onchain API.',
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className="dark">
      <body className="antialiased">
        <QueryProvider>
          <AppShell>{children}</AppShell>
        </QueryProvider>
      </body>
    </html>
  );
}
