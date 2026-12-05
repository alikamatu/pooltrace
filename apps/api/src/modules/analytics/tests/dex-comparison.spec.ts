import type { CohortCell, DexComparisonItem, PoolFlowItem } from '@pooltrace/contracts';
import { describe, expect, it } from 'vitest';
import { compareRates } from '../calculations/cohorts';
import { buildPoolAnalytics } from '../../pools/pool-analytics';
import { pairwiseComparisons } from '../calculations/dex-comparison';
import { sortFlowItems } from '../calculations/liquidity-flow';
import { paginate } from '../calculations/pagination';
import { defaultFreshnessPolicy, medianDecimal } from '../calculations/readiness';

describe('compareRates (Newcombe hybrid score interval)', () => {
  it("reproduces Newcombe (1998)'s worked example: 56/70 vs 48/80", () => {
    expect(compareRates(56, 70, 48, 80)).toEqual({
      differencePct: 20, differenceCi95: { lowPct: 5.24, highPct: 33.39 }, verdict: 'a_higher',
    });
  });

  it('matches independent reference values', () => {
    expect(compareRates(14, 78, 3, 81)).toMatchObject({ differencePct: 14.25, differenceCi95: { lowPct: 4.64, highPct: 24.49 }, verdict: 'a_higher' });
    expect(compareRates(5, 40, 5, 40)).toMatchObject({ differencePct: 0, differenceCi95: { lowPct: -15.33, highPct: 15.33 }, verdict: 'no_clear_difference' });
    expect(compareRates(3, 81, 14, 78).verdict).toBe('b_higher');
  });

  it('withholds a verdict below the minimum sample, but still reports the interval', () => {
    expect(compareRates(9, 10, 3, 10)).toMatchObject({ differencePct: 60, differenceCi95: { lowPct: 17.05, highPct: 80.9 }, verdict: 'insufficient_data' });
  });

  it('returns no difference at all for an empty sample', () => {
    expect(compareRates(0, 0, 3, 40)).toEqual({ differencePct: null, differenceCi95: null, verdict: 'insufficient_data' });
  });
});

describe('pagination', () => {
  const items = Array.from({ length: 7 }, (_, i) => i);
  it('slices pages and reports totals', () => {
    expect(paginate(items, 1, 3)).toEqual({ data: [0, 1, 2], pagination: { page: 1, limit: 3, total: 7, totalPages: 3 } });
    expect(paginate(items, 3, 3).data).toEqual([6]);
  });
  it('returns an empty page past the end, and zero pages for no items', () => {
    expect(paginate(items, 9, 3)).toEqual({ data: [], pagination: { page: 9, limit: 3, total: 7, totalPages: 3 } });
    expect(paginate([], 1, 50).pagination).toEqual({ page: 1, limit: 50, total: 0, totalPages: 0 });
  });
});

describe('exact median', () => {
  it('handles even counts and long decimals without float loss', () => {
    expect(medianDecimal(['0.1', '0.2'])).toBe('0.15');
    expect(medianDecimal(['10000000000000000.1', '1', '10000000000000000.3'])).toBe('10000000000000000.1');
    expect(medianDecimal([])).toBeNull();
  });
});

function flowItem(address: string, net: string | null, ageDays: number | null = 10): PoolFlowItem {
  const amounts = net === null ? null : {
    adds: { count: 1, usd: net.startsWith('-') ? '0' : net }, removes: { count: 1, usd: net.startsWith('-') ? net.slice(1) : '0' },
    netUsd: net, eventCount: 2, unpricedEvents: 0,
    priceAdjustments: { repriced: 0, excluded: 0, statedUsd: '0', effectiveUsd: '0' }, usdComplete: true,
  };
  return {
    poolAddress: address, dexId: 'pumpswap', name: null, poolCreatedAt: null, ageDays, eventsLastSyncedAt: null,
    windows: [{ window: 'observed', coverage: amounts ? 'covered' : 'never_synced', start: null, end: null, amounts, outcome: amounts ? 'events' : 'no_coverage' }],
  };
}

describe('flow sorting', () => {
  const items = [flowItem('a', '5'), flowItem('b', null), flowItem('c', '-100.5'), flowItem('d', '0.000000000000000001')];
  it('sorts by exact net flow and always puts uncovered pools last', () => {
    expect(sortFlowItems(items, 'observed', 'netUsd', 'asc').map((i) => i.poolAddress)).toEqual(['c', 'd', 'a', 'b']);
    expect(sortFlowItems(items, 'observed', 'netUsd', 'desc').map((i) => i.poolAddress)).toEqual(['a', 'd', 'c', 'b']);
  });
  it('sorts by gross removals (largest outflows first)', () => {
    expect(sortFlowItems(items, 'observed', 'grossRemovalsUsd', 'desc')[0]!.poolAddress).toBe('c');
  });
});

function cohortCell(cohort: CohortCell['cohort'], active: number, n: number): CohortCell {
  return {
    cohort, dexId: null, minAgeDays: 7, maxAgeDays: null, poolsWithKnownAge: n, eligiblePools: n,
    classifiablePools: n, activePools: active, inactivePools: n - active, unclassifiablePools: 0,
    unclassifiableByReason: { no_snapshot: 0, snapshot_expired: 0, missing_inputs: 0, invalid_inputs: 0 },
    activityRatePct: n ? Math.round((active / n) * 10_000) / 100 : null, activityRateCi95: null,
    sampleSize: n, sampleAdequate: n >= 30, dataStatus: n >= 30 ? 'sufficient' : n ? 'insufficient_sample' : 'no_eligible_pools', ageDays: null, poolCreatedAt: null, snapshotObservedAt: null,
    medianSnapshotAgeMinutes: null, usedEarlierSnapshot: 0,
    coverage: { classifiableShare: 1, lpEventsSyncedPools: 0, ohlcvSyncedPools: 0 }, diagnostics: [],
  };
}
function dexItem(dexId: string, active: number, n: number, cohorts: CohortCell[], supports = true): DexComparisonItem {
  return {
    dexId, dexName: dexId, supportsLiquidityEvents: supports, totalPools: n, classifiablePools: n, unclassifiablePools: 0,
    activePools: active, activityRate: Math.round((active / n) * 10_000) / 100, medianReserveUsd: null, medianVolume24hUsd: null,
    grossAddsUsd: null, grossRemovalsUsd: null, netLpEventFlowUsd: null, sampleSize: n, sampleAdequate: n >= 30,
    dataStatus: n >= 30 ? 'sufficient' : 'insufficient_sample',
    coverage: { classifiableShare: 1, freshSnapshotPools: n, lpEventsSyncedPools: 0, lpEventsSyncedShare: 0, ohlcvSyncedPools: 0, ohlcvSyncedShare: 0 },
    activityRateCi95: null, cohorts, lpFlow: [],
  };
}

describe('pairwise DEX comparison', () => {
  const pump = dexItem('pumpswap', 14, 78, [cohortCell('7dPlus', 1, 33), cohortCell('30dPlus', 1, 21), cohortCell('7to30d', 0, 12)]);
  const met = dexItem('meteora-damm-v2', 3, 81, [cohortCell('7dPlus', 0, 47), cohortCell('30dPlus', 0, 19), cohortCell('7to30d', 0, 28)]);
  const other = dexItem('raydium', 50, 60, [], false);
  const result = pairwiseComparisons([pump, met, other]);

  it('compares only LP-event DEXs, once per scope', () => {
    expect(result).toHaveLength(4);
    expect(result.every((r) => r.dexA === 'pumpswap' && r.dexB === 'meteora-damm-v2')).toBe(true);
  });

  it('gives a verdict only where both samples are adequate and the CI excludes zero', () => {
    const by = (s: string) => result.find((r) => r.scope === s)!;
    expect(by('allPools')).toMatchObject({ verdict: 'a_higher', differencePct: 14.25, sampleSizeA: 78, sampleSizeB: 81 });
    expect(by('allPools').summary).toMatch(/pumpswap has the higher activity rate/);
    expect(by('7dPlus').verdict).toBe('no_clear_difference');
    expect(by('30dPlus').verdict).toBe('insufficient_data');
    expect(by('30dPlus').summary).toMatch(/not enough classifiable pools/);
  });
});

describe('pool analytics summary', () => {
  const asOf = new Date('2026-12-05T00:00:00Z');
  const policy = defaultFreshnessPolicy(120);
  const base = {
    poolCreatedAt: new Date('2026-11-04T00:00:00Z'), eventCoverageStartAt: new Date('2026-11-04T00:00:00Z'),
    supportsLiquidityEvents: true, eventsLastSyncedAt: new Date('2026-12-04T23:00:00Z'), ohlcvLastSyncedAt: new Date('2026-12-04T23:00:00Z'),
    latestSnapshotAt: new Date('2026-12-04T23:30:00Z'), snapshotCount: 3,
    windows: [0, 7, 30].map((d) => ({ windowDays: d, adds: 0, addsUsd: '0', removes: d === 0 ? 2 : 0, removesUsd: d === 0 ? '10' : '0', unpriced: 0, repriced: 0, excluded: 0, adjustedStatedUsd: '0', adjustedEffectiveUsd: '0' })),
    candles: { count: 31, first: new Date('2026-11-04T00:00:00Z'), last: new Date('2026-12-04T00:00:00Z') },
  };

  it('places the pool in its cohorts and labels each flow window', () => {
    const s = buildPoolAnalytics(base, asOf, policy);
    expect(s.cohorts).toEqual(['7dPlus', '30dPlus']);
    expect(s.snapshot).toMatchObject({ status: 'fresh', ageMinutes: 30, snapshotCount: 3 });
    expect(s.lpFlow.map((w) => [w.window, w.outcome])).toEqual([['observed', 'events'], ['first7d', 'zero_events'], ['first30d', 'zero_events']]);
    expect(s.coverage).toMatchObject({ dailyCandles: 31, missingDailyCandles: 0 });
    expect(s.flags.map((f) => f.code)).toEqual(['ONE_SIDED_EVENTS']);
  });

  it('raises data-quality flags instead of reporting zeros', () => {
    const s = buildPoolAnalytics({ ...base, eventsLastSyncedAt: null, ohlcvLastSyncedAt: null, latestSnapshotAt: new Date('2026-12-03T00:00:00Z'), candles: { count: 2, first: new Date('2026-12-01T00:00:00Z'), last: new Date('2026-12-04T00:00:00Z') } }, asOf, policy);
    expect(s.lpFlow.every((w) => w.outcome === 'no_coverage' && w.amounts === null)).toBe(true);
    expect(s.coverage.missingDailyCandles).toBe(2);
    expect(s.flags.map((f) => f.code)).toEqual(expect.arrayContaining(['SNAPSHOT_EXPIRED', 'LP_EVENTS_NOT_SYNCED', 'OHLCV_NOT_SYNCED', 'OHLCV_GAPS']));
  });

  it('handles unknown age and unsupported DEXs', () => {
    const s = buildPoolAnalytics({ ...base, poolCreatedAt: null, supportsLiquidityEvents: false }, asOf, policy);
    expect(s.cohorts).toEqual([]);
    expect(s.ageDays).toBeNull();
    expect(s.lpFlow.every((w) => w.coverage === 'dex_unsupported')).toBe(true);
    expect(s.flags.map((f) => f.code)).toEqual(expect.arrayContaining(['UNKNOWN_AGE', 'LP_EVENTS_UNSUPPORTED']));
  });
});

describe('data status (insufficient data is reported, not manufactured)', () => {
  it('cohort status follows eligible and classifiable counts', async () => {
    const { cohortDataStatus } = await import('../calculations/cohorts');
    expect(cohortDataStatus(0, 0)).toBe('no_eligible_pools');
    expect(cohortDataStatus(5, 0)).toBe('no_classifiable_pools');
    expect(cohortDataStatus(40, 29)).toBe('insufficient_sample');
    expect(cohortDataStatus(40, 30)).toBe('sufficient');
  });

  it('flow status needs both 30 covered pools and 50% coverage', async () => {
    const { flowDataStatus } = await import('../calculations/liquidity-flow');
    expect(flowDataStatus(0, 0)).toBe('no_mature_pools');
    expect(flowDataStatus(80, 0)).toBe('no_covered_pools');
    expect(flowDataStatus(80, 29)).toBe('insufficient_coverage');
    expect(flowDataStatus(80, 39)).toBe('insufficient_coverage'); // 30+ covered but < 50%
    expect(flowDataStatus(80, 40)).toBe('sufficient');
    expect(flowDataStatus(30, 30)).toBe('sufficient');
  });
});
