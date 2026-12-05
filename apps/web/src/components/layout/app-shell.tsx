'use client';

import { Menu, X } from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Suspense, useEffect, useState, type ReactNode } from 'react';
import { ThemeToggle } from '../theme/theme-toggle';
import { GlobalSearch } from './global-search';
import { SidebarNav } from './sidebar-nav';
import { SyncIndicator } from './sync-indicator';

function sectionLabel(pathname: string): { title: string; crumb?: string } {
  if (pathname === '/app') {
    return { title: 'Overview' };
  }
  if (pathname.startsWith('/app/pools/')) {
    return { title: 'Detail', crumb: 'Pools' };
  }
  if (pathname.startsWith('/app/pools')) {
    return { title: 'Pools' };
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
    <div className="flex min-h-screen bg-background text-ink">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:absolute focus:top-3 focus:left-3 focus:z-50 focus:rounded-md focus:bg-background focus:px-3 focus:py-2 focus:text-[13px]"
      >
        Skip to content
      </a>
      <aside className="sticky top-0 hidden h-screen w-[232px] shrink-0 border-r border-border lg:block">
        <SidebarNav />
      </aside>
      {open ? (
        <div className="fixed inset-0 z-40 lg:hidden">
          <button
            type="button"
            className="absolute inset-0 bg-black/20"
            aria-label="Close navigation"
            onClick={() => setOpen(false)}
          />
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Navigation"
            className="relative h-full w-[260px] border-r border-border"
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
        <header className="sticky top-0 z-20 flex flex-wrap items-center gap-x-2 gap-y-2 border-b border-border bg-background px-3 py-2 sm:h-12 sm:flex-nowrap sm:px-5 sm:py-0">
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
                <Link href="/app/pools" className="text-muted hover:text-ink">
                  {section.crumb}
                </Link>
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
          <SyncIndicator className="hidden md:flex" />
          <ThemeToggle className="order-2 sm:order-none" />
          <span className="order-2 shrink-0 rounded-md border border-border px-2 py-1 text-[11px] font-medium text-muted sm:order-none">
            Solana
          </span>
        </header>
        <main id="main" tabIndex={-1} className="flex-1 px-4 py-5 outline-none sm:px-6">
          {children}
        </main>
      </div>
    </div>
  );
}
