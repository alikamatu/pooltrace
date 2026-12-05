import type {
  CohortAnalyticsResponse,
  CohortQuery,
  DexComparisonResponse,
  DexListResponse,
  MarketActivityResponse,
  MethodologyResponse,
  OhlcvTimeframe,
  OverviewResponse,
  PoolDetailDto,
  PoolEventsResponse,
  PoolListQuery,
  PoolListResponse,
  PoolOhlcvResponse,
  PoolSnapshotsResponse,
  SyncStatusResponse,
} from '@pooltrace/contracts';

const API_BASE_URL = (
  process.env.NEXT_PUBLIC_API_BASE_URL ?? 'http://localhost:4000/api/v1'
).replace(/\/+$/, '');

async function apiGet<T>(
  path: string,
  params?: Record<string, string | number | undefined>,
): Promise<T> {
  const url = new URL(`${API_BASE_URL}${path}`);
  if (params) {
    for (const [key, value] of Object.entries(params)) {
      if (value !== undefined && String(value).length > 0) {
        url.searchParams.set(key, String(value));
      }
    }
  }

  const response = await fetch(url.toString(), {
    headers: { Accept: 'application/json' },
    cache: 'no-store',
  });

  if (!response.ok) {
    throw new Error(`PoolTrace API request failed (${response.status})`);
  }

  return (await response.json()) as T;
}

export const poolTraceApi = {
  getOverview: (network = 'solana') =>
    apiGet<OverviewResponse>('/overview', { network }),

  getMarketActivity: (network = 'solana', days = 30, recentLimit = 12) =>
    apiGet<MarketActivityResponse>('/analytics/market-activity', { network, days, recentLimit }),

  getDexes: (network = 'solana') =>
    apiGet<DexListResponse>('/dexes', { network }),

  getPools: (query: Partial<PoolListQuery>) =>
    apiGet<PoolListResponse>('/pools', {
      network: query.network ?? 'solana',
      dex: query.dex,
      search: query.search,
      ageMinDays: query.ageMinDays,
      ageMaxDays: query.ageMaxDays,
      minReserveUsd: query.minReserveUsd,
      minVolume24hUsd: query.minVolume24hUsd,
      status: query.status,
      sort: query.sort,
      order: query.order,
      page: query.page,
      limit: query.limit,
    }),

  getPoolDetail: (network: string, address: string, refresh = false) =>
    apiGet<PoolDetailDto>(
      `/pools/${encodeURIComponent(network)}/${encodeURIComponent(address)}`,
      refresh ? { refresh: 'true' } : undefined,
    ),

  getPoolSnapshots: (network: string, address: string, limit = 100) =>
    apiGet<PoolSnapshotsResponse>(
      `/pools/${encodeURIComponent(network)}/${encodeURIComponent(address)}/snapshots`,
      { limit },
    ),

  getPoolEvents: (network: string, address: string, page = 1, limit = 50) =>
    apiGet<PoolEventsResponse>(
      `/pools/${encodeURIComponent(network)}/${encodeURIComponent(address)}/events`,
      { page, limit },
    ),

  getPoolOhlcv: (
    network: string,
    address: string,
    timeframe: OhlcvTimeframe = 'day',
  ) =>
    apiGet<PoolOhlcvResponse>(
      `/pools/${encodeURIComponent(network)}/${encodeURIComponent(address)}/ohlcv`,
      { timeframe },
    ),

  getCohorts: (query: Partial<CohortQuery>) =>
    apiGet<CohortAnalyticsResponse>('/analytics/cohorts', {
      age: query.age ?? '30d',
      dex: query.dex,
      network: query.network ?? 'solana',
    }),

  getDexComparison: (network = 'solana') =>
    apiGet<DexComparisonResponse>('/analytics/dex-comparison', { network }),

  getMethodology: () => apiGet<MethodologyResponse>('/methodology'),

  getSyncStatus: () => apiGet<SyncStatusResponse>('/health/sync'),
};
