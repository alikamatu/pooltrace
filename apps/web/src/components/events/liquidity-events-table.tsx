'use client';

import type { PoolEventsResponse } from '@pooltrace/contracts';
import {
  formatCount,
  formatUsd,
  formatUtcTimestamp,
  solanaTxExplorerUrl,
  truncateAddress,
} from '../../lib/formatters';
import { LpEventChart } from '../charts/comparison-charts';
import { EmptyState, Panel } from '../ui/data-state';

export function LiquidityEventsTable({
  eventsResponse,
}: {
  eventsResponse: PoolEventsResponse;
}) {
  if (!eventsResponse.supportsLiquidityEvents) {
    return (
      <Panel title="LP add / remove history" description="Event-time USD flow, not a reserve delta.">
        <EmptyState
          compact
          title="Liquidity events are not covered for this DEX"
          description="CoinGecko event coverage is limited to PumpSwap and Meteora DAMM v2."
        />
      </Panel>
    );
  }

  const known = eventsResponse.totals.eventCount > 0;
  const net = Number(eventsResponse.totals.netFlowUsd);
  const netClass =
    known && Number.isFinite(net) && net < 0 ? 'text-danger' : 'text-ink';
  const rows = [...eventsResponse.data].sort((a, b) =>
    b.blockTimestamp.localeCompare(a.blockTimestamp),
  );

  return (
    <div className="space-y-4">
      <Panel
        title="LP add / remove history"
        description={`Event-time USD flow. Coverage from ${formatUtcTimestamp(eventsResponse.eventCoverageStartAt)}.`}
        action={
          <div className="flex flex-wrap gap-x-4 gap-y-1 font-mono text-[12px] tabular-nums">
            <span className="text-muted">
              Adds{' '}
              <span className="text-ink">
                {formatUsd(known ? eventsResponse.totals.grossAddsUsd : null)}
              </span>
            </span>
            <span className="text-muted">
              Removals{' '}
              <span className="text-ink">
                {formatUsd(known ? eventsResponse.totals.grossRemovalsUsd : null)}
              </span>
            </span>
            <span className="text-muted">
              Net <span className={netClass}>{formatUsd(known ? eventsResponse.totals.netFlowUsd : null)}</span>
            </span>
          </div>
        }
      >
        {rows.length === 0 ? (
          <EmptyState
            compact
            title="No liquidity events recorded"
            description="Adds and removals show up after the event sync writes rows for this pool."
          />
        ) : (
          <LpEventChart events={rows} />
        )}
      </Panel>

      <Panel
        title="Events"
        description={`${formatCount(eventsResponse.totals.eventCount)} persisted events.`}
        bleed
      >
        {rows.length === 0 ? (
          <EmptyState
            compact
            title="Event table is empty"
            description="Individual adds and removals will list here with their transaction."
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] border-collapse text-left">
              <thead>
                <tr className="border-b border-border text-[11px] font-medium uppercase tracking-[0.04em] text-muted">
                  <th className="h-9 px-4 font-medium">Time (UTC)</th>
                  <th className="h-9 px-3 font-medium">Kind</th>
                  <th className="h-9 px-3 text-right font-medium">Volume</th>
                  <th className="h-9 px-4 font-medium">Transaction</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((event) => (
                  <tr key={event.id} className="border-b border-border last:border-0">
                    <td className="h-10 px-4 font-mono text-[12px] tabular-nums text-ink-secondary">
                      {formatUtcTimestamp(event.blockTimestamp)}
                    </td>
                    <td className="h-10 px-3 text-[12px]">
                      <span className={event.kind === 'remove' ? 'text-danger' : 'text-ink'}>
                        {event.kind === 'add' ? 'Add' : 'Remove'}
                      </span>
                    </td>
                    <td className="h-10 px-3 text-right font-mono text-[12px] tabular-nums text-ink">
                      {formatUsd(event.volumeInUsd)}
                    </td>
                    <td className="h-10 px-4 font-mono text-[12px]">
                      {event.txHash ? (
                        <a
                          href={solanaTxExplorerUrl(event.txHash)}
                          target="_blank"
                          rel="noreferrer"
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
        )}
      </Panel>
    </div>
  );
}
