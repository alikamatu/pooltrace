'use client';

import type { FlowCoverageStatus, PoolDetailDto, PoolEventsResponse, PoolFlowWindow } from '@pooltrace/contracts';
import {
  formatCount,
  formatUsd,
  formatUsdCompact,
  formatUtcTimestamp,
  solanaTxExplorerUrl,
  truncateAddress,
} from '../../lib/formatters';
import { LpFlowChart, type LpFlowDay } from '../charts/lp-flow-chart';
import { ChartNote } from '../ui/chart-note';
import { EmptyState, Panel } from '../ui/data-state';

const DAY_MS = 86_400_000;
/** Beyond this many days the chart shows only days with events. */
const MAX_FILLED_DAYS = 120;

/** The API omits days without events; fill them so gaps read as quiet days, not as nothing. */
function fillDays(daily: PoolEventsResponse['daily']): LpFlowDay[] {
  const days: LpFlowDay[] = daily.map((d) => ({ ...d, unvalued: d.unvaluedEvents }));
  if (days.length < 2) return days;
  const start = Date.parse(`${days[0]!.date}T00:00:00Z`);
  const end = Date.parse(`${days[days.length - 1]!.date}T00:00:00Z`);
  if ((end - start) / DAY_MS > MAX_FILLED_DAYS) return days;
  const byDate = new Map(days.map((d) => [d.date, d]));
  const out: LpFlowDay[] = [];
  for (let t = start; t <= end; t += DAY_MS) {
    const date = new Date(t).toISOString().slice(0, 10);
    out.push(byDate.get(date) ?? { date, addsUsd: '0', removesUsd: '0', addCount: 0, removeCount: 0, unvalued: 0 });
  }
  return out;
}

const WINDOW_LABEL: Record<PoolFlowWindow['window'], string> = {
  observed: 'All observed',
  first7d: 'First 7 days',
  first30d: 'First 30 days',
};

const COVERAGE_TEXT: Record<FlowCoverageStatus, string> = {
  covered: 'Fully ingested',
  not_mature: 'Window not over yet',
  unknown_creation_time: 'Creation time unknown',
  dex_unsupported: 'DEX not covered',
  never_synced: 'Events not synced yet',
  synced_before_window_end: 'Synced before window ended',
  before_history_floor: 'Starts before provider history',
};

export function LiquidityEventTable({
  pool,
  events,
  onPageChange,
  fetching = false,
}: {
  pool: PoolDetailDto;
  events: PoolEventsResponse;
  onPageChange: (page: number) => void;
  fetching?: boolean;
}) {
  if (!events.supportsLiquidityEvents) {
    return (
      <Panel title="Liquidity event history" description="Adds and removals of LP positions.">
        <EmptyState
          compact
          title={`Liquidity events are not covered for ${pool.dexName ?? pool.dexId}`}
          description="PoolTrace ingests LP events only for PumpSwap and Meteora DAMM v2, where CoinGecko's event feed has been validated."
        />
      </Panel>
    );
  }

  const { totals, pagination } = events;
  const hasEvents = totals.eventCount > 0;
  const days = fillDays(events.daily);
  const caveats = [
    totals.repricedEvents > 0 ? `${formatCount(totals.repricedEvents)} repriced after failing a price check` : null,
    totals.unvaluedEvents > 0 ? `${formatCount(totals.unvaluedEvents)} without a trusted USD value, so the sums are lower bounds` : null,
  ].filter(Boolean);
  const coverageStart = events.eventCoverageStartAt ? formatUtcTimestamp(events.eventCoverageStartAt) : null;
  const first = (pagination.page - 1) * pagination.limit + 1;
  const lastIndex = Math.min(pagination.page * pagination.limit, pagination.total);

  return (
    <div className="space-y-4">
      <Panel
        title="Liquidity event history"
        description={`LP additions and removals, valued at price-checked USD at the time of each event.${
          coverageStart ? ` Event coverage starts ${coverageStart}.` : ''
        }`}
      >
        {!hasEvents ? (
          <EmptyState
            compact
            title="No liquidity events recorded"
            description={
              pool.analytics.coverage.eventsLastSyncedAt
                ? `The event history was synced ${formatUtcTimestamp(pool.analytics.coverage.eventsLastSyncedAt)} and holds no adds or removals: a real zero, not missing data.`
                : 'The event sync has not run for this pool yet, so no history is available.'
            }
          />
        ) : (
          <LpFlowChart days={days} />
        )}

        <div className="mt-4 overflow-x-auto">
          <table className="w-full min-w-[520px] border-collapse text-left text-[12px]">
            <thead>
              <tr className="border-b border-border text-[11px] font-medium uppercase tracking-[0.04em] text-muted">
                <th className="h-8 pr-3 font-medium">Window</th>
                <th className="h-8 px-3 font-medium">Coverage</th>
                <th className="h-8 px-3 text-right font-medium">Added</th>
                <th className="h-8 px-3 text-right font-medium">Removed</th>
                <th className="h-8 pl-3 text-right font-medium">Net</th>
              </tr>
            </thead>
            <tbody>
              {pool.analytics.lpFlow.map((w) => (
                <tr key={w.window} className="border-b border-border last:border-0">
                  <td className="h-9 pr-3 text-ink">{WINDOW_LABEL[w.window]}</td>
                  <td className="h-9 px-3 text-muted">{COVERAGE_TEXT[w.coverage]}</td>
                  <td className="h-9 px-3 text-right font-mono tabular-nums text-ink" title={formatUsd(w.amounts?.adds.usd)}>
                    {w.amounts ? formatUsdCompact(w.amounts.adds.usd) : '—'}
                  </td>
                  <td className="h-9 px-3 text-right font-mono tabular-nums text-ink" title={formatUsd(w.amounts?.removes.usd)}>
                    {w.amounts ? formatUsdCompact(w.amounts.removes.usd) : '—'}
                  </td>
                  <td className="h-9 pl-3 text-right font-mono tabular-nums text-ink" title={formatUsd(w.amounts?.netUsd)}>
                    {w.amounts ? formatUsdCompact(w.amounts.netUsd) : '—'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <ChartNote
          shows="When liquidity providers deposited into or withdrew from this pool, and the USD value at that moment."
          doesNotShow="The pool's reserve over time. Reserve also moves with token prices and trading, so net flow is not a reserve change, and it is not TVL."
          confidence={
            caveats.length
              ? `${formatCount(totals.eventCount)} events; ${caveats.join('; ')}.`
              : `${formatCount(totals.eventCount)} event${totals.eventCount === 1 ? '' : 's'}, all passing the price checks.`
          }
        />
      </Panel>

      <Panel
        title="Events"
        description={hasEvents ? `Newest first. ${formatCount(totals.eventCount)} events, each linked to its transaction.` : 'Individual adds and removals.'}
        bleed
      >
        {!hasEvents ? (
          <EmptyState compact title="Event table is empty" description="Individual adds and removals will list here with their transaction." />
        ) : (
          <>
            <div className={`overflow-x-auto ${fetching ? 'opacity-60' : ''}`} aria-busy={fetching}>
              <table className="w-full min-w-[760px] border-collapse text-left">
                <thead>
                  <tr className="border-b border-border text-[11px] font-medium uppercase tracking-[0.04em] text-muted">
                    <th className="h-9 px-4 font-medium">Time (UTC)</th>
                    <th className="h-9 px-3 font-medium">Kind</th>
                    <th className="h-9 px-3 text-right font-medium">Value (USD)</th>
                    <th className="h-9 px-3 text-right font-medium">Base amount</th>
                    <th className="h-9 px-3 text-right font-medium">Quote amount</th>
                    <th className="h-9 px-4 font-medium">Transaction</th>
                  </tr>
                </thead>
                <tbody>
                  {events.data.map((event) => (
                    <tr key={event.id} className="border-b border-border last:border-0">
                      <td className="h-10 px-4 font-mono text-[12px] tabular-nums text-ink-secondary">
                        {formatUtcTimestamp(event.blockTimestamp)}
                      </td>
                      <td className="h-10 px-3 text-[12px]">
                        <span className="inline-flex items-center gap-1.5 text-ink">
                          <span className={`size-2 rounded-sm ${event.kind === 'add' ? 'bg-flow-add' : 'bg-flow-remove'}`} aria-hidden="true" />
                          {event.kind === 'add' ? 'Add' : 'Remove'}
                        </span>
                      </td>
                      <td className="h-10 px-3 text-right font-mono text-[12px] tabular-nums text-ink">
                        {event.effectiveUsd === null ? (
                          <span className="font-sans text-muted" title={`Provider stated ${formatUsd(event.volumeInUsd)}`}>
                            No trusted value
                          </span>
                        ) : (
                          <>
                            {event.priceCheck === 'side_mismatch' || event.priceCheck === 'off_daily_range' ? (
                              <span
                                className="mr-1.5 rounded border border-border px-1 font-sans text-[10px] text-muted"
                                title={`Provider stated ${formatUsd(event.volumeInUsd)}; failed a price check and was re-derived`}
                              >
                                Repriced
                              </span>
                            ) : null}
                            {formatUsd(event.effectiveUsd)}
                          </>
                        )}
                      </td>
                      <td className="h-10 px-3 text-right font-mono text-[12px] tabular-nums text-ink-secondary">
                        {formatAmount(event.baseTokenAmount)}
                      </td>
                      <td className="h-10 px-3 text-right font-mono text-[12px] tabular-nums text-ink-secondary">
                        {formatAmount(event.quoteTokenAmount)}
                      </td>
                      <td className="h-10 px-4 font-mono text-[12px]">
                        {event.txHash ? (
                          <a
                            href={solanaTxExplorerUrl(event.txHash)}
                            target="_blank"
                            rel="noreferrer"
                            title={event.txHash}
                            className="text-ink-secondary underline-offset-2 hover:text-ink hover:underline"
                          >
                            {truncateAddress(event.txHash, 6)}
                          </a>
                        ) : (
                          <span className="text-muted">—</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {pagination.totalPages > 1 ? (
              <div className="flex items-center justify-between gap-3 border-t border-border px-4 py-2.5 text-[12px] text-muted">
                <span className="font-mono tabular-nums">
                  {formatCount(first)}–{formatCount(lastIndex)} of {formatCount(pagination.total)}
                </span>
                <div className="flex gap-2">
                  <PageButton disabled={pagination.page <= 1 || fetching} onClick={() => onPageChange(pagination.page - 1)}>
                    Previous
                  </PageButton>
                  <PageButton
                    disabled={pagination.page >= pagination.totalPages || fetching}
                    onClick={() => onPageChange(pagination.page + 1)}
                  >
                    Next
                  </PageButton>
                </div>
              </div>
            ) : null}
          </>
        )}
      </Panel>
    </div>
  );
}

/** Token amounts as stored, trimmed to a readable precision. */
function formatAmount(value: string | null): string {
  if (value === null) return '—';
  const n = Number(value);
  if (!Number.isFinite(n)) return '—';
  return new Intl.NumberFormat('en-US', { maximumSignificantDigits: 6 }).format(n);
}

function PageButton({ disabled, onClick, children }: { disabled: boolean; onClick: () => void; children: string }) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className="h-7 rounded-md border border-border bg-surface-raised px-2.5 font-medium text-ink hover:bg-surface disabled:text-faint disabled:hover:bg-surface-raised"
    >
      {children}
    </button>
  );
}
