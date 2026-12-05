import { Prisma } from '@prisma/client';
import { describe, expect, it } from 'vitest';
import { medianOf, reserveBandOf, top10PctShare } from '../services/market-structure.service';

const d = (v: number | string) => new Prisma.Decimal(v);

describe('market structure calculations', () => {
  it('takes the median of an odd and an even sample', () => {
    expect(medianOf([d(5), d(1), d(3)])?.toString()).toBe('3');
    expect(medianOf([d(4), d(1), d(3), d(2)])?.toString()).toBe('2.5');
    expect(medianOf([])).toBeNull();
  });

  it('measures the share held by the largest tenth of pools', () => {
    // 20 pools: the top 2 hold 90 of 100.
    const values = [d(50), d(40), ...Array.from({ length: 18 }, () => d(10 / 18))];
    expect(top10PctShare(values)).toBeCloseTo(90, 1);
    expect(top10PctShare([d(0), d(0)])).toBeNull();
    expect(top10PctShare([])).toBeNull();
  });

  it('places reserves in half-open bands, with $5K starting the activity-eligible band', () => {
    expect(reserveBandOf(d(0)).key).toBe('lt1k');
    expect(reserveBandOf(d('999.99')).key).toBe('lt1k');
    expect(reserveBandOf(d(4999)).key).toBe('1kTo5k');
    expect(reserveBandOf(d(5000)).key).toBe('5kTo10k');
    expect(reserveBandOf(d(2_500_000)).key).toBe('1mPlus');
  });
});
