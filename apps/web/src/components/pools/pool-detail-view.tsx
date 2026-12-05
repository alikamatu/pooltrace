'use client';

import type { OhlcvTimeframe } from '@pooltrace/contracts';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { useState } from 'react';
import {
  poolOhlcvKey,
  useMethodologyQuery,
  usePoolDetailQuery,
  usePoolEventsQuery,
  usePoolOhlcvQuery,
} from '../../hooks/use-pooltrace-queries';
import { ApiStatusError, poolTraceApi } from '../../lib/api-client';
import { errorMessage } from '../../lib/errors';
import { ChartSkeleton, EmptyState, ErrorNotice, Panel } from '../ui/data-state';
import { LiquidityEventTable } from './liquidity-event-table';
import { PoolComposition } from './pool-composition';
import { PoolDataCoverage } from './pool-data-coverage';
import { PoolHeader } from './pool-header';
import { DEFAULT_RANGE, PoolOhlcvChart } from './pool-ohlcv-chart';
import { PoolSnapshotHistory } from './pool-snapshot-history';
import { PoolActivityAssessment, PoolStatistics, PoolStatisticsSkeleton } from './pool-statistics';

const EVENTS_PER_PAGE = 25;

/**
 * One pool, top to bottom: identity, current statistics and why it has its
 * status, price and volume history, liquidity movements, composition, and
 * how much of its history PoolTrace holds.
 */
export function PoolDetailView({ network, address }: { network: string; address: string }) {
  const [chosenTimeframe, setTimeframe] = useState<OhlcvTimeframe | null>(null);
  const [chosenRange, setRange] = useState<number | null>(null);
  const [eventsPage, setEventsPage] = useState(1);
  const queryClient = useQueryClient();
  const detailQuery = usePoolDetailQuery(network, address);
  const methodology = useMethodologyQuery();
  const eventsQuery = usePoolEventsQuery(network, address, eventsPage, EVENTS_PER_PAGE);
  // Young pools have at most a handful of daily candles; start them on hourly.
  const ageDays = detailQuery.data?.ageDays ?? null;
  const timeframe: OhlcvTimeframe = chosenTimeframe ?? (ageDays !== null && ageDays < 7 ? 'hour' : 'day');
  const range = chosenRange ?? DEFAULT_RANGE[timeframe];
  const ohlcvQuery = usePoolOhlcvQuery(network, address, timeframe, range, detailQuery.isSuccess);
  const fetchCandles = useMutation({
    mutationFn: ({ tf, limit }: { tf: OhlcvTimeframe; limit: number }) =>
      poolTraceApi.getPoolOhlcv(network, address, tf, limit, true),
    onSuccess: (data, { tf, limit }) => {
      queryClient.setQueryData(poolOhlcvKey(network, address, tf, limit), data);
      void queryClient.invalidateQueries({ queryKey: ['pool-detail', network, address] });
    },
  });

  if (detailQuery.isLoading) {
    return <DetailSkeleton />;
  }

  if (detailQuery.isError || !detailQuery.data) {
    const notFound = detailQuery.error instanceof ApiStatusError && detailQuery.error.status === 404;
    return (
      <div className="space-y-5">
        <Link href="/app/pools" className="text-[12px] text-muted hover:text-ink">
          Pools
        </Link>
        <div>
          <h1 className="text-[22px] font-medium tracking-[-0.02em] text-ink">
            {notFound ? 'Pool not tracked' : 'Pool unavailable'}
          </h1>
          <p className="mt-1 break-all font-mono text-[12px] text-muted">{address}</p>
        </div>
        {notFound ? (
          <Panel title="Not in PoolTrace" description="Only pools found by discovery sync have a detail page.">
            <EmptyState
              compact
              title="PoolTrace does not track a pool at this address"
              description="Check the address, or search the explorer by token pair."
            />
            <div className="-mt-4 flex justify-center pb-6">
              <Link
                href="/app/pools"
                className="inline-flex h-8 items-center rounded-md border border-border bg-surface-raised px-3 text-[12px] font-medium text-ink hover:bg-surface"
              >
                Open the pool explorer
              </Link>
            </div>
          </Panel>
        ) : (
          <ErrorNotice
            title="Unable to load this pool"
            detail={errorMessage(detailQuery.error, 'Unable to load pool details.')}
            onRetry={() => void detailQuery.refetch()}
          />
        )}
      </div>
    );
  }

  const pool = detailQuery.data;

  return (
    <div className="space-y-5">
      <PoolHeader pool={pool} />
      <PoolStatistics pool={pool} />

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <PoolActivityAssessment pool={pool} thresholds={methodology.data?.thresholds} />
        <PoolComposition pool={pool} />
      </div>

      <PoolOhlcvChart
        pool={pool}
        candles={ohlcvQuery.data?.data ?? []}
        timeframe={timeframe}
        onTimeframeChange={(tf) => {
          fetchCandles.reset();
          setTimeframe(tf);
          setRange(null);
        }}
        range={range}
        onRangeChange={setRange}
        loading={ohlcvQuery.isLoading}
        onFetch={() => fetchCandles.mutate({ tf: timeframe, limit: range })}
        fetching={fetchCandles.isPending}
        fetchError={fetchCandles.isError ? errorMessage(fetchCandles.error, 'CoinGecko request failed.') : null}
        error={ohlcvQuery.isError ? errorMessage(ohlcvQuery.error, 'Unable to load candles.') : null}
        onRetry={() => void ohlcvQuery.refetch()}
      />

      {eventsQuery.isLoading ? (
        <Panel title="Liquidity event history">
          <ChartSkeleton />
        </Panel>
      ) : eventsQuery.isError ? (
        <ErrorNotice
          title="Unable to load liquidity events"
          detail={errorMessage(eventsQuery.error, 'Event request failed.')}
          onRetry={() => void eventsQuery.refetch()}
        />
      ) : eventsQuery.data ? (
        <LiquidityEventTable
          pool={pool}
          events={eventsQuery.data}
          onPageChange={setEventsPage}
          fetching={eventsQuery.isPlaceholderData}
        />
      ) : null}

      <PoolDataCoverage pool={pool} />
      <PoolSnapshotHistory network={network} address={address} />
    </div>
  );
}

function DetailSkeleton() {
  return (
    <div className="space-y-5" role="status" aria-live="polite">
      <span className="sr-only">Loading pool</span>
      <div className="h-4 w-16 animate-pulse rounded bg-surface" />
      <div className="h-8 w-48 animate-pulse rounded bg-surface" />
      <PoolStatisticsSkeleton />
      <div className="h-[300px] animate-pulse rounded-lg border border-border bg-surface" />
    </div>
  );
}
