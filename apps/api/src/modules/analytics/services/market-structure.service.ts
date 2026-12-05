import { Inject, Injectable } from '@nestjs/common';
import type {
  ReserveBucket,
  ReserveDistributionQuery,
  ReserveDistributionResponse,
  VolumeTrendBucket,
  VolumeTrendQuery,
  VolumeTrendResponse,
} from '@pooltrace/contracts';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../../common/database/prisma.service';
import { AnalyticsRepository, type AnalyticsScope } from '../repositories/analytics.repository';
import { ActivityThresholdsService } from './activity-thresholds.service';
import { AnalyticsScopeService } from './analytics-scope.service';
import { utcDays, utcMidnight } from './market-activity.service';

const D = Prisma.Decimal.clone({ precision: 100 });
type Dec = InstanceType<typeof D>;
const DAY_MS = 86_400_000;

/**
 * Reserve bands, USD. The $5K edge is the default activity reserve floor, so
 * the chart separates pools that can never count as active on reserve alone.
 */
export const RESERVE_BANDS: ReadonlyArray<{ key: string; label: string; minUsd: number; maxUsd: number | null }> = [
  { key: 'lt1k', label: '<$1K', minUsd: 0, maxUsd: 1_000 },
  { key: '1kTo5k', label: '$1K–5K', minUsd: 1_000, maxUsd: 5_000 },
  { key: '5kTo10k', label: '$5K–10K', minUsd: 5_000, maxUsd: 10_000 },
  { key: '10kTo100k', label: '$10K–100K', minUsd: 10_000, maxUsd: 100_000 },
  { key: '100kTo1m', label: '$100K–1M', minUsd: 100_000, maxUsd: 1_000_000 },
  { key: '1mPlus', label: '≥$1M', minUsd: 1_000_000, maxUsd: null },
];

/** Median of decimals (mean of the middle two for an even count); null when empty. */
export function medianOf(values: Dec[]): Dec | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a.comparedTo(b));
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid]! : sorted[mid - 1]!.plus(sorted[mid]!).div(2);
}

/** Percent of the total held by the largest ceil(10%) of values; null when the total is zero. */
export function top10PctShare(values: Dec[]): number | null {
  const total = values.reduce((acc, v) => acc.plus(v), new D(0));
  if (values.length === 0 || total.isZero()) return null;
  const sorted = [...values].sort((a, b) => b.comparedTo(a));
  const top = sorted.slice(0, Math.ceil(values.length * 0.1)).reduce((acc, v) => acc.plus(v), new D(0));
  return Number(top.div(total).times(100).toFixed(2));
}

export function reserveBandOf(usd: Dec): (typeof RESERVE_BANDS)[number] {
  return RESERVE_BANDS.find((b) => usd.gte(b.minUsd) && (b.maxUsd === null || usd.lt(b.maxUsd)))!;
}

/**
 * GET /analytics/reserve-distribution and GET /analytics/volume-trend.
 *
 * Reserve distribution uses each pool's latest snapshot, the same figure GET
 * /overview sums, so the buckets add up to observedReserveTotalUsd.
 * Volume trend sums persisted daily OHLCV candles; it covers only pools whose
 * candles have been synced, and says how many those are.
 */
@Injectable()
export class MarketStructureService {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(AnalyticsRepository) private readonly repo: AnalyticsRepository,
    @Inject(AnalyticsScopeService) private readonly scope: AnalyticsScopeService,
    @Inject(ActivityThresholdsService) private readonly thresholds: ActivityThresholdsService,
  ) {}

  private async dexNames(network: string): Promise<Map<string, string>> {
    const rows = await this.prisma.dex.findMany({ where: { networkId: network }, select: { dexId: true, name: true } });
    return new Map(rows.map((d) => [d.dexId, d.name]));
  }

  async getReserveDistribution(query: ReserveDistributionQuery): Promise<ReserveDistributionResponse> {
    const asOf = await this.scope.resolveScope(query.network, undefined, query.asOf);
    const scope: AnalyticsScope = { network: query.network, asOf };
    const [pools, names] = await Promise.all([this.repo.findPoolsWithLatestSnapshot(scope), this.dexNames(query.network)]);

    const dexIds = [...new Set(pools.map((p) => p.dexId))].sort();
    const dexes = dexIds.map((dexId) => ({ dexId, dexName: names.get(dexId) ?? dexId }));
    const buckets: ReserveBucket[] = RESERVE_BANDS.map((b) => ({
      ...b,
      pools: 0,
      byDex: Object.fromEntries(dexIds.map((id) => [id, 0])),
      reserveUsd: '0',
    }));
    const bucketSums = new Map<string, Dec>(RESERVE_BANDS.map((b) => [b.key, new D(0)]));
    const all: Dec[] = [];
    const perDex = new Map<string, Dec[]>(dexIds.map((id) => [id, []]));
    let earliest: Date | null = null;
    let latest: Date | null = null;

    for (const pool of pools) {
      if (pool.reserveUsd === null) continue;
      const usd = new D(pool.reserveUsd);
      all.push(usd);
      perDex.get(pool.dexId)!.push(usd);
      const band = reserveBandOf(usd);
      const bucket = buckets.find((b) => b.key === band.key)!;
      bucket.pools += 1;
      bucket.byDex[pool.dexId] = (bucket.byDex[pool.dexId] ?? 0) + 1;
      bucketSums.set(band.key, bucketSums.get(band.key)!.plus(usd));
      if (pool.latestObservedAt) {
        if (!earliest || pool.latestObservedAt < earliest) earliest = pool.latestObservedAt;
        if (!latest || pool.latestObservedAt > latest) latest = pool.latestObservedAt;
      }
    }
    for (const b of buckets) b.reserveUsd = bucketSums.get(b.key)!.toFixed(2);

    const sum = (values: Dec[]) => values.reduce((acc, v) => acc.plus(v), new D(0));
    const median = medianOf(all);

    return {
      network: query.network,
      dexes,
      buckets,
      poolsWithReserve: all.length,
      poolsWithoutReserve: pools.length - all.length,
      totalReserveUsd: sum(all).toFixed(2),
      medianReserveUsd: median ? median.toFixed(2) : null,
      top10PctShare: top10PctShare(all),
      byDex: dexes.map((d) => {
        const values = perDex.get(d.dexId)!;
        const m = medianOf(values);
        return { ...d, poolsWithReserve: values.length, medianReserveUsd: m ? m.toFixed(2) : null, totalReserveUsd: sum(values).toFixed(2) };
      }),
      activeMinReserveUsd: this.thresholds.resolve({}).thresholds.reserveUsd,
      observedAt: earliest && latest ? { earliest: earliest.toISOString(), latest: latest.toISOString() } : null,
      note:
        "Each tracked pool's reserve from its latest snapshot, the same figure the overview sums. Reserve is liquidity observed in the pool, " +
        'not network TVL, and it moves with token prices as well as with deposits and withdrawals.',
      asOf: asOf.toISOString(),
    };
  }

  async getVolumeTrend(query: VolumeTrendQuery): Promise<VolumeTrendResponse> {
    const asOf = await this.scope.resolveScope(query.network, undefined, query.asOf);
    const scope: AnalyticsScope = { network: query.network, asOf };
    const end = utcMidnight(asOf);
    const since = new Date(end.getTime() - (query.days - 1) * DAY_MS);
    const days = utcDays(since, end);
    const asOfDay = asOf.toISOString().slice(0, 10);

    const [pools, names, rows, withCandles] = await Promise.all([
      this.repo.findPoolsWithLatestSnapshot(scope),
      this.dexNames(query.network),
      this.repo.findDailyCandleVolumeByDexDay(scope, since),
      this.repo.countPoolsWithDailyCandles(scope, since),
    ]);

    const dexIds = [...new Set(pools.map((p) => p.dexId))].sort();
    const dexes = dexIds.map((dexId) => ({ dexId, dexName: names.get(dexId) ?? dexId }));
    const acc = new Map(
      days.map((date) => [date, { total: new D(0), pools: 0, byDex: new Map<string, Dec>(dexIds.map((id) => [id, new D(0)])) }]),
    );
    for (const row of rows) {
      const a = acc.get(row.day);
      if (!a) continue;
      a.total = a.total.plus(row.volumeUsd);
      a.pools += row.pools;
      a.byDex.set(row.dexId, (a.byDex.get(row.dexId) ?? new D(0)).plus(row.volumeUsd));
    }
    const buckets: VolumeTrendBucket[] = days.map((date) => {
      const a = acc.get(date)!;
      return {
        date,
        volumeUsd: a.total.toFixed(2),
        pools: a.pools,
        byDex: Object.fromEntries([...a.byDex].map(([id, v]) => [id, v.toFixed(2)])),
        partial: date === asOfDay,
      };
    });
    const trackedByDex = new Map<string, number>();
    for (const p of pools) trackedByDex.set(p.dexId, (trackedByDex.get(p.dexId) ?? 0) + 1);

    return {
      network: query.network,
      days: query.days,
      windowStart: days[0]!,
      windowEnd: days[days.length - 1]!,
      dexes,
      buckets,
      trackedPools: pools.length,
      poolsWithDailyCandles: [...withCandles.values()].reduce((a, b) => a + b, 0),
      coverageByDex: dexes.map((d) => ({
        ...d,
        trackedPools: trackedByDex.get(d.dexId) ?? 0,
        poolsWithDailyCandles: withCandles.get(d.dexId) ?? 0,
      })),
      note:
        'Daily traded volume summed from persisted OHLCV daily candles. Only pools whose candles have been synced contribute, ' +
        'so a rise can mean more trading or more pools with candles; read it with the pool count for each day. The latest day is still forming.',
      asOf: asOf.toISOString(),
    };
  }
}
