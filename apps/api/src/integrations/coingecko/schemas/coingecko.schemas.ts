import { z } from 'zod';

const DECIMAL_STRING_REGEX = /^-?\d+(\.\d+)?([eE][+-]?\d+)?$/;

const NullableDecimalStringSchema = z
  .union([z.string(), z.number()])
  .nullable()
  .optional()
  .superRefine((val, ctx) => {
    if (val === null || val === undefined) {
      return;
    }
    if (typeof val === 'number') {
      if (!Number.isFinite(val)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: 'Numeric value must be finite',
        });
      }
      return;
    }
    const trimmed = val.trim();
    if (trimmed.length > 0 && !DECIMAL_STRING_REGEX.test(trimmed)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: `Invalid decimal string: "${trimmed}"`,
      });
    }
  })
  .transform((val) => {
    if (val === null || val === undefined) return null;
    const str = typeof val === 'number' ? String(val) : val.trim();
    return str.length > 0 ? str : null;
  });

const UtcTimestampSchema = z
  .union([z.string(), z.number()])
  .refine(
    (val) => {
      if (typeof val === 'number') {
        return Number.isFinite(val) && val > 0;
      }
      const trimmed = val.trim();
      return trimmed.length > 0 && !Number.isNaN(Date.parse(trimmed));
    },
    { message: 'Invalid UTC timestamp value' },
  );

const NullableUtcTimestampSchema = z
  .string()
  .nullable()
  .optional()
  .refine(
    (val) => {
      if (val === null || val === undefined) return true;
      const trimmed = val.trim();
      return trimmed.length === 0 || !Number.isNaN(Date.parse(trimmed));
    },
    { message: 'Invalid UTC timestamp string' },
  );

const RelationshipRefSchema = z.object({
  data: z
    .object({
      id: z.string().min(1),
      type: z.string().min(1),
    })
    .nullable()
    .optional(),
});

const TxWindowSchema = z
  .object({
    buys: z.number().int().nonnegative().nullable().optional(),
    sells: z.number().int().nonnegative().nullable().optional(),
    buyers: z.number().int().nonnegative().nullable().optional(),
    sellers: z.number().int().nonnegative().nullable().optional(),
    unique_traders: z.number().int().nonnegative().nullable().optional(),
  })
  .passthrough();

export const CoinGeckoLinksSchema = z
  .object({
    first: z.string().nullable().optional(),
    prev: z.string().nullable().optional(),
    next: z.string().nullable().optional(),
    last: z.string().nullable().optional(),
  })
  .passthrough();

export const CoinGeckoNetworkResourceSchema = z
  .object({
    id: z.string().min(1),
    type: z.string().min(1),
    attributes: z
      .object({
        name: z.string().optional(),
        coingecko_asset_platform_id: z.string().nullable().optional(),
      })
      .passthrough(),
  })
  .passthrough();

export const CoinGeckoNetworksResponseSchema = z
  .object({
    data: z.array(CoinGeckoNetworkResourceSchema),
    links: CoinGeckoLinksSchema.optional(),
  })
  .passthrough();

export const CoinGeckoDexResourceSchema = z
  .object({
    id: z.string().min(1),
    type: z.string().min(1),
    attributes: z
      .object({
        name: z.string().min(1),
      })
      .passthrough(),
  })
  .passthrough();

export const CoinGeckoDexesResponseSchema = z
  .object({
    data: z.array(CoinGeckoDexResourceSchema),
    links: CoinGeckoLinksSchema.optional(),
  })
  .passthrough();

export const CoinGeckoIncludedResourceSchema = z
  .object({
    id: z.string().min(1),
    type: z.string().min(1),
    attributes: z.record(z.unknown()),
    relationships: z.record(z.unknown()).optional(),
  })
  .passthrough();

export const CoinGeckoPoolAttributesSchema = z
  .object({
    address: z.string().trim().min(1),
    name: z.string().nullable().optional(),
    pool_name: z.string().nullable().optional(),
    pool_created_at: NullableUtcTimestampSchema,
    reserve_in_usd: NullableDecimalStringSchema,
    fdv_usd: NullableDecimalStringSchema,
    market_cap_usd: NullableDecimalStringSchema,
    base_token_price_usd: NullableDecimalStringSchema,
    quote_token_price_usd: NullableDecimalStringSchema,
    base_token_price_native_currency: NullableDecimalStringSchema,
    quote_token_price_native_currency: NullableDecimalStringSchema,
    base_token_price_quote_token: NullableDecimalStringSchema,
    quote_token_price_base_token: NullableDecimalStringSchema,
    base_token_balance: NullableDecimalStringSchema,
    quote_token_balance: NullableDecimalStringSchema,
    base_token_liquidity_usd: NullableDecimalStringSchema,
    quote_token_liquidity_usd: NullableDecimalStringSchema,
    locked_liquidity_percentage: NullableDecimalStringSchema,
    pool_fee_percentage: NullableDecimalStringSchema,
    volume_usd: z
      .object({
        m5: NullableDecimalStringSchema,
        m15: NullableDecimalStringSchema,
        m30: NullableDecimalStringSchema,
        h1: NullableDecimalStringSchema,
        h6: NullableDecimalStringSchema,
        h24: NullableDecimalStringSchema,
      })
      .passthrough()
      .nullable()
      .optional(),
    transactions: z
      .object({
        m5: TxWindowSchema.nullable().optional(),
        m15: TxWindowSchema.nullable().optional(),
        m30: TxWindowSchema.nullable().optional(),
        h1: TxWindowSchema.nullable().optional(),
        h6: TxWindowSchema.nullable().optional(),
        h24: TxWindowSchema.nullable().optional(),
      })
      .passthrough()
      .nullable()
      .optional(),
  })
  .passthrough();

export const CoinGeckoPoolResourceSchema = z
  .object({
    id: z.string().min(1),
    type: z.string().min(1),
    attributes: CoinGeckoPoolAttributesSchema,
    relationships: z
      .object({
        base_token: RelationshipRefSchema.optional(),
        quote_token: RelationshipRefSchema.optional(),
        dex: RelationshipRefSchema.optional(),
        network: RelationshipRefSchema.optional(),
      })
      .passthrough()
      .optional(),
  })
  .passthrough();

export const CoinGeckoMegafilterResponseSchema = z
  .object({
    data: z.array(CoinGeckoPoolResourceSchema),
    included: z.array(CoinGeckoIncludedResourceSchema).optional(),
    meta: z.record(z.unknown()).optional(),
    links: CoinGeckoLinksSchema.optional(),
  })
  .passthrough();

export const CoinGeckoPoolDetailResponseSchema = z
  .object({
    data: CoinGeckoPoolResourceSchema,
    included: z.array(CoinGeckoIncludedResourceSchema).optional(),
    meta: z.record(z.unknown()).optional(),
  })
  .passthrough();

export const CoinGeckoLiquidityEventAttributesSchema = z
  .object({
    block_number: z.number().int().nonnegative().nullable().optional(),
    tx_hash: z.string().nullable().optional(),
    tx_from_address: z.string().nullable().optional(),
    block_timestamp: UtcTimestampSchema,
    kind: z
      .string()
      .transform((val) => val.trim().toLowerCase())
      .pipe(z.enum(['add', 'remove'])),
    base_token_address: z.string().nullable().optional(),
    base_token_amount: NullableDecimalStringSchema,
    quote_token_address: z.string().nullable().optional(),
    quote_token_amount: NullableDecimalStringSchema,
    base_token_price_in_usd: NullableDecimalStringSchema,
    quote_token_price_in_usd: NullableDecimalStringSchema,
    volume_in_usd: NullableDecimalStringSchema,
  })
  .passthrough();

export const CoinGeckoLiquidityEventResourceSchema = z
  .object({
    id: z.string().min(1),
    type: z.string().min(1),
    attributes: CoinGeckoLiquidityEventAttributesSchema,
  })
  .passthrough();

export const CoinGeckoLiquidityEventsResponseSchema = z
  .object({
    data: z.array(CoinGeckoLiquidityEventResourceSchema),
    meta: z
      .object({
        next_cursor: z.string().nullable().optional(),
      })
      .passthrough()
      .optional(),
    links: CoinGeckoLinksSchema.optional(),
  })
  .passthrough();

export const CoinGeckoOhlcvTupleSchema = z
  .tuple([
    z.number().finite().positive(),
    z.number().finite(),
    z.number().finite(),
    z.number().finite(),
    z.number().finite(),
    z.number().finite().nonnegative(),
  ])
  .refine(([, , high, low]) => high + 1e-12 >= low, {
    message: 'OHLCV candle high must be >= low',
  });

export const CoinGeckoOhlcvResponseSchema = z
  .object({
    data: z
      .object({
        id: z.string().optional(),
        type: z.string().optional(),
        attributes: z
          .object({
            ohlcv_list: z.array(CoinGeckoOhlcvTupleSchema),
          })
          .passthrough(),
      })
      .passthrough(),
    meta: z
      .object({
        base: z
          .object({
            address: z.string().optional(),
            name: z.string().nullable().optional(),
            symbol: z.string().nullable().optional(),
            coingecko_coin_id: z.string().nullable().optional(),
          })
          .passthrough()
          .optional(),
        quote: z
          .object({
            address: z.string().optional(),
            name: z.string().nullable().optional(),
            symbol: z.string().nullable().optional(),
            coingecko_coin_id: z.string().nullable().optional(),
          })
          .passthrough()
          .optional(),
      })
      .passthrough()
      .optional(),
  })
  .passthrough();
