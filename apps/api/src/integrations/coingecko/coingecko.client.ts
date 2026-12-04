import { Injectable, Logger } from '@nestjs/common';
import type { ZodSchema } from 'zod';
import { CoinGeckoConfig } from './coingecko.config';
import {
  CoinGeckoListEnvelopeSchema,
  CoinGeckoOhlcvEnvelopeSchema,
  CoinGeckoSingleEnvelopeSchema,
} from './schemas/coingecko.schemas';
import type {
  CoinGeckoListEnvelope,
  CoinGeckoOhlcvEnvelope,
  CoinGeckoSingleEnvelope,
  LiquidityEventsParams,
  MegafilterParams,
  OhlcvParams,
} from './types/coingecko.types';

export class CoinGeckoApiError extends Error {
  constructor(
    message: string,
    public readonly statusCode: number,
    public readonly retryable: boolean,
  ) {
    super(message);
    this.name = 'CoinGeckoApiError';
  }
}

@Injectable()
export class CoinGeckoClient {
  private readonly logger = new Logger(CoinGeckoClient.name);

  constructor(private readonly config: CoinGeckoConfig) {}

  async getNetworks(page = 1): Promise<CoinGeckoListEnvelope> {
    return this.request(
      '/onchain/networks',
      { page: String(page) },
      CoinGeckoListEnvelopeSchema,
    );
  }

  async getSolanaDexes(page = 1): Promise<CoinGeckoListEnvelope> {
    return this.request(
      `/onchain/networks/${encodeURIComponent(this.config.networkId)}/dexes`,
      { page: String(page) },
      CoinGeckoListEnvelopeSchema,
    );
  }

  async discoverPools(params: MegafilterParams): Promise<CoinGeckoListEnvelope> {
    return this.request(
      '/onchain/pools/megafilter',
      {
        networks: params.networks,
        dexes: params.dexes,
        page: params.page !== undefined ? String(params.page) : undefined,
        sort: params.sort ?? 'pool_created_at_desc',
        pool_created_hour_max:
          params.poolCreatedHourMax !== undefined
            ? String(params.poolCreatedHourMax)
            : undefined,
        include: params.include ?? 'base_token,quote_token,dex,network',
      },
      CoinGeckoListEnvelopeSchema,
    );
  }

  async getPoolDetail(
    poolAddress: string,
    networkId = this.config.networkId,
  ): Promise<CoinGeckoSingleEnvelope> {
    return this.request(
      `/onchain/networks/${encodeURIComponent(networkId)}/pools/${encodeURIComponent(poolAddress)}`,
      {
        include: 'base_token,quote_token,dex',
        include_composition: 'true',
      },
      CoinGeckoSingleEnvelopeSchema,
    );
  }

  async getLiquidityEvents(
    poolAddress: string,
    params: LiquidityEventsParams = {},
    networkId = this.config.networkId,
  ): Promise<CoinGeckoListEnvelope> {
    return this.request(
      `/onchain/networks/${encodeURIComponent(networkId)}/pools/${encodeURIComponent(poolAddress)}/liquidity_events`,
      {
        per_page: params.perPage !== undefined ? String(params.perPage) : '50',
        cursor: params.cursor,
        kind: params.kind,
        volume_in_usd_greater_than:
          params.volumeInUsdGreaterThan !== undefined
            ? String(params.volumeInUsdGreaterThan)
            : undefined,
      },
      CoinGeckoListEnvelopeSchema,
    );
  }

  async getPoolOhlcv(
    poolAddress: string,
    params: OhlcvParams,
    networkId = this.config.networkId,
  ): Promise<CoinGeckoOhlcvEnvelope> {
    return this.request(
      `/onchain/networks/${encodeURIComponent(networkId)}/pools/${encodeURIComponent(poolAddress)}/ohlcv/${encodeURIComponent(params.timeframe)}`,
      {
        aggregate: params.aggregate !== undefined ? String(params.aggregate) : '1',
        limit: params.limit !== undefined ? String(params.limit) : '1000',
        before_timestamp:
          params.beforeTimestamp !== undefined
            ? String(params.beforeTimestamp)
            : undefined,
        currency: params.currency ?? 'usd',
        include_empty_intervals:
          params.includeEmptyIntervals !== undefined
            ? String(params.includeEmptyIntervals)
            : undefined,
      },
      CoinGeckoOhlcvEnvelopeSchema,
    );
  }

  private async request<T>(
    path: string,
    query: Record<string, string | undefined>,
    schema: ZodSchema<T>,
  ): Promise<T> {
    if (!this.config.hasApiKey()) {
      throw new CoinGeckoApiError(
        'COINGECKO_API_KEY is not configured. Set a valid server-side API key in .env.',
        401,
        false,
      );
    }

    const url = new URL(`${this.config.baseUrl}${path}`);
    for (const [key, value] of Object.entries(query)) {
      if (value !== undefined && value.length > 0) {
        url.searchParams.set(key, value);
      }
    }

    let lastError: unknown;

    for (let attempt = 0; attempt <= this.config.maxRetries; attempt += 1) {
      const controller = new AbortController();
      const timeout = setTimeout(
        () => controller.abort(),
        this.config.requestTimeoutMs,
      );

      try {
        const response = await fetch(url.toString(), {
          method: 'GET',
          headers: {
            Accept: 'application/json',
            'x-cg-pro-api-key': this.config.apiKey,
          },
          signal: controller.signal,
        });

        clearTimeout(timeout);

        if (!response.ok) {
          const retryable = response.status === 429 || response.status >= 500;
          const error = new CoinGeckoApiError(
            `CoinGecko request to ${path} failed with HTTP ${response.status}`,
            response.status,
            retryable,
          );
          if (!retryable || attempt === this.config.maxRetries) {
            throw error;
          }
          lastError = error;
          await this.sleepWithJitter(attempt);
          continue;
        }

        const payload: unknown = await response.json();
        const parsed = schema.safeParse(payload);
        if (!parsed.success) {
          throw new CoinGeckoApiError(
            `CoinGecko response validation failed for ${path}: ${parsed.error.issues[0]?.message ?? 'invalid schema'}`,
            502,
            false,
          );
        }

        return parsed.data;
      } catch (error: unknown) {
        clearTimeout(timeout);
        if (error instanceof CoinGeckoApiError && !error.retryable) {
          throw error;
        }
        lastError = error;
        if (attempt === this.config.maxRetries) {
          break;
        }
        this.logger.warn(
          `Retrying CoinGecko request ${path} (attempt ${attempt + 1}/${this.config.maxRetries})`,
        );
        await this.sleepWithJitter(attempt);
      }
    }

    throw lastError instanceof Error
      ? lastError
      : new CoinGeckoApiError(`CoinGecko request to ${path} failed`, 502, false);
  }

  private async sleepWithJitter(attempt: number): Promise<void> {
    const baseDelayMs = Math.min(8_000, 500 * 2 ** attempt);
    const jitterMs = Math.floor(Math.random() * 250);
    await new Promise((resolve) => setTimeout(resolve, baseDelayMs + jitterMs));
  }
}
