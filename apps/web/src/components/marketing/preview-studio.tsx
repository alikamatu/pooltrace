'use client';

import { useMemo, useState } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { FilterChip, FilterGroup } from '../ui/filter-chip';
import { StatusBadge } from '../ui/status-badge';
import { BrowserFrame } from './browser-frame';
import { ScreenMock } from './screen-mock';
import {
  SAMPLE_NOTE,
  SAMPLE_POOLS,
  SAMPLE_THRESHOLDS,
  type SamplePool,
  type SampleStatus,
  sampleCount,
  sampleUsd,
} from './sample-book';

const TABS = [
  { id: 'overview', label: 'Overview' },
  { id: 'pools', label: 'Pools' },
  { id: 'analytics', label: 'Analytics' },
  { id: 'detail', label: 'Detail' },
] as const;

type TabId = (typeof TABS)[number]['id'];
type DexFilter = 'all' | 'pumpswap' | 'meteora';
type StatusFilter = 'all' | SampleStatus;

export function PreviewStudio() {
  const [tab, setTab] = useState<TabId>('pools');
  const reduced = useReducedMotion();

  return (
    <div>
      <div
        role="tablist"
        aria-label="Sample screens"
        className="inline-flex gap-1 overflow-x-auto rounded-full bg-surface p-1.5"
      >
        {TABS.map((item) => {
          const selected = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              role="tab"
              id={`tab-${item.id}`}
              aria-selected={selected}
              aria-controls={`panel-${item.id}`}
              className={`h-9 shrink-0 rounded-full px-4 text-[13.5px] font-medium transition-all duration-200 ${
                selected
                  ? 'bg-surface-raised text-ink shadow-card'
                  : 'text-muted hover:text-ink'
              }`}
              onClick={() => setTab(item.id)}
            >
              {item.label}
            </button>
          );
        })}
      </div>
      <motion.div
        key={tab}
        role="tabpanel"
        id={`panel-${tab}`}
        aria-labelledby={`tab-${tab}`}
        className="pt-5"
        initial={reduced ? false : { opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={reduced ? { duration: 0 } : { duration: 0.22 }}
      >
        {tab === 'pools' ? <SampleExplorer /> : null}
        {tab === 'overview' ? <ScreenMock variant="overview" /> : null}
        {tab === 'analytics' ? <ScreenMock variant="analytics" /> : null}
        {tab === 'detail' ? <ScreenMock variant="detail" /> : null}
      </motion.div>
    </div>
  );
}

function SampleExplorer() {
  const [dex, setDex] = useState<DexFilter>('all');
  const [status, setStatus] = useState<StatusFilter>('all');
  const [selectedId, setSelectedId] = useState<string>(SAMPLE_POOLS[0]?.id ?? 'a');
  const [sort, setSort] = useState<{ key: 'age' | 'reserve'; dir: 'asc' | 'desc' }>({
    key: 'age',
    dir: 'desc',
  });

  const rows = useMemo(() => {
    const filtered = SAMPLE_POOLS.filter((pool) => {
      if (dex !== 'all' && pool.dexId !== dex) {
        return false;
      }
      if (status !== 'all' && pool.status !== status) {
        return false;
      }
      return true;
    });
    return [...filtered].sort((a, b) => {
      const left = sort.key === 'age' ? a.ageDays : (a.reserveUsd ?? -1);
      const right = sort.key === 'age' ? b.ageDays : (b.reserveUsd ?? -1);
      return sort.dir === 'asc' ? left - right : right - left;
    });
  }, [dex, sort.dir, sort.key, status]);

  const selected = rows.find((pool) => pool.id === selectedId) ?? rows[0] ?? null;

  function toggleSort(key: 'age' | 'reserve') {
    setSort((current) =>
      current.key === key
        ? { key, dir: current.dir === 'asc' ? 'desc' : 'asc' }
        : { key, dir: 'desc' },
    );
  }

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_280px]">
      <BrowserFrame label="PoolTrace · Pools · sample book">
        <div className="bg-background p-3 sm:p-4">
          <div className="flex flex-wrap gap-4">
            <FilterGroup label="DEX">
              <FilterChip active={dex === 'all'} onClick={() => setDex('all')}>
                All
              </FilterChip>
              <FilterChip active={dex === 'pumpswap'} onClick={() => setDex('pumpswap')}>
                PumpSwap
              </FilterChip>
              <FilterChip active={dex === 'meteora'} onClick={() => setDex('meteora')}>
                Meteora DAMM v2
              </FilterChip>
            </FilterGroup>
            <FilterGroup label="Status">
              {(
                [
                  ['all', 'All'],
                  ['active', 'Active'],
                  ['inactive', 'Inactive'],
                  ['unclassifiable', 'Unclassifiable'],
                ] as const
              ).map(([value, label]) => (
                <FilterChip
                  key={value}
                  active={status === value}
                  onClick={() => setStatus(value)}
                >
                  {label}
                </FilterChip>
              ))}
            </FilterGroup>
          </div>
          <p className="mt-3 text-[12px] text-muted" aria-live="polite">
            {rows.length} sample {rows.length === 1 ? 'row' : 'rows'}
          </p>
          <div className="mt-2 overflow-x-auto">
            <table className="w-full min-w-[680px] text-left text-[13px]">
              <caption className="sr-only">{SAMPLE_NOTE}</caption>
              <thead>
                <tr className="border-b border-border text-[11px] font-medium text-muted">
                  <th className="h-9 pr-3 font-medium">Pair</th>
                  <th className="pr-3 font-medium">DEX</th>
                  <th className="pr-3 font-medium">Status</th>
                  <th className="pr-3 text-right font-medium">
                    <SortButton
                      label="Age"
                      pressed={sort.key === 'age'}
                      dir={sort.dir}
                      onClick={() => toggleSort('age')}
                    />
                  </th>
                  <th className="text-right font-medium">
                    <SortButton
                      label="Reserve"
                      pressed={sort.key === 'reserve'}
                      dir={sort.dir}
                      onClick={() => toggleSort('reserve')}
                    />
                  </th>
                </tr>
              </thead>
              <tbody>
                {rows.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-8 text-center text-[13px] text-muted">
                      No sample rows match these filters.
                    </td>
                  </tr>
                ) : (
                  rows.map((pool) => {
                    const isSelected = selected?.id === pool.id;
                    return (
                      <tr key={pool.id} className={isSelected ? 'bg-accent-soft' : undefined}>
                        <td className="h-10 pr-3">
                          <button
                            type="button"
                            className="font-medium text-ink"
                            aria-pressed={isSelected}
                            onClick={() => setSelectedId(pool.id)}
                          >
                            {pool.pair}
                          </button>
                        </td>
                        <td className="pr-3 text-ink-secondary">{pool.dex}</td>
                        <td className="pr-3">
                          <StatusBadge status={pool.status} />
                        </td>
                        <td className="pr-3 text-right font-mono tabular-nums">{pool.ageDays}d</td>
                        <td className="text-right font-mono tabular-nums">
                          {sampleUsd(pool.reserveUsd)}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      </BrowserFrame>
      <ClassificationCard pool={selected} />
    </div>
  );
}

function SortButton({
  label,
  pressed,
  dir,
  onClick,
}: {
  label: string;
  pressed: boolean;
  dir: 'asc' | 'desc';
  onClick: () => void;
}) {
  return (
    <button type="button" className="font-medium text-muted hover:text-ink" onClick={onClick}>
      {label}
      {pressed ? <span className="sr-only">, sorted {dir === 'asc' ? 'ascending' : 'descending'}</span> : null}
      <span aria-hidden="true">{pressed ? (dir === 'asc' ? ' ↑' : ' ↓') : ''}</span>
    </button>
  );
}

function ClassificationCard({ pool }: { pool: SamplePool | null }) {
  if (!pool) {
    return (
      <aside className="rounded-3xl bg-surface p-6 text-[13.5px] leading-6 text-muted">
        Select a sample row to see how the default gates treat it.
      </aside>
    );
  }

  const gates = [
    {
      name: 'Reserve',
      value: sampleUsd(pool.reserveUsd),
      gate: `≥ ${sampleUsd(SAMPLE_THRESHOLDS.reserveUsd)}`,
      state:
        pool.reserveUsd == null
          ? 'missing'
          : pool.reserveUsd >= SAMPLE_THRESHOLDS.reserveUsd
            ? 'pass'
            : 'fail',
    },
    {
      name: '24h volume',
      value: sampleUsd(pool.volume24hUsd),
      gate: `≥ ${sampleUsd(SAMPLE_THRESHOLDS.volume24hUsd)}`,
      state:
        pool.volume24hUsd == null
          ? 'missing'
          : pool.volume24hUsd >= SAMPLE_THRESHOLDS.volume24hUsd
            ? 'pass'
            : 'fail',
    },
    {
      name: '24h transactions',
      value: sampleCount(pool.transactions24h),
      gate: `≥ ${sampleCount(SAMPLE_THRESHOLDS.transactions24h)}`,
      state:
        pool.transactions24h == null
          ? 'missing'
          : pool.transactions24h >= SAMPLE_THRESHOLDS.transactions24h
            ? 'pass'
            : 'fail',
    },
  ] as const;

  const ageNote =
    pool.ageDays >= 30
      ? 'Old enough for both the 7d+ and 30d+ rates, if it is classifiable.'
      : pool.ageDays >= 7
        ? 'Old enough for the 7d+ rate only.'
        : 'Too new for either age rate.';

  return (
    <aside className="rounded-3xl bg-surface p-6" aria-live="polite">
      <p className="text-[11px] font-semibold tracking-[0.06em] text-accent uppercase">
        Why This Status
      </p>
      <h3 className="mt-2 text-[15px] font-medium text-ink">{pool.pair}</h3>
      <p className="mt-1 text-[13px] text-ink-secondary">
        <StatusBadge status={pool.status} />
      </p>
      <ul className="mt-4 space-y-2">
        {gates.map((gate) => (
          <li key={gate.name} className="flex items-start justify-between gap-3 text-[12px]">
            <span>
              <span className="block font-medium text-ink">{gate.name}</span>
              <span className="text-muted">
                {gate.value} · {gate.gate}
              </span>
            </span>
            <span
              className={
                gate.state === 'pass'
                  ? 'text-success'
                  : gate.state === 'fail'
                    ? 'text-danger'
                    : 'text-muted'
              }
            >
              {gate.state === 'pass' ? 'Pass' : gate.state === 'fail' ? 'Miss' : 'Missing'}
            </span>
          </li>
        ))}
      </ul>
      <p className="mt-4 text-[12px] leading-5 text-muted">
        {pool.status === 'unclassifiable'
          ? 'A missing input is not treated as zero or as inactive. This row leaves the activity-rate denominator.'
          : pool.status === 'active'
            ? 'Every input is present and every gate passes.'
            : 'Every input is present, and at least one gate misses. The row stays in the denominator as not active.'}{' '}
        {ageNote}
      </p>
    </aside>
  );
}
