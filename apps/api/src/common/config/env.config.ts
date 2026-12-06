import { z } from 'zod';

const BooleanFlagSchema = z
  .union([z.boolean(), z.string()])
  .transform((value) => {
    if (typeof value === 'boolean') return value;
    const normalized = value.trim().toLowerCase();
    if (normalized === 'true' || normalized === '1' || normalized === 'yes') return true;
    if (normalized === 'false' || normalized === '0' || normalized === 'no' || normalized === '') {
      return false;
    }
    return undefined;
  });

const EnvSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    DATABASE_URL: z
      .string()
      .min(1)
      .default('postgresql://postgres:postgres@localhost:5434/pooltrace'),
    COINGECKO_API_BASE_URL: z
      .string()
      .url()
      .default('https://pro-api.coingecko.com/api/v3'),
    COINGECKO_API_KEY: z.string().default(''),
    COINGECKO_NETWORK_ID: z.string().min(1).default('solana'),
    COINGECKO_PUMPSWAP_DEX_ID: z.string().default('resolve_from_api'),
    COINGECKO_METEORA_DAMM_V2_DEX_ID: z.string().default('resolve_from_api'),
    COINGECKO_REQUEST_TIMEOUT_MS: z.coerce
      .number()
      .int()
      .min(1000)
      .max(60_000)
      .default(15_000),
    COINGECKO_MAX_RETRIES: z.coerce.number().int().min(0).max(5).default(3),
    COINGECKO_MAX_CONCURRENCY: z.coerce.number().int().min(1).max(20).default(4),
    POOL_DISCOVERY_INTERVAL_MINUTES: z.coerce.number().int().positive().default(15),
    SNAPSHOT_REFRESH_INTERVAL_MINUTES: z.coerce.number().int().positive().default(120),
    LIQUIDITY_EVENT_REFRESH_INTERVAL_MINUTES: z.coerce
      .number()
      .int()
      .positive()
      .default(360),
    ANALYTICS_REFRESH_INTERVAL_MINUTES: z.coerce.number().int().positive().default(120),
    ACTIVE_MIN_RESERVE_USD: z.coerce.number().nonnegative().default(5000),
    ACTIVE_MIN_VOLUME_24H_USD: z.coerce.number().nonnegative().default(1000),
    ACTIVE_MIN_TRANSACTIONS_24H: z.coerce.number().int().nonnegative().default(10),
    API_PORT: z.coerce.number().int().positive().default(4000),
    API_REQUEST_TIMEOUT_MS: z.coerce
      .number()
      .int()
      .min(1000)
      .max(60_000)
      .default(15_000),
    ANALYTICS_CACHE_TTL_MS: z.coerce
      .number()
      .int()
      .min(0)
      .max(300_000)
      .default(30_000),
    ENABLE_SWAGGER: BooleanFlagSchema.optional(),
    CORS_ORIGIN: z.string().default('http://localhost:3000'),
  })
  .superRefine((env, ctx) => {
    if (env.NODE_ENV === 'production') {
      const origins = parseCorsOrigins(env.CORS_ORIGIN);
      if (origins.length === 0 || origins.includes('*')) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['CORS_ORIGIN'],
          message:
            'CORS_ORIGIN must list explicit production origins (wildcard "*" is disallowed in production).',
        });
      }
      if (env.DATABASE_URL.includes('localhost') && env.DATABASE_URL.includes('postgres:postgres')) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['DATABASE_URL'],
          message:
            'DATABASE_URL must not use default local development credentials in production.',
        });
      }
    }
  });

export type AppEnvConfig = z.infer<typeof EnvSchema>;

export function parseCorsOrigins(raw: string): string[] {
  return raw
    .split(',')
    .map((origin) => origin.trim().replace(/\/+$/, ''))
    .filter((origin) => origin.length > 0);
}

export function validateEnv(config: Record<string, unknown>): AppEnvConfig {
  return EnvSchema.parse(config);
}
