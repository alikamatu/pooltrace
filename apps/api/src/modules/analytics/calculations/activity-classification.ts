import type {
  ActiveThresholds,
  ActivityCriterion,
  PoolActivityDetail,
  PoolActivityStatus,
  UnclassifiableReason,
} from '@pooltrace/contracts';
import { Prisma } from '@prisma/client';

/**
 * Pool activity classification (PoolTrace_Project_Overview.md §11.1).
 *
 *   active         reserve_usd >= R AND volume_24h_usd >= V AND (buys_24h + sells_24h) >= T
 *   inactive       all inputs present and valid, at least one criterion below threshold
 *   unclassifiable no usable snapshot, or a required input missing/invalid
 *
 * Thresholds are inclusive (a value exactly equal to the threshold passes).
 * USD comparisons use exact decimal arithmetic: a stored reserve of
 * 4999.99999999999999999 is below 5000 even though it rounds to 5000 as a float.
 * Missing inputs are never coerced to zero.
 */

export interface ActivityInputs {
  reserveUsd: string | null;
  volume24hUsd: string | null;
  buyCount24h: number | null;
  sellCount24h: number | null;
}

export interface SnapshotCandidate extends ActivityInputs {
  observedAt: Date;
}

export interface InputEvaluation {
  status: PoolActivityStatus;
  failedCriteria: ActivityCriterion[];
  missingInputs: string[];
  invalidInputs: string[];
  transactions24h: number | null;
}

const ExactDecimal = Prisma.Decimal.clone({ precision: 100 });
const DECIMAL_TEXT = /^[+]?(\d+(\.\d*)?|\.\d+)([eE][+-]?\d+)?$/;

/** Parses a non-negative decimal string exactly; undefined when invalid. */
function parseUsd(value: string): Prisma.Decimal | undefined {
  const trimmed = value.trim();
  if (!DECIMAL_TEXT.test(trimmed)) return undefined;
  return new ExactDecimal(trimmed);
}

function isCount(value: number): boolean {
  return Number.isSafeInteger(value) && value >= 0;
}

/** Validates thresholds; throws on anything that would make classification meaningless. */
export function assertValidThresholds(t: ActiveThresholds): ActiveThresholds {
  const bad: string[] = [];
  if (!Number.isFinite(t.reserveUsd) || t.reserveUsd < 0) bad.push('reserveUsd');
  if (!Number.isFinite(t.volume24hUsd) || t.volume24hUsd < 0) bad.push('volume24hUsd');
  if (!isCount(t.transactions24h)) bad.push('transactions24h');
  if (bad.length) {
    throw new Error(`Invalid activity thresholds: ${bad.join(', ')} must be non-negative${bad.includes('transactions24h') ? ' (transactions24h an integer)' : ''}.`);
  }
  return t;
}

/** Classifies one set of inputs against thresholds. */
export function evaluateActivityInputs(
  inputs: ActivityInputs,
  thresholds: ActiveThresholds,
): InputEvaluation {
  const missingInputs: string[] = [];
  const invalidInputs: string[] = [];

  let reserve: Prisma.Decimal | undefined;
  let volume: Prisma.Decimal | undefined;
  if (inputs.reserveUsd === null) missingInputs.push('reserveUsd');
  else if (!(reserve = parseUsd(inputs.reserveUsd))) invalidInputs.push('reserveUsd');
  if (inputs.volume24hUsd === null) missingInputs.push('volume24hUsd');
  else if (!(volume = parseUsd(inputs.volume24hUsd))) invalidInputs.push('volume24hUsd');
  for (const key of ['buyCount24h', 'sellCount24h'] as const) {
    const v = inputs[key];
    if (v === null) missingInputs.push(key);
    else if (!isCount(v)) invalidInputs.push(key);
  }

  const transactions24h =
    inputs.buyCount24h !== null && inputs.sellCount24h !== null &&
    isCount(inputs.buyCount24h) && isCount(inputs.sellCount24h)
      ? inputs.buyCount24h + inputs.sellCount24h
      : null;

  if (missingInputs.length || invalidInputs.length || !reserve || !volume || transactions24h === null) {
    return { status: 'unclassifiable', failedCriteria: [], missingInputs, invalidInputs, transactions24h };
  }

  const failedCriteria: ActivityCriterion[] = [];
  if (reserve.lt(new ExactDecimal(thresholds.reserveUsd))) failedCriteria.push('reserveUsd');
  if (volume.lt(new ExactDecimal(thresholds.volume24hUsd))) failedCriteria.push('volume24hUsd');
  if (transactions24h < thresholds.transactions24h) failedCriteria.push('transactions24h');

  return {
    status: failedCriteria.length ? 'inactive' : 'active',
    failedCriteria,
    missingInputs,
    invalidInputs,
    transactions24h,
  };
}

/**
 * Classifies a pool from its snapshots, using the latest *valid* one.
 *
 * Candidates are the pool's snapshots observed at or before `asOf`. Only
 * snapshots no older than `maxAgeMinutes` are eligible, because their 24h
 * volume and transaction counts must overlap the 24h before `asOf`. Among
 * eligible snapshots the newest one with every input present and valid is
 * used; a newer incomplete snapshot does not hide an earlier complete one.
 *
 * `latestObservedAt` is the pool's newest snapshot at or before asOf
 * overall (possibly outside the window), used to tell "expired" from "none".
 */
export function classifyFromSnapshots(
  candidates: SnapshotCandidate[],
  latestObservedAt: Date | null,
  thresholds: ActiveThresholds,
  asOf: Date,
  maxAgeMinutes: number,
): PoolActivityDetail {
  const windowStart = asOf.getTime() - maxAgeMinutes * 60_000;
  const eligible = candidates
    .filter((c) => c.observedAt.getTime() <= asOf.getTime() && c.observedAt.getTime() >= windowStart)
    .sort((a, b) => b.observedAt.getTime() - a.observedAt.getTime());

  const unclassifiable = (
    reason: UnclassifiableReason,
    from: SnapshotCandidate | null,
    evaluation?: InputEvaluation,
  ): PoolActivityDetail => ({
    status: 'unclassifiable',
    reason,
    failedCriteria: [],
    missingInputs: evaluation?.missingInputs ?? [],
    invalidInputs: evaluation?.invalidInputs ?? [],
    snapshotObservedAt: from?.observedAt.toISOString() ?? null,
    snapshotAgeMinutes: from ? ageMinutes(from.observedAt, asOf) : null,
    usedEarlierSnapshot: false,
    inputs: toInputsDto(from, evaluation?.transactions24h ?? null),
  });

  if (!eligible.length) {
    if (!latestObservedAt || latestObservedAt.getTime() > asOf.getTime()) {
      return unclassifiable('no_snapshot', null);
    }
    const detail = unclassifiable('snapshot_expired', null);
    return {
      ...detail,
      snapshotObservedAt: latestObservedAt.toISOString(),
      snapshotAgeMinutes: ageMinutes(latestObservedAt, asOf),
    };
  }

  for (let i = 0; i < eligible.length; i += 1) {
    const candidate = eligible[i]!;
    const evaluation = evaluateActivityInputs(candidate, thresholds);
    if (evaluation.status !== 'unclassifiable') {
      return {
        status: evaluation.status,
        reason: null,
        failedCriteria: evaluation.failedCriteria,
        missingInputs: [],
        invalidInputs: [],
        snapshotObservedAt: candidate.observedAt.toISOString(),
        snapshotAgeMinutes: ageMinutes(candidate.observedAt, asOf),
        usedEarlierSnapshot: i > 0,
        inputs: toInputsDto(candidate, evaluation.transactions24h),
      };
    }
  }

  // No eligible snapshot is usable; report what is wrong with the newest one.
  const newest = eligible[0]!;
  const evaluation = evaluateActivityInputs(newest, thresholds);
  return unclassifiable(
    evaluation.invalidInputs.length ? 'invalid_inputs' : 'missing_inputs',
    newest,
    evaluation,
  );
}

/** active / (active + inactive) × 100, two decimals; null when nothing is classifiable. */
export function activityRatePct(active: number, inactive: number): number | null {
  const classifiable = active + inactive;
  return classifiable > 0 ? Number(((active / classifiable) * 100).toFixed(2)) : null;
}

function ageMinutes(observedAt: Date, asOf: Date): number {
  return Math.round(((asOf.getTime() - observedAt.getTime()) / 60_000) * 10) / 10;
}

function toInputsDto(
  c: ActivityInputs | null,
  transactions24h: number | null,
): PoolActivityDetail['inputs'] {
  return {
    reserveUsd: c?.reserveUsd ?? null,
    volume24hUsd: c?.volume24hUsd ?? null,
    transactions24h,
  };
}
