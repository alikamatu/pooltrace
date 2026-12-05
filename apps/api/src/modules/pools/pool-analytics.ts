import type { CohortKey, PoolAnalyticsSummary, PoolFlowWindow } from '@pooltrace/contracts';
import { COHORT_DEFS } from '../analytics/calculations/cohorts';
import type { PoolEventWindowRow } from '../analytics/repositories/analytics.repository';
import { EMPTY_WINDOW, FLOW_WINDOWS, toAmounts, windowCoverage } from '../analytics/calculations/liquidity-flow';
import type { SnapshotFreshnessPolicy } from '@pooltrace/contracts';
import { LP_EVENT_HISTORY_FLOOR_UTC } from '../../common/utils/lp-event-history';
import { classifySnapshotFreshness, MS_PER_DAY, poolAgeDays } from '../analytics/calculations/readiness';

export interface PoolAnalyticsInputs {
  poolCreatedAt: Date | null;
  eventCoverageStartAt: Date | null;
  supportsLiquidityEvents: boolean;
  eventsLastSyncedAt: Date | null;
  ohlcvLastSyncedAt: Date | null;
  latestSnapshotAt: Date | null;
  snapshotCount: number;
  /** Event totals per window (days 0 = observed), as from findPoolEventWindows. */
  windows: Array<Omit<PoolEventWindowRow, 'poolId'>>;
  candles: { count: number; first: Date | null; last: Date | null };
}

const DAY = MS_PER_DAY;

/** Pure: builds the per-pool analytics summary from loaded facts. */
export function buildPoolAnalytics(
  input: PoolAnalyticsInputs,
  asOf: Date,
  freshness: SnapshotFreshnessPolicy,
): PoolAnalyticsSummary {
  const age = poolAgeDays(input.poolCreatedAt, asOf);
  const cohorts: CohortKey[] = COHORT_DEFS.filter(
    (d) => age !== null && age >= d.minAgeDays && (d.maxAgeDays === null || age < d.maxAgeDays),
  ).map((d) => d.key);

  const snap = classifySnapshotFreshness(input.latestSnapshotAt, asOf, freshness);
  const poolFacts = {
    poolCreatedAt: input.poolCreatedAt,
    eventCoverageStartAt: input.eventCoverageStartAt,
    eventsLastSyncedAt: input.eventsLastSyncedAt,
    supportsLiquidityEvents: input.supportsLiquidityEvents,
  };
  const lpFlow: PoolFlowWindow[] = FLOW_WINDOWS.map(({ key, days }) => {
    const bounds = windowCoverage(poolFacts, days, asOf);
    const row = input.windows.find((w) => w.windowDays === days);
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
  });

  const { first, last, count } = input.candles;
  const missingDays =
    first && last
      ? Math.max(0, Math.round((utcDay(last) - utcDay(first)) / DAY) + 1 - count)
      : 0;

  const flags: PoolAnalyticsSummary['flags'] = [];
  if (snap.status === 'missing') flags.push({ code: 'NO_SNAPSHOT', message: 'No market snapshot yet; activity cannot be classified.' });
  if (snap.status === 'expired') flags.push({ code: 'SNAPSHOT_EXPIRED', message: `Latest snapshot is ${Math.round(snap.ageMinutes!)} min old (> 24h); activity cannot be classified.` });
  if (snap.status === 'stale') flags.push({ code: 'SNAPSHOT_STALE', message: `Latest snapshot is ${Math.round(snap.ageMinutes!)} min old; refresh is overdue.` });
  if (age === null) flags.push({ code: 'UNKNOWN_AGE', message: 'Pool creation time unknown; excluded from age cohorts and first-N-day flows.' });
  if (!input.supportsLiquidityEvents) flags.push({ code: 'LP_EVENTS_UNSUPPORTED', message: 'This DEX has no LP-events coverage.' });
  else if (!input.eventsLastSyncedAt) flags.push({ code: 'LP_EVENTS_NOT_SYNCED', message: 'LP-event history has not been fully ingested; flows are unknown, not zero.' });
  if (input.poolCreatedAt && input.supportsLiquidityEvents && input.poolCreatedAt < LP_EVENT_HISTORY_FLOOR_UTC) {
    flags.push({ code: 'BEFORE_LP_HISTORY_FLOOR', message: 'Pool predates the LP-event history floor; early flows are not available.' });
  }
  const observed = lpFlow.find((w) => w.window === 'observed')!.amounts;
  if (observed && observed.eventCount > 0 && (observed.adds.count === 0 || observed.removes.count === 0)) {
    flags.push({ code: 'ONE_SIDED_EVENTS', message: `${observed.adds.count} adds vs ${observed.removes.count} removes observed; net flow may omit initial liquidity.` });
  }
  if (!input.ohlcvLastSyncedAt) flags.push({ code: 'OHLCV_NOT_SYNCED', message: 'Daily OHLCV has not been ingested.' });
  if (missingDays > 0) flags.push({ code: 'OHLCV_GAPS', message: `${missingDays} day(s) missing between first and last daily candle.` });

  return {
    ageDays: age === null ? null : Math.round(age * 100) / 100,
    cohorts,
    snapshot: {
      status: snap.status,
      latestObservedAt: input.latestSnapshotAt?.toISOString() ?? null,
      ageMinutes: snap.ageMinutes,
      snapshotCount: input.snapshotCount,
    },
    lpFlow,
    coverage: {
      supportsLiquidityEvents: input.supportsLiquidityEvents,
      eventsLastSyncedAt: input.eventsLastSyncedAt?.toISOString() ?? null,
      eventCoverageStartAt: input.eventCoverageStartAt?.toISOString() ?? null,
      ohlcvLastSyncedAt: input.ohlcvLastSyncedAt?.toISOString() ?? null,
      dailyCandles: count,
      firstCandleAt: first?.toISOString() ?? null,
      lastCandleAt: last?.toISOString() ?? null,
      missingDailyCandles: missingDays,
    },
    flags,
  };
}

function utcDay(d: Date): number {
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
}
