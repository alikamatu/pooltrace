import { ArrowRight } from 'lucide-react';
import Link from 'next/link';
import type { ReactNode } from 'react';

const primaryClass =
  'group inline-flex h-12 items-center justify-center gap-2 rounded-full bg-accent px-6 text-[15px] font-medium text-on-accent shadow-[0_8px_24px_-10px_rgba(108,71,255,0.6)] transition-all duration-300 ease-out hover:-translate-y-0.5 hover:bg-accent-hover hover:shadow-[0_14px_30px_-10px_rgba(108,71,255,0.72)] active:translate-y-0';

const secondaryClass =
  'group inline-flex h-12 items-center justify-center gap-2 rounded-full bg-surface px-6 text-[15px] font-medium text-ink transition-all duration-300 ease-out hover:-translate-y-0.5 hover:bg-surface-tint active:translate-y-0';

export function PrimaryLink({
  href,
  children,
  arrow = true,
}: {
  href: string;
  children: ReactNode;
  arrow?: boolean;
}) {
  return (
    <Link href={href} className={primaryClass}>
      <span>{children}</span>
      {arrow ? (
        <ArrowRight
          className="size-4 transition-transform duration-300 ease-out group-hover:translate-x-0.5"
          aria-hidden="true"
        />
      ) : null}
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
