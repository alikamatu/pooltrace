import 'reflect-metadata';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import type { INestApplicationContext } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import {
  CohortActivityResponseSchema,
  CohortAnalyticsResponseSchema,
  DataReadinessResponseSchema,
  DexComparisonResponseSchema,
  LiquidityFlowResponseSchema,
  MarketActivityResponseSchema,
  OverviewResponseSchema,
  PoolActivityResponseSchema,
  PoolEventsResponseSchema,
  type FlowAggregate,
} from '@pooltrace/contracts';
import { PrismaClient } from '@prisma/client';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../../../app.module';
import {
  clearAnalyticsFixture,
  FIXTURE_ASOF,
  FIXTURE_THRESHOLDS,
  fixtureAddress,
  seedAnalyticsFixture,
} from '../../../test-support/analytics-fixture';
import { analyticsFacade, type AnalyticsFacade } from './analytics-facade';
import { CoverageAnalyticsService } from '../services/coverage-analytics.service';
import { MarketActivityService } from '../services/market-activity.service';
import { LiquidityEventsService } from '../../liquidity-events/liquidity-events.service';

const envPath = resolve(process.cwd(), '../../.env');
if (existsSync(envPath) && typeof process.loadEnvFile === 'function') {
  process.loadEnvFile(envPath);
}

const NET = 'solana_golden_fixture';
const EMPTY = 'solana_empty_fixture';
const BOUNDARY = 'solana_boundary_fixture';
const ASOF = FIXTURE_ASOF.toISOString();
const Q = { network: NET, asOf: ASOF, ...FIXTURE_THRESHOLDS };
const LIST = { page: 1, limit: 200 } as const;
const FLOW_LIST = { ...LIST, includePools: true, sortWindow: 'observed', sort: 'netUsd', order: 'asc' } as const;

describe('Analytics golden dataset (live PostgreSQL)', () => {
  const prisma = new PrismaClient();
  let app: INestApplicationContext | null = null;
  let svc: AnalyticsFacade;
  let readiness: CoverageAnalyticsService;
  let market: MarketActivityService;

  beforeAll(async () => {
    try {
      await prisma.$queryRaw`SELECT 1 FROM liquidity_events_priced LIMIT 1`;
    } catch {
      return;
    }
    await seedAnalyticsFixture(prisma, NET);
    // Empty network: DEXs registered, no pools at all.
    await clearAnalyticsFixture(prisma, EMPTY);
    for (const dexId of ['pumpswap', 'meteora-damm-v2']) {
      await prisma.dex.create({ data: { networkId: EMPTY, dexId, name: dexId, supportsLiquidityEvents: true, lastSyncedAt: FIXTURE_ASOF, rawPayload: {} } });
    }
    app = await NestFactory.createApplicationContext(AppModule, { logger: false });
    svc = analyticsFacade(app);
    readiness = app.get(CoverageAnalyticsService);
    market = app.get(MarketActivityService);
  }, 60_000);

  afterAll(async () => {
    await app?.close();
    for (const n of [NET, EMPTY, BOUNDARY]) await clearAnalyticsFixture(prisma, n);
    await prisma.$disconnect();
  });

  // ── Hand-computed expectations (see analytics-fixture.ts header) ──────────

  it('classifies each pool exactly as designed', async () => {
    if (!app) return;
    const r = PoolActivityResponseSchema.parse(await svc.getPoolActivity({ ...Q, ...LIST }));
    const by = new Map(r.pools.map((p) => [p.name, p]));
    expect(r.summary).toEqual({
      totalPools: 8, active: 4, inactive: 2, unclassifiable: 2,
      unclassifiableByReason: { no_snapshot: 1, snapshot_expired: 1, missing_inputs: 0, invalid_inputs: 0 },
      inactiveByFailedCriterion: { reserveUsd: 1, volume24hUsd: 0, transactions24h: 1 },
      activityRate: 66.67,
    });
    expect(by.get('P2')).toMatchObject({ status: 'inactive', failedCriteria: ['reserveUsd'] }); // 4999.99…9 < 5000
    expect(by.get('P3')).toMatchObject({ status: 'unclassifiable', reason: 'snapshot_expired', snapshotAgeMinutes: 1500 });
    expect(by.get('P4')).toMatchObject({ status: 'active', usedEarlierSnapshot: true, snapshotAgeMinutes: 300 });
    expect(by.get('P5')).toMatchObject({ status: 'unclassifiable', reason: 'no_snapshot' });
    expect(by.get('M2')).toMatchObject({ status: 'inactive', failedCriteria: ['transactions24h'] });
    expect(by.get('M3')).toMatchObject({ status: 'active', ageDays: null });
  });

  it('computes cohort counts, rates and intervals', async () => {
    if (!app) return;
    const r = CohortActivityResponseSchema.parse(await svc.getCohortActivity(Q));
    const cell = (k: string, d: string | null = null) => r.cells.find((c) => c.cohort === k && c.dexId === d)!;
    expect(cell('7dPlus')).toMatchObject({ eligiblePools: 6, classifiablePools: 5, activePools: 3, activityRatePct: 60, activityRateCi95: { lowPct: 23.07, highPct: 88.24 } });
    expect(cell('30dPlus')).toMatchObject({ eligiblePools: 3, classifiablePools: 3, activePools: 2, activityRatePct: 66.67 });
    expect(cell('7to30d')).toMatchObject({ eligiblePools: 3, classifiablePools: 2, activePools: 1, activityRatePct: 50, unclassifiableByReason: { snapshot_expired: 1 } });
    expect(cell('30dPlus', 'pumpswap')).toMatchObject({ eligiblePools: 2, activePools: 1 });
    expect(cell('30dPlus', 'meteora-damm-v2')).toMatchObject({ eligiblePools: 1, activePools: 1 });
    expect(r.eligibility[0]).toEqual({ dexId: null, totalPools: 8, unknownAge: 1, youngerThan7d: 1, in7to30d: 3, in30dPlus: 3 });
  });

  it('computes LP flows per window with coverage, repricing and genuine zeros', async () => {
    if (!app) return;
    const r = LiquidityFlowResponseSchema.parse(await svc.getLiquidityFlow({ ...Q, ...FLOW_LIST }));
    const agg = (w: string, d: string | null = null) => r.aggregates.find((a) => a.window === w && a.dexId === d)!;
    const t = (a: FlowAggregate) => [a.totals.adds.usd, a.totals.removes.usd, a.totals.netUsd, a.totals.eventCount];

    expect(t(agg('observed'))).toEqual(['1420', '700', '720', 7]);
    expect(agg('observed')).toMatchObject({ coveredPools: 6, notCoveredByReason: { never_synced: 2 } });
    expect(agg('observed').totals.priceAdjustments).toEqual({ repriced: 1, excluded: 0, statedUsd: '1000100', effectiveUsd: '200' });

    expect(t(agg('first7d'))).toEqual(['1300', '200', '1100', 3]);
    expect(agg('first7d')).toMatchObject({
      maturePools: 6, coveredPools: 4, coveredWithEvents: 3, coveredZeroEvents: 1,
      notCoveredByReason: { never_synced: 1, synced_before_window_end: 1, not_mature: 1, unknown_creation_time: 1 },
    });
    expect(t(agg('first30d'))).toEqual(['1300', '500', '800', 4]);
    expect(agg('first30d')).toMatchObject({ maturePools: 3, coveredPools: 3, coveredZeroEvents: 1 });
    expect(agg('first30d', 'meteora-damm-v2').totals.netUsd).toBe('200');

    expect(r.pricingAdjustments).toEqual([
      expect.objectContaining({ poolAddress: fixtureAddress(NET, 'P4'), check: 'side_mismatch', statedUsd: '1000100', effectiveUsd: '200' }),
    ]);
  });

  it('computes the overview from the same calculators', async () => {
    if (!app) return;
    const o = OverviewResponseSchema.parse(await svc.getOverview(Q));
    expect(o).toMatchObject({
      trackedPools: 8, activePools: 4, classifiablePools: 6, unclassifiablePools: 2,
      activityRate7dPlus: 60, activityRate30dPlus: 66.67, volume24h: { totalUsd: '15000.00', poolsCounted: 6, poolsWithoutVolume: 2 }, observedReserveTotalUsd: '65000.00', // exact 64999.99999999999999999, rounded to cents
      lpEventFlow: { grossAddsUsd: '1420.00', grossRemovalsUsd: '700.00', netLpEventFlowUsd: '720.00', eventCount: 7 },
      thresholdsSource: 'request',
      activityRate7dPlusStatus: 'insufficient_sample',
      activityRate30dPlusStatus: 'insufficient_sample',
    });
  });

  it('totals 24h volume from the same snapshots the classification used', async () => {
    if (!app) return;
    const o = OverviewResponseSchema.parse(await svc.getOverview(Q));
    const a = PoolActivityResponseSchema.parse(await svc.getPoolActivity({ ...Q, ...LIST }));
    const used = a.pools.filter((p) => p.snapshotObservedAt !== null && p.inputs.volume24hUsd !== null);
    const sum = used.reduce((n, p) => n + Number(p.inputs.volume24hUsd), 0);
    expect(Number(o.volume24h.totalUsd)).toBeCloseTo(sum, 2);
    expect(o.volume24h.poolsCounted).toBe(used.length);
    expect(o.volume24h.poolsCounted + o.volume24h.poolsWithoutVolume).toBe(o.trackedPools);
    // The no-snapshot and expired-snapshot pools contribute nothing.
    expect(o.volume24h.poolsWithoutVolume).toBeGreaterThanOrEqual(2);
  });

  it('builds daily market activity that reconciles with the overview', async () => {
    if (!app) return;
    const o = OverviewResponseSchema.parse(await svc.getOverview(Q));
    const m = MarketActivityResponseSchema.parse(await market.getMarketActivity({ network: NET, asOf: ASOF, days: 180, recentLimit: 50 }));
    expect(m.windowEnd).toBe(ASOF.slice(0, 10));
    expect(m.poolCreation.buckets).toHaveLength(180);
    expect(m.lpFlow.buckets).toHaveLength(180);
    // Every tracked pool is either charted by creation day or counted as unknown.
    expect(m.poolCreation.poolsInWindow + m.poolCreation.poolsWithUnknownCreation).toBe(o.trackedPools);
    expect(m.poolCreation.buckets.reduce((n, b) => n + b.total, 0)).toBe(m.poolCreation.poolsInWindow);
    for (const b of m.poolCreation.buckets) {
      expect(Object.values(b.byDex).reduce((n, v) => n + v, 0)).toBe(b.total);
    }
    // Daily LP flow over the full history equals the overview's net LP flow (repriced event at 200, not 1,000,100).
    const sum = (k: 'addsUsd' | 'removesUsd') => m.lpFlow.buckets.reduce((n, b) => n + Number(b[k]), 0).toFixed(2);
    expect(sum('addsUsd')).toBe(o.lpEventFlow.grossAddsUsd);
    expect(sum('removesUsd')).toBe(o.lpEventFlow.grossRemovalsUsd);
    expect(m.lpFlow.buckets.reduce((n, b) => n + b.addCount + b.removeCount, 0)).toBe(o.lpEventFlow.eventCount);
    expect(m.lpFlow.coveredPools).toBe(o.lpFlowCoverage.coveredPools);
    // Feed is newest first and never later than asOf.
    const times = m.recentActivity.map((r) => r.at);
    expect([...times].sort().reverse()).toEqual(times);
    expect(times.every((t) => t <= ASOF)).toBe(true);
    expect(m.recentActivity.filter((r) => r.kind === 'pool_created').every((r) => r.usd === null && r.priceCheck === null)).toBe(true);
  });

  it('values pool events at the price-checked USD on the pool events endpoint', async () => {
    if (!app) return;
    const events = app.get(LiquidityEventsService);
    const r = PoolEventsResponseSchema.parse(await events.listPoolEvents(NET, fixtureAddress(NET, 'P4')));
    const suspect = r.data.find((e) => e.volumeInUsd === '1000100')!;
    expect(suspect).toMatchObject({ priceCheck: 'side_mismatch', effectiveUsd: '200' });
    expect(r.totals).toMatchObject({ grossRemovalsUsd: '200.00', repricedEvents: 1, unvaluedEvents: 0 });
    // The daily series covers every event and sums to the totals.
    const cents = (v: string) => Math.round(Number(v) * 100);
    expect(r.daily.reduce((n, d) => n + cents(d.removesUsd), 0)).toBe(cents(r.totals.grossRemovalsUsd));
    expect(r.daily.reduce((n, d) => n + cents(d.addsUsd), 0)).toBe(cents(r.totals.grossAddsUsd));
    expect(r.daily.reduce((n, d) => n + d.addCount + d.removeCount, 0)).toBe(r.totals.eventCount);
  });

  it('returns zero-filled market activity for a network with no pools', async () => {
    if (!app) return;
    const m = MarketActivityResponseSchema.parse(await market.getMarketActivity({ network: EMPTY, asOf: ASOF, days: 7, recentLimit: 10 }));
    expect(m.dexes).toEqual([]);
    expect(m.poolCreation.buckets.every((b) => b.total === 0)).toBe(true);
    expect(m.lpFlow.buckets.every((b) => b.addsUsd === '0.00' && b.removesUsd === '0.00')).toBe(true);
    expect(m.recentActivity).toEqual([]);
  });

  it('compares DEXs with exact medians and withholds verdicts on small samples', async () => {
    if (!app) return;
    const r = DexComparisonResponseSchema.parse(await svc.getDexComparison({ ...Q, includeEmpty: false }));
    const pump = r.dexes.find((d) => d.dexId === 'pumpswap')!;
    const met = r.dexes.find((d) => d.dexId === 'meteora-damm-v2')!;
    expect(pump).toMatchObject({ totalPools: 5, sampleSize: 3, activePools: 2, activityRate: 66.67, medianReserveUsd: '7500.00', medianVolume24hUsd: '5000.00' });
    expect(met).toMatchObject({ totalPools: 3, sampleSize: 3, activePools: 2, medianReserveUsd: '9000.00' });
    expect(r.comparisons.every((c) => c.verdict === 'insufficient_data')).toBe(true);
    // Data coverage column of the comparison table.
    expect(pump).toMatchObject({
      dataStatus: 'insufficient_sample',
      coverage: { classifiableShare: 0.6, freshSnapshotPools: 3, lpEventsSyncedPools: 4, lpEventsSyncedShare: 0.8, ohlcvSyncedPools: 0 },
    });
    expect(met.coverage).toMatchObject({ classifiableShare: 1, freshSnapshotPools: 2, lpEventsSyncedPools: 2, lpEventsSyncedShare: 0.6667 });
  });

  it('returns the documented single-cohort shape, with excluded pools and an explicit data status', async () => {
    if (!app) return;
    const r = CohortAnalyticsResponseSchema.parse(await svc.getCohortAnalytics({ ...Q, age: '7d' }));
    expect(r).toMatchObject({
      cohort: '7d+', asOf: ASOF,
      thresholds: { reserveUsd: 5000, volume24hUsd: 1000, transactions24h: 10 },
      totalPools: 6, classifiablePools: 5, activePools: 3, inactivePools: 2, activityRate: 60, excludedPools: 1,
      dataStatus: 'insufficient_sample',
    });
    expect(r.totalPools).toBe(r.classifiablePools + r.excludedPools);
    expect(r.classifiablePools).toBe(r.activePools + r.inactivePools);
  });

  it('reports snapshot freshness, age profile and coverage', async () => {
    if (!app) return;
    const r = DataReadinessResponseSchema.parse(await readiness.getDataReadiness(NET, FIXTURE_ASOF));
    expect(r.snapshotPolicy).toEqual({ staleAfterMinutes: 240, expiredAfterMinutes: 1440 });
    expect(r.snapshotFreshness.find((f) => f.dexId === null)).toMatchObject({ totalPools: 8, fresh: 5, stale: 1, expired: 1, missing: 1, incompleteLatestSnapshot: 1 });
    const all = r.ageProfiles.find((p) => p.dexId === null)!;
    expect(all.buckets.map((b) => [b.key, b.pools])).toEqual([['lt1d', 0], ['1to7d', 1], ['7to30d', 3], ['30to90d', 3], ['90dPlus', 0], ['unknown', 1]]);
    expect(r.coverage.find((c) => c.dexId === 'pumpswap')!.events).toMatchObject({ syncedPools: 4, poolsWithEvents: 3, eventCount: 4, adds: 2, removes: 2 });
    expect(r.snapshotIssues.map((i) => [i.poolAddress === fixtureAddress(NET, 'P5'), i.status])[0]).toEqual([true, 'missing']);
  });

  it('matches the stored regression snapshot of every response', async () => {
    if (!app) return;
    const snapshot = {
      poolActivity: await svc.getPoolActivity({ ...Q, ...LIST }),
      cohorts: await svc.getCohortActivity(Q),
      flows: await svc.getLiquidityFlow({ ...Q, ...FLOW_LIST }),
      overview: await svc.getOverview(Q),
      dexComparison: await svc.getDexComparison({ ...Q, includeEmpty: false }),
      readiness: await readiness.getDataReadiness(NET, FIXTURE_ASOF),
    };
    // lastSuccessfulSyncAt / snapshotCollectionStartAt read global tables; strip them.
    const stable = JSON.parse(JSON.stringify(snapshot, (k, v) => (k === 'lastSuccessfulSyncAt' || k === 'snapshotCollectionStartAt' ? undefined : v)));
    await expect(JSON.stringify(stable, null, 2)).toMatchFileSnapshot('./__snapshots__/analytics-golden.json');
  });

  // ── Empty dataset and zero denominators ───────────────────────────────────

  it('returns zeros and nulls (never NaN or errors) for a network with no pools', async () => {
    if (!app) return;
    const q = { network: EMPTY, asOf: ASOF };
    const o = OverviewResponseSchema.parse(await svc.getOverview(q));
    expect(o).toMatchObject({ trackedPools: 0, activePools: 0, activityRate7dPlus: null, activityRate30dPlus: null, observedReserveTotalUsd: '0.00' });
    expect(o.activity.activityRate).toBeNull();
    expect(o.lpFlowCoverage).toMatchObject({ maturePools: 0, coveredPools: 0, coverageShare: null, medianNetUsd: null });

    expect([o.activityRate7dPlusStatus, o.activityRate30dPlusStatus]).toEqual(['no_eligible_pools', 'no_eligible_pools']);
    const c = CohortActivityResponseSchema.parse(await svc.getCohortActivity(q));
    for (const cell of c.cells) {
      expect(cell).toMatchObject({ eligiblePools: 0, sampleSize: 0, activityRatePct: null, activityRateCi95: null, ageDays: null, dataStatus: 'no_eligible_pools' });
      expect(cell.diagnostics.map((d) => d.code)).toEqual(['NO_ELIGIBLE_POOLS']);
    }
    const f = LiquidityFlowResponseSchema.parse(await svc.getLiquidityFlow({ ...q, ...FLOW_LIST }));
    expect(f.aggregates.every((a) => a.totals.eventCount === 0 && a.totals.netUsd === '0' && a.coverageShare === null && a.dataStatus === 'no_mature_pools')).toBe(true);
    expect(f.pagination).toEqual({ page: 1, limit: 200, total: 0, totalPages: 0 });

    const d = DexComparisonResponseSchema.parse(await svc.getDexComparison({ ...q, includeEmpty: true }));
    expect(d.dexes.every((x) => x.activityRate === null && x.activityRateCi95 === null && x.medianReserveUsd === null)).toBe(true);
    expect(d.comparisons).toEqual([]);

    const rd = DataReadinessResponseSchema.parse(await readiness.getDataReadiness(EMPTY, FIXTURE_ASOF));
    expect(rd.snapshotFreshness[0]).toMatchObject({ totalPools: 0, medianSnapshotsPerPool: null });
    expect(JSON.stringify([o, c, f, d, rd])).not.toMatch(/NaN|Infinity/);
  });

  // ── Maturity boundaries against the database ─────────────────────────────

  it('applies 7- and 30-day boundaries exactly (±1 ms) in cohorts and flow maturity', async () => {
    if (!app) return;
    await clearAnalyticsFixture(prisma, BOUNDARY);
    await prisma.dex.create({ data: { networkId: BOUNDARY, dexId: 'pumpswap', name: 'pumpswap', supportsLiquidityEvents: true, lastSyncedAt: FIXTURE_ASOF, rawPayload: {} } });
    const T = FIXTURE_ASOF.getTime();
    const D = 86_400_000;
    const cases: Array<[string, number]> = [['at7', T - 7 * D], ['just7', T - 7 * D + 1], ['at30', T - 30 * D], ['just30', T - 30 * D + 1]];
    for (const [name, created] of cases) {
      const address = `Boundary${name}Pool`.padEnd(40, 'x');
      const p = await prisma.pool.create({ data: { networkId: BOUNDARY, address, dexId: 'pumpswap', name, poolCreatedAt: new Date(created), rawPayload: {} } });
      await prisma.poolSnapshot.create({ data: { poolId: p.id, observedAt: new Date(T - 60_000), reserveUsd: '10000', volume24hUsd: '2000', buyCount24h: 10, sellCount24h: 0, rawPayload: {} } });
      await prisma.syncState.create({ data: { resourceKey: `pool-events:${BOUNDARY}:${address}`, lastSuccessfulAt: FIXTURE_ASOF } });
    }
    const q = { network: BOUNDARY, asOf: ASOF, ...FIXTURE_THRESHOLDS };
    const r = CohortActivityResponseSchema.parse(await svc.getCohortActivity(q));
    const eligible = (k: string) => r.cells.find((c) => c.cohort === k && c.dexId === null)!.eligiblePools;
    expect(eligible('7dPlus')).toBe(3); // at7, at30, just30 — not just7
    expect(eligible('30dPlus')).toBe(1); // at30 only
    expect(eligible('7to30d')).toBe(2); // at7, just30

    const f = LiquidityFlowResponseSchema.parse(await svc.getLiquidityFlow({ ...q, ...FLOW_LIST }));
    const cov = (name: string, w: string) => f.pools.find((p) => p.name === name)!.windows.find((x) => x.window === w)!.coverage;
    expect([cov('at7', 'first7d'), cov('just7', 'first7d')]).toEqual(['covered', 'not_mature']);
    expect([cov('at30', 'first30d'), cov('just30', 'first30d')]).toEqual(['covered', 'not_mature']);
  });
});
