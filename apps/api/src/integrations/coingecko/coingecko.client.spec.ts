import axios, {
  AxiosError,
  AxiosHeaders,
  type AxiosAdapter,
  type InternalAxiosRequestConfig,
} from 'axios';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  CoinGeckoApiError,
  CoinGeckoClient,
  createCoinGeckoAxiosInstance,
} from './coingecko.client';
import type { CoinGeckoConfig } from './coingecko.config';

function createMockConfig(
  apiKey = 'CG-test-secret-key-do-not-leak',
): CoinGeckoConfig {
  return {
    baseUrl: 'https://pro-api.coingecko.com/api/v3',
    apiKey,
    networkId: 'solana',
    pumpswapDexId: 'pumpswap',
    meteoraDammV2DexId: 'meteora-damm-v2',
    requestTimeoutMs: 2_000,
    maxRetries: 2,
    maxConcurrency: 2,
    hasApiKey: () => apiKey.trim().length > 0 && apiKey !== 'replace_me',
    getEventSupportedDexIds: () => ['pumpswap', 'meteora-damm-v2'],
  } as unknown as CoinGeckoConfig;
}

function makeAxiosError(
  config: InternalAxiosRequestConfig,
  status?: number,
  headers: Record<string, string> = {},
  code?: string,
): AxiosError {
  return new AxiosError(
    status ? `Request failed with status code ${status}` : 'Network error',
    code ?? (status ? 'ERR_BAD_REQUEST' : 'ECONNABORTED'),
    config,
    undefined,
    status
      ? {
          status,
          statusText: String(status),
          headers,
          config,
          data: { error: 'upstream error' },
        }
      : undefined,
  );
}

describe('CoinGeckoClient (Axios)', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('attaches x-cg-pro-api-key header via Axios interceptor and validates payload with Zod', async () => {
    const config = createMockConfig();
    const http = createCoinGeckoAxiosInstance(config);
    const seenHeaders: Array<string | undefined> = [];

    const adapter: AxiosAdapter = async (reqConfig) => {
      seenHeaders.push(reqConfig.headers.get('x-cg-pro-api-key')?.toString());
      return {
        status: 200,
        statusText: 'OK',
        headers: new AxiosHeaders({ 'content-type': 'application/json' }),
        config: reqConfig,
        data: {
          data: [
            { id: 'pumpswap', type: 'dex', attributes: { name: 'PumpSwap' } },
          ],
        },
      };
    };
    http.defaults.adapter = adapter;

    const client = new CoinGeckoClient(config, http);
    const result = await client.getSolanaDexes(1);

    expect(result.data).toHaveLength(1);
    expect(result.data[0]?.id).toBe('pumpswap');
    expect(seenHeaders).toEqual(['CG-test-secret-key-do-not-leak']);
    expect(client.getTotalRequests()).toBe(1);
  });

  it('fails fast without retrying on non-retryable 404 and never leaks API key', async () => {
    const config = createMockConfig();
    const http = createCoinGeckoAxiosInstance(config);
    const adapter = vi.fn<AxiosAdapter>(async (reqConfig) => {
      throw makeAxiosError(reqConfig, 404);
    });
    http.defaults.adapter = adapter;

    const client = new CoinGeckoClient(config, http);

    let caught: unknown;
    try {
      await client.getPoolDetail('InvalidPoolAddress');
    } catch (error: unknown) {
      caught = error;
    }

    expect(caught).toBeInstanceOf(CoinGeckoApiError);
    expect((caught as CoinGeckoApiError).statusCode).toBe(404);
    expect((caught as CoinGeckoApiError).retryable).toBe(false);
    expect((caught as Error).message).not.toContain(
      'CG-test-secret-key-do-not-leak',
    );
    expect(adapter).toHaveBeenCalledTimes(1);
  });

  it('retries on 429 with Retry-After header and succeeds on recovery', async () => {
    const config = createMockConfig();
    const http = createCoinGeckoAxiosInstance(config);
    const adapter = vi
      .fn<AxiosAdapter>()
      .mockImplementationOnce(async (reqConfig) => {
        throw makeAxiosError(reqConfig, 429, { 'retry-after': '0' });
      })
      .mockImplementationOnce(async (reqConfig) => ({
        status: 200,
        statusText: 'OK',
        headers: new AxiosHeaders(),
        config: reqConfig,
        data: {
          data: [
            { id: 'solana', type: 'network', attributes: { name: 'Solana' } },
          ],
        },
      }));
    http.defaults.adapter = adapter;

    const client = new CoinGeckoClient(config, http);
    const result = await client.getNetworks(1);

    expect(result.data[0]?.id).toBe('solana');
    expect(adapter).toHaveBeenCalledTimes(2);
    expect(client.getTotalRequests()).toBe(2);
  });

  it('retries 5xx with exponential backoff and throws a sanitized retryable error once retries are exhausted', async () => {
    const config = createMockConfig();
    const http = createCoinGeckoAxiosInstance(config);
    const adapter = vi.fn<AxiosAdapter>().mockImplementation(async (reqConfig) => {
      throw makeAxiosError(reqConfig, 503);
    });
    http.defaults.adapter = adapter;
    const sleep = vi
      .spyOn(
        CoinGeckoClient.prototype as unknown as {
          sleepWithJitter: (attempt: number, overrideMs?: number) => Promise<void>;
        },
        'sleepWithJitter',
      )
      .mockResolvedValue(undefined);

    const client = new CoinGeckoClient(config, http);
    const error = await client.getNetworks(1).catch((e: unknown) => e);

    expect(error).toBeInstanceOf(CoinGeckoApiError);
    expect((error as CoinGeckoApiError).statusCode).toBe(503);
    expect((error as CoinGeckoApiError).retryable).toBe(true);
    expect((error as CoinGeckoApiError).message).not.toContain(config.apiKey);
    // 1 initial attempt + maxRetries (2) retries, backing off between each.
    expect(adapter).toHaveBeenCalledTimes(3);
    expect(client.getTotalRequests()).toBe(3);
    expect(sleep.mock.calls.map((c) => c[0])).toEqual([0, 1]);
  });

  it('retries on Axios timeout (ECONNABORTED) and succeeds on retry', async () => {
    const config = createMockConfig();
    const http = createCoinGeckoAxiosInstance(config);
    const adapter = vi
      .fn<AxiosAdapter>()
      .mockImplementationOnce(async (reqConfig) => {
        throw makeAxiosError(reqConfig, undefined, {}, 'ECONNABORTED');
      })
      .mockImplementationOnce(async (reqConfig) => ({
        status: 200,
        statusText: 'OK',
        headers: new AxiosHeaders(),
        config: reqConfig,
        data: {
          data: [
            { id: 'solana', type: 'network', attributes: { name: 'Solana' } },
          ],
        },
      }));
    http.defaults.adapter = adapter;

    const client = new CoinGeckoClient(config, http);
    const result = await client.getNetworks(1);

    expect(result.data[0]?.id).toBe('solana');
    expect(adapter).toHaveBeenCalledTimes(2);
  });

  it('rejects malformed payloads with HTTP 502 CoinGeckoApiError', async () => {
    const config = createMockConfig();
    const http = createCoinGeckoAxiosInstance(config);
    http.defaults.adapter = async (reqConfig) => ({
      status: 200,
      statusText: 'OK',
      headers: new AxiosHeaders(),
      config: reqConfig,
      data: { unexpected: true },
    });

    const client = new CoinGeckoClient(config, http);
    await expect(client.getNetworks(1)).rejects.toMatchObject({
      name: 'CoinGeckoApiError',
      statusCode: 502,
      retryable: false,
    });
  });

  it('refuses requests via Axios auth check when COINGECKO_API_KEY is replace_me', async () => {
    const config = createMockConfig('replace_me');
    const http = createCoinGeckoAxiosInstance(config);
    const adapter = vi.fn<AxiosAdapter>();
    http.defaults.adapter = adapter;

    const client = new CoinGeckoClient(config, http);
    await expect(client.getNetworks(1)).rejects.toMatchObject({
      statusCode: 401,
      retryable: false,
    });
    expect(adapter).not.toHaveBeenCalled();
    expect(axios.isAxiosError(new Error('not axios'))).toBe(false);
  });

  it('rejects invalid outgoing request params before making any HTTP call', async () => {
    const config = createMockConfig();
    const http = createCoinGeckoAxiosInstance(config);
    const adapter = vi.fn<AxiosAdapter>();
    http.defaults.adapter = adapter;

    const client = new CoinGeckoClient(config, http);

    await expect(client.getNetworks(0)).rejects.toMatchObject({
      statusCode: 400,
      retryable: false,
    });
    await expect(client.getPoolDetail('../bad')).rejects.toMatchObject({
      statusCode: 400,
      retryable: false,
    });
    await expect(
      client.getLiquidityEvents(
        '7EQ1pamveckX2MbzSB7LtucCcoHfDJyURbAeW4m6UHqR',
        { perPage: 100 },
      ),
    ).rejects.toMatchObject({
      statusCode: 400,
      retryable: false,
    });
    await expect(
      client.getPoolOhlcv('7EQ1pamveckX2MbzSB7LtucCcoHfDJyURbAeW4m6UHqR', {
        timeframe: 'day',
        limit: 5000,
      }),
    ).rejects.toMatchObject({
      statusCode: 400,
      retryable: false,
    });

    expect(adapter).not.toHaveBeenCalled();
  });

  it('passes per-request timeout and AbortSignal to Axios', async () => {
    const config = createMockConfig();
    const http = createCoinGeckoAxiosInstance(config);
    let capturedTimeout: number | undefined;
    let hasSignal = false;

    http.defaults.adapter = async (reqConfig) => {
      capturedTimeout = reqConfig.timeout;
      hasSignal = Boolean(reqConfig.signal);
      return {
        status: 200,
        statusText: 'OK',
        headers: new AxiosHeaders(),
        config: reqConfig,
        data: {
          data: [
            { id: 'solana', type: 'network', attributes: { name: 'Solana' } },
          ],
        },
      };
    };

    const client = new CoinGeckoClient(config, http);
    await client.getNetworks(1, { timeoutMs: 3_500 });

    expect(capturedTimeout).toBe(3_500);
    expect(hasSignal).toBe(true);
  });
});
