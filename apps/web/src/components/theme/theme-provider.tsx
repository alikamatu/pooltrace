'use client';

import { useEffect, type ReactNode } from 'react';
import { THEME_STORAGE_KEY } from './theme-script';

function applyStoredTheme() {
  let stored: string | null = null;
  try {
    stored = localStorage.getItem(THEME_STORAGE_KEY);
  } catch {
    stored = null;
  }
  const systemDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
  const dark = stored === 'dark' || (stored !== 'light' && systemDark);
  document.documentElement.classList.toggle('dark', dark);
  document.documentElement.style.colorScheme = dark ? 'dark' : 'light';
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  useEffect(() => {
    applyStoredTheme();
    const media = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = () => applyStoredTheme();
    media.addEventListener('change', onChange);
    window.addEventListener('storage', onChange);
    return () => {
      media.removeEventListener('change', onChange);
      window.removeEventListener('storage', onChange);
    };
  }, []);

  return children;
}
