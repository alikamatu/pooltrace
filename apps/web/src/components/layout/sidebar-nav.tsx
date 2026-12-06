'use client';

import {
  Activity,
  ArrowLeftRight,
  BookOpen,
  Database,
  FileText,
  GitCompareArrows,
  Layers,
  LayoutDashboard,
  type LucideIcon,
} from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useSyncStatusQuery } from '../../hooks/use-pooltrace-queries';
import { BrandLockup } from '../marketing/brand-lockup';

interface NavItem {
  href: string;
  label: string;
  icon: LucideIcon;
  badge?: string;
}

const WORKSPACE_ITEMS: NavItem[] = [
  { href: '/app', label: 'Overview', icon: LayoutDashboard },
  { href: '/app/pools', label: 'Pool Explorer', icon: Layers },
  { href: '/app/lifecycle', label: 'Lifecycle Intelligence', icon: Activity },
  { href: '/app/dex-comparison', label: 'DEX Comparison', icon: GitCompareArrows },
  { href: '/app/liquidity-flows', label: 'Liquidity Flows', icon: ArrowLeftRight },
  { href: '/app/research', label: 'Research Reports', icon: FileText },
];

const INFO_ITEMS: NavItem[] = [
  { href: '/app/methodology', label: 'Methodology', icon: BookOpen },
  { href: '/app/data-coverage', label: 'Data Coverage', icon: Database },
];

function isActive(href: string, pathname: string): boolean {
  if (href === '/app') {
    return pathname === '/app';
  }
  return pathname === href || pathname.startsWith(`${href}/`);
}

export function SidebarNav({ onNavigate }: { onNavigate?: () => void }) {
  const pathname = usePathname();
  const sync = useSyncStatusQuery();
  const feeds = sync.data?.freshness ?? [];
  const hasUnavailable = feeds.some((f) => f.status === 'unavailable');
  const hasStale = feeds.some((f) => f.status === 'stale');
  const infraDot =
    sync.isError || hasUnavailable
      ? 'bg-border-strong'
      : hasStale
        ? 'bg-warning'
        : 'bg-success';
  const infraLabel = sync.isLoading
    ? 'Checking…'
    : sync.isError || hasUnavailable
      ? 'Degraded'
      : hasStale
        ? 'Stale Feeds'
        : 'Healthy';

  return (
    <div className="flex h-full w-full flex-col bg-background">
      {/* Brand + Subtitle + Network pill */}
      <div className="px-5 pt-5 pb-4">
        <BrandLockup href="/app" label="PoolTrace overview" onClick={onNavigate} />
        <p className="mt-1.5 text-[11px] font-medium text-muted">
          Solana Liquidity Intelligence
        </p>
        <div className="mt-3 inline-flex items-center gap-1.5 rounded-full bg-surface px-2.5 py-1 text-[11px] font-medium text-ink-secondary">
          <span className="size-1.5 rounded-full bg-accent" aria-hidden="true" />
          Solana
        </div>
      </div>

      {/* Grouped Navigation */}
      <nav className="flex-1 space-y-5 overflow-y-auto px-3 py-2" aria-label="Primary">
        <div>
          <p className="px-3 pb-1.5 text-[10px] font-semibold tracking-[0.08em] text-muted uppercase">
            Workspace
          </p>
          <div className="flex flex-col gap-0.5">
            {WORKSPACE_ITEMS.map((item) => {
              const active = isActive(item.href, pathname);
              const Icon = item.icon;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={onNavigate}
                  aria-current={active ? 'page' : undefined}
                  className={`flex h-9 items-center gap-2.5 rounded-xl px-3 text-[13.5px] font-medium transition-colors duration-150 ${
                    active
                      ? 'bg-accent-soft text-accent'
                      : 'text-ink-secondary hover:bg-surface hover:text-ink'
                  }`}
                >
                  <Icon className="size-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                  <span className="truncate">{item.label}</span>
                </Link>
              );
            })}
          </div>
        </div>

        <div>
          <p className="px-3 pb-1.5 text-[10px] font-semibold tracking-[0.08em] text-muted uppercase">
            Information
          </p>
          <div className="flex flex-col gap-0.5">
            {INFO_ITEMS.map((item) => {
              const active = isActive(item.href, pathname);
              const Icon = item.icon;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={onNavigate}
                  aria-current={active ? 'page' : undefined}
                  className={`flex h-9 items-center gap-2.5 rounded-xl px-3 text-[13.5px] font-medium transition-colors duration-150 ${
                    active
                      ? 'bg-accent-soft text-accent'
                      : 'text-ink-secondary hover:bg-surface hover:text-ink'
                  }`}
                >
                  <Icon className="size-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                  <span className="truncate">{item.label}</span>
                </Link>
              );
            })}
          </div>
        </div>

        <div>
          <p className="px-3 pb-1.5 text-[10px] font-semibold tracking-[0.08em] text-muted uppercase">
            System
          </p>
          <Link
            href="/app/data-coverage#system-status"
            onClick={onNavigate}
            className="flex items-center justify-between gap-2 rounded-xl bg-surface px-3 py-2 text-[12px] font-medium text-ink-secondary transition-colors hover:bg-surface-tint hover:text-ink"
          >
            <span className="truncate">Data Infrastructure</span>
            <span className="inline-flex shrink-0 items-center gap-1.5 text-[11px] text-muted">
              <span className={`size-1.5 rounded-full ${infraDot}`} aria-hidden="true" />
              {infraLabel}
            </span>
          </Link>
        </div>
      </nav>

      {/* Attribution & Public Site */}
      <div className="px-5 pt-3 pb-5">
        <Link
          href="/"
          onClick={onNavigate}
          className="text-[12px] font-medium text-muted transition-colors hover:text-ink"
        >
          Public Site
        </Link>
        <p className="mt-2 text-[11px] leading-4 text-muted">
          Powered by{' '}
          <a
            href="https://www.coingecko.com/en/api"
            target="_blank"
            rel="noreferrer"
            className="text-ink-secondary underline-offset-2 hover:text-ink hover:underline"
          >
            CoinGecko API
          </a>
          . Research only — not investment advice.
        </p>
      </div>
    </div>
  );
}
