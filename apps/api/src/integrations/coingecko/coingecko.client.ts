import { Inject, Injectable, Logger, Optional } from '@nestjs/common';
import axios, { AxiosError, type AxiosInstance } from 'axios';
import type { ZodType, ZodTypeDef } from 'zod';
import { CoinGeckoConfig } from './coingecko.config';
import {
  CoinGeckoLiquidityEventsRequestSchema,
  CoinGeckoMegafilterRequestSchema,
  CoinGeckoNetworkIdSchema,
  CoinGeckoOhlcvRequestSchema,
  CoinGeckoPageSchema,
  CoinGeckoPoolAddressSchema,
} from './schemas/coingecko.request.schemas';
import {
  CoinGeckoDexesResponseSchema,
  CoinGeckoLiquidityEventsResponseSchema,
  CoinGeckoMegafilterResponseSchema,
  CoinGeckoNetworksResponseSchema,
  CoinGeckoOhlcvResponseSchema,
  CoinGeckoPoolDetailResponseSchema,
} from './schemas/coingecko.schemas';
import type {
  CoinGeckoDexesResponse,
  CoinGeckoDexResource,
  CoinGeckoLiquidityEventsResponse,
  CoinGeckoMegafilterResponse,
  CoinGeckoNetworksResponse,
  CoinGeckoOhlcvResponse,
  CoinGeckoPoolDetailResponse,
  LiquidityEventsParams,
  MegafilterParams,
  OhlcvParams,
} from './types/coingecko.types';

export const COINGECKO_AXIOS_INSTANCE = Symbol('COINGECKO_AXIOS_INSTANCE');

export interface CoinGeckoRequestOptions {
  timeoutMs?: number;
}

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

export function createCoinGeckoAxiosInstance(
  config: CoinGeckoConfig,
): AxiosInstance {
  const client = axios.create({
    baseURL: config.baseUrl,
    timeout: config.requestTimeoutMs,
    headers: {
      Accept: 'application/json',
      'x-cg-pro-api-key': config.apiKey,
    },
  });

  client.interceptors.request.use((requestConfig) => {
    if (!config.hasApiKey()) {
      throw new CoinGeckoApiError(
        'COINGECKO_API_KEY is not configured. Set a valid server-side API key in .env.',
        401,
        false,
      );
    }
    requestConfig.headers.set('Accept', 'application/json');
    requestConfig.headers.set('x-cg-pro-api-key', config.apiKey);
    return requestConfig;
  });

  return client;
}

class ConcurrencyGate {
  private active = 0;
  private readonly queue: Array<() => void> = [];

  constructor(private readonly maxConcurrent: number) {}

  async run<T>(task: () => Promise<T>): Promise<T> {
    if (this.active >= this.maxConcurrent) {
      await new Promise<void>((resolve) => this.queue.push(resolve));
    }
    this.active += 1;
    try {
      return await task();
    } finally {
      this.active -= 1;
      const next = this.queue.shift();
      if (next) {
        next();
      }
    }
  }
}

@Injectable()
export class CoinGeckoClient {
  private readonly logger = new Logger(CoinGeckoClient.name);
  private readonly http: AxiosInstance;
  private readonly gate: ConcurrencyGate;
  private totalRequests = 0;

  constructor(
    @Inject(CoinGeckoConfig)
    private readonly config: CoinGeckoConfig,
    @Optional()
    @Inject(COINGECKO_AXIOS_INSTANCE)
    http?: AxiosInstance,
  ) {
    this.http = http ?? createCoinGeckoAxiosInstance(this.config);
    this.gate = new ConcurrencyGate(this.config.maxConcurrency);
  }

  getTotalRequests(): number {
    return this.totalRequests;
  }

  async getNetworks(
    page = 1,
    options?: CoinGeckoRequestOptions,
  ): Promise<CoinGeckoNetworksResponse> {
    const validPage = this.validateInput(CoinGeckoPageSchema, page, 'page');
    return this.request(
      '/onchain/networks',
      { page: validPage },
      CoinGeckoNetworksResponseSchema,
      options,
    );
  }

  async getSolanaDexes(
    page = 1,
    options?: CoinGeckoRequestOptions,
  ): Promise<CoinGeckoDexesResponse> {
    const validPage = this.validateInput(CoinGeckoPageSchema, page, 'page');
    const validNetwork = this.validateInput(
      CoinGeckoNetworkIdSchema,
      this.config.networkId,
      'networkId',
    );
    return this.request(
      `/onchain/networks/${encodeURIComponent(validNetwork)}/dexes`,
      { page: validPage },
      CoinGeckoDexesResponseSchema,
      options,
    );
  }

  async getAllSolanaDexes(
    maxPages = 10,
    options?: CoinGeckoRequestOptions,
  ): Promise<{
    dexes: CoinGeckoDexResource[];
    apiRequests: number;
  }> {
    const validMaxPages = this.validateInput(
      CoinGeckoPageSchema,
      maxPages,
      'maxPages',
    );
    const dexes: CoinGeckoDexResource[] = [];
    let apiRequests = 0;

    for (let page = 1; page <= validMaxPages; page += 1) {
      const response = await this.getSolanaDexes(page, options);
      apiRequests += 1;
      if (response.data.length === 0) {
        break;
      }
      dexes.push(...response.data);
      if (response.links && !response.links.next) {
        break;
      }
    }

    return { dexes, apiRequests };
  }

  async discoverPools(
    params: MegafilterParams,
    options?: CoinGeckoRequestOptions,
  ): Promise<CoinGeckoMegafilterResponse> {
    const valid = this.validateInput(
      CoinGeckoMegafilterRequestSchema,
      params,
      'megafilter params',
    );
    return this.request(
      '/onchain/pools/megafilter',
      {
        networks: valid.networks,
        dexes: valid.dexes,
        page: valid.page,
        sort: valid.sort ?? 'pool_created_at_desc',
        ...(valid.poolCreatedHourMin !== undefined
          ? { pool_created_hour_min: valid.poolCreatedHourMin }
          : {}),
        pool_created_hour_max: valid.poolCreatedHourMax,
        include: valid.include ?? 'base_token,quote_token,dex,network',
      },
      CoinGeckoMegafilterResponseSchema,
      options,
    );
  }

  async getPoolDetail(
    poolAddress: string,
    networkId = this.config.networkId,
    options?: CoinGeckoRequestOptions,
  ): Promise<CoinGeckoPoolDetailResponse> {
    const validAddress = this.validateInput(
      CoinGeckoPoolAddressSchema,
      poolAddress,
      'poolAddress',
    );
    const validNetwork = this.validateInput(
      CoinGeckoNetworkIdSchema,
      networkId,
      'networkId',
    );
    return this.request(
      `/onchain/networks/${encodeURIComponent(validNetwork)}/pools/${encodeURIComponent(validAddress)}`,
      {
        include: 'base_token,quote_token,dex',
        include_composition: true,
      },
      CoinGeckoPoolDetailResponseSchema,
      options,
    );
  }

  async getLiquidityEvents(
    poolAddress: string,
    params: LiquidityEventsParams = {},
    networkId = this.config.networkId,
    options?: CoinGeckoRequestOptions,
  ): Promise<CoinGeckoLiquidityEventsResponse> {
    const validAddress = this.validateInput(
      CoinGeckoPoolAddressSchema,
      poolAddress,
      'poolAddress',
    );
    const validNetwork = this.validateInput(
      CoinGeckoNetworkIdSchema,
      networkId,
      'networkId',
    );
    const validParams = this.validateInput(
      CoinGeckoLiquidityEventsRequestSchema,
      params,
      'liquidity events params',
    );
    return this.request(
      `/onchain/networks/${encodeURIComponent(validNetwork)}/pools/${encodeURIComponent(validAddress)}/liquidity_events`,
      {
        per_page: validParams.perPage ?? 50,
        cursor: validParams.cursor,
        kind: validParams.kind,
        volume_in_usd_greater_than: validParams.volumeInUsdGreaterThan,
      },
      CoinGeckoLiquidityEventsResponseSchema,
      options,
    );
  }

  async getPoolOhlcv(
    poolAddress: string,
    params: OhlcvParams,
    networkId = this.config.networkId,
    options?: CoinGeckoRequestOptions,
  ): Promise<CoinGeckoOhlcvResponse> {
    const validAddress = this.validateInput(
      CoinGeckoPoolAddressSchema,
      poolAddress,
      'poolAddress',
    );
    const validNetwork = this.validateInput(
      CoinGeckoNetworkIdSchema,
      networkId,
      'networkId',
    );
    const validParams = this.validateInput(
      CoinGeckoOhlcvRequestSchema,
      params,
      'ohlcv params',
    );
    return this.request(
      `/onchain/networks/${encodeURIComponent(validNetwork)}/pools/${encodeURIComponent(validAddress)}/ohlcv/${encodeURIComponent(validParams.timeframe)}`,
      {
        aggregate: validParams.aggregate ?? 1,
        limit: validParams.limit ?? 1000,
        before_timestamp: validParams.beforeTimestamp,
        currency: validParams.currency ?? 'usd',
        include_empty_intervals: validParams.includeEmptyIntervals,
      },
      CoinGeckoOhlcvResponseSchema,
      options,
    );
  }

  private validateInput<T>(
    schema: ZodType<T, ZodTypeDef, unknown>,
    input: unknown,
    label: string,
  ): T {
    const parsed = schema.safeParse(input);
    if (!parsed.success) {
      const details = parsed.error.issues
        .map((issue) => `${issue.path.join('.') || label}: ${issue.message}`)
        .join('; ');
      throw new CoinGeckoApiError(
        `Invalid CoinGecko request (${details})`,
        400,
        false,
      );
    }
    return parsed.data;
  }

  private async request<T>(
    path: string,
    query: Record<string, string | number | boolean | undefined>,
    schema: ZodType<T, ZodTypeDef, unknown>,
    options?: CoinGeckoRequestOptions,
  ): Promise<T> {
    if (!this.config.hasApiKey()) {
      throw new CoinGeckoApiError(
        'COINGECKO_API_KEY is not configured. Set a valid server-side API key in .env.',
        401,
        false,
      );
    }

    const params: Record<string, string | number | boolean> = {};
    for (const [key, value] of Object.entries(query)) {
      if (value !== undefined && String(value).length > 0) {
        params[key] = value;
      }
    }

    const timeoutMs =
      options?.timeoutMs !== undefined &&
      Number.isFinite(options.timeoutMs) &&
      options.timeoutMs > 0
        ? options.timeoutMs
        : this.config.requestTimeoutMs;

    return this.gate.run(async () => {
      let lastError: CoinGeckoApiError | null = null;

      for (let attempt = 0; attempt <= this.config.maxRetries; attempt += 1) {
        try {
          this.totalRequests += 1;
          const response = await this.http.get<unknown>(path, {
            params,
            timeout: timeoutMs,
            signal: AbortSignal.timeout(timeoutMs),
          });

          const parsed = schema.safeParse(response.data);
          if (!parsed.success) {
            throw new CoinGeckoApiError(
              `CoinGecko response validation failed for ${path}: ${parsed.error.issues[0]?.message ?? 'invalid schema'}`,
              502,
              false,
            );
          }

          return parsed.data;
        } catch (error: unknown) {
          if (error instanceof CoinGeckoApiError) {
            if (!error.retryable || attempt === this.config.maxRetries) {
              throw error;
            }
            lastError = error;
            await this.sleepWithJitter(attempt);
            continue;
          }

          const { sanitizedError, retryAfterMs } = this.normalizeAxiosError(
            error,
            path,
          );
          if (!sanitizedError.retryable || attempt === this.config.maxRetries) {
            throw sanitizedError;
          }

          lastError = sanitizedError;
          this.logger.warn(
            `Retrying CoinGecko request ${path} after HTTP ${sanitizedError.statusCode} (attempt ${attempt + 1}/${this.config.maxRetries})`,
          );
          await this.sleepWithJitter(attempt, retryAfterMs);
        }
      }

      throw (
        lastError ??
        new CoinGeckoApiError(`CoinGecko request to ${path} failed`, 502, false)
      );
    });
  }

  private normalizeAxiosError(
    error: unknown,
    path: string,
  ): { sanitizedError: CoinGeckoApiError; retryAfterMs?: number } {
    if (axios.isAxiosError(error)) {
      const axiosError = error as AxiosError;
      const status = axiosError.response?.status;

      if (status !== undefined) {
        const retryable = status === 429 || status >= 500;
        const retryAfterHeader = axiosError.response?.headers?.['retry-after'];
        const retryAfterMs = this.parseRetryAfterMs(
          typeof retryAfterHeader === 'string'
            ? retryAfterHeader
            : Array.isArray(retryAfterHeader)
              ? retryAfterHeader[0] ?? null
              : null,
        );

        return {
          sanitizedError: new CoinGeckoApiError(
            `CoinGecko request to ${path} failed with HTTP ${status}`,
            status,
            retryable,
          ),
          retryAfterMs,
        };
      }

      const isTimeout =
        axiosError.code === 'ECONNABORTED' ||
        axiosError.code === 'ETIMEDOUT' ||
        axiosError.code === 'ERR_CANCELED';
      return {
        sanitizedError: new CoinGeckoApiError(
          isTimeout
            ? `CoinGecko request to ${path} timed out`
            : `CoinGecko network request to ${path} failed`,
          isTimeout ? 504 : 503,
          true,
        ),
      };
    }

    if (error instanceof DOMException && error.name === 'TimeoutError') {
      return {
        sanitizedError: new CoinGeckoApiError(
          `CoinGecko request to ${path} timed out`,
          504,
          true,
        ),
      };
    }

    return {
      sanitizedError: new CoinGeckoApiError(
        `CoinGecko request to ${path} failed with an unexpected error`,
        502,
        false,
      ),
    };
  }

  private parseRetryAfterMs(headerValue: string | null): number | undefined {
    if (!headerValue) {
      return undefined;
    }
    const seconds = Number(headerValue);
    if (Number.isFinite(seconds) && seconds >= 0) {
      return Math.min(30_000, Math.round(seconds * 1000));
    }
    return undefined;
  }

  private async sleepWithJitter(
    attempt: number,
    overrideMs?: number,
  ): Promise<void> {
    const baseDelayMs =
      overrideMs !== undefined
        ? overrideMs
        : Math.min(8_000, 500 * 2 ** attempt);
    const jitterMs = Math.floor(Math.random() * 250);
    await new Promise((resolve) => setTimeout(resolve, baseDelayMs + jitterMs));
  }
}
