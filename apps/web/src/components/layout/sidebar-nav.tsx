'use client';

import {
  BarChart3,
  BookOpen,
  Layers,
  LayoutDashboard,
  type LucideIcon,
} from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { BrandLockup } from '../marketing/brand-lockup';

const NAV_ITEMS: { href: string; label: string; icon: LucideIcon }[] = [
  { href: '/app', label: 'Overview', icon: LayoutDashboard },
  { href: '/app/pools', label: 'Pools', icon: Layers },
  { href: '/app/analytics', label: 'Analytics', icon: BarChart3 },
  { href: '/app/methodology', label: 'Methodology', icon: BookOpen },
];

function isActive(href: string, pathname: string): boolean {
  if (href === '/app') {
    return pathname === '/app';
  }
  return pathname === href || pathname.startsWith(`${href}/`);
}

export function SidebarNav({ onNavigate }: { onNavigate?: () => void }) {
  const pathname = usePathname();

  return (
    <div className="flex h-full w-full flex-col bg-surface">
      <div className="flex h-16 items-center px-4">
        <BrandLockup href="/app" label="PoolTrace overview" onClick={onNavigate} />
      </div>
      <nav className="flex flex-1 flex-col gap-0.5 px-2" aria-label="Primary">
        {NAV_ITEMS.map((item) => {
          const active = isActive(item.href, pathname);
          const Icon = item.icon;
          return (
            <Link
              key={item.href}
              href={item.href}
              onClick={onNavigate}
              aria-current={active ? 'page' : undefined}
              className={`flex h-8 items-center gap-2 rounded-md px-2 text-[13px] font-medium ${
                active
                  ? 'bg-accent-soft text-accent'
                  : 'text-ink-secondary hover:bg-background hover:text-ink'
              }`}
            >
              <Icon className="size-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
              {item.label}
            </Link>
          );
        })}
      </nav>
      <div className="px-4 pb-4">
        <Link
          href="/"
          onClick={onNavigate}
          className="text-[11px] font-medium text-muted hover:text-ink"
        >
          Public site
        </Link>
        <p className="mt-2 text-[11px] leading-4 text-muted">
        Market data by{' '}
        <a
          href="https://www.coingecko.com/en/api"
          target="_blank"
          rel="noreferrer"
          className="text-ink-secondary underline-offset-2 hover:text-ink hover:underline"
        >
          CoinGecko
        </a>
        . Research only — not investment advice.
        </p>
      </div>
    </div>
  );
}
