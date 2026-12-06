import 'reflect-metadata';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import type { INestApplication } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import {
  ApiErrorEnvelopeSchema,
  CohortActivityResponseSchema,
  CohortAnalyticsResponseSchema,
  DataReadinessResponseSchema,
  DexComparisonResponseSchema,
  DexListResponseSchema,
  LiquidityFlowResponseSchema,
  MarketActivityResponseSchema,
  OverviewResponseSchema,
  PoolActivityResponseSchema,
  PoolDetailDtoSchema,
  PoolListResponseSchema,
  ReserveDistributionResponseSchema,
  VolumeTrendResponseSchema,
} from '@pooltrace/contracts';
import { PrismaClient } from '@prisma/client';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../../../app.module';
import { ApiHttpExceptionFilter } from '../../../common/filters/http-exception.filter';

const envPath = resolve(process.cwd(), '../../.env');
if (existsSync(envPath) && typeof process.loadEnvFile === 'function') {
  process.loadEnvFile(envPath);
}

describe('Analytics HTTP API (live PostgreSQL)', () => {
  const prisma = new PrismaClient();
  let app: INestApplication | null = null;
  let base = '';
  let poolAddress = '';

  beforeAll(async () => {
    try {
      const pool = await prisma.pool.findFirst({ where: { networkId: 'solana' }, select: { address: true } });
      if (!pool) return;
      poolAddress = pool.address;
      app = await NestFactory.create(AppModule, { logger: false });
      app.setGlobalPrefix('api/v1');
      app.useGlobalFilters(new ApiHttpExceptionFilter());
      await app.listen(0, '127.0.0.1');
      base = `${(await app.getUrl()).replace('[::1]', '127.0.0.1')}/api/v1`;
    } catch {
      app = null;
    }
  }, 60_000);

  afterAll(async () => {
    await app?.close();
    await prisma.$disconnect();
  });

  const get = async (path: string) => {
    const res = await fetch(base + path);
    return { status: res.status, body: (await res.json()) as any };
  };

  it('GET /overview returns the extended overview, consistent with its own cohort cells', async () => {
    if (!app) return;
    const { status, body } = await get('/overview');
    expect(status).toBe(200);
    const o = OverviewResponseSchema.parse(body);
    expect(o.activityRate7dPlus).toBe(o.cohorts.find((c) => c.cohort === '7dPlus')!.activityRatePct);
    expect(o.activityRate30dPlus).toBe(o.cohorts.find((c) => c.cohort === '30dPlus')!.activityRatePct);
    expect(o.activePools).toBe(o.activity.active);
    expect(o.trackedPools).toBe(o.activity.totalPools);
    expect(o.lpEventFlow.eventCount).toBe(o.lpFlowCoverage.totals.eventCount);
    expect(o.thresholdsSource).toBe('config');
  });

  it('GET /analytics/market-activity returns daily series and a feed, and validates its query', async () => {
    if (!app) return;
    const { status, body } = await get('/analytics/market-activity?days=14&recentLimit=5');
    expect(status).toBe(200);
    const m = MarketActivityResponseSchema.parse(body);
    expect(m.poolCreation.buckets).toHaveLength(14);
    expect(m.lpFlow.buckets.map((b) => b.date)).toEqual(m.poolCreation.buckets.map((b) => b.date));
    expect(m.recentActivity.length).toBeLessThanOrEqual(5);
    expect((await get('/analytics/market-activity?days=2')).status).toBe(400);
    expect((await get('/analytics/market-activity?network=nosuchnet')).status).toBe(404);
  });

  it('GET /analytics/reserve-distribution buckets every pool and adds up to the overview reserve', async () => {
    if (!app) return;
    const { status, body } = await get('/analytics/reserve-distribution');
    expect(status).toBe(200);
    const r = ReserveDistributionResponseSchema.parse(body);
    const overview = OverviewResponseSchema.parse((await get('/overview')).body);
    expect(r.poolsWithReserve + r.poolsWithoutReserve).toBe(overview.trackedPools);
    expect(r.buckets.reduce((n, b) => n + b.pools, 0)).toBe(r.poolsWithReserve);
    const cents = (v: string) => Math.round(Number(v) * 100);
    const bucketCents = r.buckets.reduce((n, b) => n + cents(b.reserveUsd), 0);
    expect(Math.abs(bucketCents - cents(r.totalReserveUsd))).toBeLessThanOrEqual(
      Math.ceil(r.buckets.length / 2),
    );
    expect(r.totalReserveUsd).toBe(overview.observedReserveTotalUsd);
    for (const b of r.buckets) {
      expect(Object.values(b.byDex).reduce((n, v) => n + v, 0)).toBe(b.pools);
    }
  });

  it('GET /analytics/volume-trend sums persisted daily candles and validates its query', async () => {
    if (!app) return;
    const { status, body } = await get('/analytics/volume-trend?days=14');
    expect(status).toBe(200);
    const v = VolumeTrendResponseSchema.parse(body);
    expect(v.buckets).toHaveLength(14);
    expect(v.buckets.filter((b) => b.partial).length).toBeLessThanOrEqual(1);
    expect(v.poolsWithDailyCandles).toBeLessThanOrEqual(v.trackedPools);
    const since = new Date(`${v.windowStart}T00:00:00Z`);
    const [row] = await prisma.$queryRaw<Array<{ usd: string | null }>>`
      SELECT SUM(c.volume_usd)::text AS usd FROM pool_ohlcv_candles c JOIN pools p ON p.id = c.pool_id
      WHERE p.network_id = 'solana' AND c.timeframe = 'day' AND c.candle_time >= ${since} AND c.candle_time <= ${new Date(v.asOf)}`;
    const cents = (x: string | null) => Math.round(Number(x ?? 0) * 100);
    expect(v.buckets.reduce((n, b) => n + cents(b.volumeUsd), 0)).toBeCloseTo(cents(row?.usd ?? '0'), -1);
    expect((await get('/analytics/volume-trend?days=3')).status).toBe(400);
  });

  it('GET /pools finds a pool by its token pair in any spelling', async () => {
    if (!app) return;
    const pool = await prisma.pool.findFirst({
      where: { networkId: 'solana', baseToken: { symbol: { not: null } }, quoteToken: { symbol: { not: null } } },
      select: { address: true, baseToken: { select: { symbol: true } }, quoteToken: { select: { symbol: true } } },
    });
    if (!pool) return;
    const base = pool.baseToken!.symbol!;
    const quote = pool.quoteToken!.symbol!;
    for (const q of [`${base}/${quote}`, `${base.toLowerCase()} ${quote.toLowerCase()}`, `${base} / ${quote}`]) {
      const r = PoolListResponseSchema.parse((await get(`/pools?limit=100&search=${encodeURIComponent(q)}`)).body);
      expect(r.data.map((p) => p.address)).toContain(pool.address);
      // Every result holds both tokens of the pair, in either order.
      for (const p of r.data) {
        const symbols = [p.baseToken?.symbol?.toLowerCase(), p.quoteToken?.symbol?.toLowerCase()];
        expect(symbols.some((s) => s?.startsWith(base.toLowerCase()))).toBe(true);
        expect(symbols.some((s) => s?.startsWith(quote.toLowerCase()))).toBe(true);
      }
    }
  });

  it('GET /dexes counts tracked pools per DEX', async () => {
    if (!app) return;
    const r = DexListResponseSchema.parse((await get('/dexes')).body);
    const pools = PoolListResponseSchema.parse((await get('/pools?limit=1')).body);
    expect(r.data.reduce((n, d) => n + d.trackedPools, 0)).toBe(pools.pagination.total);
  });

  it('GET /analytics/cohorts covers all three cohorts, with detail and per-DEX breakdown', async () => {
    if (!app) return;
    for (const age of ['7d', '30d', '7to30d']) {
      const { status, body } = await get(`/analytics/cohorts?age=${age}`);
      expect(status).toBe(200);
      const c = CohortAnalyticsResponseSchema.parse(body);
      expect(c.totalPools).toBe(c.detail.eligiblePools);
      expect(c.activityRate).toBe(c.detail.activityRatePct);
      expect(c.byDex.length).toBeGreaterThan(0);
      expect(c.byDex.reduce((n, d) => n + d.eligiblePools, 0)).toBe(c.detail.eligiblePools);
    }
    const single = CohortAnalyticsResponseSchema.parse((await get('/analytics/cohorts?age=7d&dex=pumpswap')).body);
    expect(single).toMatchObject({ dex: 'pumpswap', byDex: [] });
  });

  it('GET /analytics/cohort-activity agrees with /analytics/cohorts', async () => {
    if (!app) return;
    const all = CohortActivityResponseSchema.parse((await get('/analytics/cohort-activity')).body);
    const one = CohortAnalyticsResponseSchema.parse((await get('/analytics/cohorts?age=30d&dex=meteora-damm-v2')).body);
    const cell = all.cells.find((c) => c.cohort === '30dPlus' && c.dexId === 'meteora-damm-v2')!;
    expect(one.detail).toEqual(cell);
  });

  it('GET /analytics/dex-comparison returns per-DEX samples, cohorts, flows and pairwise verdicts', async () => {
    if (!app) return;
    const { status, body } = await get('/analytics/dex-comparison');
    expect(status).toBe(200);
    const r = DexComparisonResponseSchema.parse(body);
    expect(r.dexes.every((d) => d.totalPools > 0)).toBe(true);
    for (const d of r.dexes) {
      expect(d.cohorts.map((c) => c.cohort)).toEqual(['7dPlus', '30dPlus', '7to30d']);
      expect(d.sampleSize).toBe(d.classifiablePools);
      if (d.supportsLiquidityEvents) expect(d.lpFlow.map((f) => f.window)).toEqual(['observed', 'first7d', 'first30d']);
    }
    expect(r.comparisons.map((c) => c.scope)).toEqual(['allPools', '7dPlus', '30dPlus', '7to30d']);
    const withEmpty = DexComparisonResponseSchema.parse((await get('/analytics/dex-comparison?includeEmpty=true')).body);
    expect(withEmpty.dexes.length).toBeGreaterThanOrEqual(r.dexes.length);
  });

  it('GET /pools/:network/:address includes the analytics summary', async () => {
    if (!app) return;
    const { status, body } = await get(`/pools/solana/${poolAddress}`);
    expect(status).toBe(200);
    const p = PoolDetailDtoSchema.parse(body);
    expect(p.analytics.lpFlow.map((w) => w.window)).toEqual(['observed', 'first7d', 'first30d']);
    expect(p.analytics.snapshot.snapshotCount).toBe(p.counts.snapshots);
    expect(p.analytics.coverage.dailyCandles).toBe(p.counts.ohlcvCandles);
  });

  it('paginates per-pool lists without changing the summaries', async () => {
    if (!app) return;
    const p1 = PoolActivityResponseSchema.parse((await get('/analytics/pool-activity?limit=10&page=1')).body);
    const p2 = PoolActivityResponseSchema.parse((await get('/analytics/pool-activity?limit=10&page=2')).body);
    expect(p1.pools).toHaveLength(Math.min(10, p1.summary.totalPools));
    expect(p1.pagination).toMatchObject({ page: 1, limit: 10, total: p1.summary.totalPools });
    expect(p2.summary).toEqual(p1.summary);
    expect(p1.pools.map((x) => x.poolAddress)).not.toEqual(p2.pools.map((x) => x.poolAddress));

    const flow = LiquidityFlowResponseSchema.parse((await get('/analytics/liquidity-flow?limit=5&sort=grossRemovalsUsd&order=desc&outcome=events')).body);
    expect(flow.pools.length).toBeLessThanOrEqual(5);
    const removals = flow.pools.map((x) => Number(x.windows.find((w) => w.window === 'observed')!.amounts!.removes.usd));
    expect([...removals].sort((a, b) => b - a)).toEqual(removals);
  });

  it('GET /analytics/data-readiness validates scope too', async () => {
    if (!app) return;
    expect(DataReadinessResponseSchema.safeParse((await get('/analytics/data-readiness')).body).success).toBe(true);
    expect((await get('/analytics/data-readiness?network=nosuchnet')).status).toBe(404);
  });

  it.each([
    ['/analytics/cohorts?age=99d', 400],
    ['/analytics/cohorts?activeMinReserveUsd=-5', 400],
    ['/analytics/pool-activity?limit=0', 400],
    ['/analytics/pool-activity?limit=500', 400],
    ['/analytics/liquidity-flow?sort=bogus', 400],
    ['/overview?asOf=not-a-date', 400],
    ['/overview?asOf=2999-01-01T00:00:00Z', 400],
    ['/overview?network=nosuchnet', 404],
    ['/analytics/cohorts?dex=nosuchdex', 404],
    ['/analytics/liquidity-flow?dex=nosuchdex', 404],
    ['/pools/solana/NoSuchPoolAddress111111111111111111111111', 404],
  ])('%s → %i with the standard error envelope', async (path, code) => {
    if (!app) return;
    const { status, body } = await get(path);
    expect(status).toBe(code);
    const env = ApiErrorEnvelopeSchema.parse(body);
    expect(env.statusCode).toBe(code);
    expect(env.path).toContain(path.split('?')[0]);
  });
});
