'use client';

import type {
  CohortQuery,
  GlobalLiquidityEventsQuery,
  OhlcvTimeframe,
  PoolListQuery,
} from '@pooltrace/contracts';
import { useQuery } from '@tanstack/react-query';
import { poolTraceApi } from '../lib/api-client';

export function useOverviewQuery(network = 'solana') {
  return useQuery({
    queryKey: ['overview', network],
    queryFn: () => poolTraceApi.getOverview(network),
  });
}

export function useMarketActivityQuery(network = 'solana', days = 30) {
  return useQuery({
    queryKey: ['market-activity', network, days],
    queryFn: () => poolTraceApi.getMarketActivity(network, days),
    placeholderData: (previous) => previous,
  });
}

export function useDexesQuery(network = 'solana') {
  return useQuery({
    queryKey: ['dexes', network],
    queryFn: () => poolTraceApi.getDexes(network),
  });
}

export function usePoolsQuery(query: Partial<PoolListQuery>) {
  return useQuery({
    queryKey: ['pools', query],
    queryFn: () => poolTraceApi.getPools(query),
  });
}

export function usePoolDetailQuery(network: string, address: string) {
  return useQuery({
    queryKey: ['pool-detail', network, address],
    queryFn: () => poolTraceApi.getPoolDetail(network, address),
  });
}

export function usePoolSnapshotsQuery(network: string, address: string) {
  return useQuery({
    queryKey: ['pool-snapshots', network, address],
    queryFn: () => poolTraceApi.getPoolSnapshots(network, address),
  });
}

export function usePoolEventsQuery(network: string, address: string, page = 1, limit = 25) {
  return useQuery({
    queryKey: ['pool-events', network, address, page, limit],
    queryFn: () => poolTraceApi.getPoolEvents(network, address, page, limit),
    placeholderData: (previous) => previous,
  });
}

export function poolOhlcvKey(network: string, address: string, timeframe: OhlcvTimeframe, limit: number) {
  return ['pool-ohlcv', network, address, timeframe, limit] as const;
}

export function usePoolOhlcvQuery(
  network: string,
  address: string,
  timeframe: OhlcvTimeframe,
  limit: number,
  enabled = true,
) {
  return useQuery({
    queryKey: poolOhlcvKey(network, address, timeframe, limit),
    queryFn: () => poolTraceApi.getPoolOhlcv(network, address, timeframe, limit),
    enabled,
    // Keep the old range on screen while a new one loads, but never show one
    // timeframe's candles under another timeframe's labels.
    placeholderData: (previous, previousQuery) =>
      previousQuery?.queryKey[3] === timeframe ? previous : undefined,
  });
}

export function useReserveDistributionQuery(network = 'solana') {
  return useQuery({
    queryKey: ['reserve-distribution', network],
    queryFn: () => poolTraceApi.getReserveDistribution(network),
  });
}

export function useVolumeTrendQuery(network = 'solana', days = 30) {
  return useQuery({
    queryKey: ['volume-trend', network, days],
    queryFn: () => poolTraceApi.getVolumeTrend(network, days),
    placeholderData: (previous) => previous,
  });
}

export function useCohortsQuery(query: Partial<CohortQuery>) {
  return useQuery({
    queryKey: ['cohorts', query],
    queryFn: () => poolTraceApi.getCohorts(query),
  });
}

export function useCohortActivityQuery(network = 'solana') {
  return useQuery({
    queryKey: ['cohort-activity', network],
    queryFn: () => poolTraceApi.getCohortActivity(network),
  });
}

export function useLiquidityFlowQuery(network = 'solana', dex?: string) {
  return useQuery({
    queryKey: ['liquidity-flow', network, dex ?? 'all'],
    queryFn: () => poolTraceApi.getLiquidityFlow(network, dex),
  });
}

export function useGlobalLiquidityEventsQuery(query: Partial<GlobalLiquidityEventsQuery>) {
  return useQuery({
    queryKey: ['global-liquidity-events', query],
    queryFn: () => poolTraceApi.getGlobalLiquidityEvents(query),
    placeholderData: (previous) => previous,
  });
}

export function useDexComparisonQuery(network = 'solana') {
  return useQuery({
    queryKey: ['dex-comparison', network],
    queryFn: () => poolTraceApi.getDexComparison(network),
  });
}

export function useMethodologyQuery() {
  return useQuery({
    queryKey: ['methodology'],
    queryFn: () => poolTraceApi.getMethodology(),
  });
}

export function useDataReadinessQuery(network = 'solana') {
  return useQuery({
    queryKey: ['data-readiness', network],
    queryFn: () => poolTraceApi.getDataReadiness(network),
  });
}

export function useSyncStatusQuery() {
  return useQuery({
    queryKey: ['sync-status'],
    queryFn: () => poolTraceApi.getSyncStatus(),
  });
}
