import { OhlcvTimeframeSchema } from '@pooltrace/contracts';
import { z } from 'zod';

export const NetworkSlugSchema = z
  .string()
  .trim()
  .min(1)
  .max(64)
  .regex(/^[a-z0-9_-]+$/i, 'Invalid network identifier');

export const PoolAddressParamSchema = z
  .string()
  .trim()
  .min(16, 'Pool address is too short')
  .max(128, 'Pool address is too long')
  .regex(/^[a-zA-Z0-9]+$/, 'Pool address must be alphanumeric');

export const NetworkQuerySchema = z.object({
  network: NetworkSlugSchema.default('solana'),
});

export type NetworkQuery = z.infer<typeof NetworkQuerySchema>;

export const PoolPathParamsSchema = z.object({
  network: NetworkSlugSchema,
  address: PoolAddressParamSchema,
});

export type PoolPathParams = z.infer<typeof PoolPathParamsSchema>;

export const PoolDetailQuerySchema = z.object({
  refresh: z
    .preprocess((val) => {
      if (val === undefined || val === null || val === '') return false;
      if (typeof val === 'boolean') return val;
      if (typeof val === 'string') {
        const normalized = val.trim().toLowerCase();
        if (normalized === 'true' || normalized === '1') return true;
        if (normalized === 'false' || normalized === '0') return false;
      }
      return val;
    }, z.boolean())
    .default(false),
});

export type PoolDetailQuery = z.infer<typeof PoolDetailQuerySchema>;

export const PoolSnapshotsQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(500).default(100),
});

export type PoolSnapshotsQuery = z.infer<typeof PoolSnapshotsQuerySchema>;

export const PoolEventsQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(50),
});

export type PoolEventsQuery = z.infer<typeof PoolEventsQuerySchema>;

export const PoolOhlcvQuerySchema = z.object({
  timeframe: OhlcvTimeframeSchema.default('day'),
  limit: z.coerce.number().int().min(1).max(1000).default(365),
  refresh: z
    .preprocess((val) => {
      if (val === undefined || val === null || val === '') return false;
      if (typeof val === 'boolean') return val;
      if (typeof val === 'string') {
        const normalized = val.trim().toLowerCase();
        if (normalized === 'true' || normalized === '1') return true;
        if (normalized === 'false' || normalized === '0') return false;
      }
      return val;
    }, z.boolean())
    .default(false),
});

export type PoolOhlcvQuery = z.infer<typeof PoolOhlcvQuerySchema>;
