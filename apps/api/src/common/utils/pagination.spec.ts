import { describe, expect, it } from 'vitest';
import {
  extractNextCursor,
  extractNextOhlcvBeforeTimestamp,
  parsePageCheckpoint,
} from './pagination';

describe('pagination utilities', () => {
  it('parses valid page checkpoints and defaults invalid values to 1', () => {
    expect(parsePageCheckpoint(null)).toBe(1);
    expect(parsePageCheckpoint(undefined)).toBe(1);
    expect(parsePageCheckpoint('')).toBe(1);
    expect(parsePageCheckpoint('0')).toBe(1);
    expect(parsePageCheckpoint('-3')).toBe(1);
    expect(parsePageCheckpoint('not-a-page')).toBe(1);
    expect(parsePageCheckpoint('4')).toBe(4);
    expect(parsePageCheckpoint('99999', 500)).toBe(500);
  });

  it('extracts normalized next_cursor or returns null when absent/blank', () => {
    expect(extractNextCursor(undefined)).toBeNull();
    expect(extractNextCursor({ next_cursor: null })).toBeNull();
    expect(extractNextCursor({ next_cursor: '   ' })).toBeNull();
    expect(extractNextCursor({ next_cursor: '  cur_abc123  ' })).toBe(
      'cur_abc123',
    );
    expect(
      extractNextCursor(undefined, {
        next: 'https://pro-api.coingecko.com/api/v3/onchain/networks/solana/pools/abc/liquidity_events?per_page=50&cursor=cur_from_link',
      }),
    ).toBe('cur_from_link');
    expect(
      extractNextCursor(
        { next_cursor: 'cur_meta_wins' },
        { next: '?cursor=cur_from_link' },
      ),
    ).toBe('cur_meta_wins');
  });

  it('computes strictly earlier before_timestamp for OHLCV pagination', () => {
    const candles = [
      { candleTime: new Date('2026-12-04T00:00:00Z') },
      { candleTime: new Date('2026-12-01T00:00:00Z') },
      { candleTime: new Date('2026-12-03T00:00:00Z') },
    ];
    const earliestSec = Math.floor(Date.parse('2026-12-01T00:00:00Z') / 1000);

    expect(extractNextOhlcvBeforeTimestamp([])).toBeNull();
    expect(extractNextOhlcvBeforeTimestamp(candles)).toBe(earliestSec);
    // Guard against non-advancing cursor stall
    expect(extractNextOhlcvBeforeTimestamp(candles, earliestSec)).toBeNull();
    expect(
      extractNextOhlcvBeforeTimestamp(candles, earliestSec - 86400),
    ).toBeNull();
    expect(
      extractNextOhlcvBeforeTimestamp(candles, earliestSec + 86400),
    ).toBe(earliestSec);
  });
});
