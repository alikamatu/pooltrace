import { existsSync } from 'node:fs';
import { resolve } from 'node:path';

export function loadLocalEnv(): void {
  const envPath = resolve(process.cwd(), '.env');
  if (existsSync(envPath) && typeof process.loadEnvFile === 'function') {
    process.loadEnvFile(envPath);
  }
}

export interface CoinGeckoCliConfig {
  baseUrl: string;
  apiKey: string;
  networkId: string;
}

export function getCoinGeckoCliConfig(): CoinGeckoCliConfig {
  loadLocalEnv();
  const baseUrl = (
    process.env.COINGECKO_API_BASE_URL ?? 'https://pro-api.coingecko.com/api/v3'
  ).replace(/\/+$/, '');
  const apiKey = (process.env.COINGECKO_API_KEY ?? '').trim();
  const networkId = (process.env.COINGECKO_NETWORK_ID ?? 'solana').trim();

  if (!apiKey || apiKey === 'replace_me') {
    throw new Error(
      'COINGECKO_API_KEY is missing or still set to replace_me in .env.',
    );
  }

  return { baseUrl, apiKey, networkId };
}

export async function coinGeckoGet<T>(
  config: CoinGeckoCliConfig,
  path: string,
  params: Record<string, string | number | undefined> = {},
): Promise<T> {
  const url = new URL(`${config.baseUrl}${path}`);
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && String(value).length > 0) {
      url.searchParams.set(key, String(value));
    }
  }

  const response = await fetch(url.toString(), {
    headers: {
      Accept: 'application/json',
      'x-cg-pro-api-key': config.apiKey,
    },
  });

  if (!response.ok) {
    throw new Error(
      `CoinGecko request failed (${response.status}) for ${url.pathname}${url.search}`,
    );
  }

  return (await response.json()) as T;
}
