'use client';

import type { LiquidityEventKind } from '@pooltrace/contracts';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useState } from 'react';
import {
  useDexesQuery,
  useGlobalLiquidityEventsQuery,
  useLiquidityFlowQuery,
  useMarketActivityQuery,
} from '../../hooks/use-pooltrace-queries';
import { errorMessage } from '../../lib/errors';
import {
  formatCount,
  formatUsd,
  formatUsdCompact,
  formatUtcTimestamp,
  solanaAccountExplorerUrl,
  solanaTxExplorerUrl,
  truncateAddress,
} from '../../lib/formatters';
import { poolHref } from '../../lib/pools';
import { LpFlowChart } from '../charts/lp-flow-chart';
import { SyncStaleBanner } from '../dashboard/data-freshness';
import { KpiCard } from '../dashboard/kpi-card';
import { ChartSkeleton, EmptyState, ErrorNotice, KpiSkeleton, Panel, TableSkeleton } from '../ui/data-state';
import { FilterChip, FilterGroup } from '../ui/filter-chip';
import { PageHeader } from '../ui/page-header';

const NETWORK = 'solana';
const PAGE_SIZE = 25;

const DAY_PRESETS = [
  { id: 'all', label: 'All time', days: undefined },
  { id: '7', label: '7D', days: 7 },
  { id: '30', label: '30D', days: 30 },
  { id: '90', label: '90D', days: 90 },
] as const;

const MIN_USD_PRESETS = [
  { id: 'any', label: 'Any value', minUsd: undefined },
  { id: '1k', label: '≥ $1k', minUsd: 1_000 },
  { id: '10k', label: '≥ $10k', minUsd: 10_000 },
  { id: '50k', label: '≥ $50k', minUsd: 50_000 },
] as const;

const KIND_OPTIONS: Array<{ value: '' | LiquidityEventKind; label: string }> = [
  { value: '', label: 'All events' },
  { value: 'add', label: 'Additions' },
  { value: 'remove', label: 'Removals' },
];

export function LiquidityFlowsView() {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();

  const dex = params.get('dex') ?? '';
  const kindParam = params.get('kind');
  const kind: '' | LiquidityEventKind =
    kindParam === 'add' || kindParam === 'remove' ? kindParam : '';
  const dayPreset =
    DAY_PRESETS.find((d) => d.id === (params.get('days') ?? 'all')) ?? DAY_PRESETS[0];
  const minUsdPreset =
    MIN_USD_PRESETS.find((m) => m.id === (params.get('minUsd') ?? 'any')) ?? MIN_USD_PRESETS[0];
  const poolAddress = params.get('pool') ?? '';
  const [poolDraft, setPoolDraft] = useState(poolAddress);
  const pageParam = Number(params.get('page'));
  const page = Number.isInteger(pageParam) && pageParam > 0 ? pageParam : 1;

  function update(next: Record<string, string | null>, resetPage = true) {
    const sp = new URLSearchParams(params.toString());
    for (const [k, v] of Object.entries(next)) {
      if (!v || v === 'any' || v === 'all') sp.delete(k);
      else sp.set(k, v);
    }
    if (resetPage) sp.delete('page');
    const q = sp.toString();
    router.replace(q ? `${pathname}?${q}` : pathname, { scroll: false });
  }

  const dexes = useDexesQuery(NETWORK);
  const market = useMarketActivityQuery(NETWORK, dayPreset.days ?? 30);
  const dexFlows = useLiquidityFlowQuery(NETWORK);
  const eventsQuery = useGlobalLiquidityEventsQuery({
    network: NETWORK,
    dex: dex || undefined,
    kind: kind || undefined,
    days: dayPreset.days,
    minUsd: minUsdPreset.minUsd,
    poolAddress: poolAddress.trim() || undefined,
    page,
    limit: PAGE_SIZE,
  });

  const supportedDexes = (dexes.data?.data ?? []).filter((d) => d.supportsLiquidityEvents);
  const totals = eventsQuery.data?.totals;
  const netNum = totals ? Number(totals.netFlowUsd) : Number.NaN;
  const pagination = eventsQuery.data?.pagination;
  const first = pagination && pagination.total > 0 ? (pagination.page - 1) * pagination.limit + 1 : 0;
  const last = pagination ? Math.min(pagination.total, pagination.page * pagination.limit) : 0;
  const hasFilters = Boolean(
    dex || kind || dayPreset.id !== 'all' || minUsdPreset.id !== 'any' || poolAddress,
  );

  return (
    <div className="space-y-6">
      <PageHeader
        title="Liquidity Flows"
        description="Observed liquidity additions and removals across PumpSwap and Meteora DAMM v2, valued at price-checked event-time USD. These are event flows, not TVL or reserve balances."
        meta={
          eventsQuery.data ? (
            <span className="font-mono text-[12px] tabular-nums">
              As of {formatUtcTimestamp(eventsQuery.data.asOf)}
            </span>
          ) : null
        }
      />

      <SyncStaleBanner showDetailsLink />

      {/* Top Statistics */}
      {eventsQuery.isLoading && !totals ? (
        <KpiSkeleton count={6} />
      ) : (
        <div className="grid grid-cols-2 gap-3 md:grid-cols-3 2xl:grid-cols-6">
          <KpiCard
            label="Gross Additions"
            value={totals ? formatUsdCompact(totals.grossAddsUsd) : '—'}
            title={formatUsd(totals?.grossAddsUsd)}
            hint={totals ? `${formatCount(totals.addCount)} add events` : undefined}
          />
          <KpiCard
            label="Gross Removals"
            value={totals ? formatUsdCompact(totals.grossRemovalsUsd) : '—'}
            title={formatUsd(totals?.grossRemovalsUsd)}
            hint={totals ? `${formatCount(totals.removeCount)} remove events` : undefined}
          />
          <KpiCard
            label="Net LP Event Flow"
            value={totals ? formatUsdCompact(totals.netFlowUsd) : '—'}
            title={formatUsd(totals?.netFlowUsd)}
            direction={
              totals && Number.isFinite(netNum) && netNum !== 0
                ? netNum > 0
                  ? 'in'
                  : 'out'
                : undefined
            }
            hint="Adds minus removals (event-time USD)"
          />
          <KpiCard
            label="Add Events"
            value={totals ? formatCount(totals.addCount) : '—'}
            hint="Filtered event window"
          />
          <KpiCard
            label="Remove Events"
            value={totals ? formatCount(totals.removeCount) : '—'}
            hint="Filtered event window"
          />
          <KpiCard
            label="Unique Wallets"
            value={totals ? formatCount(totals.uniqueWallets) : '—'}
            hint={
              totals && totals.unvaluedEvents > 0
                ? `${formatCount(totals.unvaluedEvents)} unvalued events`
                : 'Distinct transaction origins'
            }
          />
        </div>
      )}

      {/* Charts: Timeline + DEX Comparison */}
      <div className="grid gap-4 xl:grid-cols-[1.35fr_0.65fr]">
        <Panel
          title="Additions vs Removals Over Time"
          description={
            market.data
              ? `Daily LP additions above zero and removals below across ${formatCount(market.data.lpFlow.coveredPools)} fully covered pools (last ${dayPreset.days ?? 30}d, UTC).`
              : 'Daily observed LP event flows.'
          }
        >
          {market.isLoading ? (
            <ChartSkeleton />
          ) : !market.data || market.data.lpFlow.coveredPools === 0 ? (
            <EmptyState
              compact
              title="No covered LP flow timeline yet"
              description="Flows appear once liquidity-event sync finishes for supported DEXs."
            />
          ) : (
            <LpFlowChart
              days={market.data.lpFlow.buckets.map((b) => ({
                ...b,
                unvalued: b.unpricedOrExcludedEvents,
              }))}
            />
          )}
        </Panel>

        <Panel
          title="Flow Comparison By DEX"
          description="Observed event totals per DEX with covered vs excluded pool counts."
        >
          {dexFlows.isLoading ? (
            <TableSkeleton rows={4} />
          ) : !dexFlows.data ? (
            <EmptyState compact title="No DEX flow totals" description="Sync LP events to compare DEXs." />
          ) : (
            (() => {
              const perDex = dexFlows.data.aggregates.filter(
                (a) => a.dexId !== null && a.window === 'observed',
              );
              if (perDex.length === 0) {
                return <EmptyState compact title="No DEX flow totals" description="Sync LP events to compare DEXs." />;
              }
              return (
                <ul className="space-y-3">
                  {perDex.map((d) => {
                    const name =
                      supportedDexes.find((x) => x.dexId === d.dexId)?.name ?? d.dexId ?? 'DEX';
                    const uncovered = Math.max(0, d.poolsInScope - d.coveredPools);
                    return (
                      <li key={d.dexId} className="rounded-xl bg-surface p-4">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[14px] font-semibold text-ink">{name}</span>
                          <span className="font-mono text-[12px] text-muted">
                            {formatCount(d.coveredPools)} covered pools
                          </span>
                        </div>
                        <dl className="mt-3 grid grid-cols-3 gap-2 font-mono text-[12px] tabular-nums">
                          <div>
                            <dt className="font-sans text-[11px] text-muted">Added</dt>
                            <dd className="text-flow-add">{formatUsdCompact(d.totals.adds.usd)}</dd>
                          </div>
                          <div>
                            <dt className="font-sans text-[11px] text-muted">Removed</dt>
                            <dd className="text-flow-remove">
                              {formatUsdCompact(d.totals.removes.usd)}
                            </dd>
                          </div>
                          <div>
                            <dt className="font-sans text-[11px] text-muted">Net</dt>
                            <dd className="text-ink">{formatUsdCompact(d.totals.netUsd)}</dd>
                          </div>
                        </dl>
                        <p className="mt-2 text-[11px] text-muted">
                          {formatCount(d.totals.eventCount)} events ·{' '}
                          {formatCount(uncovered)} pools not yet covered
                        </p>
                      </li>
                    );
                  })}
                </ul>
              );
            })()
          )}
        </Panel>
      </div>

      {/* Filters */}
      <div className="space-y-3 rounded-2xl bg-surface-raised p-4 shadow-card sm:p-5">
        <div className="flex flex-wrap items-center gap-3">
          <form
            className="flex w-full max-w-md items-center gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              update({ pool: poolDraft.trim() || null });
            }}
          >
            <input
              type="text"
              value={poolDraft}
              onChange={(e) => setPoolDraft(e.target.value)}
              placeholder="Filter by pool address or pair name"
              aria-label="Filter liquidity events by pool address or name"
              className="h-9 flex-1 rounded-full border border-border bg-surface px-4 text-[13px] text-ink placeholder:text-faint"
            />
            <button
              type="submit"
              className="h-9 rounded-full bg-accent px-4 text-[13px] font-medium text-on-accent hover:bg-accent-hover"
            >
              Filter
            </button>
          </form>
          {hasFilters ? (
            <button
              type="button"
              onClick={() => {
                setPoolDraft('');
                update({ dex: null, kind: null, days: null, minUsd: null, pool: null });
              }}
              className="h-8 rounded-full bg-surface px-3 text-[12px] font-medium text-muted hover:text-ink"
            >
              Clear filters
            </button>
          ) : null}
        </div>

        <div className="flex flex-wrap gap-x-8 gap-y-3">
          <FilterGroup label="DEX">
            <FilterChip active={dex === ''} onClick={() => update({ dex: null })}>
              All
            </FilterChip>
            {supportedDexes.map((d) => (
              <FilterChip key={d.dexId} active={dex === d.dexId} onClick={() => update({ dex: d.dexId })}>
                {d.name}
              </FilterChip>
            ))}
          </FilterGroup>
          <FilterGroup label="Event type">
            {KIND_OPTIONS.map((o) => (
              <FilterChip
                key={o.label}
                active={kind === o.value}
                onClick={() => update({ kind: o.value || null })}
              >
                {o.label}
              </FilterChip>
            ))}
          </FilterGroup>
          <FilterGroup label="Date range">
            {DAY_PRESETS.map((p) => (
              <FilterChip
                key={p.id}
                active={dayPreset.id === p.id}
                onClick={() => update({ days: p.id })}
              >
                {p.label}
              </FilterChip>
            ))}
          </FilterGroup>
          <FilterGroup label="Min event value">
            {MIN_USD_PRESETS.map((p) => (
              <FilterChip
                key={p.id}
                active={minUsdPreset.id === p.id}
                onClick={() => update({ minUsd: p.id })}
              >
                {p.label}
              </FilterChip>
            ))}
          </FilterGroup>
        </div>
      </div>

      {/* Event Explorer Table */}
      <Panel
        title="Liquidity Event Explorer"
        description={
          pagination
            ? `${formatCount(pagination.total)} matching events (newest first). Every transaction links directly to Solscan.`
            : 'Persisted LP additions and removals.'
        }
        bleed
      >
        {eventsQuery.isLoading ? (
          <TableSkeleton rows={8} />
        ) : eventsQuery.isError ? (
          <div className="p-5">
            <ErrorNotice
              title="Unable to load liquidity events"
              detail={errorMessage(eventsQuery.error, 'API error')}
              onRetry={() => void eventsQuery.refetch()}
            />
          </div>
        ) : !eventsQuery.data || eventsQuery.data.data.length === 0 ? (
          <EmptyState
            compact
            title={hasFilters ? 'No events match these filters' : 'No liquidity events stored'}
            description={
              hasFilters
                ? 'Try widening the date range or lowering the minimum event value.'
                : 'Run liquidity-event sync for PumpSwap and Meteora DAMM v2.'
            }
          />
        ) : (
          <>
            <div className={`overflow-x-auto ${eventsQuery.isPlaceholderData ? 'opacity-60' : ''}`}>
              <table className="w-full min-w-[820px] border-collapse text-left text-[13px]">
                <thead>
                  <tr className="border-b border-border text-[11px] font-medium uppercase tracking-[0.04em] text-muted">
                    <th className="h-9 px-5 font-medium">Pool</th>
                    <th className="h-9 px-3 font-medium">DEX</th>
                    <th className="h-9 px-3 font-medium">Type</th>
                    <th className="h-9 px-3 text-right font-medium">USD Value</th>
                    <th className="h-9 px-3 font-medium">Wallet</th>
                    <th className="h-9 px-3 font-medium">Timestamp (UTC)</th>
                    <th className="h-9 px-5 font-medium">Transaction</th>
                  </tr>
                </thead>
                <tbody>
                  {eventsQuery.data.data.map((ev) => (
                    <tr key={ev.id} className="border-b border-border/60 last:border-0 hover:bg-surface/60">
                      <td className="h-11 px-5">
                        <Link
                          href={poolHref(NETWORK, ev.poolAddress)}
                          className="font-medium text-ink underline-offset-2 [unicode-bidi:isolate] hover:underline"
                        >
                          {ev.poolName ?? truncateAddress(ev.poolAddress, 6)}
                        </Link>
                      </td>
                      <td className="h-11 px-3 text-ink-secondary">{ev.dexName ?? ev.dexId}</td>
                      <td className="h-11 px-3">
                        <span className="inline-flex items-center gap-1.5 text-[12px] font-medium text-ink">
                          <span
                            className={`size-2 rounded-sm ${ev.kind === 'add' ? 'bg-flow-add' : 'bg-flow-remove'}`}
                            aria-hidden="true"
                          />
                          {ev.kind === 'add' ? 'Add' : 'Remove'}
                        </span>
                      </td>
                      <td className="h-11 px-3 text-right font-mono text-[12px] tabular-nums text-ink">
                        {ev.effectiveUsd === null ? (
                          <span className="font-sans text-muted" title={`Provider stated ${formatUsd(ev.volumeInUsd)}`}>
                            Unvalued
                          </span>
                        ) : (
                          formatUsd(ev.effectiveUsd)
                        )}
                      </td>
                      <td className="h-11 px-3 font-mono text-[12px] text-muted">
                        {ev.txFromAddress ? (
                          <a
                            href={solanaAccountExplorerUrl(ev.txFromAddress)}
                            target="_blank"
                            rel="noreferrer"
                            className="hover:text-ink hover:underline"
                          >
                            {truncateAddress(ev.txFromAddress, 5)}
                          </a>
                        ) : (
                          '—'
                        )}
                      </td>
                      <td className="h-11 px-3 font-mono text-[12px] tabular-nums text-ink-secondary">
                        {formatUtcTimestamp(ev.blockTimestamp)}
                      </td>
                      <td className="h-11 px-5 font-mono text-[12px]">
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
            {pagination && pagination.totalPages > 1 ? (
              <div className="flex items-center justify-between gap-3 border-t border-border/60 px-5 py-3 text-[12px] text-muted">
                <span className="font-mono tabular-nums">
                  {formatCount(first)}–{formatCount(last)} of {formatCount(pagination.total)}
                </span>
                <div className="flex gap-2">
                  <button
                    type="button"
                    disabled={page <= 1}
                    onClick={() => update({ page: String(page - 1) }, false)}
                    className="h-7 rounded-full bg-surface px-3 font-medium text-ink-secondary hover:text-ink disabled:opacity-40"
                  >
                    Previous
                  </button>
                  <button
                    type="button"
                    disabled={page >= pagination.totalPages}
                    onClick={() => update({ page: String(page + 1) }, false)}
                    className="h-7 rounded-full bg-surface px-3 font-medium text-ink-secondary hover:text-ink disabled:opacity-40"
                  >
                    Next
                  </button>
                </div>
              </div>
            ) : null}
          </>
        )}
      </Panel>
    </div>
  );
}
