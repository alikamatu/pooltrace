'use client';

import type {
  CohortQuery,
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

export function usePoolEventsQuery(network: string, address: string, page = 1) {
  return useQuery({
    queryKey: ['pool-events', network, address, page],
    queryFn: () => poolTraceApi.getPoolEvents(network, address, page),
  });
}

export function usePoolOhlcvQuery(
  network: string,
  address: string,
  timeframe: OhlcvTimeframe = 'day',
  enabled = true,
) {
  return useQuery({
    queryKey: ['pool-ohlcv', network, address, timeframe],
    queryFn: () => poolTraceApi.getPoolOhlcv(network, address, timeframe),
    enabled,
  });
}

export function useCohortsQuery(query: Partial<CohortQuery>) {
  return useQuery({
    queryKey: ['cohorts', query],
    queryFn: () => poolTraceApi.getCohorts(query),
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
