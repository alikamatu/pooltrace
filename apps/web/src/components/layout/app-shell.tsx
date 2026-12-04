'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import type { ReactNode } from 'react';

const NAV_ITEMS = [
  { href: '/', label: 'Overview' },
  { href: '/pools', label: 'Pool Explorer' },
  { href: '/analytics', label: 'Analytics' },
  { href: '/methodology', label: 'Methodology' },
];

export function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();

  return (
    <div className="flex min-h-screen flex-col bg-[#0a0d12] text-zinc-100">
      <header className="border-b border-zinc-800/80 bg-[#0d1117]/95 backdrop-blur">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-4 py-3 sm:px-6">
          <div className="flex items-center gap-6">
            <Link href="/" className="flex items-baseline gap-2">
              <span className="text-base font-semibold tracking-tight text-white">
                PoolTrace
              </span>
              <span className="hidden text-xs text-zinc-400 sm:inline">
                Solana Liquidity Intelligence
              </span>
            </Link>
            <nav className="flex items-center gap-1">
              {NAV_ITEMS.map((item) => {
                const active =
                  item.href === '/'
                    ? pathname === '/'
                    : pathname.startsWith(item.href);
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    className={`rounded-md px-3 py-1.5 text-sm transition-colors ${
                      active
                        ? 'bg-zinc-800 text-white'
                        : 'text-zinc-400 hover:bg-zinc-900 hover:text-zinc-100'
                    }`}
                  >
                    {item.label}
                  </Link>
                );
              })}
            </nav>
          </div>
          <span className="rounded border border-zinc-800 px-2 py-0.5 text-xs text-zinc-400">
            Solana
          </span>
        </div>
      </header>

      <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6">
        {children}
      </main>

      <footer className="border-t border-zinc-800/80 bg-[#0d1117] py-4 text-xs text-zinc-400">
        <div className="mx-auto flex max-w-7xl flex-col gap-2 px-4 sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <p>
            Market, pool, OHLCV, and liquidity event data powered by{' '}
            <a
              href="https://www.coingecko.com/en/api"
              target="_blank"
              rel="noreferrer"
              className="text-emerald-400 underline-offset-2 hover:underline"
            >
              CoinGecko API
            </a>
            .
          </p>
          <p>Research analytics only — not financial or investment advice.</p>
        </div>
      </footer>
    </div>
  );
}
