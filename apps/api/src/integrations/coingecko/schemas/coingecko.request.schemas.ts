import { z } from 'zod';

export const CoinGeckoNetworkIdSchema = z
  .string()
  .trim()
  .min(1, 'networkId is required')
  .max(64)
  .regex(/^[a-z0-9_-]+$/i, 'networkId contains invalid characters');

export const CoinGeckoPoolAddressSchema = z
  .string()
  .trim()
  .min(16, 'poolAddress is too short')
  .max(128, 'poolAddress is too long')
  .regex(/^[a-zA-Z0-9]+$/, 'poolAddress must be alphanumeric');

export const CoinGeckoPageSchema = z.number().int().min(1).max(1000);

export const CoinGeckoMegafilterRequestSchema = z
  .object({
    networks: z
      .string()
      .trim()
      .min(1, 'networks is required')
      .regex(/^[a-z0-9_,-]+$/i, 'networks contains invalid characters'),
    dexes: z
      .string()
      .trim()
      .regex(/^[a-z0-9_,-]+$/i, 'dexes contains invalid characters')
      .optional(),
    page: CoinGeckoPageSchema.optional(),
    sort: z
      .string()
      .trim()
      .regex(/^[a-z0-9_]+$/i, 'sort contains invalid characters')
      .optional(),
    poolCreatedHourMin: z.number().int().nonnegative().max(87_600).optional(),
    poolCreatedHourMax: z.number().int().positive().max(87_600).optional(),
    include: z
      .string()
      .trim()
      .regex(/^[a-z0-9_,]+$/i, 'include contains invalid characters')
      .optional(),
  })
  .refine(
    (val) =>
      val.poolCreatedHourMin === undefined ||
      val.poolCreatedHourMax === undefined ||
      val.poolCreatedHourMin <= val.poolCreatedHourMax,
    {
      message: 'poolCreatedHourMin must be <= poolCreatedHourMax',
      path: ['poolCreatedHourMin'],
    },
  );

export const CoinGeckoLiquidityEventsRequestSchema = z.object({
  perPage: z.number().int().min(1).max(50).optional(),
  cursor: z.string().trim().min(1).max(512).optional(),
  kind: z.enum(['add', 'remove']).optional(),
  volumeInUsdGreaterThan: z.number().nonnegative().finite().optional(),
});

export const CoinGeckoOhlcvRequestSchema = z.object({
  timeframe: z.enum(['day', 'hour', 'minute']),
  aggregate: z.number().int().positive().max(60).optional(),
  limit: z.number().int().min(1).max(1000).optional(),
  beforeTimestamp: z.number().int().positive().optional(),
  currency: z.enum(['usd', 'token']).optional(),
  includeEmptyIntervals: z.boolean().optional(),
});
