'use client';

import type { PoolActivityStatus } from '@pooltrace/contracts';
import Link from 'next/link';
import { useState } from 'react';
import { useDexesQuery, usePoolsQuery } from '../../hooks/use-pooltrace-queries';
import {
  formatAgeDays,
  formatUsd,
  formatUtcTimestamp,
  truncateAddress,
} from '../../lib/formatters';
import { EmptyPanel, ErrorPanel, LoadingPanel } from '../ui/data-state';
import { StatusBadge } from '../ui/status-badge';

export function PoolExplorerView() {
  const [search, setSearch] = useState('');
  const [dex, setDex] = useState('');
  const [status, setStatus] = useState<PoolActivityStatus | ''>('');
  const [page, setPage] = useState(1);

  const { data: dexesData } = useDexesQuery('solana');
  const { data, isLoading, isError, error } = usePoolsQuery({
    network: 'solana',
    search: search.trim() || undefined,
    dex: dex || undefined,
    status: status || undefined,
    page,
    limit: 25,
  });

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-white">
          Pool Explorer
        </h1>
        <p className="mt-1 text-sm text-zinc-400">
          Search and filter persisted Solana liquidity pools with transparent
          activity classification.
        </p>
      </div>

      <div className="flex flex-wrap gap-3">
        <input
          type="search"
          value={search}
          onChange={(e) => {
            setSearch(e.target.value);
            setPage(1);
          }}
          placeholder="Search pair, symbol, or pool address..."
          className="min-w-[240px] flex-1 rounded-md border border-zinc-800 bg-zinc-900 px-3 py-2 text-sm text-white placeholder:text-zinc-500"
        />
        <select
          value={dex}
          onChange={(e) => {
            setDex(e.target.value);
            setPage(1);
          }}
          className="rounded-md border border-zinc-800 bg-zinc-900 px-3 py-2 text-sm text-white"
        >
          <option value="">All DEXs</option>
          {(dexesData?.data ?? []).map((item) => (
            <option key={item.dexId} value={item.dexId}>
              {item.name}
            </option>
          ))}
        </select>
        <select
          value={status}
          onChange={(e) => {
            setStatus(e.target.value as PoolActivityStatus | '');
            setPage(1);
          }}
          className="rounded-md border border-zinc-800 bg-zinc-900 px-3 py-2 text-sm text-white"
        >
          <option value="">All statuses</option>
          <option value="active">Active</option>
          <option value="inactive">Inactive</option>
          <option value="unclassifiable">Unclassifiable</option>
        </select>
      </div>

      {isLoading ? (
        <LoadingPanel label="Loading Solana pools..." />
      ) : isError ? (
        <ErrorPanel
          title="Could not load pools"
          detail={error instanceof Error ? error.message : 'API error'}
        />
      ) : !data || data.data.length === 0 ? (
        <EmptyPanel
          title="No pools match the current filters"
          description="Run DEX registry sync and pool discovery jobs to populate Solana pools."
        />
      ) : (
        <div className="overflow-x-auto rounded-lg border border-zinc-800 bg-zinc-900/40">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-zinc-800 bg-zinc-900/70 text-zinc-400">
              <tr>
                <th className="px-4 py-3">Pair</th>
                <th className="px-4 py-3">DEX</th>
                <th className="px-4 py-3">Address</th>
                <th className="px-4 py-3">Age</th>
                <th className="px-4 py-3">Reserve</th>
                <th className="px-4 py-3">24h Volume</th>
                <th className="px-4 py-3">24h Txns</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Last Observed</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-800/70">
              {data.data.map((pool) => (
                <tr key={pool.id} className="hover:bg-zinc-900/60">
                  <td className="px-4 py-3 font-medium text-white">
                    <Link
                      href={`/pools/${encodeURIComponent(pool.networkId)}/${encodeURIComponent(pool.address)}`}
                      className="text-emerald-400 hover:underline"
                    >
                      {pool.name ??
                        `${pool.baseToken?.symbol ?? '?'}/${pool.quoteToken?.symbol ?? '?'}`}
                    </Link>
                  </td>
                  <td className="px-4 py-3 text-zinc-300">
                    {pool.dexName ?? pool.dexId}
                  </td>
                  <td className="px-4 py-3 font-mono text-zinc-400">
                    {truncateAddress(pool.address, 5)}
                  </td>
                  <td className="px-4 py-3 text-zinc-300">
                    {formatAgeDays(pool.ageDays)}
                  </td>
                  <td className="px-4 py-3 text-zinc-200">
                    {formatUsd(pool.latestSnapshot?.reserveUsd)}
                  </td>
                  <td className="px-4 py-3 text-zinc-200">
                    {formatUsd(pool.latestSnapshot?.volume24hUsd)}
                  </td>
                  <td className="px-4 py-3 text-zinc-200">
                    {pool.transactions24h ?? '—'}
                  </td>
                  <td className="px-4 py-3">
                    <StatusBadge status={pool.activityStatus} />
                  </td>
                  <td className="px-4 py-3 text-zinc-400">
                    {formatUtcTimestamp(pool.lastSeenAt)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>

          <div className="flex items-center justify-between border-t border-zinc-800 px-4 py-3 text-xs text-zinc-400">
            <span>
              Page {data.pagination.page} of {Math.max(1, data.pagination.totalPages)}{' '}
              ({data.pagination.total} pools)
            </span>
            <div className="flex gap-2">
              <button
                type="button"
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="rounded border border-zinc-700 px-2.5 py-1 disabled:opacity-40"
              >
                Previous
              </button>
              <button
                type="button"
                disabled={page >= data.pagination.totalPages}
                onClick={() => setPage((p) => p + 1)}
                className="rounded border border-zinc-700 px-2.5 py-1 disabled:opacity-40"
              >
                Next
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
