'use client';

import type { PoolActivityStatus, PoolSortField, PoolSummaryDto, SortOrder } from '@pooltrace/contracts';
import {
  createColumnHelper,
  flexRender,
  getCoreRowModel,
  useReactTable,
  type Column,
  type SortingState,
} from '@tanstack/react-table';
import { ArrowDown, ArrowUp, ChevronsUpDown, X } from 'lucide-react';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useMemo } from 'react';
import { useDexesQuery, usePoolsQuery } from '../../hooks/use-pooltrace-queries';
import { errorMessage } from '../../lib/errors';
import {
  formatAgeDays,
  formatCount,
  formatRelativeTime,
  formatUsd,
  formatUtcTimestamp,
  truncateAddress,
} from '../../lib/formatters';
import {
  AGE_PRESETS,
  agePreset,
  RESERVE_PRESETS,
  reservePreset,
  VOLUME_PRESETS,
  volumePreset,
} from '../../lib/pool-filters';
import { poolHref, poolPairLabel } from '../../lib/pools';
import { GlobalSearch } from '../layout/global-search';
import { EmptyState, ErrorNotice, TableSkeleton } from '../ui/data-state';
import { FilterChip, FilterGroup } from '../ui/filter-chip';
import { PageHeader } from '../ui/page-header';
import { StatusBadge } from '../ui/status-badge';

const PAGE_SIZE = 25;

const SORT_OPTIONS: { value: PoolSortField; label: string }[] = [
  { value: 'createdAt', label: 'Age' },
  { value: 'reserveUsd', label: 'Reserve' },
  { value: 'volume24hUsd', label: '24h volume' },
  { value: 'transactions24h', label: 'Transactions' },
  { value: 'lastSeenAt', label: 'Last observed' },
];

const RIGHT_ALIGNED = new Set<string>(['createdAt', 'reserveUsd', 'volume24hUsd', 'transactions24h', 'lastSeenAt']);

const STATUS_OPTIONS: { value: PoolActivityStatus | ''; label: string }[] = [
  { value: '', label: 'All' },
  { value: 'active', label: 'Active' },
  { value: 'inactive', label: 'Inactive' },
  { value: 'unclassifiable', label: 'Unclassifiable' },
];

const columnHelper = createColumnHelper<PoolSummaryDto>();

function isSortField(value: string): value is PoolSortField {
  return SORT_OPTIONS.some((o) => o.value === value);
}

function parseStatus(value: string | null): PoolActivityStatus | '' {
  return value === 'active' || value === 'inactive' || value === 'unclassifiable' ? value : '';
}

/** "Age" sorts by creation time, so youngest-first is createdAt desc. */
function sortTitle(field: string): string | undefined {
  return field === 'createdAt' ? 'Sorts by pool creation time' : undefined;
}

function buysSells(pool: PoolSummaryDto): string | null {
  const s = pool.latestSnapshot;
  if (!s || s.buyCount24h === null || s.sellCount24h === null) return null;
  return `${formatCount(s.buyCount24h)} buys · ${formatCount(s.sellCount24h)} sells`;
}

const columns = [
  columnHelper.accessor((row) => poolPairLabel(row), {
    id: 'pair',
    header: 'Pool',
    enableSorting: false,
    cell: (info) => {
      const pool = info.row.original;
      return (
        <div className="min-w-[150px]">
          <Link
            href={poolHref(pool.networkId, pool.address)}
            className="font-medium text-ink underline-offset-2 [unicode-bidi:isolate] hover:underline"
          >
            {info.getValue()}
          </Link>
          <p className="mt-0.5 font-mono text-[11px] text-muted">{truncateAddress(pool.address, 4)}</p>
        </div>
      );
    },
  }),
  columnHelper.accessor((row) => row.dexName ?? row.dexId, {
    id: 'dex',
    header: 'DEX',
    enableSorting: false,
    cell: (info) => <span className="text-ink-secondary">{info.getValue()}</span>,
  }),
  columnHelper.accessor('ageDays', {
    id: 'createdAt',
    header: 'Age',
    cell: (info) => (
      <span
        className="font-mono tabular-nums text-ink-secondary"
        title={`Created ${formatUtcTimestamp(info.row.original.poolCreatedAt)}`}
      >
        {formatAgeDays(info.getValue())}
      </span>
    ),
  }),
  columnHelper.accessor((row) => row.latestSnapshot?.reserveUsd ?? null, {
    id: 'reserveUsd',
    header: 'Reserve',
    cell: (info) => <span className="font-mono tabular-nums text-ink">{formatUsd(info.getValue())}</span>,
  }),
  columnHelper.accessor((row) => row.latestSnapshot?.volume24hUsd ?? null, {
    id: 'volume24hUsd',
    header: '24h volume',
    cell: (info) => <span className="font-mono tabular-nums text-ink">{formatUsd(info.getValue())}</span>,
  }),
  columnHelper.accessor('transactions24h', {
    header: '24h txns',
    cell: (info) => {
      const split = buysSells(info.row.original);
      return (
        <div className="font-mono tabular-nums">
          <span className="text-ink">{info.getValue() === null ? '—' : formatCount(info.getValue())}</span>
          {split ? <p className="mt-0.5 text-[11px] text-muted">{split}</p> : null}
        </div>
      );
    },
  }),
  columnHelper.accessor('activityStatus', {
    header: 'Status',
    enableSorting: false,
    cell: (info) => <StatusBadge status={info.getValue()} />,
  }),
  columnHelper.accessor('lastSeenAt', {
    header: 'Last observed',
    cell: (info) => (
      <span className="font-mono text-[12px] tabular-nums text-muted" title={formatUtcTimestamp(info.getValue())}>
        {formatRelativeTime(info.getValue())}
      </span>
    ),
  }),
];

function SortHeader<TData, TValue>({ column, label }: { column: Column<TData, TValue>; label: string }) {
  if (!column.getCanSort()) {
    return <span>{label}</span>;
  }
  const sorted = column.getIsSorted();
  const Icon = sorted === 'asc' ? ArrowUp : sorted === 'desc' ? ArrowDown : ChevronsUpDown;
  return (
    <button
      type="button"
      onClick={column.getToggleSortingHandler()}
      title={sortTitle(column.id)}
      className={`inline-flex items-center gap-1 ${sorted ? 'text-ink' : 'text-muted hover:text-ink'}`}
    >
      {label}
      <Icon className={`size-3 ${sorted ? 'text-ink' : 'text-faint'}`} aria-hidden="true" />
    </button>
  );
}

export function PoolExplorerView() {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();

  const search = params.get('search') ?? '';
  const dex = params.get('dex') ?? '';
  const status = parseStatus(params.get('status'));
  const age = agePreset(params.get('age') ?? 'any');
  const reserve = reservePreset(params.get('reserve') ?? 'any');
  const volume = volumePreset(params.get('volume') ?? 'any');
  const sortParam = params.get('sort');
  const sort: PoolSortField = sortParam && isSortField(sortParam) ? sortParam : 'createdAt';
  const order: SortOrder = params.get('order') === 'asc' ? 'asc' : 'desc';
  const pageParam = Number(params.get('page'));
  const page = Number.isInteger(pageParam) && pageParam > 0 ? pageParam : 1;

  function update(next: Record<string, string | null>, resetPage = true) {
    const sp = new URLSearchParams(params.toString());
    for (const [key, value] of Object.entries(next)) {
      if (value === null || value === '' || value === 'any') sp.delete(key);
      else sp.set(key, value);
    }
    if (resetPage) sp.delete('page');
    const query = sp.toString();
    router.replace(query.length > 0 ? `${pathname}?${query}` : pathname, { scroll: false });
  }

  const dexesQuery = useDexesQuery('solana');
  const poolsQuery = usePoolsQuery({
    network: 'solana',
    search: search.trim() || undefined,
    dex: dex || undefined,
    status: status || undefined,
    ageMinDays: 'ageMinDays' in age ? age.ageMinDays : undefined,
    ageMaxDays: 'ageMaxDays' in age ? age.ageMaxDays : undefined,
    minReserveUsd: 'minReserveUsd' in reserve ? reserve.minReserveUsd : undefined,
    minVolume24hUsd: 'minVolume24hUsd' in volume ? volume.minVolume24hUsd : undefined,
    sort,
    order,
    page,
    limit: PAGE_SIZE,
  });

  const sorting: SortingState = useMemo(() => [{ id: sort, desc: order === 'desc' }], [order, sort]);

  const table = useReactTable({
    data: poolsQuery.data?.data ?? [],
    columns,
    state: { sorting },
    manualSorting: true,
    manualPagination: true,
    sortDescFirst: true,
    enableSortingRemoval: false,
    onSortingChange: (updater) => {
      const next = typeof updater === 'function' ? updater(sorting) : updater;
      const first = next[0];
      if (!first || !isSortField(first.id)) {
        update({ sort: null, order: null });
        return;
      }
      update({ sort: first.id, order: first.desc ? 'desc' : 'asc' });
    },
    getCoreRowModel: getCoreRowModel(),
  });

  // Only DEXs PoolTrace actually tracks pools on; the registry lists dozens more.
  const trackedDexes = (dexesQuery.data?.data ?? []).filter((d) => d.trackedPools > 0);
  const trackedTotal = trackedDexes.reduce((n, d) => n + d.trackedPools, 0);
  const dexSelectedButUntracked = dex.length > 0 && !trackedDexes.some((d) => d.dexId === dex);
  const filtersActive =
    search.length > 0 || dex.length > 0 || status.length > 0 || age.id !== 'any' || reserve.id !== 'any' || volume.id !== 'any';
  const pagination = poolsQuery.data?.pagination;
  const rows = poolsQuery.data?.data ?? [];
  const firstRow = pagination && pagination.total > 0 ? (pagination.page - 1) * pagination.limit + 1 : 0;
  const lastRow = pagination ? Math.min(pagination.total, pagination.page * pagination.limit) : 0;

  return (
    <div className="space-y-4">
      <PageHeader
        title="Pool explorer"
        description="Search, filter and sort the Solana pools PoolTrace tracks. Status is the activity classification, not a price signal."
        meta={<p aria-live="polite">{pagination ? `${formatCount(pagination.total)} matching pools` : '—'}</p>}
      />

      <div className="space-y-3 rounded-lg border border-border bg-surface-raised p-3 sm:p-4">
        <div className="max-w-md">
          <GlobalSearch placeholder="Search a token pair, e.g. BONK/SOL" size="md" />
        </div>
        <FilterGroup label="DEX">
          <FilterChip active={dex === ''} onClick={() => update({ dex: null })}>
            All <span className="ml-1 font-mono tabular-nums text-faint">{formatCount(trackedTotal)}</span>
          </FilterChip>
          {trackedDexes.map((item) => (
            <FilterChip key={item.dexId} active={dex === item.dexId} onClick={() => update({ dex: item.dexId })}>
              <span className="whitespace-nowrap">{item.name}</span>
              <span className="ml-1 font-mono tabular-nums text-faint">{formatCount(item.trackedPools)}</span>
            </FilterChip>
          ))}
          {dexSelectedButUntracked ? (
            <FilterChip active onClick={() => update({ dex: null })}>
              {dex}
            </FilterChip>
          ) : null}
        </FilterGroup>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:flex xl:flex-wrap xl:gap-x-8">
          <FilterGroup label="Pool age">
            {AGE_PRESETS.map((preset) => (
              <FilterChip key={preset.id} active={age.id === preset.id} onClick={() => update({ age: preset.id })}>
                {preset.label}
              </FilterChip>
            ))}
          </FilterGroup>
          <FilterGroup label="Min reserve">
            {RESERVE_PRESETS.map((preset) => (
              <FilterChip key={preset.id} active={reserve.id === preset.id} onClick={() => update({ reserve: preset.id })}>
                {preset.label}
              </FilterChip>
            ))}
          </FilterGroup>
          <FilterGroup label="Min 24h volume">
            {VOLUME_PRESETS.map((preset) => (
              <FilterChip key={preset.id} active={volume.id === preset.id} onClick={() => update({ volume: preset.id })}>
                {preset.label}
              </FilterChip>
            ))}
          </FilterGroup>
          <FilterGroup label="Status">
            {STATUS_OPTIONS.map((o) => (
              <FilterChip key={o.label} active={status === o.value} onClick={() => update({ status: o.value || null })}>
                {o.label}
              </FilterChip>
            ))}
          </FilterGroup>
        </div>
        {filtersActive ? (
          <div className="flex flex-wrap items-center gap-2 border-t border-border pt-3">
            {search ? (
              <button
                type="button"
                onClick={() => update({ search: null })}
                className="inline-flex h-7 items-center gap-1 rounded-md bg-surface px-2 text-[12px] font-medium text-ink"
              >
                “{search}”
                <X className="size-3" aria-hidden="true" />
                <span className="sr-only">Clear search</span>
              </button>
            ) : null}
            <button
              type="button"
              onClick={() => update({ search: null, dex: null, status: null, age: null, reserve: null, volume: null })}
              className="h-7 rounded-md px-2 text-[12px] font-medium text-muted hover:bg-surface hover:text-ink"
            >
              Clear all filters
            </button>
          </div>
        ) : null}
      </div>

      <section className="overflow-hidden rounded-lg border border-border bg-surface-raised">
        {/* Sorting for the card layout, where there are no column headers. */}
        <div className="flex items-center gap-2 border-b border-border px-4 py-2.5 md:hidden">
          <label htmlFor="pool-sort" className="text-[12px] text-muted">
            Sort by
          </label>
          <select
            id="pool-sort"
            value={sort}
            onChange={(e) => update({ sort: e.target.value, order })}
            className="h-7 rounded-md border border-border bg-surface px-1.5 text-[12px] text-ink"
          >
            {SORT_OPTIONS.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={() => update({ order: order === 'desc' ? 'asc' : 'desc' })}
            className="ml-auto inline-flex h-7 items-center gap-1 rounded-md border border-border px-2 text-[12px] text-ink"
            aria-label={`Sort ${order === 'desc' ? 'descending' : 'ascending'}; switch order`}
          >
            {order === 'desc' ? <ArrowDown className="size-3" aria-hidden /> : <ArrowUp className="size-3" aria-hidden />}
            {sort === 'createdAt' ? (order === 'desc' ? 'Newest' : 'Oldest') : order === 'desc' ? 'High → low' : 'Low → high'}
          </button>
        </div>

        {poolsQuery.isLoading ? (
          <TableSkeleton />
        ) : poolsQuery.isError ? (
          <div className="p-4">
            <ErrorNotice
              title="Could not load pools"
              detail={errorMessage(poolsQuery.error, 'API error')}
              onRetry={() => void poolsQuery.refetch()}
            />
          </div>
        ) : rows.length === 0 ? (
          <EmptyState
            title={filtersActive ? 'No pools match these filters' : 'No pools yet'}
            description={
              filtersActive
                ? 'Try a broader age or reserve range, or a different pair spelling.'
                : 'DEX registry sync and pool discovery fill this table.'
            }
          />
        ) : (
          <div className={poolsQuery.isFetching ? 'opacity-60 transition-opacity' : undefined}>
            <ul className="divide-y divide-border md:hidden">
              {rows.map((pool) => (
                <PoolCard key={pool.id} pool={pool} />
              ))}
            </ul>
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full min-w-[860px] border-collapse text-left text-[13px]">
                <thead>
                  {table.getHeaderGroups().map((headerGroup) => (
                    <tr key={headerGroup.id} className="border-b border-border text-[11px] font-medium text-muted">
                      {headerGroup.headers.map((header) => {
                        const alignRight = RIGHT_ALIGNED.has(header.column.id);
                        const sorted = header.column.getIsSorted();
                        return (
                          <th
                            key={header.id}
                            className={`h-9 px-3 font-medium ${alignRight ? 'text-right' : 'text-left'} ${header.column.id === 'pair' ? 'pl-4' : ''} ${header.column.id === 'lastSeenAt' ? 'pr-4' : ''}`}
                            aria-sort={sorted === 'asc' ? 'ascending' : sorted === 'desc' ? 'descending' : undefined}
                          >
                            {header.isPlaceholder ? null : (
                              <SortHeader
                                column={header.column}
                                label={typeof header.column.columnDef.header === 'string' ? header.column.columnDef.header : header.column.id}
                              />
                            )}
                          </th>
                        );
                      })}
                    </tr>
                  ))}
                </thead>
                <tbody>
                  {table.getRowModel().rows.map((row) => (
                    <tr key={row.id} className="border-b border-border last:border-0 hover:bg-surface">
                      {row.getVisibleCells().map((cell) => {
                        const alignRight = RIGHT_ALIGNED.has(cell.column.id);
                        return (
                          <td
                            key={cell.id}
                            className={`px-3 py-2 align-middle ${alignRight ? 'text-right' : 'text-left'} ${cell.column.id === 'pair' ? 'pl-4' : ''} ${cell.column.id === 'lastSeenAt' ? 'pr-4' : ''}`}
                          >
                            {flexRender(cell.column.columnDef.cell, cell.getContext())}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {pagination && pagination.total > 0 ? (
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border px-4 py-2.5 text-[12px] text-muted">
            <span className="tabular-nums">
              {formatCount(firstRow)}–{formatCount(lastRow)} of {formatCount(pagination.total)}
            </span>
            <div className="flex gap-1">
              <button
                type="button"
                disabled={page <= 1}
                onClick={() => update({ page: String(page - 1) }, false)}
                className="h-7 rounded-md px-2 font-medium text-ink-secondary hover:bg-surface disabled:text-faint disabled:hover:bg-transparent"
              >
                Previous
              </button>
              <button
                type="button"
                disabled={page >= pagination.totalPages}
                onClick={() => update({ page: String(page + 1) }, false)}
                className="h-7 rounded-md px-2 font-medium text-ink-secondary hover:bg-surface disabled:text-faint disabled:hover:bg-transparent"
              >
                Next
              </button>
            </div>
          </div>
        ) : null}
      </section>
    </div>
  );
}

/** Phone layout: one card per pool with every column of the table. */
function PoolCard({ pool }: { pool: PoolSummaryDto }) {
  const split = buysSells(pool);
  return (
    <li>
      <Link href={poolHref(pool.networkId, pool.address)} className="block px-4 py-3 hover:bg-surface">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="truncate text-[14px] font-medium text-ink [unicode-bidi:isolate]">{poolPairLabel(pool)}</p>
            <p className="mt-0.5 text-[12px] text-muted">
              {pool.dexName ?? pool.dexId} · {formatAgeDays(pool.ageDays)} old
            </p>
          </div>
          <StatusBadge status={pool.activityStatus} />
        </div>
        <dl className="mt-2.5 grid grid-cols-3 gap-2 text-[12px]">
          <div>
            <dt className="text-muted">Reserve</dt>
            <dd className="mt-0.5 truncate font-mono tabular-nums text-ink">{formatUsd(pool.latestSnapshot?.reserveUsd)}</dd>
          </div>
          <div>
            <dt className="text-muted">24h volume</dt>
            <dd className="mt-0.5 truncate font-mono tabular-nums text-ink">{formatUsd(pool.latestSnapshot?.volume24hUsd)}</dd>
          </div>
          <div>
            <dt className="text-muted">24h txns</dt>
            <dd className="mt-0.5 truncate font-mono tabular-nums text-ink" title={split ?? undefined}>
              {pool.transactions24h === null ? '—' : formatCount(pool.transactions24h)}
            </dd>
          </div>
        </dl>
      </Link>
    </li>
  );
}
