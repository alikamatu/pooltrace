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
import {
  formatAgeDays,
  formatCount,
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
import { errorMessage } from '../../lib/errors';
import { poolHref, poolPairLabel } from '../../lib/pools';
import { EmptyState, ErrorNotice, TableSkeleton } from '../ui/data-state';
import { FilterChip, FilterGroup } from '../ui/filter-chip';
import { PageHeader } from '../ui/page-header';
import { StatusBadge } from '../ui/status-badge';

const SORT_FIELDS = [
  'createdAt',
  'reserveUsd',
  'volume24hUsd',
  'transactions24h',
  'lastSeenAt',
] as const;

const RIGHT_ALIGNED = new Set<string>([
  'createdAt',
  'reserveUsd',
  'volume24hUsd',
  'transactions24h',
  'lastSeenAt',
]);

const columnHelper = createColumnHelper<PoolSummaryDto>();

function isSortField(value: string): value is PoolSortField {
  return (SORT_FIELDS as readonly string[]).includes(value);
}

function parseStatus(value: string | null): PoolActivityStatus | '' {
  if (value === 'active' || value === 'inactive' || value === 'unclassifiable') {
    return value;
  }
  return '';
}

function parseSort(value: string | null): PoolSortField {
  if (value && isSortField(value)) {
    return value;
  }
  return 'createdAt';
}

function parseOrder(value: string | null): SortOrder {
  return value === 'asc' ? 'asc' : 'desc';
}

const columns = [
  columnHelper.accessor((row) => poolPairLabel(row), {
    id: 'pair',
    header: 'Pair',
    enableSorting: false,
    cell: (info) => {
      const pool = info.row.original;
      return (
        <div className="min-w-[140px]">
          <Link
            href={poolHref(pool.networkId, pool.address)}
            className="font-medium text-ink underline-offset-2 hover:underline"
          >
            {info.getValue()}
          </Link>
          {pool.name && pool.name !== info.getValue() ? (
            <p className="mt-0.5 text-[11px] text-muted">{pool.name}</p>
          ) : null}
        </div>
      );
    },
  }),
  columnHelper.accessor((row) => row.dexName ?? row.dexId, {
    id: 'dex',
    header: 'DEX',
    enableSorting: false,
    cell: (info) => (
      <span className="text-ink-secondary">{info.getValue()}</span>
    ),
  }),
  columnHelper.accessor('address', {
    header: 'Address',
    enableSorting: false,
    cell: (info) => (
      <span className="font-mono text-[12px] text-muted">
        {truncateAddress(info.getValue(), 4)}
      </span>
    ),
  }),
  columnHelper.accessor('ageDays', {
    id: 'createdAt',
    header: 'Age',
    cell: (info) => (
      <span className="font-mono tabular-nums text-ink-secondary">
        {formatAgeDays(info.getValue())}
      </span>
    ),
  }),
  columnHelper.accessor((row) => row.latestSnapshot?.reserveUsd ?? null, {
    id: 'reserveUsd',
    header: 'Reserve',
    cell: (info) => (
      <span className="font-mono tabular-nums text-ink">{formatUsd(info.getValue())}</span>
    ),
  }),
  columnHelper.accessor((row) => row.latestSnapshot?.volume24hUsd ?? null, {
    id: 'volume24hUsd',
    header: '24h volume',
    cell: (info) => (
      <span className="font-mono tabular-nums text-ink">{formatUsd(info.getValue())}</span>
    ),
  }),
  columnHelper.accessor('transactions24h', {
    header: '24h txns',
    cell: (info) => (
      <span className="font-mono tabular-nums text-ink">
        {info.getValue() === null ? '—' : formatCount(info.getValue())}
      </span>
    ),
  }),
  columnHelper.accessor('activityStatus', {
    header: 'Status',
    enableSorting: false,
    cell: (info) => <StatusBadge status={info.getValue()} />,
  }),
  columnHelper.accessor('lastSeenAt', {
    header: 'Last observed',
    cell: (info) => (
      <span className="font-mono text-[12px] tabular-nums text-muted">
        {formatUtcTimestamp(info.getValue())}
      </span>
    ),
  }),
];

function SortHeader<TData, TValue>({
  column,
  label,
}: {
  column: Column<TData, TValue>;
  label: string;
}) {
  if (!column.getCanSort()) {
    return <span>{label}</span>;
  }
  const sorted = column.getIsSorted();
  const Icon = sorted === 'asc' ? ArrowUp : sorted === 'desc' ? ArrowDown : ChevronsUpDown;
  return (
    <button
      type="button"
      onClick={column.getToggleSortingHandler()}
      title={column.id === 'createdAt' ? 'Sorts by pool creation time' : undefined}
      className={`inline-flex items-center gap-1 ${
        sorted ? 'text-ink' : 'text-muted hover:text-ink'
      }`}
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
  const sort = parseSort(params.get('sort'));
  const order = parseOrder(params.get('order'));
  const pageParam = Number(params.get('page'));
  const page = Number.isInteger(pageParam) && pageParam > 0 ? pageParam : 1;

  function update(next: Record<string, string | null>, resetPage = true) {
    const sp = new URLSearchParams(params.toString());
    for (const [key, value] of Object.entries(next)) {
      if (value === null || value === '' || value === 'any') {
        sp.delete(key);
      } else {
        sp.set(key, value);
      }
    }
    if (resetPage) {
      sp.delete('page');
    }
    const query = sp.toString();
    router.replace(query.length > 0 ? `${pathname}?${query}` : pathname, {
      scroll: false,
    });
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
    limit: 25,
  });

  const sorting: SortingState = useMemo(
    () => [{ id: sort, desc: order === 'desc' }],
    [order, sort],
  );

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

  const dexes = dexesQuery.data?.data ?? [];
  const knownDex = dexes.some((item) => item.dexId === dex);
  const filtersActive =
    search.length > 0 ||
    dex.length > 0 ||
    status.length > 0 ||
    age.id !== 'any' ||
    reserve.id !== 'any' ||
    volume.id !== 'any';
  const total = poolsQuery.data?.pagination.total;

  return (
    <div className="space-y-4">
      <PageHeader
        title="Pools"
        description="Sort and filter persisted Solana pools. Status is the activity classification, not a price signal."
        meta={
          <p aria-live="polite">
            {total === undefined ? '—' : `${formatCount(total)} pools`}
          </p>
        }
      />

      <div className="space-y-3 border-b border-border pb-4">
        <FilterGroup label="DEX">
          <div className="flex max-w-full gap-1 overflow-x-auto pb-0.5">
            <FilterChip active={dex === ''} onClick={() => update({ dex: null })}>
              All
            </FilterChip>
            {dexes.map((item) => (
              <FilterChip
                key={item.dexId}
                active={dex === item.dexId}
                onClick={() => update({ dex: item.dexId })}
              >
                <span className="whitespace-nowrap">{item.name}</span>
              </FilterChip>
            ))}
            {dex && !knownDex ? (
              <FilterChip active onClick={() => update({ dex: null })}>
                {dex}
              </FilterChip>
            ) : null}
          </div>
        </FilterGroup>
        <div className="flex flex-col gap-3 lg:flex-row lg:flex-wrap lg:gap-x-8 lg:gap-y-3">
          <FilterGroup label="Age">
            {AGE_PRESETS.map((preset) => (
              <FilterChip
                key={preset.id}
                active={age.id === preset.id}
                onClick={() => update({ age: preset.id })}
              >
                {preset.label}
              </FilterChip>
            ))}
          </FilterGroup>
          <FilterGroup label="Min reserve">
            {RESERVE_PRESETS.map((preset) => (
              <FilterChip
                key={preset.id}
                active={reserve.id === preset.id}
                onClick={() => update({ reserve: preset.id })}
              >
                {preset.label}
              </FilterChip>
            ))}
          </FilterGroup>
          <FilterGroup label="Min volume">
            {VOLUME_PRESETS.map((preset) => (
              <FilterChip
                key={preset.id}
                active={volume.id === preset.id}
                onClick={() => update({ volume: preset.id })}
              >
                {preset.label}
              </FilterChip>
            ))}
          </FilterGroup>
          <FilterGroup label="Status">
            <FilterChip active={status === ''} onClick={() => update({ status: null })}>
              All
            </FilterChip>
            <FilterChip
              active={status === 'active'}
              onClick={() => update({ status: 'active' })}
            >
              Active
            </FilterChip>
            <FilterChip
              active={status === 'inactive'}
              onClick={() => update({ status: 'inactive' })}
            >
              Inactive
            </FilterChip>
            <FilterChip
              active={status === 'unclassifiable'}
              onClick={() => update({ status: 'unclassifiable' })}
            >
              Unclassifiable
            </FilterChip>
          </FilterGroup>
        </div>
        {filtersActive ? (
          <div className="flex flex-wrap items-center gap-2">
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
              onClick={() =>
                update({
                  search: null,
                  dex: null,
                  status: null,
                  age: null,
                  reserve: null,
                  volume: null,
                })
              }
              className="h-7 rounded-md px-2 text-[12px] font-medium text-muted hover:bg-surface hover:text-ink"
            >
              Clear filters
            </button>
          </div>
        ) : null}
      </div>

      <section className="overflow-hidden rounded-lg border border-border bg-surface-raised">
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
        ) : !poolsQuery.data || poolsQuery.data.data.length === 0 ? (
          <EmptyState
            title={filtersActive ? 'No pools match these filters' : 'No pools yet'}
            description="DEX registry sync and pool discovery fill this table. Unknown reserves stay as an em dash."
          />
        ) : (
          <>
            <div className={poolsQuery.isFetching ? 'opacity-60' : undefined}>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[920px] border-collapse text-left text-[13px]">
                  <thead>
                    {table.getHeaderGroups().map((headerGroup) => (
                      <tr
                        key={headerGroup.id}
                        className="border-b border-border text-[11px] font-medium text-muted"
                      >
                        {headerGroup.headers.map((header) => {
                          const alignRight = RIGHT_ALIGNED.has(header.column.id);
                          return (
                            <th
                              key={header.id}
                              className={`h-9 px-3 font-medium ${alignRight ? 'text-right' : 'text-left'} ${header.column.id === 'pair' ? 'pl-4' : ''} ${header.column.id === 'lastSeenAt' ? 'pr-4' : ''}`}
                              aria-sort={
                                header.column.getIsSorted() === 'asc'
                                  ? 'ascending'
                                  : header.column.getIsSorted() === 'desc'
                                    ? 'descending'
                                    : 'none'
                              }
                            >
                              {header.isPlaceholder ? null : (
                              <SortHeader
                                column={header.column}
                                label={
                                  typeof header.column.columnDef.header === 'string'
                                    ? header.column.columnDef.header
                                    : header.column.id
                                }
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
                      <tr
                        key={row.id}
                        className="border-b border-border last:border-0 hover:bg-surface"
                      >
                        {row.getVisibleCells().map((cell) => {
                          const alignRight = RIGHT_ALIGNED.has(cell.column.id);
                          return (
                            <td
                              key={cell.id}
                              className={`h-10 px-3 align-middle ${alignRight ? 'text-right' : 'text-left'} ${cell.column.id === 'pair' ? 'pl-4' : ''} ${cell.column.id === 'lastSeenAt' ? 'pr-4' : ''}`}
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
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border px-4 py-2.5 text-[12px] text-muted">
              <span>
                Page {formatCount(poolsQuery.data.pagination.page)} of{' '}
                {formatCount(Math.max(1, poolsQuery.data.pagination.totalPages))}
              </span>
              <div className="flex gap-1">
                <button
                  type="button"
                  disabled={page <= 1}
                  onClick={() => update({ page: String(page - 1) }, false)}
                  className="h-7 rounded-md px-2 font-medium text-ink-secondary hover:bg-surface disabled:text-faint"
                >
                  Previous
                </button>
                <button
                  type="button"
                  disabled={page >= poolsQuery.data.pagination.totalPages}
                  onClick={() => update({ page: String(page + 1) }, false)}
                  className="h-7 rounded-md px-2 font-medium text-ink-secondary hover:bg-surface disabled:text-faint"
                >
                  Next
                </button>
              </div>
            </div>
          </>
        )}
      </section>
    </div>
  );
}
