import Link from 'next/link';
import type { ReactNode } from 'react';

const primaryClass =
  'inline-flex h-10 items-center justify-center rounded-md bg-accent px-4 text-[14px] font-medium text-on-accent hover:bg-accent-hover';
const secondaryClass =
  'inline-flex h-10 items-center justify-center rounded-md border border-border bg-background px-4 text-[14px] font-medium text-ink hover:bg-surface';

export function PrimaryLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Link href={href} className={primaryClass}>
      {children}
    </Link>
  );
}

export function SecondaryLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Link href={href} className={secondaryClass}>
      {children}
    </Link>
  );
}
