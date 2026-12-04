import 'reflect-metadata';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { ConfigModule } from '@nestjs/config';
import { Test, type TestingModule } from '@nestjs/testing';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { validateEnv } from '../../common/config/env.config';
import { CoinGeckoApiError, CoinGeckoClient } from './coingecko.client';
import { CoinGeckoModule } from './coingecko.module';

const VALID_API_KEY = 'CG-IntegrationTestKey987654321';
const FORBIDDEN_API_KEY = 'CG-ForbiddenTierKey123456789';
const WRONG_API_KEY = 'CG-InvalidKey000000000000';

interface RecordedRequest {
  method: string;
  url: string;
  apiKeyHeader: string | undefined;
  acceptHeader: string | undefined;
}

describe('CoinGecko Authentication Integration (NestJS DI + HTTP)', () => {
  let server: Server;
  let baseUrl: string;
  let recordedRequests: RecordedRequest[] = [];
  let rateLimitOnce = false;
  let delayNextMs = 0;

  beforeAll(async () => {
    server = createServer((req: IncomingMessage, res: ServerResponse) => {
      const apiKeyHeader =
        typeof req.headers['x-cg-pro-api-key'] === 'string'
          ? req.headers['x-cg-pro-api-key']
          : undefined;
      const acceptHeader =
        typeof req.headers.accept === 'string' ? req.headers.accept : undefined;

      recordedRequests.push({
        method: req.method ?? 'GET',
        url: req.url ?? '/',
        apiKeyHeader,
        acceptHeader,
      });

      const handle = () => {
        if (!apiKeyHeader || apiKeyHeader === WRONG_API_KEY) {
          res.writeHead(401, { 'content-type': 'application/json' });
          res.end(
            JSON.stringify({
              status: { error_code: 401, error_message: 'Invalid API Key' },
            }),
          );
          return;
        }

        if (apiKeyHeader === FORBIDDEN_API_KEY) {
          res.writeHead(403, { 'content-type': 'application/json' });
          res.end(
            JSON.stringify({
              status: {
                error_code: 403,
                error_message: 'Endpoint requires Analyst or Pro plan',
              },
            }),
          );
          return;
        }

        if (apiKeyHeader !== VALID_API_KEY) {
          res.writeHead(401, { 'content-type': 'application/json' });
          res.end(JSON.stringify({ error: 'Unauthorized' }));
          return;
        }

        if (rateLimitOnce) {
          rateLimitOnce = false;
          res.writeHead(429, {
            'content-type': 'application/json',
            'retry-after': '0',
          });
          res.end(JSON.stringify({ error: 'Rate limit exceeded' }));
          return;
        }

        if (req.url?.startsWith('/api/v3/onchain/networks/solana/dexes')) {
          res.writeHead(200, { 'content-type': 'application/json' });
          res.end(
            JSON.stringify({
              data: [
                {
                  id: 'pumpswap',
                  type: 'dex',
                  attributes: { name: 'PumpSwap' },
                },
                {
                  id: 'meteora-damm-v2',
                  type: 'dex',
                  attributes: { name: 'Meteora DAMM V2' },
                },
              ],
            }),
          );
          return;
        }

        if (req.url?.startsWith('/api/v3/onchain/networks')) {
          res.writeHead(200, { 'content-type': 'application/json' });
          res.end(
            JSON.stringify({
              data: [
                {
                  id: 'solana',
                  type: 'network',
                  attributes: { name: 'Solana' },
                },
              ],
            }),
          );
          return;
        }

        res.writeHead(404, { 'content-type': 'application/json' });
        res.end(JSON.stringify({ error: 'Not found' }));
      };

      if (delayNextMs > 0) {
        const waitMs = delayNextMs;
        delayNextMs = 0;
        setTimeout(() => {
          if (!res.writableEnded) {
            handle();
          }
        }, waitMs);
        return;
      }

      handle();
    });

    await new Promise<void>((resolve) => {
      server.listen(0, '127.0.0.1', () => resolve());
    });
    const address = server.address() as AddressInfo;
    baseUrl = `http://127.0.0.1:${address.port}/api/v3`;
  });

  afterAll(async () => {
    await new Promise<void>((resolve, reject) => {
      server.close((err) => (err ? reject(err) : resolve()));
    });
  });

  beforeEach(() => {
    recordedRequests = [];
    rateLimitOnce = false;
    delayNextMs = 0;
  });

  async function createModuleWithKey(
    apiKey: string,
    overrides: Record<string, unknown> = {},
  ): Promise<{ moduleRef: TestingModule; client: CoinGeckoClient }> {
    const moduleRef = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({
          isGlobal: true,
          ignoreEnvFile: true,
          load: [
            () =>
              validateEnv({
                NODE_ENV: 'test',
                COINGECKO_API_BASE_URL: baseUrl,
                COINGECKO_API_KEY: apiKey,
                COINGECKO_NETWORK_ID: 'solana',
                COINGECKO_PUMPSWAP_DEX_ID: 'pumpswap',
                COINGECKO_METEORA_DAMM_V2_DEX_ID: 'meteora-damm-v2',
                COINGECKO_REQUEST_TIMEOUT_MS: 2000,
                COINGECKO_MAX_RETRIES: 2,
                ...overrides,
              }),
          ],
        }),
        CoinGeckoModule,
      ],
    }).compile();

    const client = moduleRef.get(CoinGeckoClient);
    return { moduleRef, client };
  }

  it('authenticates via x-cg-pro-api-key header over HTTP and never places the key in query params', async () => {
    const { moduleRef, client } = await createModuleWithKey(VALID_API_KEY);
    try {
      const networks = await client.getNetworks(1);
      const dexes = await client.getSolanaDexes(1);

      expect(networks.data[0]?.id).toBe('solana');
      expect(dexes.data.map((d) => d.id)).toEqual([
        'pumpswap',
        'meteora-damm-v2',
      ]);

      expect(recordedRequests).toHaveLength(2);
      for (const req of recordedRequests) {
        expect(req.apiKeyHeader).toBe(VALID_API_KEY);
        expect(req.acceptHeader).toContain('application/json');
        expect(req.url).not.toContain(VALID_API_KEY);
        expect(req.url).not.toContain('x_cg_pro_api_key');
      }
    } finally {
      await moduleRef.close();
    }
  });

  it('rejects invalid API key (HTTP 401) immediately without retrying and without leaking the secret', async () => {
    const { moduleRef, client } = await createModuleWithKey(WRONG_API_KEY);
    try {
      let caught: unknown;
      try {
        await client.getNetworks(1);
      } catch (error: unknown) {
        caught = error;
      }

      expect(caught).toBeInstanceOf(CoinGeckoApiError);
      expect((caught as CoinGeckoApiError).statusCode).toBe(401);
      expect((caught as CoinGeckoApiError).retryable).toBe(false);
      expect((caught as Error).message).not.toContain(WRONG_API_KEY);
      expect(recordedRequests).toHaveLength(1);
    } finally {
      await moduleRef.close();
    }
  });

  it('rejects insufficient plan tier (HTTP 403) immediately without retrying', async () => {
    const { moduleRef, client } = await createModuleWithKey(FORBIDDEN_API_KEY);
    try {
      let caught: unknown;
      try {
        await client.getSolanaDexes(1);
      } catch (error: unknown) {
        caught = error;
      }

      expect(caught).toBeInstanceOf(CoinGeckoApiError);
      expect((caught as CoinGeckoApiError).statusCode).toBe(403);
      expect((caught as CoinGeckoApiError).retryable).toBe(false);
      expect((caught as Error).message).not.toContain(FORBIDDEN_API_KEY);
      expect(recordedRequests).toHaveLength(1);
    } finally {
      await moduleRef.close();
    }
  });

  it('blocks requests locally before hitting HTTP when COINGECKO_API_KEY is replace_me or empty', async () => {
    for (const badKey of ['replace_me', '']) {
      const { moduleRef, client } = await createModuleWithKey(badKey);
      try {
        await expect(client.getNetworks(1)).rejects.toMatchObject({
          name: 'CoinGeckoApiError',
          statusCode: 401,
          retryable: false,
        });
        expect(recordedRequests).toHaveLength(0);
      } finally {
        await moduleRef.close();
      }
    }
  });

  it('preserves x-cg-pro-api-key across HTTP 429 retries and succeeds on recovery', async () => {
    rateLimitOnce = true;
    const { moduleRef, client } = await createModuleWithKey(VALID_API_KEY);
    try {
      const response = await client.getNetworks(1);
      expect(response.data[0]?.id).toBe('solana');
      expect(recordedRequests).toHaveLength(2);
      expect(recordedRequests[0]?.apiKeyHeader).toBe(VALID_API_KEY);
      expect(recordedRequests[1]?.apiKeyHeader).toBe(VALID_API_KEY);
    } finally {
      await moduleRef.close();
    }
  });

  it('recovers with authentication intact after a slow response triggers per-request timeout', async () => {
    delayNextMs = 250;
    const { moduleRef, client } = await createModuleWithKey(VALID_API_KEY);
    try {
      const response = await client.getNetworks(1, { timeoutMs: 75 });
      expect(response.data[0]?.id).toBe('solana');
      expect(recordedRequests).toHaveLength(2);
      expect(recordedRequests[0]?.apiKeyHeader).toBe(VALID_API_KEY);
      expect(recordedRequests[1]?.apiKeyHeader).toBe(VALID_API_KEY);
    } finally {
      await moduleRef.close();
    }
  });
});
