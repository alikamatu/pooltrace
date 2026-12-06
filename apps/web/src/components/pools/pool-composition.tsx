'use client';

import type { PoolDetailDto, TokenSummary } from '@pooltrace/contracts';
import { useState } from 'react';
import { formatCount, formatUsd, formatUsdCompact, formatUtcTimestamp, truncateAddress } from '../../lib/formatters';
import { displayLabel } from '../../lib/pools';
import { CopyButton } from '../ui/copy-button';
import { Panel } from '../ui/data-state';

/** Token pair, how the reserve splits between the two sides, and pool-level market facts. */
export function PoolComposition({ pool }: { pool: PoolDetailDto }) {
  const c = pool.composition;
  const baseUsd = c?.baseTokenLiquidityUsd != null ? Number(c.baseTokenLiquidityUsd) : null;
  const quoteUsd = c?.quoteTokenLiquidityUsd != null ? Number(c.quoteTokenLiquidityUsd) : null;
  const split =
    baseUsd !== null && quoteUsd !== null && Number.isFinite(baseUsd) && Number.isFinite(quoteUsd) && baseUsd + quoteUsd > 0
      ? (baseUsd / (baseUsd + quoteUsd)) * 100
      : null;

  return (
    <Panel
      title="Reserve and token composition"
      description={
        c?.compositionObservedAt
          ? `Token balances in the pool, observed ${formatUtcTimestamp(c.compositionObservedAt)}.`
          : 'Base and quote tokens with their latest observed prices. Balances have not been observed for this pool.'
      }
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <TokenCard
          role="Base"
          token={pool.baseToken}
          priceUsd={pool.latestSnapshot?.baseTokenPriceUsd}
          balance={c?.baseTokenBalance}
          liquidityUsd={c?.baseTokenLiquidityUsd}
        />
        <TokenCard
          role="Quote"
          token={pool.quoteToken}
          priceUsd={pool.latestSnapshot?.quoteTokenPriceUsd}
          balance={c?.quoteTokenBalance}
          liquidityUsd={c?.quoteTokenLiquidityUsd}
        />
      </div>

      {split !== null && baseUsd !== null && quoteUsd !== null ? (
        <div className="mt-4">
          <div className="flex flex-wrap justify-between gap-2 text-[11px] text-muted">
            <span>
              Base side {split.toFixed(1)}% ({formatUsdCompact(baseUsd)} / {formatUsdCompact(baseUsd + quoteUsd)})
            </span>
            <span>
              Quote side {(100 - split).toFixed(1)}% ({formatUsdCompact(quoteUsd)})
            </span>
          </div>
          <div
            className="mt-1 flex h-2 overflow-hidden rounded-full bg-surface"
            role="img"
            aria-label={`Reserve split: base ${split.toFixed(1)}%, quote ${(100 - split).toFixed(1)}%`}
          >
            <span className="h-full bg-[var(--series-1)]" style={{ width: `${split}%` }} />
            <span className="h-full w-0.5 bg-surface-raised" aria-hidden="true" />
            <span className="h-full flex-1 bg-[var(--series-2)]" />
          </div>
        </div>
      ) : null}

      <dl className="mt-4 grid grid-cols-2 gap-3 border-t border-border pt-4 text-[12px] sm:grid-cols-4">
        <Fact label="Total reserve" value={formatUsd(pool.latestSnapshot?.reserveUsd)} />
        <Fact label="FDV" value={formatUsd(pool.latestSnapshot?.fdvUsd)} />
        <Fact
          label="Locked LP"
          value={c?.lockedLiquidityPct != null ? `${Number(c.lockedLiquidityPct).toFixed(1)}%` : '—'}
        />
        <Fact label="Unique traders 24h" value={formatCount(c?.uniqueTraders24h)} />
      </dl>
    </Panel>
  );
}

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-[11px] font-medium uppercase tracking-[0.04em] text-muted">{label}</dt>
      <dd className="mt-1 font-mono tabular-nums text-ink">{value}</dd>
    </div>
  );
}

function TokenCard({
  role,
  token,
  priceUsd,
  balance,
  liquidityUsd,
}: {
  role: string;
  token: TokenSummary | null;
  priceUsd: string | null | undefined;
  balance?: string | null;
  liquidityUsd?: string | null;
}) {
  return (
    <div className="rounded-xl bg-surface px-4 py-3.5">
      <p className="text-[11px] font-semibold uppercase tracking-[0.06em] text-muted">{role}</p>
      <div className="mt-2 flex items-center gap-2.5">
        <TokenMark token={token} />
        <div className="min-w-0">
          <p className="truncate text-[15px] font-medium text-ink [unicode-bidi:isolate]">
            {displayLabel(token?.symbol) ?? '—'}
          </p>
          <p className="truncate text-[12px] text-muted [unicode-bidi:isolate]">{displayLabel(token?.name) ?? '—'}</p>
        </div>
      </div>
      <dl className="mt-3 grid grid-cols-2 gap-2 font-mono text-[12px] tabular-nums">
        <div>
          <dt className="font-sans text-[11px] text-muted">Price</dt>
          <dd className="text-ink">{formatUsd(priceUsd)}</dd>
        </div>
        <div>
          <dt className="font-sans text-[11px] text-muted">In pool</dt>
          <dd className="text-ink">{formatUsd(liquidityUsd)}</dd>
        </div>
      </dl>
      {balance != null ? (
        <p className="mt-1 truncate font-mono text-[11px] tabular-nums text-muted">
          Balance {new Intl.NumberFormat('en-US', { maximumSignificantDigits: 8 }).format(Number(balance))}
        </p>
      ) : null}
      <div className="mt-1 flex flex-wrap items-center gap-1">
        <span className="font-mono text-[12px] text-muted">{token ? truncateAddress(token.address, 6) : '—'}</span>
        {token ? <CopyButton value={token.address} label="Copy" /> : null}
      </div>
    </div>
  );
}

function TokenMark({ token }: { token: TokenSummary | null }) {
  const [failed, setFailed] = useState(false);
  const symbol = displayLabel(token?.symbol)?.slice(0, 1) ?? '?';
  if (!token?.imageUrl || failed) {
    return (
      <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-surface text-[11px] font-medium text-muted">
        {symbol}
      </span>
    );
  }
  return (
    // Token logos come from arbitrary hosts, so next/image's allow-list does not fit.
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={token.imageUrl}
      alt=""
      width={28}
      height={28}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className="size-7 shrink-0 rounded-full bg-surface object-cover"
    />
  );
}
