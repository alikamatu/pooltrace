'use client';

import type { OhlcvTimeframe } from '@pooltrace/contracts';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import {
  poolOhlcvKey,
  useMethodologyQuery,
  usePoolDetailQuery,
  usePoolEventsQuery,
  usePoolOhlcvQuery,
} from '../../hooks/use-pooltrace-queries';
import { ApiStatusError, poolTraceApi } from '../../lib/api-client';
import { errorMessage } from '../../lib/errors';
import {
  formatCount,
  formatRelativeTime,
  formatUsd,
  formatUtcTimestamp,
  solanaTxExplorerUrl,
  truncateAddress,
} from '../../lib/formatters';
import { ChartSkeleton, EmptyState, ErrorNotice, Panel, StaleNotice } from '../ui/data-state';
import { LiquidityEventTable } from './liquidity-event-table';
import { PoolComposition } from './pool-composition';
import { PoolDataCoverage } from './pool-data-coverage';
import { PoolHeader } from './pool-header';
import { DEFAULT_RANGE, PoolOhlcvChart } from './pool-ohlcv-chart';
import { PoolSnapshotHistory } from './pool-snapshot-history';
import { PoolActivityAssessment, PoolStatistics, PoolStatisticsSkeleton } from './pool-statistics';
import { PoolsLink } from './pools-link';

const EVENTS_PER_PAGE = 25;

const DETAIL_TABS = [
  { id: 'overview', label: 'Overview' },
  { id: 'market', label: 'Market History' },
  { id: 'events', label: 'Liquidity Events' },
  { id: 'transactions', label: 'Transactions' },
  { id: 'about', label: 'About & Data' },
] as const;

type DetailTab = (typeof DETAIL_TABS)[number]['id'];

/**
 * Contextual pool investigation page with five focused tabs:
 * Overview, Market History, Liquidity Events, Transactions, and About & Data.
 */
export function PoolDetailView({ network, address }: { network: string; address: string }) {
  const [activeTab, setActiveTab] = useState<DetailTab>('overview');
  const [chosenTimeframe, setTimeframe] = useState<OhlcvTimeframe | null>(null);
  const [chosenRange, setRange] = useState<number | null>(null);
  const [eventsPage, setEventsPage] = useState(1);
  const queryClient = useQueryClient();
  const detailQuery = usePoolDetailQuery(network, address);
  const methodology = useMethodologyQuery();
  const eventsQuery = usePoolEventsQuery(network, address, eventsPage, EVENTS_PER_PAGE);
  const ageDays = detailQuery.data?.ageDays ?? null;
  const timeframe: OhlcvTimeframe = chosenTimeframe ?? (ageDays !== null && ageDays < 7 ? 'hour' : 'day');
  const range = chosenRange ?? DEFAULT_RANGE[timeframe];
  const ohlcvQuery = usePoolOhlcvQuery(network, address, timeframe, range, detailQuery.isSuccess);
  const fetchCandles = useMutation({
    mutationFn: ({ tf, limit }: { tf: OhlcvTimeframe; limit: number }) =>
      poolTraceApi.getPoolOhlcv(network, address, tf, limit, true),
    onSuccess: (data, { tf, limit }) => {
      queryClient.setQueryData(poolOhlcvKey(network, address, tf, limit), data);
      void queryClient.invalidateQueries({ queryKey: ['pool-detail', network, address] });
    },
  });

  if (detailQuery.isLoading) {
    return <DetailSkeleton />;
  }

  if (detailQuery.isError || !detailQuery.data) {
    const notFound = detailQuery.error instanceof ApiStatusError && detailQuery.error.status === 404;
    return (
      <div className="space-y-5">
        <PoolsLink className="text-[12px] text-muted hover:text-ink">Pool Explorer</PoolsLink>
        <div>
          <h1 className="text-[28px] font-semibold tracking-[-0.03em] text-ink">
            {notFound ? 'Pool Not Tracked' : 'Pool Unavailable'}
          </h1>
          <p className="mt-1 break-all font-mono text-[12px] text-muted">{address}</p>
        </div>
        {notFound ? (
          <Panel title="Not in PoolTrace" description="Only pools found by discovery sync have a detail page.">
            <EmptyState
              compact
              title="PoolTrace does not track a pool at this address"
              description="Check the address, or search the explorer by token pair."
            />
            <div className="-mt-4 flex justify-center pb-6">
              <PoolsLink className="inline-flex h-9 items-center rounded-full bg-surface px-4 text-[13px] font-medium text-ink hover:bg-surface-tint">
                Open Pool Explorer
              </PoolsLink>
            </div>
          </Panel>
        ) : (
          <ErrorNotice
            title="Unable to load this pool"
            detail={errorMessage(detailQuery.error, 'Unable to load pool details.')}
            onRetry={() => void detailQuery.refetch()}
          />
        )}
      </div>
    );
  }

  const pool = detailQuery.data;
  const snapStatus = pool.analytics.snapshot.status;
  const snapObservedAt = pool.analytics.snapshot.latestObservedAt;
  const latest = pool.latestSnapshot;
  const buys = latest?.buyCount24h ?? null;
  const sells = latest?.sellCount24h ?? null;
  const totalTx = buys !== null && sells !== null ? buys + sells : null;
  const buyPct = totalTx && totalTx > 0 && buys !== null ? (buys / totalTx) * 100 : null;

  return (
    <div className="space-y-5">
      <PoolHeader pool={pool} />

      {snapStatus === 'stale' || snapStatus === 'expired' || snapStatus === 'missing' ? (
        <StaleNotice
          title={
            snapStatus === 'missing'
              ? 'Snapshot data unavailable'
              : snapStatus === 'expired'
                ? 'Latest snapshot is expired'
                : 'Latest snapshot is stale'
          }
          detail={
            snapStatus === 'missing'
              ? 'No reserve or volume snapshot has been persisted for this pool yet.'
              : snapStatus === 'expired'
                ? `Last observed ${formatUtcTimestamp(snapObservedAt)} (${formatRelativeTime(snapObservedAt)}). Older than 24h, so activity classification is marked unclassifiable.`
                : `Last observed ${formatUtcTimestamp(snapObservedAt)} (${formatRelativeTime(snapObservedAt)}). Past the expected refresh window, though its 24h metrics still overlap the last 24 hours.`
          }
        />
      ) : null}

      <PoolStatistics pool={pool} />

      {/* Section tabs */}
      <div
        role="tablist"
        aria-label="Pool detail sections"
        className="inline-flex max-w-full gap-1 overflow-x-auto rounded-full bg-surface-raised p-1.5 shadow-card"
      >
        {DETAIL_TABS.map((tab) => {
          const selected = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={selected}
              onClick={() => setActiveTab(tab.id)}
              className={`h-8 shrink-0 rounded-full px-3.5 text-[13px] font-medium transition-colors ${
                selected
                  ? 'bg-accent text-on-accent'
                  : 'text-ink-secondary hover:bg-surface hover:text-ink'
              }`}
            >
              {tab.label}
              {tab.id === 'events' && pool.counts.liquidityEvents > 0 ? (
                <span className={`ml-1.5 font-mono text-[11px] ${selected ? 'opacity-90' : 'text-muted'}`}>
                  {formatCount(pool.counts.liquidityEvents)}
                </span>
              ) : null}
              {tab.id === 'market' && pool.counts.ohlcvCandles > 0 ? (
                <span className={`ml-1.5 font-mono text-[11px] ${selected ? 'opacity-90' : 'text-muted'}`}>
                  {formatCount(pool.counts.ohlcvCandles)}
                </span>
              ) : null}
            </button>
          );
        })}
      </div>

      {activeTab === 'overview' ? (
        <div className="space-y-5">
          <div className="grid gap-5 xl:grid-cols-2">
            <PoolActivityAssessment pool={pool} thresholds={methodology.data?.thresholds} />
            <PoolComposition pool={pool} />
          </div>
          <PoolOhlcvChart
            pool={pool}
            candles={ohlcvQuery.data?.data ?? []}
            timeframe={timeframe}
            onTimeframeChange={(tf) => {
              fetchCandles.reset();
              setTimeframe(tf);
              setRange(null);
            }}
            range={range}
            onRangeChange={setRange}
            loading={ohlcvQuery.isLoading}
            onFetch={() => fetchCandles.mutate({ tf: timeframe, limit: range })}
            fetching={fetchCandles.isPending}
            fetchError={fetchCandles.isError ? errorMessage(fetchCandles.error, 'CoinGecko request failed.') : null}
            error={ohlcvQuery.isError ? errorMessage(ohlcvQuery.error, 'Unable to load candles.') : null}
            onRetry={() => void ohlcvQuery.refetch()}
          />
        </div>
      ) : null}

      {activeTab === 'market' ? (
        <div className="space-y-5">
          <PoolOhlcvChart
            pool={pool}
            candles={ohlcvQuery.data?.data ?? []}
            timeframe={timeframe}
            onTimeframeChange={(tf) => {
              fetchCandles.reset();
              setTimeframe(tf);
              setRange(null);
            }}
            range={range}
            onRangeChange={setRange}
            loading={ohlcvQuery.isLoading}
            onFetch={() => fetchCandles.mutate({ tf: timeframe, limit: range })}
            fetching={fetchCandles.isPending}
            fetchError={fetchCandles.isError ? errorMessage(fetchCandles.error, 'CoinGecko request failed.') : null}
            error={ohlcvQuery.isError ? errorMessage(ohlcvQuery.error, 'Unable to load candles.') : null}
            onRetry={() => void ohlcvQuery.refetch()}
          />
          <PoolSnapshotHistory network={network} address={address} />
        </div>
      ) : null}

      {activeTab === 'events' ? (
        eventsQuery.isLoading ? (
          <Panel title="Liquidity Event History">
            <ChartSkeleton />
          </Panel>
        ) : eventsQuery.isError ? (
          <ErrorNotice
            title="Unable to load liquidity events"
            detail={errorMessage(eventsQuery.error, 'Event request failed.')}
            onRetry={() => void eventsQuery.refetch()}
          />
        ) : eventsQuery.data ? (
          <LiquidityEventTable
            pool={pool}
            events={eventsQuery.data}
            onPageChange={setEventsPage}
            fetching={eventsQuery.isPlaceholderData}
          />
        ) : null
      ) : null}

      {activeTab === 'transactions' ? (
        <div className="space-y-5">
          <Panel
            title="24h Trading Activity"
            description="Observed buy/sell counts and unique trader counts from the latest pool snapshot."
          >
            <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <div className="rounded-xl bg-surface p-4">
                <dt className="text-[11px] font-semibold uppercase tracking-[0.06em] text-muted">Buys (24h)</dt>
                <dd className="mt-1 font-mono text-[20px] font-semibold text-ink">{formatCount(buys)}</dd>
              </div>
              <div className="rounded-xl bg-surface p-4">
                <dt className="text-[11px] font-semibold uppercase tracking-[0.06em] text-muted">Sells (24h)</dt>
                <dd className="mt-1 font-mono text-[20px] font-semibold text-ink">{formatCount(sells)}</dd>
              </div>
              <div className="rounded-xl bg-surface p-4">
                <dt className="text-[11px] font-semibold uppercase tracking-[0.06em] text-muted">Buyers / Sellers</dt>
                <dd className="mt-1 font-mono text-[20px] font-semibold text-ink">
                  {formatCount(latest?.buyers24h)} / {formatCount(latest?.sellers24h)}
                </dd>
              </div>
              <div className="rounded-xl bg-surface p-4">
                <dt className="text-[11px] font-semibold uppercase tracking-[0.06em] text-muted">Unique Traders</dt>
                <dd className="mt-1 font-mono text-[20px] font-semibold text-ink">
                  {formatCount(pool.composition?.uniqueTraders24h)}
                </dd>
              </div>
            </dl>
            {buyPct !== null ? (
              <div className="mt-4">
                <div className="flex justify-between text-[12px] text-muted">
                  <span>Buys {buyPct.toFixed(1)}% ({formatCount(buys)} / {formatCount(totalTx)} txns)</span>
                  <span>Sells {(100 - buyPct).toFixed(1)}% ({formatCount(sells)} / {formatCount(totalTx)} txns)</span>
                </div>
                <div className="mt-1.5 flex h-2.5 overflow-hidden rounded-full bg-surface">
                  <span className="h-full bg-success" style={{ width: `${buyPct}%` }} />
                  <span className="h-full flex-1 bg-danger" />
                </div>
              </div>
            ) : null}
          </Panel>

          <Panel
            title="On-Chain LP Transactions"
            description="Persisted liquidity event transactions for this pool linked directly to Solscan."
            bleed
          >
            {!eventsQuery.data || eventsQuery.data.data.length === 0 ? (
              <EmptyState
                compact
                title="No LP transactions recorded"
                description="Individual swap ticks are not stored; persisted LP add/remove transactions appear here when observed."
              />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[640px] border-collapse text-left text-[13px]">
                  <thead>
                    <tr className="border-b border-border text-[11px] font-medium uppercase tracking-[0.04em] text-muted">
                      <th className="h-9 px-5 font-medium">Time (UTC)</th>
                      <th className="h-9 px-3 font-medium">Kind</th>
                      <th className="h-9 px-3 text-right font-medium">Value (USD)</th>
                      <th className="h-9 px-3 font-medium">Wallet</th>
                      <th className="h-9 px-5 font-medium">Transaction</th>
                    </tr>
                  </thead>
                  <tbody>
                    {eventsQuery.data.data.map((ev) => (
                      <tr key={ev.id} className="border-b border-border last:border-0">
                        <td className="h-10 px-5 font-mono text-[12px] text-ink-secondary">
                          {formatUtcTimestamp(ev.blockTimestamp)}
                        </td>
                        <td className="h-10 px-3 text-[12px] font-medium text-ink">
                          {ev.kind === 'add' ? 'LP Add' : 'LP Remove'}
                        </td>
                        <td className="h-10 px-3 text-right font-mono text-[12px] text-ink">
                          {ev.effectiveUsd ? formatUsd(ev.effectiveUsd) : 'Unvalued'}
                        </td>
                        <td className="h-10 px-3 font-mono text-[12px] text-muted">
                          {ev.txFromAddress ? truncateAddress(ev.txFromAddress, 6) : '—'}
                        </td>
                        <td className="h-10 px-5 font-mono text-[12px]">
                          {ev.txHash ? (
                            <a
                              href={solanaTxExplorerUrl(ev.txHash)}
                              target="_blank"
                              rel="noreferrer"
                              className="text-accent underline-offset-2 hover:underline"
                            >
                              {truncateAddress(ev.txHash, 6)}
                            </a>
                          ) : (
                            '—'
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Panel>
        </div>
      ) : null}

      {activeTab === 'about' ? (
        <div className="space-y-5">
          <PoolDataCoverage pool={pool} />
          <PoolComposition pool={pool} />
          <PoolSnapshotHistory network={network} address={address} />
        </div>
      ) : null}
    </div>
  );
}

function DetailSkeleton() {
  return (
    <div className="space-y-5" role="status" aria-live="polite">
      <span className="sr-only">Loading pool</span>
      <div className="h-4 w-24 animate-pulse rounded bg-surface-raised" />
      <div className="h-9 w-56 animate-pulse rounded bg-surface-raised" />
      <PoolStatisticsSkeleton />
      <div className="h-[300px] animate-pulse rounded-2xl bg-surface-raised shadow-card" />
    </div>
  );
}
