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
  });

  it('rejects OHLCV candles where high < low or volume is negative', () => {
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
});
