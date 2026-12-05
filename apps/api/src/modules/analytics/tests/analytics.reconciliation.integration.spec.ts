import 'reflect-metadata';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import type { INestApplicationContext } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { Prisma, PrismaClient } from '@prisma/client';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../../../app.module';
import { analyticsFacade, type AnalyticsFacade } from './analytics-facade';
import { CoverageAnalyticsService } from '../services/coverage-analytics.service';

const envPath = resolve(process.cwd(), '../../.env');
if (existsSync(envPath) && typeof process.loadEnvFile === 'function') {
  process.loadEnvFile(envPath);
}

/**
 * Reconciles the analytics services against independent SQL over the live
 * `solana` dataset at one reference time. The SQL re-implements each rule
 * from docs/methodology.md directly, without the services' code paths.
 */
describe('Analytics reconciled with independent SQL (live PostgreSQL)', () => {
  const NET = 'solana';
  const prisma = new PrismaClient();
  let app: INestApplicationContext | null = null;
  let svc: AnalyticsFacade;
  let readiness: CoverageAnalyticsService;
  // Fixed reference time so services and SQL see the same data.
  const asOf = new Date(Date.now() - 1000);
  const ASOF = asOf.toISOString();
  let T = { reserve: 0, volume: 0, tx: 0 };

  beforeAll(async () => {
    const pools = await prisma.pool.count({ where: { networkId: NET } }).catch(() => 0);
    if (!pools) return;
    app = await NestFactory.createApplicationContext(AppModule, { logger: false });
    svc = analyticsFacade(app);
    readiness = app.get(CoverageAnalyticsService);
    const d = svc.defaultThresholds();
    T = { reserve: d.reserveUsd, volume: d.volume24hUsd, tx: d.transactions24h };
  }, 60_000);

  afterAll(async () => {
    await app?.close();
    await prisma.$disconnect();
  });

  /** Activity per pool from the latest *valid* snapshot of the last 24h. */
  const activitySql = () => Prisma.sql`
    WITH scoped AS (
      SELECT p.* FROM pools p
      WHERE p.network_id = ${NET} AND COALESCE(p.pool_created_at, p.first_seen_at) <= ${asOf}
    ),
    valid AS (
      SELECT DISTINCT ON (s.pool_id) s.pool_id, s.reserve_usd r, s.volume_24h_usd v,
             s.buy_count_24h + s.sell_count_24h tx
      FROM pool_snapshots s JOIN scoped p ON p.id = s.pool_id
      WHERE s.observed_at <= ${asOf} AND s.observed_at >= ${asOf}::timestamptz - interval '24 hours'
        AND s.reserve_usd >= 0 AND s.volume_24h_usd >= 0 AND s.buy_count_24h >= 0 AND s.sell_count_24h >= 0
      ORDER BY s.pool_id, s.observed_at DESC
    )
    SELECT p.dex_id, p.pool_created_at,
           (${asOf}::timestamptz - p.pool_created_at) age,
           v.pool_id IS NOT NULL classifiable,
           (v.r >= ${T.reserve} AND v.v >= ${T.volume} AND v.tx >= ${T.tx}) active
    FROM scoped p LEFT JOIN valid v ON v.pool_id = p.id`;

  async function sqlCounts(minDays: number | null, maxDays: number | null, dex: string | null) {
    const [row] = await prisma.$queryRaw<Array<{ eligible: bigint; classifiable: bigint; active: bigint }>>`
      WITH a AS (${activitySql()})
      SELECT COUNT(*) eligible,
             COUNT(*) FILTER (WHERE classifiable) classifiable,
             COUNT(*) FILTER (WHERE active) active
      FROM a
      WHERE (${dex}::text IS NULL OR a.dex_id = ${dex})
        AND (${minDays}::int IS NULL OR a.age >= make_interval(days => ${minDays}::int))
        AND (${maxDays}::int IS NULL OR a.age < make_interval(days => ${maxDays}::int))`;
    return { eligible: Number(row!.eligible), classifiable: Number(row!.classifiable), active: Number(row!.active) };
  }

  it('overview activity counts match', async () => {
    if (!app) return;
    const o = await svc.getOverview({ network: NET, asOf: ASOF });
    const s = await sqlCounts(null, null, null);
    expect([o.trackedPools, o.classifiablePools, o.activePools]).toEqual([s.eligible, s.classifiable, s.active]);
  });

  it('cohort eligible / classifiable / active counts match for every cohort and DEX', async () => {
    if (!app) return;
    const r = await svc.getCohortActivity({ network: NET, asOf: ASOF });
    const bounds: Record<string, [number, number | null]> = { '7dPlus': [7, null], '30dPlus': [30, null], '7to30d': [7, 30] };
    for (const cell of r.cells) {
      const [min, max] = bounds[cell.cohort]!;
      const s = await sqlCounts(min, max, cell.dexId);
      expect([cell.cohort, cell.dexId, cell.eligiblePools, cell.classifiablePools, cell.activePools])
        .toEqual([cell.cohort, cell.dexId, s.eligible, s.classifiable, s.active]);
    }
  });

  it('LP flow totals match for every window and DEX (exact decimals)', async () => {
    if (!app) return;
    const r = await svc.getLiquidityFlow({
      network: NET, asOf: ASOF, includePools: false, page: 1, limit: 1,
      sortWindow: 'observed', sort: 'netUsd', order: 'asc',
    });
    for (const a of r.aggregates) {
      const days = a.window === 'observed' ? 0 : a.window === 'first7d' ? 7 : 30;
      const [row] = await prisma.$queryRaw<Array<{ pools: bigint; adds: string | null; removes: string | null; n: bigint }>>`
        WITH covered AS (
          SELECT p.id, p.pool_created_at FROM pools p
          JOIN dexes d ON d.network_id = p.network_id AND d.dex_id = p.dex_id AND d.supports_liquidity_events
          JOIN sync_states st ON st.resource_key = 'pool-events:' || p.network_id || ':' || p.address
          WHERE p.network_id = ${NET}
            AND (${a.dexId}::text IS NULL OR p.dex_id = ${a.dexId})
            AND COALESCE(p.pool_created_at, p.first_seen_at) <= ${asOf}
            AND st.last_successful_at <= ${asOf}
            AND (${days}::int = 0 OR (
                  p.pool_created_at >= '2026-05-01'
              AND p.pool_created_at + make_interval(days => ${days}::int) <= ${asOf}
              AND st.last_successful_at >= p.pool_created_at + make_interval(days => ${days}::int)))
        )
        SELECT (SELECT COUNT(*) FROM covered) pools,
               SUM(e.effective_usd) FILTER (WHERE e.kind = 'add')::text adds,
               SUM(e.effective_usd) FILTER (WHERE e.kind = 'remove')::text removes,
               COUNT(e.id) n
        FROM covered c
        JOIN liquidity_events_priced e ON e.pool_id = c.id AND e.block_timestamp <= ${asOf}
         AND (${days}::int = 0 OR (e.block_timestamp >= c.pool_created_at
              AND e.block_timestamp < c.pool_created_at + make_interval(days => ${days}::int)))`;
      const eq = (x: string, y: string | null) => new Prisma.Decimal(x).equals(new Prisma.Decimal(y ?? '0'));
      expect([a.window, a.dexId, a.coveredPools, a.totals.eventCount]).toEqual([a.window, a.dexId, Number(row!.pools), Number(row!.n)]);
      expect(eq(a.totals.adds.usd, row!.adds)).toBe(true);
      expect(eq(a.totals.removes.usd, row!.removes)).toBe(true);
    }
  });

  it('DEX medians of latest reserve and 24h volume match an exact SQL median', async () => {
    if (!app) return;
    const r = await svc.getDexComparison({ network: NET, asOf: ASOF, includeEmpty: false });
    for (const d of r.dexes) {
      const [row] = await prisma.$queryRaw<Array<{ reserve: string | null; volume: string | null }>>`
        WITH latest AS (
          SELECT DISTINCT ON (s.pool_id) s.reserve_usd, s.volume_24h_usd
          FROM pool_snapshots s JOIN pools p ON p.id = s.pool_id
          WHERE p.network_id = ${NET} AND p.dex_id = ${d.dexId} AND s.observed_at <= ${asOf}
            AND COALESCE(p.pool_created_at, p.first_seen_at) <= ${asOf}
          ORDER BY s.pool_id, s.observed_at DESC
        ),
        med AS (
          SELECT 'r' k, x FROM (SELECT reserve_usd x, row_number() OVER (ORDER BY reserve_usd) rn, COUNT(*) OVER () n FROM latest WHERE reserve_usd IS NOT NULL) q
            WHERE rn IN ((n + 1) / 2, (n + 2) / 2)
          UNION ALL
          SELECT 'v', x FROM (SELECT volume_24h_usd x, row_number() OVER (ORDER BY volume_24h_usd) rn, COUNT(*) OVER () n FROM latest WHERE volume_24h_usd IS NOT NULL) q
            WHERE rn IN ((n + 1) / 2, (n + 2) / 2)
        )
        SELECT ROUND(AVG(x) FILTER (WHERE k = 'r'), 2)::text reserve, ROUND(AVG(x) FILTER (WHERE k = 'v'), 2)::text volume FROM med`;
      expect([d.dexId, d.medianReserveUsd, d.medianVolume24hUsd]).toEqual([d.dexId, row!.reserve, row!.volume]);
    }
  });

  it('snapshot freshness counts match', async () => {
    if (!app) return;
    const r = await readiness.getDataReadiness(NET, asOf);
    const all = r.snapshotFreshness.find((f) => f.dexId === null)!;
    const [row] = await prisma.$queryRaw<Array<{ fresh: bigint; stale: bigint; expired: bigint; missing: bigint }>>`
      WITH latest AS (
        SELECT p.id, (SELECT MAX(s.observed_at) FROM pool_snapshots s WHERE s.pool_id = p.id AND s.observed_at <= ${asOf}) t
        FROM pools p WHERE p.network_id = ${NET} AND COALESCE(p.pool_created_at, p.first_seen_at) <= ${asOf}
      )
      SELECT COUNT(*) FILTER (WHERE t >= ${asOf}::timestamptz - make_interval(mins => ${r.snapshotPolicy.staleAfterMinutes}::int)) fresh,
             COUNT(*) FILTER (WHERE t < ${asOf}::timestamptz - make_interval(mins => ${r.snapshotPolicy.staleAfterMinutes}::int)
                                AND t >= ${asOf}::timestamptz - make_interval(mins => ${r.snapshotPolicy.expiredAfterMinutes}::int)) stale,
             COUNT(*) FILTER (WHERE t < ${asOf}::timestamptz - make_interval(mins => ${r.snapshotPolicy.expiredAfterMinutes}::int)) expired,
             COUNT(*) FILTER (WHERE t IS NULL) missing
      FROM latest`;
    expect([all.fresh, all.stale, all.expired, all.missing]).toEqual([row!.fresh, row!.stale, row!.expired, row!.missing].map(Number));
  });
});
