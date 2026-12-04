'use client';

import type { PoolEventsResponse } from '@pooltrace/contracts';
import {
  formatUsd,
  formatUtcTimestamp,
  solanaTxExplorerUrl,
  truncateAddress,
} from '../../lib/formatters';
import { EmptyPanel } from '../ui/data-state';

export function LiquidityEventsTable({
  eventsResponse,
}: {
  eventsResponse: PoolEventsResponse;
}) {
  if (!eventsResponse.supportsLiquidityEvents) {
    return (
      <EmptyPanel
        title="Liquidity events unavailable for this DEX"
        description="CoinGecko Liquidity Events coverage is restricted to supported Solana DEXs (PumpSwap and Meteora DAMM v2)."
      />
    );
  }

  return (
    <div className="space-y-3 rounded-lg border border-zinc-800 bg-zinc-900/50 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-sm font-semibold text-white">Liquidity Events</h2>
          <p className="text-xs text-zinc-400">
            Event-time USD flow measure (not TVL delta). Coverage start:{' '}
            {formatUtcTimestamp(eventsResponse.eventCoverageStartAt)}
          </p>
        </div>
        <div className="flex gap-4 text-xs">
          <span className="text-emerald-400">
            Adds: {formatUsd(eventsResponse.totals.grossAddsUsd)}
          </span>
          <span className="text-rose-400">
            Removals: {formatUsd(eventsResponse.totals.grossRemovalsUsd)}
          </span>
          <span className="text-zinc-200">
            Net: {formatUsd(eventsResponse.totals.netFlowUsd)}
          </span>
        </div>
      </div>

      {eventsResponse.data.length === 0 ? (
        <EmptyPanel
          title="No liquidity events recorded yet"
          description="Sync liquidity events via the ingestion worker to inspect adds and removals."
        />
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-zinc-800 text-zinc-400">
              <tr>
                <th className="py-2 pr-4">Time (UTC)</th>
                <th className="py-2 pr-4">Kind</th>
                <th className="py-2 pr-4">Volume (USD)</th>
                <th className="py-2 pr-4">Transaction</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-800/70">
              {eventsResponse.data.map((event) => (
                <tr key={event.id}>
                  <td className="py-2 pr-4 text-zinc-300">
                    {formatUtcTimestamp(event.blockTimestamp)}
                  </td>
                  <td className="py-2 pr-4">
                    <span
                      className={
                        event.kind === 'add'
                          ? 'text-emerald-400'
                          : 'text-rose-400'
                      }
                    >
                      {event.kind}
                    </span>
                  </td>
                  <td className="py-2 pr-4 text-zinc-200">
                    {formatUsd(event.volumeInUsd)}
                  </td>
                  <td className="py-2 pr-4">
                    {event.txHash ? (
                      <a
                        href={solanaTxExplorerUrl(event.txHash)}
                        target="_blank"
                        rel="noreferrer"
                        className="font-mono text-emerald-400 hover:underline"
                      >
                        {truncateAddress(event.txHash, 6)}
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
    </div>
  );
}
