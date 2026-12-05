import type { PoolDetailDto } from '@pooltrace/contracts';
import { ExternalLink } from 'lucide-react';
import Link from 'next/link';
import { formatAgeDays, formatUtcTimestamp, solanaAccountExplorerUrl } from '../../lib/formatters';
import { poolPairLabel } from '../../lib/pools';
import { CopyButton } from '../ui/copy-button';
import { Freshness } from '../ui/freshness';
import { StatusBadge } from '../ui/status-badge';

/** Pool identity: pair, status, DEX, creation date and age, address, and when it was last observed. */
export function PoolHeader({ pool }: { pool: PoolDetailDto }) {
  return (
    <div className="flex flex-wrap items-start justify-between gap-4">
      <div className="min-w-0">
        <Link href="/app/pools" className="text-[12px] text-muted hover:text-ink">
          Pools
        </Link>
        <div className="mt-2 flex flex-wrap items-center gap-2.5">
          <h1 className="text-[22px] font-medium tracking-[-0.02em] text-ink [unicode-bidi:isolate]">
            {poolPairLabel(pool)}
          </h1>
          <StatusBadge status={pool.activityStatus} />
        </div>
        <p className="mt-1 text-[13px] text-ink-secondary">
          {pool.dexName ?? pool.dexId}
          <Dot />
          Created {formatUtcTimestamp(pool.poolCreatedAt)}
          {pool.ageDays !== null ? (
            <>
              <Dot />
              {formatAgeDays(pool.ageDays)} old
            </>
          ) : null}
        </p>
        <div className="mt-2 flex flex-wrap items-center gap-1">
          <code className="max-w-full overflow-x-auto font-mono text-[12px] text-muted">{pool.address}</code>
          <CopyButton value={pool.address} label="Copy" />
          <a
            href={solanaAccountExplorerUrl(pool.address)}
            target="_blank"
            rel="noreferrer"
            className="inline-flex h-6 items-center gap-1 rounded-md px-1.5 text-[12px] font-medium text-muted hover:bg-surface hover:text-ink"
          >
            Solscan
            <ExternalLink className="size-3" aria-hidden="true" />
          </a>
        </div>
      </div>
      <Freshness observedAt={pool.latestSnapshot?.observedAt ?? pool.lastSeenAt} label="Latest observation" />
    </div>
  );
}

function Dot() {
  return (
    <span className="px-1.5 text-faint" aria-hidden="true">
      ·
    </span>
  );
}
