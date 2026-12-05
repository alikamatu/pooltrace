import type {
  FlowAggregate,
  FlowDataStatus,
  FlowAmounts,
  FlowCoverageStatus,
  FlowWindowKey,
  PoolFlowItem,
  PoolFlowWindow,
} from '@pooltrace/contracts';
import { Prisma } from '@prisma/client';
import { LP_EVENT_HISTORY_FLOOR_UTC } from '../../../common/utils/lp-event-history';
import type { PoolEventWindowRow, PoolWithLatestSnapshotRow } from '../repositories/analytics.repository';
import { poolAgeDays } from './readiness';

const D = Prisma.Decimal.clone({ precision: 100 });
const DAY_MS = 86_400_000;
export const FLOW_MIN_SAMPLE = 30;

export const FLOW_WINDOWS: ReadonlyArray<{ key: FlowWindowKey; days: number }> = [
  { key: 'observed', days: 0 },
  { key: 'first7d', days: 7 },
  { key: 'first30d', days: 30 },
];

export const FLOW_METHODOLOGY =
  'Gross additions = Σ effective USD of add events; gross removals = Σ effective USD of remove events. ' +
  "Effective USD is the provider's volume_in_usd unless the event fails a price check " +
  "(PumpSwap sides more than 5x apart, or base price outside 5x of the pool's daily candle range); " +
  'then it is re-derived from the SOL/USDC/USDT side (or the daily close), or excluded when no trustworthy reference exists. ' +
  'net flow = additions − removals (exact decimals). ' +
  'Net LP event flow is an event-time flow measure: it is not historical TVL change, current TVL, or an exact reserve delta. ' +
  'first7d / first30d cover [pool_created_at, pool_created_at + N days). ' +
  'A window counts only when it is covered: the DEX serves LP events, the pool is old enough for the window to have ended, ' +
  `the window starts on or after the provider history floor (${LP_EVENT_HISTORY_FLOOR_UTC.toISOString().slice(0, 10)}), ` +
  'and the pool\'s full LP-event history was synced after the window ended. ' +
  'In a covered window, zero events means no liquidity was added or removed; uncovered windows report no amounts at all. ' +
  "'observed' covers each pool from its coverage start to its last complete sync, so window lengths differ between pools. " +
  'first7d and first30d are computed over different sets of covered pools (a pool can be covered for 7 days but not yet mature for 30), ' +
  'so do not subtract or chain one from the other.';

export interface WindowBounds {
  coverage: FlowCoverageStatus;
  start: Date | null;
  end: Date | null;
}

/** Decides whether a pool's window is fully ingested, and if not, why. */
export function windowCoverage(
  pool: Pick<PoolWithLatestSnapshotRow, 'poolCreatedAt' | 'eventCoverageStartAt' | 'eventsLastSyncedAt' | 'supportsLiquidityEvents'>,
  windowDays: number,
  asOf: Date,
): WindowBounds {
  const created = pool.poolCreatedAt;
  const synced = pool.eventsLastSyncedAt;

  if (windowDays === 0) {
    const start =
      pool.eventCoverageStartAt ??
      (created ? new Date(Math.max(created.getTime(), LP_EVENT_HISTORY_FLOOR_UTC.getTime())) : null);
    if (!pool.supportsLiquidityEvents) return { coverage: 'dex_unsupported', start, end: null };
    if (!synced) return { coverage: 'never_synced', start, end: null };
    return { coverage: 'covered', start, end: synced };
  }

  if (!created) {
    return { coverage: pool.supportsLiquidityEvents ? 'unknown_creation_time' : 'dex_unsupported', start: null, end: null };
  }
  const start = created;
  const end = new Date(created.getTime() + windowDays * DAY_MS);
  const status: FlowCoverageStatus = !pool.supportsLiquidityEvents
    ? 'dex_unsupported'
    : end.getTime() > asOf.getTime()
      ? 'not_mature'
      : created.getTime() < LP_EVENT_HISTORY_FLOOR_UTC.getTime()
        ? 'before_history_floor'
        : !synced
          ? 'never_synced'
          : synced.getTime() < end.getTime()
            ? 'synced_before_window_end'
            : 'covered';
  return { coverage: status, start, end };
}

export type WindowAmountsRow = Omit<PoolEventWindowRow, 'poolId' | 'windowDays'>;

export const EMPTY_WINDOW: WindowAmountsRow = {
  adds: 0, addsUsd: '0', removes: 0, removesUsd: '0', unpriced: 0,
  repriced: 0, excluded: 0, adjustedStatedUsd: '0', adjustedEffectiveUsd: '0',
};

export function toAmounts(row: WindowAmountsRow): FlowAmounts {
  const adds = new D(row.addsUsd);
  const removes = new D(row.removesUsd);
  return {
    adds: { count: row.adds, usd: adds.toFixed() },
    removes: { count: row.removes, usd: removes.toFixed() },
    netUsd: adds.minus(removes).toFixed(),
    eventCount: row.adds + row.removes,
    unpricedEvents: row.unpriced,
    priceAdjustments: {
      repriced: row.repriced,
      excluded: row.excluded,
      statedUsd: new D(row.adjustedStatedUsd).toFixed(),
      effectiveUsd: new D(row.adjustedEffectiveUsd).toFixed(),
    },
    usdComplete: row.unpriced === 0 && row.excluded === 0,
  };
}

export function sumAmounts(list: FlowAmounts[]): FlowAmounts {
  let adds = new D(0);
  let removes = new D(0);
  let stated = new D(0);
  let effective = new D(0);
  const n = { adds: 0, removes: 0, unpriced: 0, repriced: 0, excluded: 0 };
  for (const a of list) {
    adds = adds.plus(a.adds.usd);
    removes = removes.plus(a.removes.usd);
    stated = stated.plus(a.priceAdjustments.statedUsd);
    effective = effective.plus(a.priceAdjustments.effectiveUsd);
    n.adds += a.adds.count;
    n.removes += a.removes.count;
    n.unpriced += a.unpricedEvents;
    n.repriced += a.priceAdjustments.repriced;
    n.excluded += a.priceAdjustments.excluded;
  }
  return toAmounts({
    adds: n.adds, addsUsd: adds.toFixed(), removes: n.removes, removesUsd: removes.toFixed(),
    unpriced: n.unpriced, repriced: n.repriced, excluded: n.excluded,
    adjustedStatedUsd: stated.toFixed(), adjustedEffectiveUsd: effective.toFixed(),
  });
}

export function buildPoolFlows(
  pools: PoolWithLatestSnapshotRow[],
  windowRows: PoolEventWindowRow[],
  asOf: Date,
): PoolFlowItem[] {
  const byKey = new Map(windowRows.map((r) => [`${r.poolId}:${r.windowDays}`, r]));
  return pools.map((pool) => ({
    poolAddress: pool.address,
    dexId: pool.dexId,
    name: pool.name,
    poolCreatedAt: pool.poolCreatedAt?.toISOString() ?? null,
    ageDays: (() => {
      const a = poolAgeDays(pool.poolCreatedAt, asOf);
      return a === null ? null : Math.round(a * 100) / 100;
    })(),
    eventsLastSyncedAt: pool.eventsLastSyncedAt?.toISOString() ?? null,
    windows: FLOW_WINDOWS.map(({ key, days }): PoolFlowWindow => {
      const bounds = windowCoverage(pool, days, asOf);
      const row = byKey.get(`${pool.poolId}:${days}`);
      const amounts =
        bounds.coverage === 'covered'
          ? toAmounts(row ?? EMPTY_WINDOW)
          : null;
      return {
        window: key,
        coverage: bounds.coverage,
        start: bounds.start?.toISOString() ?? null,
        end: bounds.end?.toISOString() ?? null,
        amounts,
        outcome: !amounts ? 'no_coverage' : amounts.eventCount > 0 ? 'events' : 'zero_events',
      };
    }),
  }));
}

const NOT_ELIGIBLE: FlowCoverageStatus[] = ['not_mature', 'unknown_creation_time'];

/** Minimum share of eligible pools that must be covered for a sufficient aggregate. */
export const FLOW_MIN_COVERAGE_SHARE = 0.5;

/** Classifies whether a flow aggregate is a usable finding (see FlowDataStatusSchema). */
export function flowDataStatus(mature: number, covered: number): FlowDataStatus {
  if (mature === 0) return 'no_mature_pools';
  if (covered === 0) return 'no_covered_pools';
  return covered >= FLOW_MIN_SAMPLE && covered / mature >= FLOW_MIN_COVERAGE_SHARE
    ? 'sufficient'
    : 'insufficient_coverage';
}

export function aggregateFlows(
  window: FlowWindowKey,
  dexId: string | null,
  items: PoolFlowItem[],
): FlowAggregate {
  const windows = items.map((i) => i.windows.find((w) => w.window === window)!);
  const reasons = Object.fromEntries(
    ([
      'not_mature', 'unknown_creation_time', 'dex_unsupported', 'never_synced',
      'synced_before_window_end', 'before_history_floor',
    ] as const).map((k) => [k, 0]),
  ) as Record<FlowCoverageStatus, number>;
  const covered: FlowAmounts[] = [];
  for (const w of windows) {
    if (w.coverage === 'covered') covered.push(w.amounts!);
    else reasons[w.coverage] += 1;
  }
  const mature = windows.filter((w) => !NOT_ELIGIBLE.includes(w.coverage)).length;
  const nets = covered.map((a) => new D(a.netUsd)).sort((a, b) => a.comparedTo(b));
  let medianNet: string | null = null;
  if (nets.length) {
    const mid = Math.floor(nets.length / 2);
    medianNet = (nets.length % 2 ? nets[mid]! : nets[mid - 1]!.plus(nets[mid]!).dividedBy(2)).toFixed();
  }
  const agg: FlowAggregate = {
    window,
    dexId,
    poolsInScope: items.length,
    maturePools: mature,
    coveredPools: covered.length,
    coveredWithEvents: covered.filter((a) => a.eventCount > 0).length,
    coveredZeroEvents: covered.filter((a) => a.eventCount === 0).length,
    coverageShare: mature ? Math.round((covered.length / mature) * 10_000) / 10_000 : null,
    dataStatus: flowDataStatus(mature, covered.length),
    notCoveredByReason: reasons,
    totals: sumAmounts(covered),
    poolsNetPositive: nets.filter((n) => n.gt(0)).length,
    poolsNetNegative: nets.filter((n) => n.lt(0)).length,
    poolsNetZero: nets.filter((n) => n.isZero()).length,
    medianNetUsd: medianNet,
    diagnostics: [],
  };
  agg.diagnostics = flowDiagnostics(agg);
  return agg;
}

export function flowDiagnostics(a: FlowAggregate): FlowAggregate['diagnostics'] {
  const d: FlowAggregate['diagnostics'] = [];
  const label = `${a.window}${a.dexId ? ` · ${a.dexId}` : ''}`;
  if (a.maturePools === 0) {
    d.push({ code: 'NO_MATURE_POOLS', severity: 'warning', message: `${label}: no pool is old enough for this window to have ended; no flow figure.` });
    return d;
  }
  if (a.coveredPools === 0) {
    d.push({ code: 'NO_COVERED_POOLS', severity: 'critical', message: `${label}: ${a.maturePools} eligible pools but none covered (${reasonText(a)}). Totals are not "zero flow"; they are unknown.` });
    return d;
  }
  if (a.coverageShare! < 0.9) {
    d.push({
      code: 'PARTIAL_COVERAGE',
      severity: a.coverageShare! < 0.5 ? 'warning' : 'info',
      message: `${label}: totals cover ${a.coveredPools} of ${a.maturePools} eligible pools (${(a.coverageShare! * 100).toFixed(1)}%); uncovered: ${reasonText(a)}.`,
    });
  }
  if (a.coveredPools < FLOW_MIN_SAMPLE) {
    d.push({ code: 'SMALL_SAMPLE', severity: 'info', message: `${label}: ${a.coveredPools} covered pools (< ${FLOW_MIN_SAMPLE}); describe, don't generalise.` });
  }
  if (a.coveredZeroEvents > 0) {
    d.push({ code: 'GENUINE_ZERO_EVENTS', severity: 'info', message: `${label}: ${a.coveredZeroEvents} covered pool(s) had no LP events in the window — fully ingested, so these are real zeros, not gaps.` });
  }
  if (a.totals.eventCount > 0 && (a.totals.adds.count === 0 || a.totals.removes.count === 0)) {
    d.push({ code: 'ONE_SIDED_EVENTS', severity: 'warning', message: `${label}: ${a.totals.adds.count} adds vs ${a.totals.removes.count} removes in the collected sample. This describes the ingested events only, not the DEX as a whole; check whether initial pool liquidity is reported as an add before reading net flow.` });
  }
  const adj = a.totals.priceAdjustments;
  if (adj.repriced + adj.excluded > 0) {
    d.push({
      code: 'SUSPECT_PRICING_ADJUSTED',
      severity: 'warning',
      message: `${label}: ${adj.repriced + adj.excluded} event(s) failed a price check (provider stated $${new D(adj.statedUsd).toFixed(2)}); ${adj.repriced} repriced to $${new D(adj.effectiveUsd).toFixed(2)}${adj.excluded ? `, ${adj.excluded} excluded from USD totals` : ''}. See pricingAdjustments.`,
    });
  }
  if (a.totals.unpricedEvents > 0) {
    d.push({ code: 'UNPRICED_EVENTS', severity: 'warning', message: `${label}: ${a.totals.unpricedEvents} event(s) have no USD value; USD totals are lower bounds.` });
  }
  if (a.window === 'observed' && a.coveredPools > 1) {
    d.push({ code: 'UNEQUAL_WINDOWS', severity: 'info', message: `${label}: each pool is observed over a different span; compare first7d/first30d for like-for-like windows.` });
  }
  return d;
}

function reasonText(a: FlowAggregate): string {
  return Object.entries(a.notCoveredByReason)
    .filter(([k, v]) => v > 0 && !NOT_ELIGIBLE.includes(k as FlowCoverageStatus))
    .map(([k, v]) => `${v} ${k}`)
    .join(', ') || 'none';
}

export function buildFlowReport(
  items: PoolFlowItem[],
  dexIds: string[],
): FlowAggregate[] {
  const scopes: Array<[string | null, PoolFlowItem[]]> = [
    [null, items],
    ...dexIds.map((d): [string, PoolFlowItem[]] => [d, items.filter((i) => i.dexId === d)]),
  ];
  return FLOW_WINDOWS.flatMap(({ key }) => scopes.map(([dexId, list]) => aggregateFlows(key, dexId, list)));
}

function windowOf(item: PoolFlowItem, window: FlowWindowKey) {
  return item.windows.find((w) => w.window === window)!;
}

export type FlowSortKey = 'netUsd' | 'grossAddsUsd' | 'grossRemovalsUsd' | 'eventCount' | 'ageDays';

/** Sorts by a window's amounts (exact decimals); pools without coverage always sort last. */
export function sortFlowItems(
  items: PoolFlowItem[],
  window: FlowWindowKey,
  sort: FlowSortKey,
  order: 'asc' | 'desc',
): PoolFlowItem[] {
  const key = (i: PoolFlowItem): Prisma.Decimal | null => {
    if (sort === 'ageDays') return i.ageDays === null ? null : new D(i.ageDays);
    const a = windowOf(i, window).amounts;
    if (!a) return null;
    switch (sort) {
      case 'netUsd': return new D(a.netUsd);
      case 'grossAddsUsd': return new D(a.adds.usd);
      case 'grossRemovalsUsd': return new D(a.removes.usd);
      case 'eventCount': return new D(a.eventCount);
    }
  };
  const dir = order === 'asc' ? 1 : -1;
  return [...items].sort((x, y) => {
    const kx = key(x);
    const ky = key(y);
    if (kx === null || ky === null) {
      if (kx === ky) return x.poolAddress.localeCompare(y.poolAddress);
      return kx === null ? 1 : -1;
    }
    return kx.comparedTo(ky) * dir || x.poolAddress.localeCompare(y.poolAddress);
  });
}

export function flowWindowOf(item: PoolFlowItem, window: FlowWindowKey) {
  return windowOf(item, window);
}
