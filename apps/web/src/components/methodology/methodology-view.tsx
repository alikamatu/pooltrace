'use client';

import { errorMessage } from '../../lib/errors';
import { useMethodologyQuery } from '../../hooks/use-pooltrace-queries';
import {
  formatCount,
  formatRelativeTime,
  formatUsd,
  formatUtcTimestamp,
  isStaleTimestamp,
} from '../../lib/formatters';
import { DocSkeleton, ErrorNotice, StaleNotice } from '../ui/data-state';
import { PageHeader } from '../ui/page-header';

export function MethodologyView() {
  const query = useMethodologyQuery();

  if (query.isLoading) {
    return <DocSkeleton />;
  }

  if (query.isError || !query.data) {
    return (
      <div className="max-w-[720px] space-y-4">
        <PageHeader
          title="Methodology"
          description="Definitions, thresholds, and coverage limits for every figure in PoolTrace."
        />
        <ErrorNotice
          title="Unable to load methodology"
          detail={errorMessage(query.error, 'Unable to load methodology.')}
          onRetry={() => void query.refetch()}
        />
      </div>
    );
  }

  const data = query.data;

  return (
    <article className="max-w-[780px] space-y-6">
      <PageHeader
        title="Methodology"
        description="Definitions, thresholds, and coverage limits for every figure in PoolTrace."
        meta={
          <div>
            <p className="font-mono text-[12px] text-ink">v{data.version}</p>
            <p>As of {formatUtcTimestamp(data.asOf)}</p>
          </div>
        }
      />

      {data.lastSuccessfulSyncAt && isStaleTimestamp(data.lastSuccessfulSyncAt) ? (
        <StaleNotice
          title="Sync timestamp is stale"
          detail={`Last successful sync was ${formatRelativeTime(data.lastSuccessfulSyncAt)}.`}
        />
      ) : null}

      <section className="rounded-2xl bg-surface-raised p-6 shadow-card">
        <h2 className="text-[17px] font-semibold tracking-[-0.02em] text-ink">
          Data Attribution
        </h2>
        <p className="mt-2 text-[14px] leading-6 text-ink-secondary">
          {data.attribution.statement}
        </p>
        <p className="mt-2 text-[13px] text-muted">
          <a
            href={data.attribution.url}
            target="_blank"
            rel="noreferrer"
            className="text-accent underline-offset-2 hover:underline"
          >
            {data.attribution.provider} API
          </a>
          <span className="px-1.5 text-faint" aria-hidden="true">
            ·
          </span>
          Last sync {formatUtcTimestamp(data.lastSuccessfulSyncAt)}
        </p>
      </section>

      <section className="rounded-2xl bg-surface-raised p-6 shadow-card">
        <h2 className="text-[17px] font-semibold tracking-[-0.02em] text-ink">
          Active-Pool Thresholds
        </h2>
        <p className="mt-2 text-[14px] leading-6 text-ink-secondary">
          A pool is active only when every input is present and all three gates pass.
          A missing input is unclassifiable, not inactive, and drops out of the rate denominator.
        </p>
        <dl className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
          <Threshold label="Reserve" value={formatUsd(data.thresholds.reserveUsd)} />
          <Threshold label="24h volume" value={formatUsd(data.thresholds.volume24hUsd)} />
          <Threshold
            label="24h transactions"
            value={formatCount(data.thresholds.transactions24h)}
          />
        </dl>
      </section>

      <section className="rounded-2xl bg-surface-raised p-6 shadow-card">
        <h2 className="text-[17px] font-semibold tracking-[-0.02em] text-ink">
          Metric Definitions
        </h2>
        <div className="mt-2">
          {data.definitions.map((definition) => (
            <div key={definition.id} className="border-b border-border py-5 last:border-0">
              <h3 className="text-[14px] font-medium text-ink">{definition.title}</h3>
              <pre className="mt-3 overflow-x-auto rounded-lg bg-surface px-3 py-2 font-mono text-[12px] leading-5 text-ink">
                {definition.formula}
              </pre>
              <p className="mt-2 text-[13px] leading-6 text-ink-secondary">
                {definition.notes}
              </p>
            </div>
          ))}
        </div>
      </section>

      <section className="rounded-2xl bg-surface-raised p-6 shadow-card">
        <h2 className="text-[17px] font-semibold tracking-[-0.02em] text-ink">
          Supported DEXs
        </h2>
        {data.supportedDexes.length === 0 ? (
          <p className="mt-2 text-[13px] leading-6 text-muted">
            No DEX registry rows have been synced yet.
          </p>
        ) : (
          <ul className="mt-3 divide-y divide-border border-y border-border">
            {data.supportedDexes.map((dex) => (
              <li
                key={dex.id}
                className="flex items-center justify-between gap-3 py-2.5 text-[13px]"
              >
                <span className="font-medium text-ink">{dex.name}</span>
                <span className="text-muted">
                  {dex.supportsLiquidityEvents ? 'LP events covered' : 'LP events not covered'}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="rounded-2xl bg-surface-raised p-6 shadow-card">
        <h2 className="text-[17px] font-semibold tracking-[-0.02em] text-ink">
          Refresh Cadence
        </h2>
        <dl className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
          <Threshold label="Discovery" value={`${formatCount(data.refreshCadenceMinutes.poolDiscovery)}m`} />
          <Threshold label="Snapshots" value={`${formatCount(data.refreshCadenceMinutes.snapshotRefresh)}m`} />
          <Threshold label="LP events" value={`${formatCount(data.refreshCadenceMinutes.liquidityEventRefresh)}m`} />
          <Threshold label="Analytics" value={`${formatCount(data.refreshCadenceMinutes.analyticsRefresh)}m`} />
        </dl>
      </section>

      <section className="rounded-2xl bg-surface-raised p-6 shadow-card">
        <h2 className="text-[17px] font-semibold tracking-[-0.02em] text-ink">
          Key Metric Distinctions
        </h2>
        <p className="mt-2 text-[14px] leading-6 text-ink-secondary">
          PoolTrace deliberately separates five distinct market concepts so they are never conflated.
        </p>
        <div className="mt-4 overflow-x-auto">
          <table className="w-full min-w-[560px] border-collapse text-left text-[13px]">
            <thead>
              <tr className="border-b border-border text-[11px] font-semibold uppercase tracking-[0.04em] text-muted">
                <th className="h-9 pr-3">Concept</th>
                <th className="h-9 px-3">What It Measures</th>
                <th className="h-9 pl-3">What It Does Not Measure</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/60">
              {[
                [
                  'Current Activity Rate',
                  'Share of classifiable pools clearing all 3 thresholds right now: (ActivePools / ClassifiablePools) × 100.',
                  'Continuous historical survival or future persistence.',
                ],
                [
                  'Historical Trading Volume',
                  'Daily traded USD from persisted OHLCV candles on days with trades.',
                  'Pool reserves or total Solana DEX volume.',
                ],
                [
                  'LP Event Flows',
                  'Sum of price-checked USD at the moment LPs add or remove positions (PumpSwap & Meteora DAMM v2).',
                  'Current TVL or exact net reserve change.',
                ],
                [
                  'Current Pool Reserves',
                  'Latest observed USD reserve snapshot per tracked pool.',
                  'Historical launch reserves or network-wide TVL.',
                ],
                [
                  'Historical Liquidity Retention',
                  'Requires multi-point snapshots collected from launch forward over time.',
                  'Never backfilled retroactively from today’s reserve.',
                ],
              ].map(([concept, measures, notMeasures]) => (
                <tr key={concept}>
                  <td className="py-3 pr-3 font-medium text-ink">{concept}</td>
                  <td className="py-3 px-3 text-ink-secondary">{measures}</td>
                  <td className="py-3 pl-3 text-muted">{notMeasures}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="rounded-2xl bg-surface-raised p-6 shadow-card">
        <h2 className="text-[17px] font-semibold tracking-[-0.02em] text-ink">
          Coverage Caveats
        </h2>
        <ul className="mt-3 space-y-2">
          {data.coverageCaveats.map((caveat) => (
            <li key={caveat} className="text-[13px] leading-6 text-ink-secondary">
              {caveat}
            </li>
          ))}
        </ul>
      </section>
    </article>
  );
}

function Threshold({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl bg-surface px-4 py-3">
      <dt className="text-[11px] font-semibold uppercase tracking-[0.06em] text-muted">
        {label}
      </dt>
      <dd className="mt-1 font-mono text-[16px] font-semibold tabular-nums text-ink">{value}</dd>
    </div>
  );
}
