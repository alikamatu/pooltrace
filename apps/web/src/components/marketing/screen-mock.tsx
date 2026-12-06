import type { ReactNode } from 'react';
import { StatusBadge } from '../ui/status-badge';
import { BrowserFrame } from './browser-frame';
import { Mark } from './mark';
import {
  SAMPLE_DEXES,
  SAMPLE_NOTE,
  SAMPLE_OVERVIEW,
  SAMPLE_POOLS,
  sampleCount,
  samplePct,
  sampleUsd,
} from './sample-book';

const NAV = ['Overview', 'Pools', 'Analytics', 'Methodology'] as const;

function MiniShell({
  active,
  children,
}: {
  active: (typeof NAV)[number];
  children: ReactNode;
}) {
  return (
    <div className="flex bg-surface text-left">
      <aside className="hidden w-[168px] shrink-0 bg-background p-3.5 sm:block">
        <Mark className="size-7 text-ink" />
        <p className="mt-2 text-[13px] font-semibold tracking-[-0.02em] text-ink">PoolTrace</p>
        <ul className="mt-4 space-y-1">
          {NAV.map((item) => (
            <li
              key={item}
              className={`rounded-xl px-2.5 py-1.5 text-[12px] font-medium ${
                item === active ? 'bg-accent-soft text-accent' : 'text-ink-secondary'
              }`}
            >
              {item}
            </li>
          ))}
        </ul>
      </aside>
      <div className="min-w-0 flex-1 p-4 sm:p-5">{children}</div>
    </div>
  );
}

function Kpi({ label, value, hint }: { label: string; value: string; hint: string }) {
  return (
    <div className="rounded-xl bg-surface-raised px-3 py-2.5 shadow-card">
      <p className="text-[10px] font-semibold tracking-[0.06em] text-muted uppercase">{label}</p>
      <p className="mt-1.5 font-mono text-[18px] font-semibold tracking-[-0.03em] text-ink tabular-nums">
        {value}
      </p>
      <p className="mt-1 text-[11px] leading-4 text-muted">{hint}</p>
    </div>
  );
}

function OverviewScreen() {
  return (
    <MiniShell active="Overview">
      <h3 className="text-[15px] font-medium tracking-[-0.02em] text-ink">Overview</h3>
      <p className="mt-1 text-[12px] text-muted">Sample book of six fictional rows.</p>
      <div className="mt-3 grid grid-cols-2 gap-2 xl:grid-cols-5">
        <Kpi
          label="Tracked pools"
          value={sampleCount(SAMPLE_OVERVIEW.tracked)}
          hint={`${SAMPLE_OVERVIEW.classifiable} classifiable · ${SAMPLE_OVERVIEW.unclassifiable} unclassifiable`}
        />
        <Kpi
          label="7d+ activity"
          value={samplePct(SAMPLE_OVERVIEW.activity7d)}
          hint={`${SAMPLE_OVERVIEW.activity7dLabel} classifiable pools aged ≥ 7d`}
        />
        <Kpi
          label="30d+ activity"
          value={samplePct(SAMPLE_OVERVIEW.activity30d)}
          hint={`${SAMPLE_OVERVIEW.activity30dLabel} classifiable pools aged ≥ 30d`}
        />
        <Kpi
          label="Observed reserves"
          value={sampleUsd(SAMPLE_OVERVIEW.reservesUsd)}
          hint="Sum of known sample reserves"
        />
        <Kpi label="Net LP event flow" value="—" hint="This sample book has no events" />
      </div>
      <div className="mt-3 rounded-xl bg-surface-raised p-3.5 shadow-card">
        <p className="text-[12px] font-semibold text-ink">Cohort Activity Rate</p>
        <div className="mt-3 flex h-28 items-end gap-6">
          <Bar label="7d+" amount={samplePct(SAMPLE_OVERVIEW.activity7d)} height="75%" />
          <Bar label="30d+" amount={samplePct(SAMPLE_OVERVIEW.activity30d)} height="50%" />
        </div>
      </div>
    </MiniShell>
  );
}

function Bar({ label, amount, height }: { label: string; amount: string; height: string }) {
  return (
    <div className="flex w-16 flex-col items-center gap-1">
      <span className="font-mono text-[11px] text-ink tabular-nums">{amount}</span>
      <div className="flex h-20 w-full items-end">
        <div className="w-full rounded-sm bg-accent" style={{ height }} />
      </div>
      <span className="text-[11px] text-muted">{label}</span>
    </div>
  );
}

function PoolsScreen() {
  return (
    <MiniShell active="Pools">
      <h3 className="text-[15px] font-medium tracking-[-0.02em] text-ink">Pools</h3>
      <p className="mt-1 text-[12px] text-muted">Filter chips on the preview page actually narrow this book.</p>
      <div className="mt-3 overflow-x-auto">
        <table className="w-full min-w-[640px] text-left text-[12px]">
          <thead>
            <tr className="border-b border-border text-[10px] font-medium tracking-[0.04em] text-muted uppercase">
              <th className="h-8 pr-3 font-medium">Pair</th>
              <th className="h-8 pr-3 font-medium">DEX</th>
              <th className="h-8 pr-3 font-medium">Status</th>
              <th className="h-8 pr-3 text-right font-medium">Age</th>
              <th className="h-8 text-right font-medium">Reserve</th>
            </tr>
          </thead>
          <tbody>
            {SAMPLE_POOLS.map((pool) => (
              <tr key={pool.id} className="border-b border-border last:border-0">
                <td className="h-9 pr-3 font-medium text-ink">{pool.pair}</td>
                <td className="pr-3 text-ink-secondary">{pool.dex}</td>
                <td className="pr-3">
                  <StatusBadge status={pool.status} />
                </td>
                <td className="pr-3 text-right font-mono text-ink tabular-nums">{pool.ageDays}d</td>
                <td className="text-right font-mono text-ink tabular-nums">
                  {sampleUsd(pool.reserveUsd)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </MiniShell>
  );
}

function AnalyticsScreen() {
  return (
    <MiniShell active="Analytics">
      <h3 className="text-[15px] font-medium tracking-[-0.02em] text-ink">Analytics</h3>
      <p className="mt-1 text-[12px] text-muted">
        Same age window on both DEXs, with the sample size written out.
      </p>
      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        {SAMPLE_DEXES.map((dex) => (
          <div key={dex.name} className="rounded-xl bg-surface-raised p-4 shadow-card">
            <p className="text-[13px] font-semibold text-ink">{dex.name}</p>
            <p className="mt-2 font-mono text-[20px] font-semibold tracking-[-0.03em] text-ink tabular-nums">
              {samplePct(dex.active7d / dex.classifiable7d)} ({dex.active7d} / {dex.classifiable7d} pools)
            </p>
            <p className="mt-1 text-[12px] text-muted">
              7d+ activity rate
            </p>
            <p className="mt-2 text-[12px] text-ink-secondary">
              {dex.tracked} tracked · {dex.classifiable} classifiable · {dex.unclassifiable}{' '}
              unclassifiable
            </p>
          </div>
        ))}
      </div>
    </MiniShell>
  );
}

function DetailScreen() {
  const pool = SAMPLE_POOLS[0];
  if (!pool) {
    return null;
  }
  return (
    <MiniShell active="Pools">
      <p className="text-[12px] text-muted">Pools / Detail</p>
      <h3 className="mt-1 text-[18px] font-medium tracking-[-0.02em] text-ink">{pool.pair}</h3>
      <p className="mt-1 font-mono text-[12px] text-muted">{pool.label}</p>
      <div className="mt-3">
        <StatusBadge status={pool.status} />
      </div>
      <dl className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
        <Kpi label="Reserve" value={sampleUsd(pool.reserveUsd)} hint={pool.dex} />
        <Kpi label="24h volume" value={sampleUsd(pool.volume24hUsd)} hint="Sample book" />
        <Kpi label="24h tx" value={sampleCount(pool.transactions24h)} hint="Buys + sells" />
        <Kpi label="Age" value={`${pool.ageDays}d`} hint="Counts in the 7d+ rate" />
      </dl>
      <div className="mt-3 rounded-xl bg-surface-raised px-4 py-6 text-center shadow-card">
        <p className="text-[13px] font-medium text-ink">OHLCV</p>
        <p className="mt-1 text-[12px] text-muted">
          This sample book has no candles. The app chart uses observed closes only.
        </p>
      </div>
    </MiniShell>
  );
}

export function ScreenMock({
  variant,
  tilt = false,
}: {
  variant: 'overview' | 'pools' | 'analytics' | 'detail';
  tilt?: boolean;
}) {
  const label =
    variant === 'overview'
      ? 'PoolTrace · Overview'
      : variant === 'pools'
        ? 'PoolTrace · Pools'
        : variant === 'analytics'
          ? 'PoolTrace · Analytics'
          : 'PoolTrace · Pool detail';

  return (
    <figure>
      <BrowserFrame label={label} tilt={tilt}>
        {variant === 'overview' ? <OverviewScreen /> : null}
        {variant === 'pools' ? <PoolsScreen /> : null}
        {variant === 'analytics' ? <AnalyticsScreen /> : null}
        {variant === 'detail' ? <DetailScreen /> : null}
      </BrowserFrame>
      <figcaption className="mt-3 text-[12px] leading-5 text-muted">{SAMPLE_NOTE}</figcaption>
    </figure>
  );
}
