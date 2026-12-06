import {
  CohortActivityResponseSchema,
  CohortAnalyticsResponseSchema,
  DataReadinessResponseSchema,
  DexComparisonResponseSchema,
  DexListResponseSchema,
  GlobalLiquidityEventsResponseSchema,
  LiquidityFlowResponseSchema,
  MarketActivityResponseSchema,
  MethodologyResponseSchema,
  OverviewResponseSchema,
  PoolDetailDtoSchema,
  PoolEventsResponseSchema,
  PoolListResponseSchema,
  PoolOhlcvResponseSchema,
  PoolSnapshotsResponseSchema,
  ReserveDistributionResponseSchema,
  VolumeTrendResponseSchema,
  SyncStatusResponseSchema,
  type CohortQuery,
  type GlobalLiquidityEventsQuery,
  type OhlcvTimeframe,
  type PoolListQuery,
} from '@pooltrace/contracts';

type ContractIssue = { path: (string | number)[]; message: string };

/** The part of a Zod schema the client uses; web needs no direct zod dependency. */
type ContractSchema<T> = {
  safeParse(
    input: unknown,
  ): { success: true; data: T } | { success: false; error: { issues: ContractIssue[] } };
};

const API_BASE_URL = (
  process.env.NEXT_PUBLIC_API_BASE_URL ?? 'http://localhost:1000/api/v1'
).replace(/\/+$/, '');

/** The API answered with a non-2xx status. */
export class ApiStatusError extends Error {
  constructor(
    readonly status: number,
    path: string,
  ) {
    super(
      status === 404
        ? `PoolTrace has no record at ${path}.`
        : status >= 500
          ? `The PoolTrace API failed on ${path} (${status}).`
          : `The PoolTrace API rejected ${path} (${status}).`,
    );
    this.name = 'ApiStatusError';
  }
}

/** The API answered, but not with the shape the shared contract describes. */
export class ApiContractError extends Error {
  constructor(path: string, issues: ContractIssue[]) {
    const first = issues[0];
    const where = first?.path.length ? ` at ${first.path.join('.')}` : '';
    super(`Unexpected response from ${path}${where}: ${first?.message ?? 'invalid shape'}`);
    this.name = 'ApiContractError';
  }
}

/**
 * GET an API path and validate the body against its contract schema, so a
 * response that drifted from @pooltrace/contracts shows as an error state
 * instead of rendering wrong numbers.
 */
async function apiGet<T>(
  schema: ContractSchema<T>,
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
    throw new ApiStatusError(response.status, path);
  }

  const parsed = schema.safeParse(await response.json());
  if (!parsed.success) {
    throw new ApiContractError(path, parsed.error.issues);
  }
  return parsed.data;
}

export const poolTraceApi = {
  getOverview: (network = 'solana') =>
    apiGet(OverviewResponseSchema, '/overview', { network }),

  getMarketActivity: (network = 'solana', days = 30, recentLimit = 12) =>
    apiGet(MarketActivityResponseSchema, '/analytics/market-activity', { network, days, recentLimit }),

  getDexes: (network = 'solana') =>
    apiGet(DexListResponseSchema, '/dexes', { network }),

  getPools: (query: Partial<PoolListQuery>) =>
    apiGet(PoolListResponseSchema, '/pools', {
      network: query.network ?? 'solana',
      dex: query.dex,
      search: query.search,
      ageMinDays: query.ageMinDays,
      ageMaxDays: query.ageMaxDays,
      minReserveUsd: query.minReserveUsd,
      minVolume24hUsd: query.minVolume24hUsd,
      minTransactions24h: query.minTransactions24h,
      hasLiquidityEvents: query.hasLiquidityEvents,
      status: query.status,
      sort: query.sort,
      order: query.order,
      page: query.page,
      limit: query.limit,
    }),

  getPoolDetail: (network: string, address: string, refresh = false) =>
    apiGet(PoolDetailDtoSchema, `/pools/${encodeURIComponent(network)}/${encodeURIComponent(address)}`,
      refresh ? { refresh: 'true' } : undefined,
    ),

  getPoolSnapshots: (network: string, address: string, limit = 100) =>
    apiGet(PoolSnapshotsResponseSchema, `/pools/${encodeURIComponent(network)}/${encodeURIComponent(address)}/snapshots`,
      { limit },
    ),

  getPoolEvents: (network: string, address: string, page = 1, limit = 50) =>
    apiGet(PoolEventsResponseSchema, `/pools/${encodeURIComponent(network)}/${encodeURIComponent(address)}/events`,
      { page, limit },
    ),

  getPoolOhlcv: (
    network: string,
    address: string,
    timeframe: OhlcvTimeframe = 'day',
    limit?: number,
    refresh = false,
  ) =>
    apiGet(PoolOhlcvResponseSchema, `/pools/${encodeURIComponent(network)}/${encodeURIComponent(address)}/ohlcv`, {
      timeframe,
      limit,
      refresh: refresh ? 'true' : undefined,
    }),

  getReserveDistribution: (network = 'solana') =>
    apiGet(ReserveDistributionResponseSchema, '/analytics/reserve-distribution', { network }),

  getVolumeTrend: (network = 'solana', days = 30) =>
    apiGet(VolumeTrendResponseSchema, '/analytics/volume-trend', { network, days }),

  getCohorts: (query: Partial<CohortQuery>) =>
    apiGet(CohortAnalyticsResponseSchema, '/analytics/cohorts', {
      age: query.age ?? '30d',
      dex: query.dex,
      network: query.network ?? 'solana',
    }),

  getCohortActivity: (network = 'solana') =>
    apiGet(CohortActivityResponseSchema, '/analytics/cohort-activity', { network }),

  getLiquidityFlow: (network = 'solana', dex?: string) =>
    apiGet(LiquidityFlowResponseSchema, '/analytics/liquidity-flow', { network, dex }),

  getGlobalLiquidityEvents: (query: Partial<GlobalLiquidityEventsQuery>) =>
    apiGet(GlobalLiquidityEventsResponseSchema, '/liquidity-events', {
      network: query.network ?? 'solana',
      dex: query.dex,
      kind: query.kind,
      days: query.days,
      minUsd: query.minUsd,
      poolAddress: query.poolAddress,
      page: query.page,
      limit: query.limit,
    }),

  getDexComparison: (network = 'solana') =>
    apiGet(DexComparisonResponseSchema, '/analytics/dex-comparison', { network }),

  getDataReadiness: (network = 'solana') =>
    apiGet(DataReadinessResponseSchema, '/analytics/data-readiness', { network }),

  getMethodology: () => apiGet(MethodologyResponseSchema, '/methodology'),

  getSyncStatus: () => apiGet(SyncStatusResponseSchema, '/health/sync'),
};
