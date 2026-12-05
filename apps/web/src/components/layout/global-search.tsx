'use client';

import { Search } from 'lucide-react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useCallback, useEffect, useRef, useState } from 'react';

export function GlobalSearch({
  placeholder = 'Search pools',
  size = 'sm',
}: {
  placeholder?: string;
  size?: 'sm' | 'md';
} = {}) {
  const pathname = usePathname();
  const router = useRouter();
  const params = useSearchParams();
  const urlSearch = params.get('search') ?? '';
  const [draft, setDraft] = useState(urlSearch);
  const inputRef = useRef<HTMLInputElement>(null);
  const lastCommitted = useRef(urlSearch);

  useEffect(() => {
    if (urlSearch !== lastCommitted.current) {
      lastCommitted.current = urlSearch;
      setDraft(urlSearch);
    }
  }, [urlSearch]);

  const commit = useCallback(
    (value: string) => {
      const trimmed = value.trim();
      const onExplorer = pathname === '/app/pools';
      const current = params.get('search') ?? '';
      if (onExplorer && current === trimmed) {
        setDraft(trimmed);
        return;
      }
      const next = new URLSearchParams(onExplorer ? params.toString() : '');
      if (trimmed) {
        next.set('search', trimmed);
      } else {
        next.delete('search');
      }
      next.delete('page');
      lastCommitted.current = trimmed;
      setDraft(trimmed);
      const query = next.toString();
      router.replace(query.length > 0 ? `/app/pools?${query}` : '/app/pools', {
        scroll: false,
      });
    },
    [params, pathname, router],
  );

  useEffect(() => {
    if (pathname !== '/app/pools') {
      return;
    }
    const current = params.get('search') ?? '';
    if (draft.trim() === current) {
      return;
    }
    const handle = window.setTimeout(() => commit(draft), 280);
    return () => window.clearTimeout(handle);
  }, [commit, draft, params, pathname]);

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.key !== '/' || event.metaKey || event.ctrlKey || event.altKey) {
        return;
      }
      const target = event.target;
      if (
        target instanceof HTMLElement &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.isContentEditable)
      ) {
        return;
      }
      event.preventDefault();
      inputRef.current?.focus();
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  return (
    <form
      role="search"
      className="relative"
      onSubmit={(event) => {
        event.preventDefault();
        commit(draft);
      }}
    >
      <Search
        className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-faint"
        aria-hidden="true"
      />
      <input
        ref={inputRef}
        type="text"
        value={draft}
        onChange={(event) => setDraft(event.target.value)}
        placeholder={placeholder}
        aria-label="Search pools by token pair, symbol or address"
        aria-keyshortcuts="/"
        className={`w-full rounded-md border border-border bg-surface pr-8 pl-8 text-[13px] text-ink placeholder:text-faint ${size === 'md' ? 'h-9' : 'h-8'}`}
      />
      {draft.length === 0 ? (
        <kbd className="pointer-events-none absolute top-1/2 right-2 hidden -translate-y-1/2 rounded border border-border bg-background px-1 font-mono text-[10px] text-muted sm:inline">
          /
        </kbd>
      ) : null}
    </form>
  );
}
