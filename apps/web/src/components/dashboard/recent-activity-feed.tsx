'use client';

import type { RecentActivityItem } from '@pooltrace/contracts';
import { ArrowDownRight, ArrowUpRight, ExternalLink, Sparkles } from 'lucide-react';
import Link from 'next/link';
import {
  formatRelativeTime,
  formatUsd,
  formatUtcTimestamp,
  solanaTxExplorerUrl,
  truncateAddress,
} from '../../lib/formatters';
import { displayLabel } from '../../lib/pools';
import { dexColor, type DexSeries } from '../charts/dex-series';

const KIND = {
  pool_created: { label: 'Pool created', Icon: Sparkles, iconClass: 'text-ink-secondary' },
  lp_add: { label: 'Liquidity added', Icon: ArrowUpRight, iconClass: 'text-flow-add' },
  lp_remove: { label: 'Liquidity removed', Icon: ArrowDownRight, iconClass: 'text-flow-remove' },
} as const;

export function RecentActivityFeed({
  items,
  network,
  series,
}: {
  items: RecentActivityItem[];
  network: string;
  series: DexSeries[];
}) {
  return (
    <ul className="grid grid-cols-1 lg:grid-cols-2 lg:gap-x-6 lg:px-4">
      {items.map((item, i) => {
        const kind = KIND[item.kind];
        const href = `/app/pools/${encodeURIComponent(network)}/${encodeURIComponent(item.poolAddress)}`;
        return (
          <li
            key={`${item.kind}-${item.poolAddress}-${item.at}-${i}`}
            className="flex items-start gap-3 border-b border-border px-4 py-2.5 last:border-b-0 lg:px-0 lg:[&:nth-last-child(2):nth-child(odd)]:border-b-0"
          >
            <span className="mt-0.5 grid size-6 shrink-0 place-items-center rounded-md border border-border bg-surface">
              <kind.Icon className={`size-3.5 ${kind.iconClass}`} aria-hidden />
            </span>
            <div className="min-w-0 flex-1">
              <div className="flex items-baseline justify-between gap-3">
                <Link href={href} className="truncate text-[13px] font-medium text-ink hover:underline">
                  {displayLabel(item.poolName) ?? truncateAddress(item.poolAddress)}
                </Link>
                <span className="shrink-0 font-mono text-[13px] tabular-nums text-ink">
                  {item.kind === 'pool_created' ? '' : item.usd === null ? 'No USD value' : formatUsd(item.usd)}
                </span>
              </div>
              <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[12px] text-muted">
                <span>{kind.label}</span>
                <span aria-hidden>·</span>
                <span className="flex items-center gap-1">
                  <span className="size-1.5 rounded-full" style={{ background: dexColor(series, item.dexId) }} aria-hidden />
                  {item.dexName}
                </span>
                <span aria-hidden>·</span>
                <time dateTime={item.at} title={formatUtcTimestamp(item.at)}>
                  {formatRelativeTime(item.at)}
                </time>
                {item.priceCheck && item.priceCheck !== 'ok' && item.usd !== null ? (
                  <span className="rounded border border-border px-1 text-[10px]" title="Provider USD value failed a price check; shown at a re-derived value">
                    Repriced
                  </span>
                ) : null}
                {item.txHash ? (
                  <a
                    href={solanaTxExplorerUrl(item.txHash)}
                    target="_blank"
                    rel="noreferrer"
                    className="ml-auto flex items-center gap-1 hover:text-ink"
                    aria-label="View transaction on Solscan"
                  >
                    Tx <ExternalLink className="size-3" aria-hidden />
                  </a>
                ) : null}
              </div>
            </div>
          </li>
        );
      })}
    </ul>
  );
}
