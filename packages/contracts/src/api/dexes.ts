import { z } from 'zod';

export const DexDtoSchema = z.object({
  id: z.string().uuid(),
  networkId: z.string(),
  dexId: z.string(),
  name: z.string(),
  supportsLiquidityEvents: z.boolean(),
  lastSyncedAt: z.string().datetime(),
  /** Pools PoolTrace tracks on this DEX (0 for registry-only DEXs). */
  trackedPools: z.number().int().min(0),
});

export type DexDto = z.infer<typeof DexDtoSchema>;

export const DexListResponseSchema = z.object({
  data: z.array(DexDtoSchema),
  asOf: z.string().datetime(),
});

export type DexListResponse = z.infer<typeof DexListResponseSchema>;
