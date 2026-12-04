import { describe, expect, it } from 'vitest';
import {
  buildLiquidityEventFingerprint,
  classifyPoolActivity,
  computeActivityRate,
  computeMedianDecimalString,
  computePoolAgeDays,
  computeTransactions24h,
} from './activity-classifier';

const DEFAULT_THRESHOLDS = {
  reserveUsd: 5000,
  volume24hUsd: 1000,
  transactions24h: 10,
};

describe('activity-classifier', () => {
  it('marks pools as active when all required thresholds are met', () => {
    expect(
      classifyPoolActivity(
        {
          reserveUsd: '5000.00',
          volume24hUsd: '1000.00',
          buyCount24h: 6,
          sellCount24h: 4,
        },
        DEFAULT_THRESHOLDS,
      ),
    ).toBe('active');
  });

  it('marks pools as inactive when all fields exist but any threshold fails', () => {
    expect(
      classifyPoolActivity(
        {
          reserveUsd: '4999.99',
          volume24hUsd: '2500.00',
          buyCount24h: 10,
          sellCount24h: 5,
        },
        DEFAULT_THRESHOLDS,
      ),
    ).toBe('inactive');
  });

  it('marks pools as unclassifiable rather than inactive when any required input is null', () => {
    expect(
      classifyPoolActivity(
        {
          reserveUsd: '25000',
          volume24hUsd: null,
          buyCount24h: 12,
          sellCount24h: 8,
        },
        DEFAULT_THRESHOLDS,
      ),
    ).toBe('unclassifiable');

    expect(
      classifyPoolActivity(
        {
          reserveUsd: '25000',
          volume24hUsd: '5000',
          buyCount24h: 12,
          sellCount24h: null,
        },
        DEFAULT_THRESHOLDS,
      ),
    ).toBe('unclassifiable');
  });

  it('keeps missing buy/sell counts as null instead of coercing to zero', () => {
    expect(computeTransactions24h(null, 5)).toBeNull();
    expect(computeTransactions24h(5, undefined)).toBeNull();
    expect(computeTransactions24h(0, 0)).toBe(0);
  });

  it('returns null activity rate when denominator is zero', () => {
    expect(computeActivityRate(0, 0)).toBeNull();
    expect(computeActivityRate(72, 225)).toBe(32);
  });

  it('computes age in days and handles missing timestamps', () => {
    const ref = new Date('2026-12-04T12:00:00Z');
    const thirtyDaysAgo = new Date('2026-11-04T12:00:00Z');
    expect(computePoolAgeDays(null, ref)).toBeNull();
    expect(computePoolAgeDays(thirtyDaysAgo, ref)).toBe(30);
  });

  it('computes median decimal string accurately', () => {
    expect(computeMedianDecimalString([])).toBeNull();
    expect(computeMedianDecimalString([100, 500, 200])).toBe('200.00');
    expect(computeMedianDecimalString([100, 200, 300, 400])).toBe('250.00');
  });

  it('produces deterministic event fingerprints for deduplication', () => {
    const input = {
      poolAddress: 'So11111111111111111111111111111111111111112',
      txHash: '5xTxHashExample',
      kind: 'add',
      blockTimestampIso: '2026-12-04T10:00:00.000Z',
      baseTokenAmount: '100.5',
      quoteTokenAmount: '2.25',
    };
    expect(buildLiquidityEventFingerprint(input)).toBe(
      buildLiquidityEventFingerprint({ ...input, kind: 'ADD' }),
    );
  });
});
