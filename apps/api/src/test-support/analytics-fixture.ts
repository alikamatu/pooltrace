import type { PrismaClient } from '@prisma/client';

/**
 * Deterministic analytics fixture: 8 pools on two DEXs at a fixed asOf, each
 * built to exercise one rule. Expected outputs are derived by hand below and
 * asserted in analytics.golden.integration.spec.ts.
 *
 * asOf T = 2026-12-05T00:00:00Z. Thresholds 5000 / 1000 / 10 (defaults).
 *
 * Pool  DEX      Age      Latest snapshot                Activity            LP events (synced at)
 * ----  -------  -------  -----------------------------  ------------------  --------------------------------------------
 * P1    pumpswap 40d      30 min, 10000/2000/15          active              add $1000 @+1d, remove $400 @+10d (T−1h)
 * P2    pumpswap 30d exa. 60 min, 4999.99…9/5000/50      inactive (reserve)  none — genuine zero (synced at T)
 * P3    pumpswap 29.999d  25 h (expired), 8000/5000/50   unclassif. expired  never synced
 * P4    pumpswap 8d       10 min incomplete (vol null);  active (earlier)    remove, provider $1,000,100, sides 1,000,000 vs 100
 *                         300 min 7000/1500/10                                → side_mismatch, counted 2×100 = $200 @+1d (T−2h)
 * P5    pumpswap 2d       none                           unclassif. none     add $50 @+1h (T−1h)
 * M1    meteora  45d      30 min, 20000/3000/40          active              add $300 single-sided @+3d, remove $100 @+20d (T−1h)
 * M2    meteora  10d      300 min (stale), 9000/2000/5   inactive (tx)       add $70 @+1d; synced only at created+5d
 * M3    meteora  unknown  30 min, 6000/1500/12           active              never synced
 *
 * Activity: active 4 (P1 P4 M1 M3), inactive 2 (P2 M2), unclassifiable 2 (P3 expired, P5 none) → 4/6 = 66.67%
 * Cohorts (known age): 7d+ = P1 P2 P3 P4 M1 M2 → eligible 6, classifiable 5, active 3 → 60%
 *                      30d+ = P1 P2 M1 → 3/3 classifiable, active 2 → 66.67%
 *                      7–30d = P3 P4 M2 → eligible 3, classifiable 2, active 1 → 50%
 * Flows observed (covered = synced: P1 P2 P4 P5 M1 M2): adds 1000+50+300+70 = 1420, removes 400+200+100 = 700, net 720
 * first7d  (mature age ≥ 7: P1 P2 P3 P4 M1 M2): covered P1 P2 P4 M1; P3 never_synced; M2 synced_before_window_end
 *          adds 1000 + 300 = 1300, removes 200, net 1100; P2 zero
 * first30d (mature age ≥ 30: P1 P2 M1): all covered; adds 1300, removes 400 + 100 = 500, net 800
 * Snapshots: fresh P1 P2 P4 M1 M3 (5), stale M2 (1), expired P3 (1), missing P5 (1); incomplete latest P4 (1)
 * Medians (latest snapshot overall): pumpswap reserves [10000, 4999.99…9, 8000, 7000] → 7500.00
 * Observed reserve total: 64999.99999999999999999 exactly → "65000.00" at 2 dp
 */
export const FIXTURE_ASOF = new Date('2026-12-05T00:00:00.000Z');
export const FIXTURE_THRESHOLDS = {
  activeMinReserveUsd: 5000,
  activeMinVolume24hUsd: 1000,
  activeMinTransactions24h: 10,
};
const SOL = 'So11111111111111111111111111111111111111112';
const MIN = 60_000;
const HOUR = 3_600_000;
const DAY = 86_400_000;
const T = FIXTURE_ASOF.getTime();
const at = (ms: number) => new Date(ms);

interface SnapSpec {
  minsAgo: number;
  reserve: string | null;
  volume: string | null;
  buys: number | null;
  sells: number | null;
}
interface EventSpec {
  afterCreatedMs: number;
  kind: 'add' | 'remove';
  usd: string;
  base: [string, string];
  quote: [string, string];
}
interface PoolSpec {
  key: string;
  dexId: 'pumpswap' | 'meteora-damm-v2';
  createdMs: number | null;
  snapshots: SnapSpec[];
  events: EventSpec[];
  eventsSyncedAt: Date | null;
}

const balanced = (usd: string): Pick<EventSpec, 'base' | 'quote'> => {
  const half = (Number(usd) / 2).toString();
  return { base: [half, '1'], quote: [(Number(half) / 100).toString(), '100'] };
};

export const FIXTURE_POOLS: PoolSpec[] = [
  {
    key: 'P1', dexId: 'pumpswap', createdMs: T - 40 * DAY,
    snapshots: [{ minsAgo: 30, reserve: '10000', volume: '2000', buys: 12, sells: 3 }],
    events: [
      { afterCreatedMs: DAY, kind: 'add', usd: '1000', ...balanced('1000') },
      { afterCreatedMs: 10 * DAY, kind: 'remove', usd: '400', ...balanced('400') },
    ],
    eventsSyncedAt: at(T - HOUR),
  },
  {
    key: 'P2', dexId: 'pumpswap', createdMs: T - 30 * DAY,
    snapshots: [{ minsAgo: 60, reserve: '4999.99999999999999999', volume: '5000', buys: 25, sells: 25 }],
    events: [],
    eventsSyncedAt: at(T),
  },
  {
    key: 'P3', dexId: 'pumpswap', createdMs: T - 30 * DAY + MIN,
    snapshots: [{ minsAgo: 25 * 60, reserve: '8000', volume: '5000', buys: 25, sells: 25 }],
    events: [],
    eventsSyncedAt: null,
  },
  {
    key: 'P4', dexId: 'pumpswap', createdMs: T - 8 * DAY,
    snapshots: [
      { minsAgo: 10, reserve: '7000', volume: null, buys: 5, sells: 5 },
      { minsAgo: 300, reserve: '7000', volume: '1500', buys: 5, sells: 5 },
    ],
    events: [
      { afterCreatedMs: DAY, kind: 'remove', usd: '1000100', base: ['1000000', '1'], quote: ['1', '100'] },
    ],
    eventsSyncedAt: at(T - 2 * HOUR),
  },
  {
    key: 'P5', dexId: 'pumpswap', createdMs: T - 2 * DAY,
    snapshots: [],
    events: [{ afterCreatedMs: HOUR, kind: 'add', usd: '50', ...balanced('50') }],
    eventsSyncedAt: at(T - HOUR),
  },
  {
    key: 'M1', dexId: 'meteora-damm-v2', createdMs: T - 45 * DAY,
    snapshots: [{ minsAgo: 30, reserve: '20000', volume: '3000', buys: 20, sells: 20 }],
    events: [
      // Single-sided deposit: legitimate on DAMM v2, must not be price-flagged.
      { afterCreatedMs: 3 * DAY, kind: 'add', usd: '300', base: ['3000', '0.1'], quote: ['0', '100'] },
      { afterCreatedMs: 20 * DAY, kind: 'remove', usd: '100', ...balanced('100') },
    ],
    eventsSyncedAt: at(T - HOUR),
  },
  {
    key: 'M2', dexId: 'meteora-damm-v2', createdMs: T - 10 * DAY,
    snapshots: [{ minsAgo: 300, reserve: '9000', volume: '2000', buys: 3, sells: 2 }],
    events: [{ afterCreatedMs: DAY, kind: 'add', usd: '70', ...balanced('70') }],
    eventsSyncedAt: at(T - 10 * DAY + 5 * DAY),
  },
  {
    key: 'M3', dexId: 'meteora-damm-v2', createdMs: null,
    snapshots: [{ minsAgo: 30, reserve: '6000', volume: '1500', buys: 6, sells: 6 }],
    events: [],
    eventsSyncedAt: null,
  },
];

export function fixtureAddress(network: string, key: string): string {
  return `Fixture${network.replace(/[^a-zA-Z0-9]/g, '')}${key}Pool`.padEnd(40, 'x');
}

export async function seedAnalyticsFixture(prisma: PrismaClient, network: string): Promise<void> {
  await clearAnalyticsFixture(prisma, network);
  for (const dexId of ['pumpswap', 'meteora-damm-v2']) {
    await prisma.dex.create({
      data: { networkId: network, dexId, name: dexId, supportsLiquidityEvents: true, lastSyncedAt: FIXTURE_ASOF, rawPayload: {} },
    });
  }
  for (const spec of FIXTURE_POOLS) {
    const address = fixtureAddress(network, spec.key);
    const created = spec.createdMs === null ? null : at(spec.createdMs);
    const pool = await prisma.pool.create({
      data: {
        networkId: network, address, dexId: spec.dexId, name: spec.key,
        poolCreatedAt: created, firstSeenAt: at(T - 50 * DAY), eventCoverageStartAt: created,
        rawPayload: {},
      },
    });
    for (const s of spec.snapshots) {
      await prisma.poolSnapshot.create({
        data: {
          poolId: pool.id, observedAt: at(T - s.minsAgo * MIN), reserveUsd: s.reserve, volume24hUsd: s.volume,
          buyCount24h: s.buys, sellCount24h: s.sells, rawPayload: {},
        },
      });
    }
    for (const [i, e] of spec.events.entries()) {
      await prisma.liquidityEvent.create({
        data: {
          eventFingerprint: `${network}-${spec.key}-${i}`, poolId: pool.id, txHash: `${spec.key}-tx${i}`,
          blockTimestamp: at(spec.createdMs! + e.afterCreatedMs), kind: e.kind, volumeInUsd: e.usd,
          baseTokenAmount: e.base[0], baseTokenPriceUsd: e.base[1],
          quoteTokenAmount: e.quote[0], quoteTokenPriceUsd: e.quote[1],
          rawPayload: { attributes: { quote_token_address: SOL } },
        },
      });
    }
    if (spec.eventsSyncedAt) {
      await prisma.syncState.create({
        data: { resourceKey: `pool-events:${network}:${address}`, lastSuccessfulAt: spec.eventsSyncedAt },
      });
    }
  }
}

export async function clearAnalyticsFixture(prisma: PrismaClient, network: string): Promise<void> {
  await prisma.syncState.deleteMany({ where: { resourceKey: { contains: `:${network}:` } } });
  await prisma.pool.deleteMany({ where: { networkId: network } });
  await prisma.dex.deleteMany({ where: { networkId: network } });
}
