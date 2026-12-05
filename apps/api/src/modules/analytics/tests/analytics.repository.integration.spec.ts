import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { PrismaClient } from '@prisma/client';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { PrismaService } from '../../../common/database/prisma.service';
import type { ConfigService } from '@nestjs/config';
import type { AppEnvConfig } from '../../../common/config/env.config';
import { PoolActivityService } from '../services/pool-activity.service';
import { AnalyticsRepository } from '../repositories/analytics.repository';

const envPath = resolve(process.cwd(), '../../.env');
if (existsSync(envPath) && typeof process.loadEnvFile === 'function') {
  process.loadEnvFile(envPath);
}

const NET = 'solana_analytics_repo_test';
const T = (iso: string) => new Date(iso);
const ASOF = T('2026-12-05T00:00:00Z');
const LONG_DECIMAL = '2523.43665820639110144250449656797072689157475123182892583756911367150932526492';

describe('AnalyticsRepository against live PostgreSQL', () => {
  const prisma = new PrismaClient();
  const repo = new AnalyticsRepository(prisma as unknown as PrismaService);
  let ok = false;
  const ids: Record<string, string> = {};

  async function cleanup() {
    await prisma.syncState.deleteMany({ where: { resourceKey: { contains: `:${NET}:` } } });
    await prisma.pool.deleteMany({ where: { networkId: NET } });
    await prisma.dex.deleteMany({ where: { networkId: NET } });
  }

  beforeAll(async () => {
    try {
      await prisma.$queryRaw`SELECT 1`;
      ok = true;
    } catch {
      return;
    }
    await cleanup();
    for (const [dexId, events] of [['dex_a', true], ['dex_b', false]] as const) {
      await prisma.dex.create({
        data: { networkId: NET, dexId, name: dexId, supportsLiquidityEvents: events, lastSyncedAt: ASOF, rawPayload: {} },
      });
    }
    const mk = async (key: string, dexId: string, created: Date | null, firstSeen = T('2026-12-01T00:00:00Z')) => {
      const p = await prisma.pool.create({
        data: { networkId: NET, address: `Addr_${key}`, dexId, poolCreatedAt: created, firstSeenAt: firstSeen, rawPayload: {} },
      });
      ids[key] = p.id;
      return p.id;
    };
    const old = await mk('old', 'dex_a', T('2026-11-01T00:00:00Z'));
    await mk('young', 'dex_a', T('2026-12-04T12:00:00Z'));
    await mk('future', 'dex_a', T('2026-12-06T00:00:00Z'));
    await mk('nocreated', 'dex_b', null);

    // Two snapshots before asOf, one after: latest-at-asOf must be 18:00.
    for (const [at, reserve] of [['2026-12-04T10:00:00Z', '1'], ['2026-12-04T18:00:00Z', LONG_DECIMAL], ['2026-12-05T06:00:00Z', '999']] as const) {
      await prisma.poolSnapshot.create({
        data: { poolId: old, observedAt: T(at), reserveUsd: reserve, volume24hUsd: '5', buyCount24h: 3, sellCount24h: 4, rawPayload: {} },
      });
    }
    // Events: one add before asOf, one remove before, one add after asOf.
    let i = 0;
    for (const [at, kind, usd] of [['2026-12-03T00:00:00Z', 'add', '100.5'], ['2026-12-04T00:00:00Z', 'remove', LONG_DECIMAL], ['2026-12-05T01:00:00Z', 'add', '7']] as const) {
      await prisma.liquidityEvent.create({
        data: { eventFingerprint: `${NET}-${i++}`, poolId: old, blockTimestamp: T(at), kind, volumeInUsd: usd, rawPayload: {} },
      });
    }
    // Daily candles with a one-day gap (Dec 1, Dec 3) and one after asOf.
    for (const d of ['2026-12-01', '2026-12-03', '2026-12-06']) {
      await prisma.poolOhlcvCandle.create({
        data: { poolId: old, timeframe: 'day', candleTime: T(`${d}T00:00:00Z`), openUsd: '1', highUsd: '1', lowUsd: '1', closeUsd: '1', volumeUsd: '1' },
      });
    }
    await prisma.syncState.create({ data: { resourceKey: `pool-events:${NET}:Addr_old`, lastSuccessfulAt: T('2026-12-04T20:00:00Z') } });
    await prisma.syncState.create({ data: { resourceKey: `pool-ohlcv:${NET}:Addr_old:day`, lastSuccessfulAt: T('2026-12-05T08:00:00Z') } });
    await prisma.syncState.create({ data: { resourceKey: `pool-events:${NET}:Addr_young`, lastSuccessfulAt: T('2026-12-04T21:00:00Z') } });
  });

  afterAll(async () => {
    if (ok) await cleanup();
    await prisma.$disconnect();
  });

  it('returns pools existing at asOf with their latest snapshot at or before asOf, at full precision', async () => {
    if (!ok) return;
    const rows = await repo.findPoolsWithLatestSnapshot({ network: NET, asOf: ASOF });
    expect(rows.map((r) => r.address).sort()).toEqual(['Addr_nocreated', 'Addr_old', 'Addr_young']);
    const old = rows.find((r) => r.address === 'Addr_old')!;
    expect(old.snapshotCount).toBe(2);
    expect(old.latestObservedAt?.toISOString()).toBe('2026-12-04T18:00:00.000Z');
    expect(old.reserveUsd).toBe(LONG_DECIMAL);
    expect(old.buyCount24h).toBe(3);
    const young = rows.find((r) => r.address === 'Addr_young')!;
    expect(young.snapshotCount).toBe(0);
    expect(young.latestObservedAt).toBeNull();
    expect(young.reserveUsd).toBeNull();

    const onlyB = await repo.findPoolsWithLatestSnapshot({ network: NET, asOf: ASOF, dexId: 'dex_b' });
    expect(onlyB.map((r) => r.address)).toEqual(['Addr_nocreated']);
  });

  it('computes per-DEX coverage as of asOf, ignoring later events, candles and syncs', async () => {
    if (!ok) return;
    const rows = await repo.findCoverageByDex({ network: NET, asOf: ASOF });
    const a = rows.find((r) => r.dexId === 'dex_a')!;
    expect(a).toMatchObject({
      supportsLiquidityEvents: true,
      totalPools: 2,
      eventSyncedPools: 2,
      poolsWithEvents: 1,
      eventCount: 2,
      adds: 1,
      removes: 1,
      ohlcvSyncedPools: 0, // OHLCV sync finished after asOf
      poolsWithCandles: 1,
      dailyCandles: 2,
      missingDailyCandles: 1,
    });
    expect(a.latestEventAt?.toISOString()).toBe('2026-12-04T00:00:00.000Z');
    expect(a.latestCandleAt?.toISOString()).toBe('2026-12-03T00:00:00.000Z');
    const b = rows.find((r) => r.dexId === 'dex_b')!;
    expect(b).toMatchObject({ supportsLiquidityEvents: false, totalPools: 1, eventCount: 0, dailyCandles: 0 });
  });

  it('sums event flows per pool and kind with exact decimals, honoring since/asOf', async () => {
    if (!ok) return;
    const all = await repo.findLiquidityEventFlows({ network: NET, asOf: ASOF });
    expect(all.map((r) => [r.kind, r.eventCount, r.volumeUsd])).toEqual([
      ['add', 1, '100.5'],
      ['remove', 1, LONG_DECIMAL],
    ]);
    const recent = await repo.findLiquidityEventFlows({ network: NET, asOf: ASOF }, T('2026-12-03T12:00:00Z'));
    expect(recent.map((r) => r.kind)).toEqual(['remove']);
  });

  it('sums first-N-day event windows with exact boundaries and explicit zero rows', async () => {
    if (!ok) return;
    // Pool created exactly 8 days before asOf; events at creation, at +7d (excluded), inside, and after asOf.
    const created = new Date(ASOF.getTime() - 8 * 86_400_000);
    const p = await prisma.pool.create({
      data: { networkId: NET, address: 'Addr_window', dexId: 'dex_a', poolCreatedAt: created, rawPayload: {} },
    });
    const at = (ms: number) => new Date(created.getTime() + ms);
    const evs: Array<[Date, 'add' | 'remove', string | null]> = [
      [at(0), 'add', LONG_DECIMAL],                 // first instant: included
      [at(3 * 86_400_000), 'remove', '0.1'],        // inside
      [at(7 * 86_400_000 - 1), 'add', null],        // last ms inside, unpriced
      [at(7 * 86_400_000), 'remove', '999'],        // exactly +7d: excluded from first7d
      [new Date(ASOF.getTime() + 1000), 'add', '5'], // after asOf: excluded everywhere
    ];
    for (const [i, [t, kind, usd]] of evs.entries()) {
      await prisma.liquidityEvent.create({
        data: { eventFingerprint: `${NET}-w${i}`, poolId: p.id, blockTimestamp: t, kind, volumeInUsd: usd, rawPayload: {} },
      });
    }
    const rows = await repo.findPoolEventWindows({ network: NET, asOf: ASOF, dexId: 'dex_a' }, [0, 7, 30]);
    const get = (id: string, d: number) => rows.find((r) => r.poolId === id && r.windowDays === d)!;
    expect(get(p.id, 7)).toMatchObject({ adds: 2, addsUsd: LONG_DECIMAL, removes: 1, removesUsd: '0.1', unpriced: 1 });
    expect(get(p.id, 0)).toMatchObject({ adds: 2, removes: 2, removesUsd: '999.1', unpriced: 1 });
    expect(get(p.id, 30)).toMatchObject({ adds: 2, removes: 2 });
    // Every pool in scope has a row per window, even with no events.
    expect(get(ids.young!, 7)).toMatchObject({ adds: 0, addsUsd: '0', removes: 0, removesUsd: '0', unpriced: 0 });
    expect(rows.filter((r) => r.windowDays === 7)).toHaveLength(3);

    const pools = await repo.findPoolsWithLatestSnapshot({ network: NET, asOf: ASOF });
    expect(pools.find((r) => r.address === 'Addr_old')).toMatchObject({
      supportsLiquidityEvents: true, eventsSynced: true, eventsLastSyncedAt: T('2026-12-04T20:00:00Z'),
    });
    expect(pools.find((r) => r.address === 'Addr_nocreated')).toMatchObject({ supportsLiquidityEvents: false, eventsLastSyncedAt: null });
    await prisma.pool.delete({ where: { id: p.id } });
  });

  it('classifies from the latest valid in-window snapshot, skipping a newer incomplete one', async () => {
    if (!ok) return;
    // Newest pre-asOf snapshot is incomplete; the complete 18:00 one must decide.
    await prisma.poolSnapshot.create({
      data: { poolId: ids.old!, observedAt: T('2026-12-04T23:00:00Z'), reserveUsd: '1000000', volume24hUsd: null, buyCount24h: 50, sellCount24h: 50, rawPayload: {} },
    });
    const window = await repo.findSnapshotsInWindow({ network: NET, asOf: ASOF }, T('2026-12-04T00:00:00Z'));
    expect(window.map((w) => w.observedAt.toISOString())).toEqual([
      '2026-12-04T23:00:00.000Z', '2026-12-04T18:00:00.000Z', '2026-12-04T10:00:00.000Z',
    ]);

    const config = { get: (k: keyof AppEnvConfig) => (k === 'SNAPSHOT_REFRESH_INTERVAL_MINUTES' ? 120 : undefined) } as unknown as ConfigService<AppEnvConfig, true>;
    // classifyPools needs only the repository and config.
    const service = new PoolActivityService(repo, config, {} as never, {} as never);
    const thresholds = { reserveUsd: 2523.43, volume24hUsd: 5, transactions24h: 7 };
    const byAddr = new Map((await service.classifyPools({ network: NET, asOf: ASOF }, thresholds)).map((c) => [c.pool.address, c.activity]));

    // Volume and transactions sit exactly on their (inclusive) thresholds.
    expect(byAddr.get('Addr_old')).toMatchObject({
      status: 'active',
      usedEarlierSnapshot: true,
      snapshotObservedAt: '2026-12-04T18:00:00.000Z',
      inputs: { reserveUsd: LONG_DECIMAL, volume24hUsd: '5', transactions24h: 7 },
    });
    expect(byAddr.get('Addr_young')).toMatchObject({ status: 'unclassifiable', reason: 'no_snapshot' });

    // Same snapshot, reserve threshold a hair above the stored 78-digit value.
    const stricter = await service.classifyPools(
      { network: NET, asOf: ASOF, poolAddress: 'Addr_old' },
      { ...thresholds, reserveUsd: 2523.44 },
    );
    expect(stricter[0]!.activity).toMatchObject({ status: 'inactive', failedCriteria: ['reserveUsd'] });

    // A day later the same pool has only expired snapshots.
    const later = await service.classifyPools({ network: NET, asOf: T('2026-12-06T12:00:00Z'), poolAddress: 'Addr_old' }, thresholds);
    expect(later).toHaveLength(1);
    expect(later[0]!.activity).toMatchObject({ status: 'unclassifiable', reason: 'snapshot_expired', snapshotObservedAt: '2026-12-05T06:00:00.000Z' });
  });
});
