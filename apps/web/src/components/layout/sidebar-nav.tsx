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

const NAV_ITEMS: { href: string; label: string; icon: LucideIcon }[] = [
  { href: '/', label: 'Overview', icon: LayoutDashboard },
  { href: '/pools', label: 'Pools', icon: Layers },
  { href: '/analytics', label: 'Analytics', icon: BarChart3 },
  { href: '/methodology', label: 'Methodology', icon: BookOpen },
];

function isActive(href: string, pathname: string): boolean {
  if (href === '/') {
    return pathname === '/';
  }
  return pathname === href || pathname.startsWith(`${href}/`);
}

export function SidebarNav({ onNavigate }: { onNavigate?: () => void }) {
  const pathname = usePathname();

  return (
    <div className="flex h-full w-full flex-col bg-surface">
      <div className="flex h-16 items-center px-4">
        <Link
          href="/"
          onClick={onNavigate}
          className="rounded-md"
          aria-label="PoolTrace home"
        >
          <img
            src="/logo/lockup-horizontal.svg"
            alt="PoolTrace"
            width={136}
            height={34}
            className="h-[34px] w-[136px]"
          />
        </Link>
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
                  : 'text-ink-secondary hover:bg-white hover:text-ink'
              }`}
            >
              <Icon className="size-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
              {item.label}
            </Link>
          );
        })}
      </nav>
      <p className="px-4 pb-4 text-[11px] leading-4 text-muted">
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
  );
}
