import { z } from 'zod';
import { ActiveThresholdsSchema } from '../analytics/cohorts';
import { DexDtoSchema } from './dexes';

export const MethodologyResponseSchema = z.object({
  version: z.string(),
  attribution: z.object({
    provider: z.literal('CoinGecko'),
    statement: z.string(),
    url: z.string().url(),
  }),
  thresholds: ActiveThresholdsSchema,
  definitions: z.array(
    z.object({
      id: z.string(),
      title: z.string(),
      formula: z.string(),
      notes: z.string(),
    }),
  ),
  supportedDexes: z.array(DexDtoSchema),
  coverageCaveats: z.array(z.string()),
  refreshCadenceMinutes: z.object({
    poolDiscovery: z.number().int(),
    snapshotRefresh: z.number().int(),
    liquidityEventRefresh: z.number().int(),
    analyticsRefresh: z.number().int(),
  }),
  lastSuccessfulSyncAt: z.string().datetime().nullable(),
  asOf: z.string().datetime(),
});

export type MethodologyResponse = z.infer<typeof MethodologyResponseSchema>;
