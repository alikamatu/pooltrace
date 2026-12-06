'use client';

import { Check, Menu, Share2, X } from 'lucide-react';
import { usePathname } from 'next/navigation';
import { Suspense, useEffect, useState, type ReactNode } from 'react';
import { PoolsLink } from '../pools/pools-link';
import { ThemeToggle } from '../theme/theme-toggle';
import { AttributionFooter } from './attribution-footer';
import { GlobalSearch } from './global-search';
import { SidebarNav } from './sidebar-nav';
import { SyncIndicator } from './sync-indicator';

function sectionLabel(pathname: string): { title: string; crumb?: string } {
  if (pathname === '/app') {
    return { title: 'Overview' };
  }
  if (pathname.startsWith('/app/pools/')) {
    return { title: 'Pool Detail', crumb: 'Pool Explorer' };
  }
  if (pathname.startsWith('/app/pools')) {
    return { title: 'Pool Explorer' };
  }
  if (pathname.startsWith('/app/lifecycle')) {
    return { title: 'Lifecycle Intelligence' };
  }
  if (pathname.startsWith('/app/dex-comparison')) {
    return { title: 'DEX Comparison' };
  }
  if (pathname.startsWith('/app/liquidity-flows')) {
    return { title: 'Liquidity Flows' };
  }
  if (pathname.startsWith('/app/research')) {
    return { title: 'Research Reports' };
  }
  if (pathname.startsWith('/app/data-coverage')) {
    return { title: 'Data Coverage' };
  }
  if (pathname.startsWith('/app/analytics')) {
    return { title: 'Analytics' };
  }
  if (pathname.startsWith('/app/methodology')) {
    return { title: 'Methodology' };
  }
  return { title: 'PoolTrace' };
}

export function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const section = sectionLabel(pathname);

  useEffect(() => {
    setOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!open) {
      return;
    }
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    function onKey(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setOpen(false);
      }
    }
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = previous;
      window.removeEventListener('keydown', onKey);
    };
  }, [open]);

  return (
    <div className="flex min-h-screen bg-surface text-ink">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:absolute focus:top-3 focus:left-3 focus:z-50 focus:rounded-full focus:bg-background focus:px-4 focus:py-2 focus:text-[13px] shadow-card"
      >
        Skip to content
      </a>
      <aside className="sticky top-0 hidden h-screen w-[240px] shrink-0 bg-background lg:block">
        <SidebarNav />
      </aside>
      {open ? (
        <div className="fixed inset-0 z-40 lg:hidden">
          <button
            type="button"
            className="absolute inset-0 bg-black/25 backdrop-blur-xs"
            aria-label="Close navigation"
            onClick={() => setOpen(false)}
          />
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Navigation"
            className="relative h-full w-[264px] bg-background shadow-float"
          >
            <SidebarNav onNavigate={() => setOpen(false)} />
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label="Close navigation"
              className="absolute top-4 right-3 flex size-8 items-center justify-center rounded-md text-muted hover:bg-background hover:text-ink"
            >
              <X className="size-4" aria-hidden="true" />
            </button>
          </div>
        </div>
      ) : null}

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-20 flex flex-wrap items-center gap-x-2 gap-y-2 bg-surface/85 px-4 py-2.5 backdrop-blur-xl sm:h-14 sm:flex-nowrap sm:px-6 sm:py-0">
          <button
            type="button"
            className="flex size-8 items-center justify-center rounded-md text-ink-secondary hover:bg-surface lg:hidden"
            aria-label="Open navigation"
            aria-expanded={open}
            onClick={() => setOpen(true)}
          >
            <Menu className="size-4" aria-hidden="true" />
          </button>
          <div className="min-w-0 flex-1 sm:flex-none">
            {section.crumb ? (
              <p className="flex items-center gap-1.5 truncate text-[13px]">
                <PoolsLink className="text-muted hover:text-ink">{section.crumb}</PoolsLink>
                <span className="text-faint" aria-hidden="true">
                  /
                </span>
                <span className="font-medium text-ink">{section.title}</span>
              </p>
            ) : (
              <p className="truncate text-[13px] font-medium text-ink">{section.title}</p>
            )}
          </div>
          {pathname === '/app/pools' ? (
            // The explorer has its own search box; one per page.
            <div className="hidden sm:ml-auto sm:block" />
          ) : (
            <div className="order-3 w-full sm:order-none sm:ml-auto sm:w-[260px]">
              <Suspense
                fallback={
                  <div className="h-8 rounded-md border border-border bg-surface" />
                }
              >
                <GlobalSearch />
              </Suspense>
            </div>
          )}
          <SyncIndicator className="order-2 sm:order-none" />
          <ShareUrlButton className="order-2 sm:order-none" />
          <ThemeToggle className="order-2 sm:order-none" />
          <span className="hidden shrink-0 rounded-full bg-surface-raised px-2.5 py-1 text-[11px] font-medium text-muted shadow-card sm:inline-block">
            Solana
          </span>
        </header>
        <main id="main" tabIndex={-1} className="flex-1 px-4 py-6 outline-none sm:px-6 lg:px-8">
          {children}
        </main>
        <AttributionFooter />
      </div>
    </div>
  );
}

function ShareUrlButton({ className = '' }: { className?: string }) {
  const [copied, setCopied] = useState(false);

  async function handleShare() {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard unavailable in restricted context
    }
  }

  return (
    <button
      type="button"
      onClick={() => void handleShare()}
      aria-label={copied ? 'URL copied' : 'Copy shareable page link'}
      title={copied ? 'Copied link' : 'Share page link'}
      className={`inline-flex h-8 items-center gap-1.5 rounded-full bg-surface-raised px-2.5 text-[12px] font-medium text-ink-secondary shadow-card transition-colors hover:text-ink ${className}`}
    >
      {copied ? (
        <>
          <Check className="size-3.5 text-success" aria-hidden="true" />
          <span className="hidden md:inline">Copied</span>
        </>
      ) : (
        <>
          <Share2 className="size-3.5" aria-hidden="true" />
          <span className="hidden md:inline">Share</span>
        </>
      )}
    </button>
  );
}
