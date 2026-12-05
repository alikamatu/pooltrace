import { Inject, Injectable } from '@nestjs/common';
import type {
  LpFlowBucket,
  MarketActivityQuery,
  MarketActivityResponse,
  PoolCreationBucket,
} from '@pooltrace/contracts';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../../common/database/prisma.service';
import { windowCoverage } from '../calculations/liquidity-flow';
import { AnalyticsRepository, type AnalyticsScope } from '../repositories/analytics.repository';
import { AnalyticsScopeService } from './analytics-scope.service';

const D = Prisma.Decimal.clone({ precision: 100 });
const DAY_MS = 86_400_000;

/** UTC calendar days from `start` to `end` inclusive, as YYYY-MM-DD. */
export function utcDays(start: Date, end: Date): string[] {
  const out: string[] = [];
  for (let t = start.getTime(); t <= end.getTime(); t += DAY_MS) {
    out.push(new Date(t).toISOString().slice(0, 10));
  }
  return out;
}

/** Midnight UTC of the day containing `d`. */
export function utcMidnight(d: Date): Date {
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
}

/**
 * Time series and feed behind the market overview charts: pools created per
 * day, LP additions vs removals per day, and the most recent pool activity.
 *
 * LP flow uses the same rules as GET /overview's net LP flow: only pools whose
 * LP-event history is fully ingested ('observed' window covered), valued at
 * the price-checked effective USD. Over a window covering the whole history
 * the daily buckets sum to the overview totals (to the cent per day).
 */
@Injectable()
export class MarketActivityService {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(AnalyticsRepository) private readonly repo: AnalyticsRepository,
    @Inject(AnalyticsScopeService) private readonly scope: AnalyticsScopeService,
  ) {}

  /** GET /analytics/market-activity */
  async getMarketActivity(query: MarketActivityQuery): Promise<MarketActivityResponse> {
    const asOf = await this.scope.resolveScope(query.network, undefined, query.asOf);
    const scope: AnalyticsScope = { network: query.network, asOf };
    const end = utcMidnight(asOf);
    const since = new Date(end.getTime() - (query.days - 1) * DAY_MS);
    const days = utcDays(since, end);

    const [pools, dexRows, creations, unknownCreation, lpRows, recent] = await Promise.all([
      this.repo.findPoolsWithLatestSnapshot(scope),
      this.prisma.dex.findMany({ where: { networkId: query.network }, select: { dexId: true, name: true, supportsLiquidityEvents: true } }),
      this.repo.findPoolCreationsByDay(scope, since),
      this.repo.countPoolsWithUnknownCreation(scope),
      this.repo.findLpEventsByPoolDay(scope, since),
      this.repo.findRecentActivity(scope, query.recentLimit),
    ]);

    const dexName = new Map(dexRows.map((d) => [d.dexId, d.name]));
    const trackedDexIds = [...new Set(pools.map((p) => p.dexId))].sort();
    const dexes = trackedDexIds.map((dexId) => ({ dexId, dexName: dexName.get(dexId) ?? dexId }));

    // Pool creation per day and DEX.
    const creationByDay = new Map<string, PoolCreationBucket>(
      days.map((date) => [date, { date, total: 0, byDex: Object.fromEntries(trackedDexIds.map((id) => [id, 0])) }]),
    );
    let poolsInWindow = 0;
    for (const row of creations) {
      const bucket = creationByDay.get(row.day);
      if (!bucket) continue;
      bucket.total += row.pools;
      bucket.byDex[row.dexId] = (bucket.byDex[row.dexId] ?? 0) + row.pools;
      poolsInWindow += row.pools;
    }

    // LP flow per day, covered pools only.
    const covered = new Set<string>();
    let uncoveredPools = 0;
    for (const pool of pools) {
      if (!pool.supportsLiquidityEvents) continue;
      if (windowCoverage(pool, 0, asOf).coverage === 'covered') covered.add(pool.poolId);
      else uncoveredPools += 1;
    }
    const flowAcc = new Map(
      days.map((date) => [date, { adds: new D(0), removes: new D(0), addCount: 0, removeCount: 0, unvalued: 0 }]),
    );
    for (const row of lpRows) {
      if (!covered.has(row.poolId)) continue;
      const acc = flowAcc.get(row.day);
      if (!acc) continue;
      if (row.kind === 'add') {
        acc.adds = acc.adds.plus(row.usd);
        acc.addCount += row.events;
      } else {
        acc.removes = acc.removes.plus(row.usd);
        acc.removeCount += row.events;
      }
      acc.unvalued += row.unvalued;
    }
    const flowBuckets: LpFlowBucket[] = days.map((date) => {
      const a = flowAcc.get(date)!;
      return {
        date,
        addsUsd: a.adds.toFixed(2),
        removesUsd: a.removes.toFixed(2),
        netUsd: a.adds.minus(a.removes).toFixed(2),
        addCount: a.addCount,
        removeCount: a.removeCount,
        unpricedOrExcludedEvents: a.unvalued,
      };
    });
    const supportedDexIds = dexRows
      .filter((d) => d.supportsLiquidityEvents && trackedDexIds.includes(d.dexId))
      .map((d) => d.dexId)
      .sort();

    return {
      network: query.network,
      days: query.days,
      windowStart: days[0]!,
      windowEnd: days[days.length - 1]!,
      dexes,
      poolCreation: {
        buckets: days.map((d) => creationByDay.get(d)!),
        poolsInWindow,
        poolsWithUnknownCreation: unknownCreation,
        note:
          'Creation dates of pools PoolTrace tracks, which are a filtered sample of each DEX, not every pool launched on the network. ' +
          'Pools with no known creation time are not charted.',
      },
      lpFlow: {
        buckets: flowBuckets,
        coveredPools: covered.size,
        uncoveredPools,
        supportedDexIds,
        note:
          'LP additions and removals on DEXs with validated liquidity-event coverage, for pools whose event history is fully ingested, ' +
          'valued at price-checked USD. Days with no events in covered pools are real zeros; pools not yet covered are left out.',
      },
      recentActivity: recent.map((r) => ({
        kind: r.kind,
        at: r.at.toISOString(),
        poolAddress: r.address,
        poolName: r.name,
        dexId: r.dexId,
        dexName: dexName.get(r.dexId) ?? r.dexId,
        usd: r.usd === null ? null : new D(r.usd).toFixed(2),
        txHash: r.txHash,
        priceCheck: r.kind === 'pool_created' ? null : r.priceCheck,
      })),
      asOf: asOf.toISOString(),
    };
  }
}
