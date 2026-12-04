import type { z } from 'zod';
import type {
  CoinGeckoDexesResponseSchema,
  CoinGeckoDexResourceSchema,
  CoinGeckoIncludedResourceSchema,
  CoinGeckoLiquidityEventResourceSchema,
  CoinGeckoLiquidityEventsResponseSchema,
  CoinGeckoMegafilterResponseSchema,
  CoinGeckoNetworkResourceSchema,
  CoinGeckoNetworksResponseSchema,
  CoinGeckoOhlcvResponseSchema,
  CoinGeckoOhlcvTupleSchema,
  CoinGeckoPoolDetailResponseSchema,
  CoinGeckoPoolResourceSchema,
} from '../schemas/coingecko.schemas';

export type CoinGeckoNetworkResource = z.infer<
  typeof CoinGeckoNetworkResourceSchema
>;
export type CoinGeckoNetworksResponse = z.infer<
  typeof CoinGeckoNetworksResponseSchema
>;
export type CoinGeckoDexResource = z.infer<typeof CoinGeckoDexResourceSchema>;
export type CoinGeckoDexesResponse = z.infer<typeof CoinGeckoDexesResponseSchema>;
export type CoinGeckoIncludedResource = z.infer<
  typeof CoinGeckoIncludedResourceSchema
>;
export type CoinGeckoPoolResource = z.infer<typeof CoinGeckoPoolResourceSchema>;
export type CoinGeckoMegafilterResponse = z.infer<
  typeof CoinGeckoMegafilterResponseSchema
>;
export type CoinGeckoPoolDetailResponse = z.infer<
  typeof CoinGeckoPoolDetailResponseSchema
>;
export type CoinGeckoLiquidityEventResource = z.infer<
  typeof CoinGeckoLiquidityEventResourceSchema
>;
export type CoinGeckoLiquidityEventsResponse = z.infer<
  typeof CoinGeckoLiquidityEventsResponseSchema
>;
export type CoinGeckoOhlcvTuple = z.infer<typeof CoinGeckoOhlcvTupleSchema>;
export type CoinGeckoOhlcvResponse = z.infer<typeof CoinGeckoOhlcvResponseSchema>;

export interface MegafilterParams {
  networks: string;
  dexes?: string;
  page?: number;
  sort?: string;
  poolCreatedHourMin?: number;
  poolCreatedHourMax?: number;
  include?: string;
}

export interface LiquidityEventsParams {
  perPage?: number;
  cursor?: string;
  kind?: 'add' | 'remove';
  volumeInUsdGreaterThan?: number;
}

export interface OhlcvParams {
  timeframe: 'day' | 'hour' | 'minute';
  aggregate?: number;
  limit?: number;
  beforeTimestamp?: number;
  currency?: 'usd' | 'token';
  includeEmptyIntervals?: boolean;
}
