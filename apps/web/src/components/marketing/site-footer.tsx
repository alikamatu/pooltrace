import Link from 'next/link';
import { BrandLockup } from './brand-lockup';

const COLUMNS = [
  {
    title: 'Product',
    links: [
      { href: '/product', label: 'Features' },
      { href: '/preview', label: 'Preview' },
      { href: '/app', label: 'Open App' },
    ],
  },
  {
    title: 'Research',
    links: [
      { href: '/how-it-works', label: 'How It Works' },
      { href: '/app/methodology', label: 'Live Methodology' },
      { href: '/app/analytics', label: 'Analytics' },
    ],
  },
  {
    title: 'Project',
    links: [
      { href: '/about', label: 'About' },
      { href: '/app/pools', label: 'Pool Explorer' },
      { href: 'https://github.com/alikamatu/pooltrace', label: 'GitHub', external: true },
    ],
  },
] as const;

export function SiteFooter() {
  return (
    <footer className="bg-background">
      <div className="mx-auto grid w-full max-w-[1200px] gap-10 px-5 py-16 sm:px-8 sm:py-20 md:grid-cols-[1.5fr_1fr_1fr_1fr] lg:px-10">
        <div>
          <BrandLockup />
          <p className="mt-4 max-w-xs text-[14px] leading-6 text-muted">
            Track liquidity. Measure activity. A calm research view of which Solana pools stay
            active as they age.
          </p>
        </div>
        {COLUMNS.map((column) => (
          <nav key={column.title} aria-label={column.title}>
            <p className="text-[12px] font-semibold tracking-[0.06em] text-muted uppercase">
              {column.title}
            </p>
            <ul className="mt-4 space-y-2.5">
              {column.links.map((link) => (
                <li key={link.href}>
                  {'external' in link && link.external ? (
                    <a
                      href={link.href}
                      target="_blank"
                      rel="noreferrer"
                      className="text-[14px] text-ink-secondary transition-colors hover:text-ink"
                    >
                      {link.label}
                    </a>
                  ) : (
                    <Link
                      href={link.href}
                      className="text-[14px] text-ink-secondary transition-colors hover:text-ink"
                    >
                      {link.label}
                    </Link>
                  )}
                </li>
              ))}
            </ul>
          </nav>
        ))}
      </div>
      <div className="mx-auto flex w-full max-w-[1200px] flex-col gap-2 px-5 pb-10 text-[12px] leading-5 text-muted sm:flex-row sm:items-center sm:justify-between sm:px-8 lg:px-10">
        <p>
          Market data by{' '}
          <a
            href="https://www.coingecko.com/en/api"
            target="_blank"
            rel="noreferrer"
            className="font-medium text-ink-secondary underline-offset-4 hover:text-ink hover:underline"
          >
            CoinGecko
          </a>
          . Research only — not investment advice.
        </p>
        <p className="font-mono text-[11px]">PoolTrace · Solana</p>
      </div>
    </footer>
  );
}
