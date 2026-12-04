import { z } from 'zod';

const EnvSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  DATABASE_URL: z
    .string()
    .min(1)
    .default('postgresql://postgres:postgres@localhost:5432/pooltrace'),
  COINGECKO_API_BASE_URL: z
    .string()
    .url()
    .default('https://pro-api.coingecko.com/api/v3'),
  COINGECKO_API_KEY: z.string().default(''),
  COINGECKO_NETWORK_ID: z.string().min(1).default('solana'),
  COINGECKO_PUMPSWAP_DEX_ID: z.string().default('resolve_from_api'),
  COINGECKO_METEORA_DAMM_V2_DEX_ID: z.string().default('resolve_from_api'),
  POOL_DISCOVERY_INTERVAL_MINUTES: z.coerce.number().int().positive().default(15),
  SNAPSHOT_REFRESH_INTERVAL_MINUTES: z.coerce.number().int().positive().default(120),
  LIQUIDITY_EVENT_REFRESH_INTERVAL_MINUTES: z.coerce
    .number()
    .int()
    .positive()
    .default(360),
  ANALYTICS_REFRESH_INTERVAL_MINUTES: z.coerce
    .number()
    .int()
    .positive()
    .default(120),
  ACTIVE_MIN_RESERVE_USD: z.coerce.number().nonnegative().default(5000),
  ACTIVE_MIN_VOLUME_24H_USD: z.coerce.number().nonnegative().default(1000),
  ACTIVE_MIN_TRANSACTIONS_24H: z.coerce.number().int().nonnegative().default(10),
  API_PORT: z.coerce.number().int().positive().default(4000),
  CORS_ORIGIN: z.string().default('http://localhost:3000'),
});

export type AppEnvConfig = z.infer<typeof EnvSchema>;

export function validateEnv(config: Record<string, unknown>): AppEnvConfig {
  return EnvSchema.parse(config);
}
