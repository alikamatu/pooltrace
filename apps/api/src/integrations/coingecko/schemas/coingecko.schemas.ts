import { z } from 'zod';

const DECIMAL_STRING_REGEX = /^-?\d+(\.\d+)?([eE][+-]?\d+)?$/;
const NON_NEGATIVE_DECIMAL_STRING_REGEX = /^\d+(\.\d+)?([eE][+-]?\d+)?$/;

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

const NullableNonNegativeDecimalStringSchema = z
  .union([z.string(), z.number()])
  .nullable()
  .optional()
  .superRefine((val, ctx) => {
    if (val === null || val === undefined) {
      return;
    }
    if (typeof val === 'number') {
      if (!Number.isFinite(val) || val < 0) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: 'Numeric value must be finite and non-negative',
        });
      }
      return;
    }
    const trimmed = val.trim();
    if (trimmed.length > 0 && !NON_NEGATIVE_DECIMAL_STRING_REGEX.test(trimmed)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: `Invalid non-negative decimal string: "${trimmed}"`,
      });
    }
  })
  .transform((val) => {
    if (val === null || val === undefined) return null;
    const str = typeof val === 'number' ? String(val) : val.trim();
    return str.length > 0 ? str : null;
  });

const NullablePercentage0To100Schema = NullableNonNegativeDecimalStringSchema.superRefine(
  (val, ctx) => {
    if (val === null) return;
    const num = Number(val);
    if (!Number.isFinite(num) || num < 0 || num > 100) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: `Percentage must be between 0 and 100, received "${val}"`,
      });
    }
  },
);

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
  .passthrough()
  .superRefine((resource, ctx) => {
    if (resource.type !== 'token') {
      return;
    }
    const attrs = resource.attributes;
    if (attrs.decimals !== undefined && attrs.decimals !== null) {
      if (
        typeof attrs.decimals !== 'number' ||
        !Number.isInteger(attrs.decimals) ||
        attrs.decimals < 0 ||
        attrs.decimals > 18
      ) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['attributes', 'decimals'],
          message: `Invalid token decimals: ${String(attrs.decimals)}`,
        });
      }
    }
    if (attrs.address !== undefined && attrs.address !== null) {
      if (typeof attrs.address !== 'string' || attrs.address.trim().length === 0) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['attributes', 'address'],
          message: 'Token address must be a non-empty string when present',
        });
      }
    }
    if (attrs.image_url !== undefined && attrs.image_url !== null) {
      if (typeof attrs.image_url !== 'string') {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['attributes', 'image_url'],
          message: 'Token image_url must be a string or null',
        });
      } else {
        const trimmed = attrs.image_url.trim();
        if (
          trimmed.length > 0 &&
          trimmed !== 'missing.png' &&
          !/^https?:\/\//i.test(trimmed)
        ) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ['attributes', 'image_url'],
            message: `Invalid token image_url: "${trimmed}"`,
          });
        }
      }
    }
  });

export const CoinGeckoPoolAttributesSchema = z
  .object({
    address: z.string().trim().min(1),
    name: z.string().nullable().optional(),
    pool_name: z.string().nullable().optional(),
    pool_created_at: NullableUtcTimestampSchema,
    reserve_in_usd: NullableNonNegativeDecimalStringSchema,
    fdv_usd: NullableNonNegativeDecimalStringSchema,
    market_cap_usd: NullableNonNegativeDecimalStringSchema,
    base_token_price_usd: NullableNonNegativeDecimalStringSchema,
    quote_token_price_usd: NullableNonNegativeDecimalStringSchema,
    base_token_price_native_currency: NullableNonNegativeDecimalStringSchema,
    quote_token_price_native_currency: NullableNonNegativeDecimalStringSchema,
    base_token_price_quote_token: NullableNonNegativeDecimalStringSchema,
    quote_token_price_base_token: NullableNonNegativeDecimalStringSchema,
    base_token_balance: NullableNonNegativeDecimalStringSchema,
    quote_token_balance: NullableNonNegativeDecimalStringSchema,
    base_token_liquidity_usd: NullableNonNegativeDecimalStringSchema,
    quote_token_liquidity_usd: NullableNonNegativeDecimalStringSchema,
    locked_liquidity_percentage: NullablePercentage0To100Schema,
    pool_fee_percentage: NullablePercentage0To100Schema,
    volume_usd: z
      .object({
        m5: NullableNonNegativeDecimalStringSchema,
        m15: NullableNonNegativeDecimalStringSchema,
        m30: NullableNonNegativeDecimalStringSchema,
        h1: NullableNonNegativeDecimalStringSchema,
        h6: NullableNonNegativeDecimalStringSchema,
        h24: NullableNonNegativeDecimalStringSchema,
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
    base_token_amount: NullableNonNegativeDecimalStringSchema,
    quote_token_address: z.string().nullable().optional(),
    quote_token_amount: NullableNonNegativeDecimalStringSchema,
    base_token_price_in_usd: NullableNonNegativeDecimalStringSchema,
    quote_token_price_in_usd: NullableNonNegativeDecimalStringSchema,
    volume_in_usd: NullableNonNegativeDecimalStringSchema,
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
    z.number().int().positive(),
    z.number().finite().nonnegative(),
    z.number().finite().nonnegative(),
    z.number().finite().nonnegative(),
    z.number().finite().nonnegative(),
    z.number().finite().nonnegative(),
  ])
  .superRefine(([, open, high, low, close], ctx) => {
    const eps = 1e-12;
    if (high + eps < low) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'OHLCV candle high must be >= low',
      });
    }
    if (open + eps < low || open - eps > high) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'OHLCV candle open must lie within [low, high]',
      });
    }
    if (close + eps < low || close - eps > high) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'OHLCV candle close must lie within [low, high]',
      });
    }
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
