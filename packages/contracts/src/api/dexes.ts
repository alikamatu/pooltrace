import { z } from 'zod';

export const DexDtoSchema = z.object({
  id: z.string().uuid(),
  networkId: z.string(),
  dexId: z.string(),
  name: z.string(),
  supportsLiquidityEvents: z.boolean(),
  lastSyncedAt: z.string().datetime(),
});

export type DexDto = z.infer<typeof DexDtoSchema>;

export const DexListResponseSchema = z.object({
  data: z.array(DexDtoSchema),
  asOf: z.string().datetime(),
});

export type DexListResponse = z.infer<typeof DexListResponseSchema>;
