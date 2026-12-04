'use client';

import { Moon, Sun } from 'lucide-react';
import { THEME_STORAGE_KEY } from './theme-script';

export function ThemeToggle({ className = '' }: { className?: string }) {
  return (
    <button
      type="button"
      aria-label="Toggle color theme"
      className={`relative flex size-8 items-center justify-center rounded-md text-ink-secondary hover:bg-surface hover:text-ink ${className}`}
      onClick={() => {
        const root = document.documentElement;
        const next = root.classList.contains('dark') ? 'light' : 'dark';
        root.classList.toggle('dark', next === 'dark');
        root.style.colorScheme = next;
        try {
          localStorage.setItem(THEME_STORAGE_KEY, next);
        } catch {
          /* Private browsing can reject storage; the class still updates. */
        }
      }}
    >
      <Sun className="hidden size-4 dark:block" strokeWidth={1.75} aria-hidden="true" />
      <Moon className="size-4 dark:hidden" strokeWidth={1.75} aria-hidden="true" />
    </button>
  );
}
