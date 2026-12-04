import type { z } from 'zod';
import type {
  CoinGeckoListEnvelopeSchema,
  CoinGeckoOhlcvEnvelopeSchema,
  CoinGeckoResourceSchema,
  CoinGeckoSingleEnvelopeSchema,
} from '../schemas/coingecko.schemas';

export type CoinGeckoResource = z.infer<typeof CoinGeckoResourceSchema>;
export type CoinGeckoListEnvelope = z.infer<typeof CoinGeckoListEnvelopeSchema>;
export type CoinGeckoSingleEnvelope = z.infer<typeof CoinGeckoSingleEnvelopeSchema>;
export type CoinGeckoOhlcvEnvelope = z.infer<typeof CoinGeckoOhlcvEnvelopeSchema>;

export interface MegafilterParams {
  networks: string;
  dexes?: string;
  page?: number;
  sort?: string;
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
