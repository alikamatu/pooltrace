'use client';

import Link from 'next/link';
import { useEffect, useState, type ReactNode } from 'react';
import { poolsExplorerHref } from '../../lib/pools-return';

/**
 * Link back to the pool explorer. The first render is the plain explorer so
 * the server and browser match; after mount it restores this tab's filters.
 */
export function PoolsLink({ className, children }: { className?: string; children: ReactNode }) {
  const [href, setHref] = useState('/app/pools');

  useEffect(() => {
    setHref(poolsExplorerHref());
  }, []);

  return (
    <Link href={href} className={className}>
      {children}
    </Link>
  );
}
