import { describe, expect, it } from 'vitest';
import type { PoolEventWindowRow, PoolWithLatestSnapshotRow } from '../repositories/analytics.repository';
import {
  aggregateFlows,
  buildFlowReport,
  buildPoolFlows,
  sumAmounts,
  toAmounts,
  windowCoverage,
} from '../calculations/liquidity-flow';

const ASOF = new Date('2026-12-05T00:00:00Z');
const DAY = 86_400_000;
const daysAgo = (d: number) => new Date(ASOF.getTime() - d * DAY);
const LONG = '2523.43665820639110144250449656797072689157475123182892583756911367150932526492';

function pool(over: Partial<PoolWithLatestSnapshotRow> = {}): PoolWithLatestSnapshotRow {
  return {
    poolId: 'p1', address: 'A1', dexId: 'meteora-damm-v2', name: null,
    poolCreatedAt: daysAgo(40), eventCoverageStartAt: daysAgo(40),
    snapshotCount: 1, firstObservedAt: null, latestObservedAt: null,
    reserveUsd: null, volume24hUsd: null, buyCount24h: null, sellCount24h: null,
    eventsSynced: true, eventsLastSyncedAt: daysAgo(0.1), supportsLiquidityEvents: true, ohlcvSynced: false,
    ...over,
  };
}
const row = (poolId: string, windowDays: number, over: Partial<PoolEventWindowRow> = {}): PoolEventWindowRow => ({
  poolId, windowDays, adds: 0, addsUsd: '0', removes: 0, removesUsd: '0', unpriced: 0, repriced: 0, excluded: 0, adjustedStatedUsd: '0', adjustedEffectiveUsd: '0', ...over,
});

describe('window coverage', () => {
  it('covers a mature, fully synced first-N window', () => {
    const b = windowCoverage(pool(), 7, ASOF);
    expect(b.coverage).toBe('covered');
    expect(b.start?.toISOString()).toBe(daysAgo(40).toISOString());
    expect(b.end?.toISOString()).toBe(daysAgo(33).toISOString());
  });

  it('treats a window ending exactly at asOf as mature, and one ms later as not', () => {
    expect(windowCoverage(pool({ poolCreatedAt: daysAgo(7), eventsLastSyncedAt: ASOF }), 7, ASOF).coverage).toBe('covered');
    expect(windowCoverage(pool({ poolCreatedAt: new Date(daysAgo(7).getTime() + 1) }), 7, ASOF).coverage).toBe('not_mature');
  });

  it.each([
    ['dex_unsupported', { supportsLiquidityEvents: false }],
    ['unknown_creation_time', { poolCreatedAt: null }],
    ['not_mature', { poolCreatedAt: daysAgo(3) }],
    ['before_history_floor', { poolCreatedAt: new Date('2026-04-20T00:00:00Z') }],
    ['never_synced', { eventsLastSyncedAt: null, eventsSynced: false }],
    ['synced_before_window_end', { poolCreatedAt: daysAgo(10), eventsLastSyncedAt: daysAgo(5) }],
  ] as const)('reports %s', (status, over) => {
    expect(windowCoverage(pool(over), 7, ASOF).coverage).toBe(status);
  });

  it('ranks maturity ahead of sync state (an unfinished window is not "missing data")', () => {
    expect(windowCoverage(pool({ poolCreatedAt: daysAgo(3), eventsLastSyncedAt: null }), 7, ASOF).coverage).toBe('not_mature');
  });

  it('observed window runs from coverage start to the last complete sync', () => {
    const b = windowCoverage(pool(), 0, ASOF);
    expect(b).toEqual({ coverage: 'covered', start: daysAgo(40), end: daysAgo(0.1) });
    expect(windowCoverage(pool({ eventsLastSyncedAt: null }), 0, ASOF).coverage).toBe('never_synced');
    // Created before the floor: observed starts at the floor.
    expect(windowCoverage(pool({ poolCreatedAt: new Date('2026-01-01T00:00:00Z'), eventCoverageStartAt: null }), 0, ASOF).start?.toISOString())
      .toBe('2026-05-01T00:00:00.000Z');
  });
});

describe('amounts (exact decimals)', () => {
  it('computes gross additions, removals and net without float loss', () => {
    const a = toAmounts({ adds: 2, addsUsd: '0.1', removes: 1, removesUsd: '0.3', unpriced: 0, repriced: 0, excluded: 0, adjustedStatedUsd: '0', adjustedEffectiveUsd: '0' });
    expect(a).toEqual({
      adds: { count: 2, usd: '0.1' }, removes: { count: 1, usd: '0.3' },
      netUsd: '-0.2', eventCount: 3, unpricedEvents: 0,
      priceAdjustments: { repriced: 0, excluded: 0, statedUsd: '0', effectiveUsd: '0' }, usdComplete: true,
    });
    expect(0.1 - 0.3).not.toBe(-0.2); // the float answer would be wrong
  });

  it('keeps 78-digit values exact when summing', () => {
    const total = sumAmounts([toAmounts({ adds: 1, addsUsd: LONG, removes: 0, removesUsd: '0', unpriced: 0, repriced: 0, excluded: 0, adjustedStatedUsd: '0', adjustedEffectiveUsd: '0' }), toAmounts({ adds: 1, addsUsd: LONG, removes: 1, removesUsd: LONG, unpriced: 0, repriced: 0, excluded: 0, adjustedStatedUsd: '0', adjustedEffectiveUsd: '0' })]);
    expect(total.adds.usd).toBe('5046.87331641278220288500899313594145378314950246365785167513822734301865052984');
    expect(total.netUsd).toBe(LONG);
  });

  it('flags USD as incomplete when events are unpriced', () => {
    expect(toAmounts({ adds: 1, addsUsd: '5', removes: 0, removesUsd: '0', unpriced: 1, repriced: 0, excluded: 0, adjustedStatedUsd: '0', adjustedEffectiveUsd: '0' }).usdComplete).toBe(false);
  });
});

describe('missing coverage vs genuine zero', () => {
  const pools = [
    pool({ poolId: 'covEvents', address: 'covEvents' }),
    pool({ poolId: 'covZero', address: 'covZero' }),
    pool({ poolId: 'unsynced', address: 'unsynced', eventsLastSyncedAt: null, eventsSynced: false }),
    pool({ poolId: 'young', address: 'young', poolCreatedAt: daysAgo(2) }),
  ];
  const rows = [
    row('covEvents', 7, { adds: 1, addsUsd: '100', removes: 1, removesUsd: '40' }),
    row('covZero', 7),
    row('unsynced', 7, { adds: 5, addsUsd: '999' }), // stored but window not fully ingested
    row('young', 7, { adds: 1, addsUsd: '10' }),
  ];
  const items = buildPoolFlows(pools, rows, ASOF);
  const w = (addr: string) => items.find((i) => i.poolAddress === addr)!.windows.find((x) => x.window === 'first7d')!;

  it('labels each pool window', () => {
    expect(w('covEvents')).toMatchObject({ outcome: 'events', coverage: 'covered' });
    expect(w('covZero')).toMatchObject({ outcome: 'zero_events', coverage: 'covered', amounts: { eventCount: 0, netUsd: '0' } });
    expect(w('unsynced')).toMatchObject({ outcome: 'no_coverage', coverage: 'never_synced', amounts: null });
    expect(w('young')).toMatchObject({ outcome: 'no_coverage', coverage: 'not_mature', amounts: null });
  });

  it('treats a covered pool with no event row as zero, not missing', () => {
    const [item] = buildPoolFlows([pool({ poolId: 'norow' })], [], ASOF);
    expect(item!.windows.find((x) => x.window === 'first7d')).toMatchObject({ outcome: 'zero_events', amounts: { eventCount: 0 } });
  });

  it('aggregates covered pools only and keeps uncovered events out of totals', () => {
    const a = aggregateFlows('first7d', null, items);
    expect(a).toMatchObject({
      poolsInScope: 4, maturePools: 3, coveredPools: 2, coveredWithEvents: 1, coveredZeroEvents: 1,
      coverageShare: 0.6667, poolsNetPositive: 1, poolsNetZero: 1, poolsNetNegative: 0, medianNetUsd: '30',
    });
    expect(a.notCoveredByReason).toMatchObject({ never_synced: 1, not_mature: 1 });
    expect(a.totals).toMatchObject({ adds: { count: 1, usd: '100' }, removes: { count: 1, usd: '40' }, netUsd: '60' });
    const codes = a.diagnostics.map((d) => d.code);
    expect(codes).toEqual(expect.arrayContaining(['PARTIAL_COVERAGE', 'SMALL_SAMPLE', 'GENUINE_ZERO_EVENTS']));
  });

  it('reports unknown (not zero) when nothing is covered', () => {
    const a = aggregateFlows('first7d', null, buildPoolFlows([pools[2]!], [rows[2]!], ASOF));
    expect(a).toMatchObject({ coveredPools: 0, totals: { eventCount: 0 }, medianNetUsd: null });
    expect(a.diagnostics[0]).toMatchObject({ code: 'NO_COVERED_POOLS', severity: 'critical' });
  });

  it('reports no figure when no pool is old enough', () => {
    const a = aggregateFlows('first30d', null, buildPoolFlows([pools[3]!], [], ASOF));
    expect(a.diagnostics.map((d) => d.code)).toEqual(['NO_MATURE_POOLS']);
  });
});

describe('per-DEX report', () => {
  it('reports every window for all DEXs and each DEX, flagging one-sided data', () => {
    const pools = [
      pool({ poolId: 'm', address: 'm', dexId: 'meteora-damm-v2' }),
      pool({ poolId: 'p', address: 'p', dexId: 'pumpswap' }),
    ];
    const rows = [0, 7, 30].flatMap((d) => [
      row('m', d, { adds: 1, addsUsd: '10', removes: 1, removesUsd: '4' }),
      row('p', d, { removes: 2, removesUsd: '50' }),
    ]);
    const report = buildFlowReport(buildPoolFlows(pools, rows, ASOF), ['pumpswap', 'meteora-damm-v2']);
    expect(report).toHaveLength(9);
    const pump = report.find((a) => a.window === 'first30d' && a.dexId === 'pumpswap')!;
    expect(pump.totals.netUsd).toBe('-50');
    expect(pump.diagnostics.map((d) => d.code)).toContain('ONE_SIDED_EVENTS');
    const all = report.find((a) => a.window === 'first30d' && a.dexId === null)!;
    expect(all.totals).toMatchObject({ netUsd: '-44', eventCount: 4 });
    expect(report.find((a) => a.window === 'observed' && a.dexId === null)!.diagnostics.map((d) => d.code)).toContain('UNEQUAL_WINDOWS');
  });
});

describe('price-check adjustments in aggregates', () => {
  it('carries repriced/excluded counts through sums and flags them', () => {
    const pools = [pool({ poolId: 'x', address: 'x' }), pool({ poolId: 'y', address: 'y' })];
    const rows = [
      row('x', 0, { removes: 1, removesUsd: '15743.05', repriced: 1, adjustedStatedUsd: '100355791.73', adjustedEffectiveUsd: '15743.05' }),
      row('y', 0, { adds: 2, addsUsd: '50', excluded: 1, adjustedStatedUsd: '100001' }),
    ];
    const a = aggregateFlows('observed', null, buildPoolFlows(pools, rows, ASOF));
    expect(a.totals.priceAdjustments).toEqual({ repriced: 1, excluded: 1, statedUsd: '100455792.73', effectiveUsd: '15743.05' });
    expect(a.totals.usdComplete).toBe(false);
    expect(a.totals.netUsd).toBe('-15693.05');
    const d = a.diagnostics.find((x) => x.code === 'SUSPECT_PRICING_ADJUSTED')!;
    expect(d.severity).toBe('warning');
    expect(d.message).toContain('$100455792.73');
    expect(d.message).toContain('1 excluded');
  });

  it('keeps usdComplete true when events were only repriced', () => {
    const a = toAmounts({ adds: 1, addsUsd: '10', removes: 0, removesUsd: '0', unpriced: 0, repriced: 1, excluded: 0, adjustedStatedUsd: '9999', adjustedEffectiveUsd: '10' });
    expect(a.usdComplete).toBe(true);
  });
});

describe('wording guards', () => {
  it('states that net LP flow is not historical TVL change', async () => {
    const { FLOW_METHODOLOGY } = await import('../calculations/liquidity-flow');
    expect(FLOW_METHODOLOGY).toContain('not historical TVL change');
  });

  it('scopes one-sided event warnings to the collected sample', () => {
    const pools = [pool({ poolId: 'p', address: 'p', dexId: 'pumpswap' })];
    const a = aggregateFlows('observed', 'pumpswap', buildPoolFlows(pools, [row('p', 0, { removes: 9, removesUsd: '90' })], ASOF));
    const msg = a.diagnostics.find((d) => d.code === 'ONE_SIDED_EVENTS')!.message;
    expect(msg).toContain('in the collected sample');
    expect(msg).toContain('not the DEX as a whole');
  });
});
