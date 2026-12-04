import Link from 'next/link';
import { BrandLockup } from './brand-lockup';

const COLUMNS = [
  {
    title: 'Product',
    links: [
      { href: '/product', label: 'Features' },
      { href: '/preview', label: 'Preview' },
      { href: '/app', label: 'Open app' },
    ],
  },
  {
    title: 'Research',
    links: [
      { href: '/how-it-works', label: 'How it works' },
      { href: '/app/methodology', label: 'Live methodology' },
      { href: '/app/analytics', label: 'Analytics' },
    ],
  },
  {
    title: 'Project',
    links: [
      { href: '/about', label: 'About' },
      { href: '/app/pools', label: 'Pool explorer' },
      { href: 'https://github.com/alikamatu/pooltrace', label: 'GitHub', external: true },
    ],
  },
] as const;

export function SiteFooter() {
  return (
    <footer className="border-t border-border bg-background">
      <div className="mx-auto grid w-full max-w-[1120px] gap-10 px-5 py-14 sm:px-8 md:grid-cols-[1.4fr_1fr_1fr_1fr]">
        <div>
          <BrandLockup />
          <p className="mt-4 max-w-xs text-[13px] leading-6 text-muted">
            Track liquidity. Measure activity. A research view of which Solana pools stay active
            as they age.
          </p>
        </div>
        {COLUMNS.map((column) => (
          <nav key={column.title} aria-label={column.title}>
            <p className="text-[12px] font-medium tracking-[0.06em] text-muted uppercase">
              {column.title}
            </p>
            <ul className="mt-3 space-y-2">
              {column.links.map((link) => (
                <li key={link.href}>
                  {'external' in link && link.external ? (
                    <a
                      href={link.href}
                      target="_blank"
                      rel="noreferrer"
                      className="text-[14px] text-ink-secondary hover:text-ink"
                    >
                      {link.label}
                    </a>
                  ) : (
                    <Link href={link.href} className="text-[14px] text-ink-secondary hover:text-ink">
                      {link.label}
                    </Link>
                  )}
                </li>
              ))}
            </ul>
          </nav>
        ))}
      </div>
      <div className="border-t border-border">
        <div className="mx-auto flex w-full max-w-[1120px] flex-col gap-2 px-5 py-5 text-[12px] leading-5 text-muted sm:flex-row sm:items-center sm:justify-between sm:px-8">
          <p>
            Market data by{' '}
            <a
              href="https://www.coingecko.com/en/api"
              target="_blank"
              rel="noreferrer"
              className="text-ink-secondary underline decoration-border-strong underline-offset-2 hover:text-ink"
            >
              CoinGecko
            </a>
            . Research only — not investment advice.
          </p>
          <p>PoolTrace · Solana</p>
        </div>
      </div>
    </footer>
  );
}
