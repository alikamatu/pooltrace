/**
 * Live ingestion verification against the real CoinGecko API, PostgreSQL, and
 * the PoolTrace REST API (served in-process on an ephemeral port).
 *
 *   pnpm verify:ingestion [--pools-per-dex=2] [--report=docs/ingestion-verification.md]
 *
 * Sections:
 *   1. Real LP events for every event-supported DEX (fresh sync + persisted rows)
 *   2. Persisted records vs CoinGecko responses (events, closed OHLCV candles, pool metadata)
 *   3. Persisted records vs PoolTrace REST responses (events, OHLCV)
 *   4. Live failure paths: 404, 401, empty results, sync-run failure tracking
 *   5. Ingestion counts and synchronization status
 *
 * Exits non-zero if any check fails. Uses roughly 15–25 CoinGecko requests.
 */
import 'reflect-metadata';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { NestFactory } from '@nestjs/core';
import type { INestApplication } from '@nestjs/common';
import {
  PoolEventsResponseSchema,
  PoolOhlcvResponseSchema,
} from '@pooltrace/contracts';
import { Prisma } from '@prisma/client';
import { AppModule } from '../app.module';
import { PrismaService } from '../common/database/prisma.service';
import { ApiHttpExceptionFilter } from '../common/filters/http-exception.filter';
import { extractNextCursor } from '../common/utils/pagination';
import {
  CoinGeckoApiError,
  CoinGeckoClient,
} from '../integrations/coingecko/coingecko.client';
import { CoinGeckoConfig } from '../integrations/coingecko/coingecko.config';
import {
  mapCoinGeckoLiquidityEvent,
  mapCoinGeckoOhlcvCandles,
} from '../integrations/coingecko/mappers/coingecko.mappers';
import {
  LiquidityEventSyncService,
  type PoolEventSyncResult,
} from '../modules/liquidity-events/liquidity-event-sync.service';
import { OhlcvSyncService } from '../modules/ohlcv/ohlcv-sync.service';
import { SyncTrackingService } from '../modules/sync/sync-tracking.service';

interface Check {
  section: string;
  name: string;
  pass: boolean;
  detail: string;
}

const checks: Check[] = [];
function check(section: string, name: string, pass: boolean, detail: string): void {
  checks.push({ section, name, pass, detail });
  console.log(`${pass ? 'PASS' : 'FAIL'}  [${section}] ${name} — ${detail}`);
}
function note(section: string, name: string, detail: string): void {
  // Informational only: recorded as passing, flagged "info" in the report.
  checks.push({ section, name: `ℹ ${name}`, pass: true, detail });
  console.log(`INFO  [${section}] ${name} — ${detail}`);
}

function decEq(a: unknown, b: unknown): boolean {
  if (a === null || a === undefined || b === null || b === undefined) {
    return (a ?? null) === (b ?? null);
  }
  try {
    return new Prisma.Decimal(String(a)).equals(new Prisma.Decimal(String(b)));
  } catch {
    return false;
  }
}

/**
 * CoinGecko returns OHLCV as JSON floats, and the same closed candle can come
 * back with different trailing digits depending on request parameters (e.g.
 * `limit=2` → 7.00879625257729, `limit=1000` → 7.008796252577289). Differences
 * at or below 1e-14 relative are that upstream float noise, not storage loss.
 */
const FLOAT_NOISE_REL = new Prisma.Decimal('1e-14');
function withinFloatNoise(a: unknown, b: unknown): boolean {
  try {
    const x = new Prisma.Decimal(String(a));
    const y = new Prisma.Decimal(String(b));
    const scale = Prisma.Decimal.max(x.abs(), y.abs());
    return x.minus(y).abs().lte(scale.times(FLOAT_NOISE_REL));
  } catch {
    return false;
  }
}

function short(addr: string): string {
  return `${addr.slice(0, 6)}…${addr.slice(-4)}`;
}

function parseArgs() {
  let poolsPerDex = 2;
  let reportPath = resolve(process.cwd(), '../../docs/ingestion-verification.md');
  for (const arg of process.argv.slice(2)) {
    if (arg.startsWith('--pools-per-dex=')) {
      const n = Number.parseInt(arg.split('=')[1] ?? '', 10);
      if (Number.isInteger(n) && n > 0 && n <= 5) poolsPerDex = n;
    } else if (arg.startsWith('--report=')) {
      reportPath = resolve(process.cwd(), '../..', arg.split('=')[1] ?? '');
    }
  }
  return { poolsPerDex, reportPath };
}

async function main(): Promise<void> {
  const { poolsPerDex, reportPath } = parseArgs();
  const startedAt = new Date();

  const app: INestApplication = await NestFactory.create(AppModule, {
    logger: ['warn', 'error'],
  });
  app.setGlobalPrefix('api/v1');
  app.useGlobalFilters(new ApiHttpExceptionFilter());
  await app.listen(0, '127.0.0.1');
  const baseUrl = (await app.getUrl()).replace('[::1]', '127.0.0.1');

  const prisma = app.get(PrismaService);
  const cg = app.get(CoinGeckoClient);
  const cgConfig = app.get(CoinGeckoConfig);
  const eventSync = app.get(LiquidityEventSyncService);
  const ohlcvSync = app.get(OhlcvSyncService);
  const syncTracking = app.get(SyncTrackingService);
  const network = cgConfig.networkId;
  const requestsAtStart = cg.getTotalRequests();

  const dexIds = cgConfig.getEventSupportedDexIds();
  const eventPoolsByDex = new Map<string, string[]>();
  const syncResults: PoolEventSyncResult[] = [];

  try {
    // ── 1. Real LP events per supported DEX ────────────────────────────────
    const S1 = '1. Real LP events';
    for (const dexId of dexIds) {
      const dex = await prisma.dex.findUnique({
        where: { networkId_dexId: { networkId: network, dexId } },
      });
      check(
        S1,
        `${dexId}: DEX registered and flagged for LP events`,
        !!dex?.supportsLiquidityEvents,
        dex ? `supportsLiquidityEvents=${dex.supportsLiquidityEvents}` : 'not in dexes table',
      );
      if (!dex?.supportsLiquidityEvents) continue;

      // Prefer pools that already have events (most active first), then recent ones.
      const withEvents = await prisma.$queryRaw<Array<{ address: string }>>`
        SELECT p.address FROM pools p
        JOIN liquidity_events e ON e.pool_id = p.id
        WHERE p.network_id = ${network} AND p.dex_id = ${dexId}
        GROUP BY p.address ORDER BY COUNT(*) DESC LIMIT ${poolsPerDex}`;
      let addresses = withEvents.map((r) => r.address);
      if (addresses.length < poolsPerDex) {
        const recent = await prisma.pool.findMany({
          where: { networkId: network, dexId, address: { notIn: addresses } },
          orderBy: { lastSeenAt: 'desc' },
          take: poolsPerDex - addresses.length,
          select: { address: true },
        });
        addresses = addresses.concat(recent.map((p) => p.address));
      }
      eventPoolsByDex.set(dexId, addresses);

      for (const address of addresses) {
        try {
          const r = await eventSync.syncPoolEvents(network, address, {
            perPage: 50,
            maxPages: 2,
          });
          syncResults.push(r);
          check(
            S1,
            `${dexId} ${short(address)}: live event sync`,
            r.status === 'succeeded' || r.status === 'partial',
            `status=${r.status} kind=${r.resultKind} fetched=${r.eventsFetched} inserted=${r.eventsInserted} dupSkipped=${r.duplicatesSkipped} pages=${r.pagesFetched}`,
          );
        } catch (error) {
          check(S1, `${dexId} ${short(address)}: live event sync`, false, String(error));
        }
      }

      const kinds = await prisma.liquidityEvent.groupBy({
        by: ['kind'],
        where: { pool: { networkId: network, dexId } },
        _count: { _all: true },
        _min: { blockTimestamp: true },
        _max: { blockTimestamp: true },
      });
      const total = kinds.reduce((s, k) => s + k._count._all, 0);
      const byKind = kinds.map((k) => `${k.kind}=${k._count._all}`).join(', ') || 'none';
      const minTs = kinds.map((k) => k._min.blockTimestamp).filter(Boolean).sort()[0];
      const maxTs = kinds.map((k) => k._max.blockTimestamp).filter(Boolean).sort().at(-1);
      check(
        S1,
        `${dexId}: real LP events persisted`,
        total > 0,
        `${total} events (${byKind})${minTs ? `, ${minTs.toISOString()} → ${maxTs?.toISOString()}` : ''}`,
      );
    }

    // ── 1b. Live cursor pagination ─────────────────────────────────────────
    const S1b = '1b. Event cursor pagination';
    {
      const top = (
        await prisma.$queryRaw<Array<{ address: string; dex_id: string; n: bigint }>>`
          SELECT p.address, p.dex_id, COUNT(*)::bigint n FROM pools p
          JOIN liquidity_events e ON e.pool_id = p.id
          WHERE p.network_id = ${network}
          GROUP BY p.address, p.dex_id ORDER BY n DESC LIMIT 1`
      )[0];
      if (!top || Number(top.n) < 6) {
        note(S1b, 'cursor pagination', 'no pool with enough events to force multiple pages');
      } else {
        const perPage = Math.max(2, Math.ceil(Number(top.n) / 4));
        // Walk CoinGecko's cursor chain directly.
        const seenIds = new Set<string>();
        const seenCursors = new Set<string>();
        let cursor: string | undefined;
        let pages = 0;
        let overlaps = 0;
        let cycle = false;
        do {
          const res = await cg.getLiquidityEvents(top.address, { perPage, cursor }, network);
          pages += 1;
          for (const r of res.data) {
            if (seenIds.has(r.id)) overlaps += 1;
            seenIds.add(r.id);
          }
          const next = extractNextCursor(res.meta, res.links);
          if (next && seenCursors.has(next)) { cycle = true; break; }
          if (next) seenCursors.add(next);
          cursor = next ?? undefined;
        } while (cursor && pages < 20);
        const full = await cg.getLiquidityEvents(top.address, { perPage: 50 }, network);
        check(
          S1b,
          `${top.dex_id} ${short(top.address)}: CoinGecko cursor chain covers full history`,
          pages > 1 && overlaps === 0 && !cycle && !cursor && seenIds.size === full.data.length,
          `perPage=${perPage} pages=${pages} events=${seenIds.size} singlePage=${full.data.length} overlaps=${overlaps} cycle=${cycle}`,
        );

        // Same walk through the sync service, from scratch: every page must be
        // persisted, the cursor cleared at the end, and nothing re-inserted.
        const r = await eventSync.syncPoolEvents(network, top.address, {
          perPage,
          maxPages: 20,
          resumeFromCheckpoint: false,
        });
        const state = await prisma.syncState.findUnique({
          where: { resourceKey: `pool-events:${network}:${top.address}` },
        });
        const dbCount = await prisma.liquidityEvent.count({
          where: { pool: { networkId: network, address: top.address } },
        });
        check(
          S1b,
          `${top.dex_id} ${short(top.address)}: sync service paginates and stores every page`,
          r.status === 'succeeded' && r.completedFullHistory && r.pagesFetched > 1 &&
            state?.nextCursor === null && r.eventsInserted === 0 &&
            r.duplicatesSkipped === r.eventsFetched && dbCount >= r.eventsFetched,
          `pages=${r.pagesFetched} fetched=${r.eventsFetched} inserted=${r.eventsInserted} dupSkipped=${r.duplicatesSkipped} cursorAfter=${state?.nextCursor ?? 'null'} dbRows=${dbCount}`,
        );
      }
    }

    // ── 2. Persisted vs CoinGecko ──────────────────────────────────────────
    const S2 = '2. PostgreSQL vs CoinGecko';
    for (const dexId of dexIds) {
      const address = (
        await prisma.$queryRaw<Array<{ address: string }>>`
          SELECT p.address FROM pools p JOIN liquidity_events e ON e.pool_id = p.id
          WHERE p.network_id = ${network} AND p.dex_id = ${dexId}
          GROUP BY p.address ORDER BY COUNT(*) DESC LIMIT 1`
      )[0]?.address;
      if (!address) {
        note(S2, `${dexId}: events comparison`, 'no pool with persisted events to compare');
        continue;
      }
      const pool = await prisma.pool.findUniqueOrThrow({
        where: { networkId_address: { networkId: network, address } },
      });
      const live = await cg.getLiquidityEvents(address, { perPage: 50 }, network);
      const mapped = live.data
        .map((r) => mapCoinGeckoLiquidityEvent(address, r))
        .filter((e): e is NonNullable<typeof e> => e !== null);
      const dbRows = await prisma.liquidityEvent.findMany({
        where: { eventFingerprint: { in: mapped.map((e) => e.eventFingerprint) } },
      });
      const byFp = new Map(dbRows.map((r) => [r.eventFingerprint, r]));
      const missing = mapped.filter((e) => !byFp.has(e.eventFingerprint));
      const fieldMismatches: string[] = [];
      for (const e of mapped) {
        const row = byFp.get(e.eventFingerprint);
        if (!row) continue;
        const diffs: string[] = [];
        if (row.poolId !== pool.id) diffs.push('pool');
        if (row.txHash !== e.txHash) diffs.push('txHash');
        if (row.kind !== e.kind) diffs.push('kind');
        if (row.blockTimestamp.getTime() !== e.blockTimestamp.getTime()) diffs.push('blockTimestamp');
        if (!decEq(row.baseTokenAmount, e.baseTokenAmount)) diffs.push('baseTokenAmount');
        if (!decEq(row.quoteTokenAmount, e.quoteTokenAmount)) diffs.push('quoteTokenAmount');
        if (!decEq(row.volumeInUsd, e.volumeInUsd)) diffs.push('volumeInUsd');
        if (diffs.length) fieldMismatches.push(`${e.txHash?.slice(0, 8) ?? '?'}:${diffs.join('/')}`);
      }
      // Events newer than the sync we just ran may legitimately be missing.
      const unexplainedMissing = missing.filter((e) => e.blockTimestamp < startedAt);
      check(
        S2,
        `${dexId} ${short(address)}: events match CoinGecko`,
        unexplainedMissing.length === 0 && fieldMismatches.length === 0,
        `api=${mapped.length} matched=${mapped.length - missing.length} missing=${missing.length} (pre-run ${unexplainedMissing.length}) fieldMismatches=${fieldMismatches.length}${fieldMismatches.length ? ` [${fieldMismatches.slice(0, 3).join(', ')}]` : ''}`,
      );

      const detail = await cg.getPoolDetail(address, network);
      const attrs = detail.data.attributes as Record<string, unknown>;
      const rel = detail.data.relationships as
        | Record<string, { data?: { id?: string } }>
        | undefined;
      const apiDex = rel?.dex?.data?.id;
      const apiCreated = typeof attrs.pool_created_at === 'string' ? new Date(attrs.pool_created_at) : null;
      const metaDiffs: string[] = [];
      if (apiDex && apiDex !== pool.dexId) metaDiffs.push(`dex ${pool.dexId}≠${apiDex}`);
      if (apiCreated && pool.poolCreatedAt && apiCreated.getTime() !== pool.poolCreatedAt.getTime())
        metaDiffs.push('poolCreatedAt');
      check(
        S2,
        `${dexId} ${short(address)}: pool metadata matches CoinGecko`,
        metaDiffs.length === 0,
        metaDiffs.length ? metaDiffs.join('; ') : `dex=${pool.dexId}, created=${pool.poolCreatedAt?.toISOString() ?? 'n/a'}`,
      );
    }

    // Closed daily candles: compare every candle the DB holds that CoinGecko also returns.
    const todayUtc = new Date(Date.UTC(startedAt.getUTCFullYear(), startedAt.getUTCMonth(), startedAt.getUTCDate()));
    const candlePools = await prisma.$queryRaw<Array<{ address: string; dex_id: string; n: bigint }>>`
      SELECT DISTINCT ON (p.dex_id) p.address, p.dex_id, COUNT(*) OVER (PARTITION BY p.id) AS n
      FROM pools p JOIN pool_ohlcv_candles c ON c.pool_id = p.id
      WHERE p.network_id = ${network} AND c.timeframe = 'day'
      ORDER BY p.dex_id, n DESC`;
    for (const cp of candlePools) {
      const live = await cg.getPoolOhlcv(
        cp.address,
        { timeframe: 'day', aggregate: 1, limit: 1000, currency: 'usd' },
        network,
      );
      const apiCandles = mapCoinGeckoOhlcvCandles('day', live.data.attributes.ohlcv_list);
      const dbCandles = await prisma.poolOhlcvCandle.findMany({
        where: { pool: { networkId: network, address: cp.address }, timeframe: 'day' },
        orderBy: { candleTime: 'asc' },
      });
      const apiByTime = new Map(apiCandles.map((c) => [c.candleTime.getTime(), c]));
      let compared = 0;
      let forming = 0;
      const mismatched: string[] = [];
      const storedOpen: string[] = [];
      let floatNoise = 0;
      const lastOhlcvSync =
        (
          await prisma.syncState.findUnique({
            where: { resourceKey: `pool-ohlcv:${network}:${cp.address}:day` },
            select: { lastSuccessfulAt: true },
          })
        )?.lastSuccessfulAt ?? null;
      const notInApi: string[] = [];
      for (const row of dbCandles) {
        const api = apiByTime.get(row.candleTime.getTime());
        if (!api) {
          notInApi.push(row.candleTime.toISOString().slice(0, 10));
          continue;
        }
        if (row.candleTime >= todayUtc) {
          forming += 1; // still-open candle; values move until UTC midnight
          continue;
        }
        compared += 1;
        const diffs = (['openUsd', 'highUsd', 'lowUsd', 'closeUsd', 'volumeUsd'] as const).filter(
          (f) => !decEq(row[f], api[f]),
        );
        if (!diffs.length) continue;
        if (diffs.every((f) => withinFloatNoise(row[f], api[f]))) {
          floatNoise += 1;
          continue;
        }
        // A candle last written before its day closed holds intraday values;
        // the next sync's head catch-up overwrites it. That is staleness, not corruption.
        const storedWhileOpen =
          lastOhlcvSync !== null &&
          row.candleTime.getTime() + 86_400_000 > lastOhlcvSync.getTime();
        (storedWhileOpen ? storedOpen : mismatched).push(
          `${row.candleTime.toISOString().slice(0, 10)}:${diffs.join('/')}`,
        );
      }
      const dbTimes = new Set(dbCandles.map((c) => c.candleTime.getTime()));
      const dbMin = dbCandles[0]?.candleTime.getTime() ?? 0;
      const dbMax = dbCandles.at(-1)?.candleTime.getTime() ?? 0;
      const gaps = apiCandles.filter((c) => {
        const t = c.candleTime.getTime();
        return t > dbMin && t < dbMax && !dbTimes.has(t);
      }).length;
      const newer = apiCandles.filter((c) => c.candleTime.getTime() > dbMax).length;
      check(
        S2,
        `${cp.dex_id} ${short(cp.address)}: closed daily candles match CoinGecko`,
        mismatched.length === 0 && gaps === 0,
        `db=${dbCandles.length} api=${apiCandles.length} compared=${compared} mismatched=${mismatched.length}${mismatched.length ? ` [${mismatched.slice(0, 3).join(', ')}]` : ''} storedWhileOpen=${storedOpen.length} upstreamFloatNoise=${floatNoise} forming=${forming} gapsInsideDbRange=${gaps} apiNewerThanDb=${newer} dbNotInApi=${notInApi.length}`,
      );
    }

    // ── 3. Persisted vs PoolTrace REST ─────────────────────────────────────
    const S3 = '3. PostgreSQL vs PoolTrace API';
    for (const [dexId, addresses] of eventPoolsByDex) {
      const address = addresses[0];
      if (!address) continue;
      const res = await fetch(`${baseUrl}/api/v1/pools/${network}/${address}/events?limit=100`);
      const body = PoolEventsResponseSchema.safeParse(await res.json());
      if (!res.ok || !body.success) {
        check(S3, `${dexId} ${short(address)}: GET /events`, false, `HTTP ${res.status}, schemaValid=${body.success}`);
        continue;
      }
      const dbRows = await prisma.liquidityEvent.findMany({
        where: { pool: { networkId: network, address } },
        orderBy: { blockTimestamp: 'desc' },
      });
      const dbById = new Map(dbRows.map((r) => [r.id, r]));
      const diffs: string[] = [];
      for (const dto of body.data.data) {
        const row = dbById.get(dto.id);
        if (!row) { diffs.push(`${dto.id.slice(0, 8)}:not-in-db`); continue; }
        if (row.eventFingerprint !== dto.eventFingerprint || row.kind !== dto.kind ||
          row.blockTimestamp.toISOString() !== dto.blockTimestamp ||
          !decEq(row.baseTokenAmount, dto.baseTokenAmount) || !decEq(row.quoteTokenAmount, dto.quoteTokenAmount) ||
          !decEq(row.volumeInUsd, dto.volumeInUsd))
          diffs.push(dto.id.slice(0, 8));
      }
      const totalOk = body.data.totals.eventCount === dbRows.length;
      check(
        S3,
        `${dexId} ${short(address)}: GET /events matches DB`,
        diffs.length === 0 && totalOk && body.data.data.length === Math.min(100, dbRows.length),
        `api=${body.data.data.length} db=${dbRows.length} totals.eventCount=${body.data.totals.eventCount} diffs=${diffs.length}`,
      );
    }
    for (const cp of candlePools) {
      const res = await fetch(`${baseUrl}/api/v1/pools/${network}/${cp.address}/ohlcv?timeframe=day&limit=1000`);
      const body = PoolOhlcvResponseSchema.safeParse(await res.json());
      if (!res.ok || !body.success) {
        check(S3, `${cp.dex_id} ${short(cp.address)}: GET /ohlcv`, false, `HTTP ${res.status}, schemaValid=${body.success}`);
        continue;
      }
      const dbRows = await prisma.poolOhlcvCandle.findMany({
        where: { pool: { networkId: network, address: cp.address }, timeframe: 'day' },
        orderBy: { candleTime: 'asc' },
      });
      const diffs = dbRows.filter((row, i) => {
        const dto = body.data.data[i];
        return !dto || dto.candleTime !== row.candleTime.toISOString() ||
          !decEq(row.openUsd, dto.openUsd) || !decEq(row.highUsd, dto.highUsd) ||
          !decEq(row.lowUsd, dto.lowUsd) || !decEq(row.closeUsd, dto.closeUsd) ||
          !decEq(row.volumeUsd, dto.volumeUsd);
      }).length;
      check(
        S3,
        `${cp.dex_id} ${short(cp.address)}: GET /ohlcv matches DB`,
        diffs === 0 && body.data.data.length === dbRows.length,
        `api=${body.data.data.length} db=${dbRows.length} diffs=${diffs} order=ascending`,
      );
    }
    {
      const res = await fetch(`${baseUrl}/api/v1/pools/${network}/NotARealPoolAddress1111111111111111111111/events`);
      check(S3, 'unknown pool returns 404 envelope', res.status === 404, `HTTP ${res.status}`);
    }

    // ── 4. Live failure paths ──────────────────────────────────────────────
    const S4 = '4. Failures & empty results';
    // A syntactically valid Solana address that is not a pool.
    const fakePool = 'So11111111111111111111111111111111111111112';
    {
      const before = cg.getTotalRequests();
      try {
        await cg.getPoolOhlcv(fakePool, { timeframe: 'day', limit: 5 }, network);
        check(S4, 'non-existent pool → 404, not retried', false, 'request unexpectedly succeeded');
      } catch (error) {
        const e = error as CoinGeckoApiError;
        const attempts = cg.getTotalRequests() - before;
        check(
          S4,
          'non-existent pool → 404, not retried',
          e instanceof CoinGeckoApiError && e.statusCode === 404 && !e.retryable && attempts === 1,
          `status=${e.statusCode} retryable=${e.retryable} attempts=${attempts} msg="${e.message}"`,
        );
      }
    }
    {
      const badConfig = Object.assign(Object.create(Object.getPrototypeOf(cgConfig)), cgConfig, {
        apiKey: 'CG-invalid-verification-key',
        maxRetries: 2,
      }) as CoinGeckoConfig;
      const badClient = new CoinGeckoClient(badConfig);
      try {
        await badClient.getPoolOhlcv(fakePool, { timeframe: 'day', limit: 1 }, network);
        check(S4, 'invalid API key → 401/403, not retried, key not leaked', false, 'request unexpectedly succeeded');
      } catch (error) {
        const e = error as CoinGeckoApiError;
        const leaked = e.message.includes('CG-invalid-verification-key') || e.message.includes(cgConfig.apiKey);
        check(
          S4,
          'invalid API key → 401/403, not retried, key not leaked',
          [401, 403].includes(e.statusCode) && !e.retryable && badClient.getTotalRequests() === 1 && !leaked,
          `status=${e.statusCode} retryable=${e.retryable} attempts=${badClient.getTotalRequests()} keyInMessage=${leaked}`,
        );
      }
    }
    {
      const anyPool = candlePools[0]?.address ?? eventPoolsByDex.values().next().value?.[0];
      if (anyPool) {
        const res = await cg.getPoolOhlcv(
          anyPool,
          { timeframe: 'day', limit: 10, beforeTimestamp: Math.floor(Date.UTC(2020, 0, 1) / 1000) },
          network,
        );
        check(
          S4,
          'OHLCV before pool existed → HTTP 200 with empty list',
          res.data.attributes.ohlcv_list.length === 0,
          `candles=${res.data.attributes.ohlcv_list.length}`,
        );
      }
    }
    {
      // Sync one supported-DEX pool that has never had events, to exercise a
      // live HTTP 200 with zero results.
      const quiet = await prisma.pool.findFirst({
        where: {
          networkId: network,
          dexId: { in: dexIds },
          liquidityEvents: { none: {} },
          poolCreatedAt: { lt: new Date(Date.now() - 6 * 60 * 60 * 1000) },
        },
        orderBy: { poolCreatedAt: 'asc' },
        select: { address: true },
      });
      if (quiet) {
        try {
          syncResults.push(
            await eventSync.syncPoolEvents(network, quiet.address, { perPage: 50, maxPages: 1 }),
          );
        } catch (error) {
          check(S4, `quiet pool ${short(quiet.address)} event sync`, false, String(error));
        }
      }
      const empties = syncResults.filter((r) => r.resultKind === 'empty');
      if (empties.length) {
        check(
          S4,
          'empty event sync recorded as succeeded/empty (not failed)',
          empties.every((r) => r.status === 'succeeded'),
          `${empties.length} pool(s) returned zero events: ${empties.map((r) => short(r.poolAddress)).join(', ')}`,
        );
      } else {
        note(S4, 'empty event sync', 'every sampled pool had events this run; empty path covered by unit tests');
      }
    }
    {
      // End-to-end: a sync against a pool CoinGecko does not know must leave a
      // failed sync_run with HTTP_404 and keep the error on sync_states.
      const dexId = dexIds[0]!;
      const tmp = await prisma.pool.create({
        data: { networkId: network, address: fakePool, dexId, name: 'VERIFY-TMP', rawPayload: { verification: true } },
      });
      const resourceKey = `pool-ohlcv:${network}:${fakePool}:day`;
      try {
        let threw = false;
        try {
          await ohlcvSync.syncDailyOhlcv(network, fakePool, { maxPages: 1 });
        } catch {
          threw = true;
        }
        const state = await prisma.syncState.findUnique({
          where: { resourceKey },
          include: { runs: { orderBy: { startedAt: 'desc' }, take: 1 } },
        });
        const run = state?.runs[0];
        check(
          S4,
          'failed sync persists failed run + error code',
          threw && run?.status === 'failed' && run.errorCode === 'HTTP_404' && state?.lastErrorCode === 'HTTP_404' && state.lastSuccessfulAt === null,
          `threw=${threw} run.status=${run?.status} run.errorCode=${run?.errorCode} state.lastErrorCode=${state?.lastErrorCode}`,
        );
      } finally {
        await prisma.syncState.deleteMany({ where: { resourceKey } });
        await prisma.pool.delete({ where: { id: tmp.id } });
      }
    }

    // ── 5. Timestamps & decimal precision (direct SQL) ─────────────────────
    const S5p = '5. Timestamps & decimal precision';
    {
      const cols = await prisma.$queryRaw<
        Array<{ table_name: string; column_name: string; data_type: string; numeric_precision: number | null; numeric_scale: number | null; datetime_precision: number | null }>
      >`
        SELECT table_name, column_name, data_type, numeric_precision, numeric_scale, datetime_precision
        FROM information_schema.columns
        WHERE table_name IN ('liquidity_events', 'pool_ohlcv_candles', 'pool_snapshots')
          AND data_type IN ('numeric', 'timestamp with time zone')`;
      const bounded = cols.filter((c) => c.data_type === 'numeric' && (c.numeric_precision !== null || c.numeric_scale !== null));
      const tsCols = cols.filter((c) => c.data_type === 'timestamp with time zone');
      check(
        S5p,
        'columns use unconstrained NUMERIC and TIMESTAMPTZ',
        bounded.length === 0 && tsCols.length > 0,
        `${cols.length - tsCols.length} numeric columns, ${bounded.length} with precision/scale limits; ${tsCols.length} timestamptz columns`,
      );

      // Every stored event value equals the raw upstream string, exactly.
      const ev = (
        await prisma.$queryRaw<Array<{ total: bigint; bad_ts: bigint; bad_num: bigint; max_digits: number | null }>>`
          SELECT COUNT(*)::bigint total,
            COUNT(*) FILTER (WHERE block_timestamp <> (raw_payload->'attributes'->>'block_timestamp')::timestamptz)::bigint bad_ts,
            COUNT(*) FILTER (WHERE
              base_token_amount  IS DISTINCT FROM (raw_payload->'attributes'->>'base_token_amount')::numeric OR
              quote_token_amount IS DISTINCT FROM (raw_payload->'attributes'->>'quote_token_amount')::numeric OR
              volume_in_usd      IS DISTINCT FROM (raw_payload->'attributes'->>'volume_in_usd')::numeric OR
              base_token_price_usd  IS DISTINCT FROM (raw_payload->'attributes'->>'base_token_price_in_usd')::numeric OR
              quote_token_price_usd IS DISTINCT FROM (raw_payload->'attributes'->>'quote_token_price_in_usd')::numeric
            )::bigint bad_num,
            MAX(length(regexp_replace(volume_in_usd::text, '[^0-9]', '', 'g'))) max_digits
          FROM liquidity_events`
      )[0]!;
      check(
        S5p,
        'event timestamps and decimals equal the raw CoinGecko strings',
        Number(ev.bad_ts) === 0 && Number(ev.bad_num) === 0 && Number(ev.total) > 0,
        `${ev.total} events; timestamp mismatches=${ev.bad_ts}; decimal mismatches=${ev.bad_num}; longest stored volume_in_usd=${ev.max_digits} digits`,
      );

      // Candles: CoinGecko sends JSON numbers; stored values must equal them.
      const cd = (
        await prisma.$queryRaw<Array<{ total: bigint; bad_ts: bigint; bad_num: bigint; not_midnight: bigint }>>`
          SELECT COUNT(*)::bigint total,
            COUNT(*) FILTER (WHERE candle_time <> to_timestamp((raw_payload->>0)::bigint))::bigint bad_ts,
            COUNT(*) FILTER (WHERE
              open_usd   <> (raw_payload->>1)::numeric OR high_usd <> (raw_payload->>2)::numeric OR
              low_usd    <> (raw_payload->>3)::numeric OR close_usd <> (raw_payload->>4)::numeric OR
              volume_usd <> (raw_payload->>5)::numeric
            )::bigint bad_num,
            COUNT(*) FILTER (WHERE timeframe = 'day' AND candle_time <> date_trunc('day', candle_time AT TIME ZONE 'UTC') AT TIME ZONE 'UTC')::bigint not_midnight
          FROM pool_ohlcv_candles WHERE raw_payload IS NOT NULL`
      )[0]!;
      check(
        S5p,
        'candle timestamps and OHLCV values equal the raw CoinGecko values',
        Number(cd.bad_ts) === 0 && Number(cd.bad_num) === 0 && Number(cd.not_midnight) === 0 && Number(cd.total) > 0,
        `${cd.total} candles; timestamp mismatches=${cd.bad_ts}; value mismatches=${cd.bad_num}; daily candles not at 00:00 UTC=${cd.not_midnight}`,
      );

      // End-to-end oracle: CoinGecko's raw response text, read without any
      // float parsing, against the stored NUMERIC columns.
      const oraclePool = candlePools[0];
      if (oraclePool) {
        const res = await fetch(
          `${cgConfig.baseUrl}/onchain/networks/${network}/pools/${oraclePool.address}/ohlcv/day?limit=1000&currency=usd`,
          { headers: { Accept: 'application/json', 'x-cg-pro-api-key': cgConfig.apiKey } },
        );
        const text = await res.text();
        const listText = /"ohlcv_list":\[(.*?)\]\]/s.exec(text)?.[1] ?? '';
        const rows = [...(listText + ']').matchAll(/\[([^\[\]]+)\]/g)].map((m) => m[1]!.split(',').map((t) => t.trim()));
        const db = await prisma.poolOhlcvCandle.findMany({
          where: { pool: { networkId: network, address: oraclePool.address }, timeframe: 'day' },
        });
        const dbByTs = new Map(db.map((c) => [Math.floor(c.candleTime.getTime() / 1000), c]));
        let compared = 0;
        let exact = 0;
        let noise = 0;
        const off: string[] = [];
        for (const [ts, o, h, l, c, v] of rows) {
          const row = dbByTs.get(Number(ts));
          if (!row || row.candleTime >= todayUtc) continue; // skip still-open candle
          compared += 1;
          const pairs: Array<[string, Prisma.Decimal, string | undefined]> = [
            ['open', row.openUsd, o], ['high', row.highUsd, h], ['low', row.lowUsd, l],
            ['close', row.closeUsd, c], ['volume', row.volumeUsd, v],
          ];
          for (const [name, stored, raw] of pairs) {
            if (raw && stored.equals(new Prisma.Decimal(raw))) exact += 1;
            else if (raw && withinFloatNoise(stored, raw)) noise += 1;
            else off.push(`${ts}:${name}=${stored.toString()} vs ${raw}`);
          }
        }
        check(
          S5p,
          `${oraclePool.dex_id} ${short(oraclePool.address)}: stored candles equal CoinGecko's raw response text`,
          res.ok && compared > 0 && off.length === 0,
          `HTTP ${res.status}; ${compared * 5} values from ${compared} closed candles: exact=${exact}, upstream float noise (≤1e-14 rel)=${noise}, mismatches=${off.length}${off.length ? ` [${off.slice(0, 3).join(', ')}]` : ''}; e.g. raw "${rows[1]?.[1] ?? '?'}"`,
        );
      }

      const sample = (
        await prisma.$queryRaw<Array<{ block_timestamp: Date; raw_ts: string; volume_in_usd: string; raw_vol: string }>>`
          SELECT block_timestamp, raw_payload->'attributes'->>'block_timestamp' raw_ts,
                 volume_in_usd::text volume_in_usd, raw_payload->'attributes'->>'volume_in_usd' raw_vol
          FROM liquidity_events WHERE volume_in_usd IS NOT NULL
          ORDER BY length(volume_in_usd::text) DESC LIMIT 1`
      )[0];
      if (sample) {
        note(
          S5p,
          'example (longest stored value)',
          `raw ${sample.raw_ts} → stored ${sample.block_timestamp.toISOString()}; raw volume ${sample.raw_vol} → stored ${sample.volume_in_usd}`,
        );
      }
    }

    // ── 6. Counts & sync status ────────────────────────────────────────────
    const S5 = '6. Counts & sync status';
    const dupEvents = await prisma.$queryRaw<Array<{ n: bigint }>>`
      SELECT COUNT(*)::bigint n FROM (SELECT 1 FROM liquidity_events GROUP BY event_fingerprint HAVING COUNT(*) > 1) d`;
    const dupCandles = await prisma.$queryRaw<Array<{ n: bigint }>>`
      SELECT COUNT(*)::bigint n FROM (SELECT 1 FROM pool_ohlcv_candles GROUP BY pool_id, timeframe, candle_time HAVING COUNT(*) > 1) d`;
    const dupSnapshots = await prisma.$queryRaw<Array<{ n: bigint }>>`
      SELECT COUNT(*)::bigint n FROM (SELECT 1 FROM pool_snapshots GROUP BY pool_id, observed_at HAVING COUNT(*) > 1) d`;
    const dupTotal = Number(dupEvents[0]!.n) + Number(dupCandles[0]!.n) + Number(dupSnapshots[0]!.n);
    check(S5, 'no duplicate natural keys', dupTotal === 0,
      `events=${dupEvents[0]!.n} candles=${dupCandles[0]!.n} snapshots=${dupSnapshots[0]!.n}`);

    // Live: re-ingesting candles that are already stored must not add rows.
    const repeatPool = candlePools[0];
    if (repeatPool) {
      const where = { pool: { networkId: network, address: repeatPool.address }, timeframe: 'day' };
      const before = await prisma.poolOhlcvCandle.count({ where });
      const runs = [
        await ohlcvSync.syncDailyOhlcv(network, repeatPool.address, { maxPages: 2 }),
        await ohlcvSync.syncDailyOhlcv(network, repeatPool.address, { maxPages: 2 }),
      ];
      const after = await prisma.poolOhlcvCandle.count({ where });
      // A new UTC day between runs may legitimately add exactly one candle.
      check(
        S5,
        `${repeatPool.dex_id} ${short(repeatPool.address)}: repeated candle ingestion adds no rows`,
        runs.every((r) => r.status === 'succeeded') && after - before <= 1 && runs[1]!.candlesUpserted > 0,
        `rows before=${before} after=${after}; runs: ${runs.map((r) => `${r.mode}/${r.resultKind} upserted=${r.candlesUpserted}`).join(', ')}`,
      );
    }

    // Every stage must record an outcome on each run since outcome tracking began.
    const trackedSince =
      (
        await prisma.$queryRaw<Array<{ t: Date | null }>>`
          SELECT MAX(finished_at) t FROM _prisma_migrations WHERE migration_name LIKE '%sync_run_outcomes'`
      )[0]?.t ?? startedAt;
    const outcomeCols = await prisma.$queryRaw<Array<{ stage: string; kinds: string; untracked: bigint; runs: bigint }>>`
      SELECT split_part(st.resource_key, ':', 1) stage,
        string_agg(DISTINCT r.result_kind, ', ' ORDER BY r.result_kind) kinds,
        COUNT(*) FILTER (WHERE r.result_kind IS NULL AND r.status <> 'running')::bigint untracked,
        COUNT(*)::bigint runs
      FROM sync_runs r JOIN sync_states st ON st.id = r.sync_state_id
      WHERE r.started_at >= ${trackedSince}
      GROUP BY 1 ORDER BY 1`;
    const untracked = outcomeCols.reduce((s, r) => s + Number(r.untracked), 0);
    check(
      S5,
      'every run since outcome tracking recorded populated/empty/partial/failed/skipped',
      untracked === 0 && outcomeCols.length > 0,
      outcomeCols.map((r) => `${r.stage}: ${r.runs} run(s) → ${r.kinds ?? 'none'}`).join('; ') + `; untracked=${untracked}`,
    );

    const stuck = await prisma.syncRun.count({
      where: { status: 'running', startedAt: { lt: new Date(Date.now() - 60 * 60 * 1000) } },
    });
    check(S5, 'no sync runs stuck in "running" > 1h', stuck === 0, `${stuck} stuck`);

    const summary = await syncTracking.getSyncStatusSummary(1);
    const tables = await prisma.$queryRaw<Array<{ t: string; n: bigint }>>`
      SELECT 'dexes' t, COUNT(*)::bigint n FROM dexes UNION ALL
      SELECT 'pools', COUNT(*) FROM pools UNION ALL
      SELECT 'tokens', COUNT(*) FROM tokens UNION ALL
      SELECT 'pool_snapshots', COUNT(*) FROM pool_snapshots UNION ALL
      SELECT 'liquidity_events', COUNT(*) FROM liquidity_events UNION ALL
      SELECT 'pool_ohlcv_candles', COUNT(*) FROM pool_ohlcv_candles UNION ALL
      SELECT 'sync_states', COUNT(*) FROM sync_states UNION ALL
      SELECT 'sync_runs', COUNT(*) FROM sync_runs`;
    const perDex = await prisma.$queryRaw<
      Array<{ dex_id: string; pools: bigint; snap_pools: bigint; event_pools: bigint; adds: bigint; removes: bigint; candle_pools: bigint; candles: bigint }>
    >`
      SELECT p.dex_id,
        COUNT(DISTINCT p.id) pools,
        COUNT(DISTINCT s.pool_id) snap_pools,
        COUNT(DISTINCT e.pool_id) event_pools,
        (SELECT COUNT(*) FROM liquidity_events e2 JOIN pools p2 ON p2.id = e2.pool_id WHERE p2.dex_id = p.dex_id AND e2.kind = 'add') adds,
        (SELECT COUNT(*) FROM liquidity_events e2 JOIN pools p2 ON p2.id = e2.pool_id WHERE p2.dex_id = p.dex_id AND e2.kind = 'remove') removes,
        COUNT(DISTINCT c.pool_id) candle_pools,
        (SELECT COUNT(*) FROM pool_ohlcv_candles c2 JOIN pools p2 ON p2.id = c2.pool_id WHERE p2.dex_id = p.dex_id) candles
      FROM pools p
      LEFT JOIN pool_snapshots s ON s.pool_id = p.id
      LEFT JOIN liquidity_events e ON e.pool_id = p.id
      LEFT JOIN pool_ohlcv_candles c ON c.pool_id = p.id
      WHERE p.network_id = ${network}
      GROUP BY p.dex_id ORDER BY pools DESC`;
    const runStatus = await prisma.$queryRaw<Array<{ kind: string; status: string; n: bigint; reqs: bigint | null }>>`
      SELECT split_part(st.resource_key, ':', 1) kind,
        r.status::text || COALESCE(' / ' || r.result_kind, '') status,
        COUNT(*)::bigint n, SUM(r.api_requests)::bigint reqs
      FROM sync_runs r JOIN sync_states st ON st.id = r.sync_state_id
      GROUP BY 1, 2 ORDER BY 1, 2`;
    const erroring = await prisma.syncState.findMany({
      where: { lastErrorCode: { not: null } },
      select: { resourceKey: true, lastErrorCode: true, lastErrorMessage: true, lastSuccessfulAt: true },
      take: 20,
    });
    const pendingCursors = await prisma.syncState.count({ where: { nextCursor: { not: null } } });
    const neverRun = await prisma.syncState.findMany({
      where: { runs: { none: {} } },
      select: { resourceKey: true },
    });
    if (neverRun.length) {
      note(
        S5,
        'registered resources that have never run',
        `${neverRun.length}: ${neverRun.map((r) => r.resourceKey).join(', ')} (not counted as healthy/failed/partial in the sync summary)`,
      );
    }

    // ── Report ────────────────────────────────────────────────────────────
    const finishedAt = new Date();
    const passed = checks.filter((c) => c.pass).length;
    const failed = checks.length - passed;
    const cgRequests = cg.getTotalRequests() - requestsAtStart + 1; // +1 invalid-key client

    const md: string[] = [];
    md.push('# Ingestion verification report', '');
    md.push(`Generated by \`pnpm verify:ingestion\` on ${finishedAt.toISOString()} (${((finishedAt.getTime() - startedAt.getTime()) / 1000).toFixed(1)}s).`);
    md.push(`Network \`${network}\`, DEXs: ${dexIds.map((d) => `\`${d}\``).join(', ')}. CoinGecko requests used: ${cgRequests}.`, '');
    md.push(`**Result: ${failed === 0 ? 'all checks passed' : `${failed} check(s) failed`}** (${passed}/${checks.length}).`, '');

    // December 7 milestone: map each acceptance criterion to the checks that prove it.
    const real = checks.filter((c) => !c.name.startsWith('ℹ'));
    const bySection = (prefix: string) => real.filter((c) => c.section.startsWith(prefix));
    const byName = (...parts: string[]) => real.filter((c) => parts.some((p) => c.name.includes(p)));
    const criteria: Array<[string, Check[], string]> = [
      ['Liquidity events are fetched and stored for both supported DEXs', bySection('1. Real LP events'), '§1, §2'],
      ['Cursor pagination is working', bySection('1b.'), '§1b'],
      ['Duplicate event insertion is prevented', [...bySection('1b.'), ...byName('live event sync', 'no duplicate natural keys')], '§1, §1b, §6'],
      ['OHLCV candles are stored for selected pools', byName('closed daily candles', 'GET /ohlcv'), '§2, §3'],
      ['Repeated candle ingestion produces no duplicates', byName('repeated candle ingestion', 'no duplicate natural keys'), '§6'],
      ['Historical timestamps and decimal precision are preserved', bySection('5.'), '§5'],
      ['Every ingestion stage reports success, empty, skipped or failed', [...bySection('4.'), ...byName('recorded populated/empty')], '§4, §6'],
      ['Data can be queried directly from PostgreSQL', [...bySection('5.'), ...byName('no duplicate natural keys', 'recorded populated/empty')], '§5, §6, docs/sql/ingestion-queries.sql'],
    ];
    md.push('## December 7 acceptance criteria', '', '| | Criterion | Checks | Evidence |', '|---|---|---:|---|');
    for (const [label, cs, where] of criteria) {
      const ok = cs.length > 0 && cs.every((c) => c.pass);
      md.push(`| ${ok ? '✅' : '❌'} | ${label} | ${cs.filter((c) => c.pass).length}/${cs.length} | ${where} |`);
      if (!ok) process.exitCode = 1;
    }
    md.push('');
    let lastSection = '';
    for (const c of checks) {
      if (c.section !== lastSection) {
        md.push('', `## ${c.section}`, '', '| | Check | Detail |', '|---|---|---|');
        lastSection = c.section;
      }
      const icon = c.name.startsWith('ℹ') ? 'ℹ️' : c.pass ? '✅' : '❌';
      md.push(`| ${icon} | ${c.name.replace(/^ℹ /, '')} | ${c.detail.replace(/\|/g, '\\|')} |`);
    }
    md.push('', '### Table counts', '', '| Table | Rows |', '|---|---:|');
    for (const t of tables) md.push(`| ${t.t} | ${t.n} |`);
    md.push('', '### Coverage by DEX', '', '| DEX | Pools | w/ snapshots | w/ events | adds | removes | w/ candles | candles |', '|---|---:|---:|---:|---:|---:|---:|---:|');
    for (const d of perDex) md.push(`| ${d.dex_id} | ${d.pools} | ${d.snap_pools} | ${d.event_pools} | ${d.adds} | ${d.removes} | ${d.candle_pools} | ${d.candles} |`);
    md.push('', '### Sync runs by resource type', '', '| Resource | Status / outcome | Runs | API requests |', '|---|---|---:|---:|');
    for (const r of runStatus) md.push(`| ${r.kind} | ${r.status} | ${r.n} | ${r.reqs ?? 0} |`);
    const ov = summary as unknown as Record<string, unknown>;
    const overview = Object.entries(ov)
      .filter(([, v]) => typeof v !== 'object' || v === null)
      .map(([k, v]) => `| ${k} | ${String(v)} |`);
    md.push('', '### Sync status summary (`GET /api/v1/health/sync`)', '', '| Field | Value |', '|---|---|', ...overview);
    md.push('', `Resources with a pending backfill cursor: ${pendingCursors}.`, '');
    if (erroring.length) {
      md.push('### Resources whose last run errored', '', '| Resource | Code | Message | Last success |', '|---|---|---|---|');
      for (const e of erroring) md.push(`| \`${e.resourceKey}\` | ${e.lastErrorCode} | ${(e.lastErrorMessage ?? '').replace(/\|/g, '\\|').slice(0, 120)} | ${e.lastSuccessfulAt?.toISOString() ?? 'never'} |`);
    } else {
      md.push('No sync resource is currently in an error state.');
    }
    md.push('', '### Covered by automated tests instead of live calls', '');
    md.push('- 429 with `Retry-After`, timeouts, and 5xx retry/exhaustion: `coingecko.client.spec.ts` (live rate limits cannot be triggered safely).');
    md.push('- Mid-pagination failures keeping the checkpoint and marking runs `partial`: `liquidity-event-sync.service.spec.ts`, `ohlcv-sync.service.spec.ts`.');
    md.push('- Repeated ingestion creating no duplicates: `ingestion-idempotency.integration.spec.ts`, `ohlcv-sync.persistence.integration.spec.ts`.', '');

    mkdirSync(dirname(reportPath), { recursive: true });
    writeFileSync(reportPath, md.join('\n'));
    console.log(`\n${passed}/${checks.length} checks passed. Report: ${reportPath}`);
    if (failed > 0) process.exitCode = 1;
  } finally {
    await app.close();
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
