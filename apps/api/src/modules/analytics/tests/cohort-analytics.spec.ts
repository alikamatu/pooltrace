import type { PoolActivityDetail, UnclassifiableReason } from '@pooltrace/contracts';
import { describe, expect, it } from 'vitest';
import type { PoolWithLatestSnapshotRow } from '../repositories/analytics.repository';
import {
  buildCohortCell,
  buildCohortReport,
  buildEligibility,
  COHORT_DEFS,
  wilsonInterval,
} from '../calculations/cohorts';
import type { ClassifiedPool } from '../services/pool-activity.service';

const ASOF = new Date('2026-12-05T00:00:00Z');
const DAY = 86_400_000;
const daysAgo = (d: number) => new Date(ASOF.getTime() - d * DAY);
const def = (key: string) => COHORT_DEFS.find((d) => d.key === key)!;

let n = 0;
function cp(
  ageDays: number | null,
  status: 'active' | 'inactive' | UnclassifiableReason,
  over: { dexId?: string; snapAgeMin?: number; usedEarlier?: boolean; events?: boolean; ohlcv?: boolean } = {},
): ClassifiedPool {
  n += 1;
  const snapAge = over.snapAgeMin ?? 30;
  const classified = status === 'active' || status === 'inactive';
  const pool: PoolWithLatestSnapshotRow = {
    poolId: `id${n}`, address: `A${n}`, dexId: over.dexId ?? 'pumpswap', name: null,
    poolCreatedAt: ageDays === null ? null : daysAgo(ageDays), eventCoverageStartAt: null,
    snapshotCount: 1, firstObservedAt: null, latestObservedAt: null,
    reserveUsd: null, volume24hUsd: null, buyCount24h: null, sellCount24h: null,
    eventsSynced: over.events ?? false, ohlcvSynced: over.ohlcv ?? false,
    eventsLastSyncedAt: over.events ? ASOF : null, supportsLiquidityEvents: true,
  };
  const activity: PoolActivityDetail = {
    status: classified ? status : 'unclassifiable',
    reason: classified ? null : status,
    failedCriteria: status === 'inactive' ? ['reserveUsd'] : [],
    missingInputs: [], invalidInputs: [],
    snapshotObservedAt: classified ? new Date(ASOF.getTime() - snapAge * 60_000).toISOString() : null,
    snapshotAgeMinutes: classified ? snapAge : null,
    usedEarlierSnapshot: over.usedEarlier ?? false,
    inputs: { reserveUsd: null, volume24hUsd: null, transactions24h: null },
  };
  return { pool, activity };
}

describe('Wilson 95% interval', () => {
  it('matches reference values', () => {
    expect(wilsonInterval(5, 10)).toEqual({ lowPct: 23.66, highPct: 76.34, confidence: 0.95 });
    expect(wilsonInterval(0, 10)).toEqual({ lowPct: 0, highPct: 27.75, confidence: 0.95 });
    expect(wilsonInterval(10, 10)).toEqual({ lowPct: 72.25, highPct: 100, confidence: 0.95 });
    expect(wilsonInterval(17, 159)).toEqual({ lowPct: 6.78, highPct: 16.45, confidence: 0.95 });
  });

  it('is null without a sample and narrows as the sample grows', () => {
    expect(wilsonInterval(0, 0)).toBeNull();
    const small = wilsonInterval(3, 10)!;
    const large = wilsonInterval(300, 1000)!;
    expect(large.highPct - large.lowPct).toBeLessThan(small.highPct - small.lowPct);
  });
});

describe('cohort eligibility boundaries', () => {
  const pools = [cp(6.999, 'active'), cp(7, 'active'), cp(29.999, 'active'), cp(30, 'active'), cp(400, 'active'), cp(null, 'active')];

  it('7d+ includes exactly 7 days and everything older', () => {
    expect(buildCohortCell(def('7dPlus'), null, pools, ASOF).eligiblePools).toBe(4);
  });

  it('30d+ includes exactly 30 days and excludes 29.999', () => {
    expect(buildCohortCell(def('30dPlus'), null, pools, ASOF).eligiblePools).toBe(2);
  });

  it('7–30d is lower-inclusive, upper-exclusive and disjoint from 30d+', () => {
    expect(buildCohortCell(def('7to30d'), null, pools, ASOF).eligiblePools).toBe(2);
  });

  it('accounts for every pool in eligibility, including unknown age', () => {
    expect(buildEligibility(null, pools, ASOF)).toEqual({
      dexId: null, totalPools: 6, unknownAge: 1, youngerThan7d: 1, in7to30d: 2, in30dPlus: 2,
    });
  });
});

describe('counts, rate and sample size', () => {
  const pools = [
    cp(10, 'active'), cp(10, 'active'), cp(10, 'inactive'),
    cp(10, 'snapshot_expired'), cp(10, 'missing_inputs'), cp(10, 'no_snapshot'),
  ];
  const cell = buildCohortCell(def('7dPlus'), null, pools, ASOF);

  it('excludes unclassifiable pools from the denominator', () => {
    expect(cell).toMatchObject({
      eligiblePools: 6, classifiablePools: 3, activePools: 2, inactivePools: 1, unclassifiablePools: 3,
      unclassifiableByReason: { no_snapshot: 1, snapshot_expired: 1, missing_inputs: 1, invalid_inputs: 0 },
      activityRatePct: 66.67, sampleSize: 3, sampleAdequate: false,
    });
    expect(cell.coverage.classifiableShare).toBe(0.5);
  });

  it('marks the sample adequate at exactly the minimum size', () => {
    const thirty = Array.from({ length: 30 }, (_, i) => cp(10, i < 6 ? 'active' : 'inactive'));
    expect(buildCohortCell(def('7dPlus'), null, thirty, ASOF)).toMatchObject({ sampleSize: 30, sampleAdequate: true, activityRatePct: 20 });
    expect(buildCohortCell(def('7dPlus'), null, thirty.slice(1), ASOF).sampleAdequate).toBe(false);
  });

  it('has no rate or interval when nothing is classifiable', () => {
    const c = buildCohortCell(def('7dPlus'), null, [cp(10, 'snapshot_expired')], ASOF);
    expect(c).toMatchObject({ activityRatePct: null, activityRateCi95: null, sampleSize: 0 });
    expect(c.diagnostics.map((d) => d.code)).toContain('NOTHING_CLASSIFIABLE');
  });
});

describe('per-DEX separation', () => {
  const pools = [
    cp(10, 'active', { dexId: 'pumpswap' }), cp(40, 'inactive', { dexId: 'pumpswap' }),
    cp(10, 'inactive', { dexId: 'meteora-damm-v2' }), cp(40, 'active', { dexId: 'meteora-damm-v2' }), cp(40, 'active', { dexId: 'meteora-damm-v2' }),
    cp(40, 'active', { dexId: 'raydium' }),
  ];
  const report = buildCohortReport(pools, ASOF, ['pumpswap', 'meteora-damm-v2']);
  const cell = (cohort: string, dexId: string | null) => report.cells.find((c) => c.cohort === cohort && c.dexId === dexId)!;

  it('reports all-DEX plus each requested DEX for every cohort', () => {
    expect(report.cells).toHaveLength(3 * 3);
    expect(report.eligibility.map((e) => e.dexId)).toEqual([null, 'pumpswap', 'meteora-damm-v2']);
  });

  it('keeps each DEX to its own pools', () => {
    expect(cell('30dPlus', 'pumpswap')).toMatchObject({ eligiblePools: 1, activePools: 0, activityRatePct: 0 });
    expect(cell('30dPlus', 'meteora-damm-v2')).toMatchObject({ eligiblePools: 2, activePools: 2, activityRatePct: 100 });
    expect(cell('7to30d', 'meteora-damm-v2')).toMatchObject({ eligiblePools: 1, activePools: 0 });
  });

  it('all-DEX scope includes pools from DEXs not listed separately', () => {
    expect(cell('30dPlus', null)).toMatchObject({ eligiblePools: 4, activePools: 3 });
  });
});

describe('observation timestamps and diagnostics', () => {
  it('reports age, creation and deciding-snapshot ranges', () => {
    const c = buildCohortCell(def('30dPlus'), null, [
      cp(30.1, 'active', { snapAgeMin: 10 }), cp(30.3, 'inactive', { snapAgeMin: 50 }), cp(30.2, 'no_snapshot'),
    ], ASOF);
    expect(c.ageDays).toEqual({ min: 30.1, max: 30.3, median: 30.2 });
    expect(c.poolCreatedAt).toEqual({ earliest: daysAgo(30.3).toISOString(), latest: daysAgo(30.1).toISOString() });
    // Only classified pools' deciding snapshots count.
    expect(c.snapshotObservedAt).toEqual({
      earliest: new Date(ASOF.getTime() - 50 * 60_000).toISOString(),
      latest: new Date(ASOF.getTime() - 10 * 60_000).toISOString(),
    });
    expect(c.medianSnapshotAgeMinutes).toBe(30);
    expect(c.diagnostics.map((d) => d.code)).toEqual(expect.arrayContaining(['SMALL_SAMPLE', 'AGES_NEAR_THRESHOLD', 'LOW_CLASSIFIABLE_SHARE']));
  });

  it('grades a low classifiable share as critical below 50%', () => {
    const c = buildCohortCell(def('7dPlus'), null, [cp(10, 'active'), cp(10, 'snapshot_expired'), cp(10, 'snapshot_expired')], ASOF);
    expect(c.diagnostics.find((d) => d.code === 'LOW_CLASSIFIABLE_SHARE')?.severity).toBe('critical');
  });

  it('flags stale deciding snapshots, earlier-snapshot fallbacks and thin LP coverage', () => {
    const pools = Array.from({ length: 30 }, () => cp(10, 'active', { snapAgeMin: 600, usedEarlier: true }));
    const codes = buildCohortCell(def('7dPlus'), null, pools, ASOF, { staleAfterMinutes: 240 }).diagnostics.map((d) => d.code);
    expect(codes).toEqual(expect.arrayContaining(['STALE_DECIDING_SNAPSHOTS', 'USED_EARLIER_SNAPSHOTS', 'LOW_LP_EVENT_COVERAGE']));
    expect(codes).not.toContain('SMALL_SAMPLE');
  });

  it('counts LP-event and OHLCV coverage within the cohort', () => {
    const c = buildCohortCell(def('7dPlus'), null, [cp(10, 'active', { events: true, ohlcv: true }), cp(10, 'inactive', { events: true }), cp(3, 'active', { events: true })], ASOF);
    expect(c.coverage).toEqual({ classifiableShare: 1, lpEventsSyncedPools: 2, ohlcvSyncedPools: 1 });
    expect(c.diagnostics.map((d) => d.code)).not.toContain('LOW_LP_EVENT_COVERAGE');
  });

  it('reports an empty cohort without a rate', () => {
    const c = buildCohortCell(def('30dPlus'), 'pumpswap', [cp(3, 'active')], ASOF);
    expect(c).toMatchObject({ eligiblePools: 0, activityRatePct: null, ageDays: null, snapshotObservedAt: null });
    expect(c.diagnostics.map((d) => d.code)).toEqual(['NO_ELIGIBLE_POOLS']);
  });
});
