import { describe, expect, it } from 'vitest';
import type { PoolWithLatestSnapshotRow } from '../repositories/analytics.repository';
import {
  buildAgeProfile,
  buildFreshness,
  buildWarnings,
  toDexCoverage,
} from '../services/coverage-analytics.service';
import {
  ageBucketKey,
  buildAgeBuckets,
  classifySnapshotFreshness,
  defaultFreshnessPolicy,
  median,
  missingActivityFields,
  poolAgeDays,
} from '../calculations/readiness';

const ASOF = new Date('2026-12-05T00:00:00Z');
const daysAgo = (d: number) => new Date(ASOF.getTime() - d * 86_400_000);
const minsAgo = (m: number) => new Date(ASOF.getTime() - m * 60_000);

function pool(over: Partial<PoolWithLatestSnapshotRow> = {}): PoolWithLatestSnapshotRow {
  return {
    poolId: 'id',
    address: 'Addr',
    dexId: 'pumpswap',
    name: null,
    poolCreatedAt: daysAgo(10),
    eventCoverageStartAt: null,
    snapshotCount: 1,
    firstObservedAt: minsAgo(30),
    latestObservedAt: minsAgo(30),
    reserveUsd: '1000',
    volume24hUsd: '10',
    buyCount24h: 1,
    sellCount24h: 1,
    eventsSynced: false,
    eventsLastSyncedAt: null,
    supportsLiquidityEvents: true,
    ohlcvSynced: false,
    ...over,
  };
}

describe('age buckets', () => {
  it('uses lower-inclusive, upper-exclusive day boundaries', () => {
    expect(ageBucketKey(0)).toBe('lt1d');
    expect(ageBucketKey(0.999)).toBe('lt1d');
    expect(ageBucketKey(1)).toBe('1to7d');
    expect(ageBucketKey(6.999)).toBe('1to7d');
    expect(ageBucketKey(7)).toBe('7to30d');
    expect(ageBucketKey(30)).toBe('30to90d');
    expect(ageBucketKey(90)).toBe('90dPlus');
    expect(ageBucketKey(null)).toBe('unknown');
  });

  it('always returns every bucket, including empty ones', () => {
    const buckets = buildAgeBuckets([0.5, 10, 10, null]);
    expect(buckets.map((b) => [b.key, b.pools])).toEqual([
      ['lt1d', 1],
      ['1to7d', 0],
      ['7to30d', 2],
      ['30to90d', 0],
      ['90dPlus', 0],
      ['unknown', 1],
    ]);
  });

  it('computes exact age and clamps future creation times to 0', () => {
    expect(poolAgeDays(daysAgo(7), ASOF)).toBe(7);
    expect(poolAgeDays(new Date(ASOF.getTime() + 1000), ASOF)).toBe(0);
    expect(poolAgeDays(null, ASOF)).toBeNull();
  });

  it('builds cohort counts with the 30d+ age range', () => {
    const profile = buildAgeProfile(
      null,
      [pool({ poolCreatedAt: daysAgo(6.9) }), pool({ poolCreatedAt: daysAgo(7) }),
       pool({ poolCreatedAt: daysAgo(30.2) }), pool({ poolCreatedAt: daysAgo(31) }),
       pool({ poolCreatedAt: null })],
      ASOF,
    );
    expect(profile.totalPools).toBe(5);
    expect(profile.unknownAgePools).toBe(1);
    expect(profile.aged7dPlus).toBe(3);
    expect(profile.aged30dPlus).toBe(2);
    expect(profile.aged30dPlusAgeRangeDays).toEqual({ min: 30.2, max: 31 });
  });
});

describe('snapshot freshness', () => {
  const policy = defaultFreshnessPolicy(120);

  it('derives stale after two refresh cycles and expiry at 24h', () => {
    expect(policy).toEqual({ staleAfterMinutes: 240, expiredAfterMinutes: 1440 });
    expect(defaultFreshnessPolicy(1000).staleAfterMinutes).toBe(1440);
  });

  it('classifies fresh / stale / expired / missing at the boundaries', () => {
    expect(classifySnapshotFreshness(minsAgo(240), ASOF, policy).status).toBe('fresh');
    expect(classifySnapshotFreshness(minsAgo(241), ASOF, policy).status).toBe('stale');
    expect(classifySnapshotFreshness(minsAgo(1440), ASOF, policy).status).toBe('stale');
    expect(classifySnapshotFreshness(minsAgo(1441), ASOF, policy).status).toBe('expired');
    expect(classifySnapshotFreshness(null, ASOF, policy)).toEqual({ status: 'missing', ageMinutes: null });
  });

  it('lists missing activity inputs without treating them as zero', () => {
    expect(missingActivityFields({ reserveUsd: null, volume24hUsd: '0', buyCount24h: 0, sellCount24h: null }))
      .toEqual(['reserveUsd', 'sellCount24h']);
  });

  it('summarizes per group and ranks issues worst-first', () => {
    const rows = [
      pool({ address: 'fresh' }),
      pool({ address: 'stale', latestObservedAt: minsAgo(300) }),
      pool({ address: 'expired', latestObservedAt: minsAgo(2000) }),
      pool({ address: 'missing', latestObservedAt: null, snapshotCount: 0 }),
      pool({ address: 'incomplete', volume24hUsd: null }),
    ];
    const { summaries, issues } = buildFreshness([[null, rows]], ASOF, policy);
    expect(summaries[0]).toMatchObject({ fresh: 2, stale: 1, expired: 1, missing: 1, incompleteLatestSnapshot: 1 });
    expect(issues.map((i) => i.poolAddress)).toEqual(['missing', 'expired', 'stale', 'incomplete']);
    expect(issues.at(-1)?.missingFields).toEqual(['volume24hUsd']);
  });

  it('median handles empty, odd and even inputs', () => {
    expect(median([])).toBeNull();
    expect(median([3, 1, 2])).toBe(2);
    expect(median([1, 2, 3, 10])).toBe(2.5);
  });
});

describe('readiness warnings', () => {
  const coverage = toDexCoverage({
    dexId: 'pumpswap', supportsLiquidityEvents: true, totalPools: 100,
    eventSyncedPools: 20, poolsWithEvents: 5, eventCount: 9, adds: 0, removes: 9,
    earliestEventAt: null, latestEventAt: null,
    ohlcvSyncedPools: 80, poolsWithCandles: 80, dailyCandles: 800, missingDailyCandles: 0,
    earliestCandleAt: null, latestCandleAt: null,
  });

  it('computes synced shares from pool counts', () => {
    expect(coverage.events.syncedShare).toBe(0.2);
    expect(coverage.ohlcv.syncedShare).toBe(0.8);
  });

  it('flags sampling gaps, small cohorts, thin coverage and one-sided events', () => {
    const rows = Array.from({ length: 10 }, () => pool({ poolCreatedAt: daysAgo(30.1) }));
    const all = buildAgeProfile(null, rows, ASOF);
    const dex = buildAgeProfile('pumpswap', rows, ASOF);
    const { summaries } = buildFreshness([[null, rows]], ASOF, defaultFreshnessPolicy(120));
    const codes = buildWarnings([all, dex], summaries, [coverage]).map((w) => w.code);
    expect(codes).toEqual(expect.arrayContaining([
      'AGE_BUCKETS_EMPTY', 'COHORT_30D_NEAR_THRESHOLD', 'SMALL_COHORT',
      'SHALLOW_SNAPSHOT_HISTORY', 'LOW_EVENT_COVERAGE', 'ONE_SIDED_EVENTS',
    ]));
    expect(codes).not.toContain('LOW_OHLCV_COVERAGE');
    expect(codes).not.toContain('SNAPSHOTS_EXPIRED_OR_MISSING');
  });

  it('raises a critical warning when snapshots expire', () => {
    const rows = [pool({ latestObservedAt: minsAgo(2000) })];
    const { summaries } = buildFreshness([[null, rows]], ASOF, defaultFreshnessPolicy(120));
    const w = buildWarnings([buildAgeProfile(null, rows, ASOF)], summaries, []);
    expect(w.find((x) => x.code === 'SNAPSHOTS_EXPIRED_OR_MISSING')?.severity).toBe('critical');
  });
});
