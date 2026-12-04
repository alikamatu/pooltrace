import { z } from 'zod';

export const CoinGeckoResourceSchema = z.object({
  id: z.string(),
  type: z.string(),
  attributes: z.record(z.unknown()),
  relationships: z.record(z.unknown()).optional(),
});

export const CoinGeckoListEnvelopeSchema = z.object({
  data: z.array(CoinGeckoResourceSchema),
  included: z.array(CoinGeckoResourceSchema).optional(),
  meta: z.record(z.unknown()).optional(),
});

export const CoinGeckoSingleEnvelopeSchema = z.object({
  data: CoinGeckoResourceSchema,
  included: z.array(CoinGeckoResourceSchema).optional(),
  meta: z.record(z.unknown()).optional(),
});

export const CoinGeckoOhlcvEnvelopeSchema = z.object({
  data: z.object({
    id: z.string().optional(),
    type: z.string().optional(),
    attributes: z.object({
      ohlcv_list: z.array(
        z.tuple([
          z.number(),
          z.number(),
          z.number(),
          z.number(),
          z.number(),
          z.number(),
        ]),
      ),
    }),
  }),
  meta: z.record(z.unknown()).optional(),
});
