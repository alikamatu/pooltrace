import { describe, expect, it } from 'vitest';
import {
  CoinGeckoLiquidityEventsResponseSchema,
  CoinGeckoMegafilterResponseSchema,
  CoinGeckoOhlcvResponseSchema,
  CoinGeckoPoolDetailResponseSchema,
} from './schemas/coingecko.schemas';

describe('CoinGecko external response Zod validation (strict invariants)', () => {
  it('rejects non-numeric decimal strings like NaN or garbage on pool reserves', () => {
    const invalid = {
      data: [
        {
          id: 'solana_pool1',
          type: 'pool',
          attributes: {
            address: '7EQ1pamveckX2MbzSB7LtucCcoHfDJyURbAeW4m6UHqR',
            reserve_in_usd: 'NaN',
          },
        },
      ],
    };

    expect(CoinGeckoMegafilterResponseSchema.safeParse(invalid).success).toBe(
      false,
    );
  });

  it('rejects invalid pool_created_at timestamps and negative transaction counts', () => {
    const badTimestamp = {
      data: {
        id: 'solana_pool1',
        type: 'pool',
        attributes: {
          address: '7EQ1pamveckX2MbzSB7LtucCcoHfDJyURbAeW4m6UHqR',
          pool_created_at: 'not-a-real-date',
        },
      },
    };
    expect(
      CoinGeckoPoolDetailResponseSchema.safeParse(badTimestamp).success,
    ).toBe(false);

    const negativeTxns = {
      data: {
        id: 'solana_pool1',
        type: 'pool',
        attributes: {
          address: '7EQ1pamveckX2MbzSB7LtucCcoHfDJyURbAeW4m6UHqR',
          transactions: {
            h24: { buys: -5, sells: 10 },
          },
        },
      },
    };
    expect(
      CoinGeckoPoolDetailResponseSchema.safeParse(negativeTxns).success,
    ).toBe(false);
  });

  it('accepts scientific-notation and 70+ digit decimal strings on pool prices', () => {
    const valid = {
      data: {
        id: 'solana_pool1',
        type: 'pool',
        attributes: {
          address: '7EQ1pamveckX2MbzSB7LtucCcoHfDJyURbAeW4m6UHqR',
          base_token_price_usd:
            '0.000089400997985664086370207090611063426161631789998819957916386563',
          quote_token_price_usd: '1.8724e-9',
          reserve_in_usd: null,
        },
      },
    };

    const parsed = CoinGeckoPoolDetailResponseSchema.parse(valid);
    expect(parsed.data.attributes.reserve_in_usd).toBeNull();
    expect(parsed.data.attributes.quote_token_price_usd).toBe('1.8724e-9');
  });

  it('rejects unsupported liquidity event kind or unparseable block_timestamp', () => {
    const badKind = {
      data: [
        {
          id: 'ev_1',
          type: 'liquidity_event',
          attributes: {
            block_timestamp: '2026-12-04T18:32:28Z',
            kind: 'swap',
            volume_in_usd: '100.50',
          },
        },
      ],
    };
    expect(
      CoinGeckoLiquidityEventsResponseSchema.safeParse(badKind).success,
    ).toBe(false);

    const badTime = {
      data: [
        {
          id: 'ev_2',
          type: 'liquidity_event',
          attributes: {
            block_timestamp: 'invalid-ts',
            kind: 'add',
            volume_in_usd: '100.50',
          },
        },
      ],
    };
    expect(
      CoinGeckoLiquidityEventsResponseSchema.safeParse(badTime).success,
    ).toBe(false);

    const negativeVolEvent = {
      data: [
        {
          id: 'ev_3',
          type: 'liquidity_event',
          attributes: {
            block_timestamp: '2026-12-04T18:32:28Z',
            kind: 'remove',
            volume_in_usd: '-500.00',
          },
        },
      ],
    };
    expect(
      CoinGeckoLiquidityEventsResponseSchema.safeParse(negativeVolEvent).success,
    ).toBe(false);

    const normalizedAddRemove = CoinGeckoLiquidityEventsResponseSchema.parse({
      data: [
        {
          id: 'ev_4',
          type: 'liquidity_event',
          attributes: {
            block_timestamp: '2026-12-04T18:32:28Z',
            kind: ' ADD ',
            base_token_amount: '100',
            quote_token_amount: '1.5',
            volume_in_usd: '200.00',
          },
        },
        {
          id: 'ev_5',
          type: 'liquidity_event',
          attributes: {
            block_timestamp: '2026-12-04T18:35:00Z',
            kind: 'REMOVE',
            base_token_amount: '100',
            quote_token_amount: '1.5',
            volume_in_usd: '200.00',
          },
        },
      ],
    });
    expect(normalizedAddRemove.data[0]?.attributes.kind).toBe('add');
    expect(normalizedAddRemove.data[1]?.attributes.kind).toBe('remove');
  });

  it('rejects OHLCV candles with inverted high/low, open/close outside [low, high], non-integer timestamp, or negative price/volume', () => {
    const invertedHighLow = {
      data: {
        type: 'ohlcv_request_response',
        attributes: {
          ohlcv_list: [[1795910400, 10, 5, 12, 8, 1000]],
        },
      },
    };
    expect(
      CoinGeckoOhlcvResponseSchema.safeParse(invertedHighLow).success,
    ).toBe(false);

    const openOutsideRange = {
      data: {
        type: 'ohlcv_request_response',
        attributes: {
          ohlcv_list: [[1795910400, 20, 15, 8, 12, 100]],
        },
      },
    };
    expect(
      CoinGeckoOhlcvResponseSchema.safeParse(openOutsideRange).success,
    ).toBe(false);

    const closeOutsideRange = {
      data: {
        type: 'ohlcv_request_response',
        attributes: {
          ohlcv_list: [[1795910400, 10, 15, 8, 2, 100]],
        },
      },
    };
    expect(
      CoinGeckoOhlcvResponseSchema.safeParse(closeOutsideRange).success,
    ).toBe(false);

    const fractionalTimestamp = {
      data: {
        type: 'ohlcv_request_response',
        attributes: {
          ohlcv_list: [[1795910400.5, 10, 15, 8, 12, 100]],
        },
      },
    };
    expect(
      CoinGeckoOhlcvResponseSchema.safeParse(fractionalTimestamp).success,
    ).toBe(false);

    const negativePrice = {
      data: {
        type: 'ohlcv_request_response',
        attributes: {
          ohlcv_list: [[1795910400, -1, 15, -2, 12, 100]],
        },
      },
    };
    expect(
      CoinGeckoOhlcvResponseSchema.safeParse(negativePrice).success,
    ).toBe(false);

    const negativeVolume = {
      data: {
        type: 'ohlcv_request_response',
        attributes: {
          ohlcv_list: [[1795910400, 10, 15, 8, 12, -50]],
        },
      },
    };
    expect(
      CoinGeckoOhlcvResponseSchema.safeParse(negativeVolume).success,
    ).toBe(false);
  });

  it('rejects negative reserves, negative composition balances, and locked_liquidity_percentage outside 0..100', () => {
    const negativeReserve = {
      data: {
        id: 'solana_pool1',
        type: 'pool',
        attributes: {
          address: '7EQ1pamveckX2MbzSB7LtucCcoHfDJyURbAeW4m6UHqR',
          reserve_in_usd: '-100.50',
        },
      },
    };
    expect(
      CoinGeckoPoolDetailResponseSchema.safeParse(negativeReserve).success,
    ).toBe(false);

    const negativeBalance = {
      data: {
        id: 'solana_pool1',
        type: 'pool',
        attributes: {
          address: '7EQ1pamveckX2MbzSB7LtucCcoHfDJyURbAeW4m6UHqR',
          base_token_balance: '-500',
        },
      },
    };
    expect(
      CoinGeckoPoolDetailResponseSchema.safeParse(negativeBalance).success,
    ).toBe(false);

    const invalidLockedPct = {
      data: {
        id: 'solana_pool1',
        type: 'pool',
        attributes: {
          address: '7EQ1pamveckX2MbzSB7LtucCcoHfDJyURbAeW4m6UHqR',
          locked_liquidity_percentage: '105.5',
        },
      },
    };
    expect(
      CoinGeckoPoolDetailResponseSchema.safeParse(invalidLockedPct).success,
    ).toBe(false);
  });

  it('validates included token metadata (decimals in 0..18 and valid image_url)', () => {
    const badDecimals = {
      data: {
        id: 'solana_pool1',
        type: 'pool',
        attributes: {
          address: '7EQ1pamveckX2MbzSB7LtucCcoHfDJyURbAeW4m6UHqR',
        },
      },
      included: [
        {
          id: 'solana_tok1',
          type: 'token',
          attributes: {
            address: 'So11111111111111111111111111111111111111112',
            decimals: 25,
          },
        },
      ],
    };
    expect(
      CoinGeckoPoolDetailResponseSchema.safeParse(badDecimals).success,
    ).toBe(false);

    const badImageUrl = {
      data: {
        id: 'solana_pool1',
        type: 'pool',
        attributes: {
          address: '7EQ1pamveckX2MbzSB7LtucCcoHfDJyURbAeW4m6UHqR',
        },
      },
      included: [
        {
          id: 'solana_tok1',
          type: 'token',
          attributes: {
            address: 'So11111111111111111111111111111111111111112',
            decimals: 9,
            image_url: 'javascript:alert(1)',
          },
        },
      ],
    };
    expect(
      CoinGeckoPoolDetailResponseSchema.safeParse(badImageUrl).success,
    ).toBe(false);

    const validToken = {
      data: {
        id: 'solana_pool1',
        type: 'pool',
        attributes: {
          address: '7EQ1pamveckX2MbzSB7LtucCcoHfDJyURbAeW4m6UHqR',
        },
      },
      included: [
        {
          id: 'solana_tok1',
          type: 'token',
          attributes: {
            address: 'So11111111111111111111111111111111111111112',
            decimals: 9,
            image_url: 'missing.png',
          },
        },
      ],
    };
    expect(
      CoinGeckoPoolDetailResponseSchema.safeParse(validToken).success,
    ).toBe(true);
  });
});
