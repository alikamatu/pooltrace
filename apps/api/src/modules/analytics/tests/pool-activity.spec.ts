import type { ConfigService } from '@nestjs/config';
import type { ActiveThresholds } from '@pooltrace/contracts';
import { describe, expect, it } from 'vitest';
import type { AppEnvConfig } from '../../../common/config/env.config';
import { classifyPoolActivity } from '../../../common/utils/activity-classifier';
import {
  activityRatePct,
  assertValidThresholds,
  classifyFromSnapshots,
  evaluateActivityInputs,
  type ActivityInputs,
  type SnapshotCandidate,
} from '../calculations/activity-classification';
import { ActivityThresholdsService } from '../services/activity-thresholds.service';
import { summarizeActivity } from '../services/pool-activity.service';

const T: ActiveThresholds = { reserveUsd: 5000, volume24hUsd: 1000, transactions24h: 10 };
const ok: ActivityInputs = { reserveUsd: '5000', volume24hUsd: '1000', buyCount24h: 6, sellCount24h: 4 };
const evalWith = (over: Partial<ActivityInputs>, t = T) => evaluateActivityInputs({ ...ok, ...over }, t);

const ASOF = new Date('2026-12-05T12:00:00Z');
const MAX_AGE = 1440;
const minsAgo = (m: number) => new Date(ASOF.getTime() - m * 60_000);
const snap = (m: number, over: Partial<ActivityInputs> = {}): SnapshotCandidate => ({ observedAt: minsAgo(m), ...ok, ...over });

describe('threshold boundaries (inclusive, exact decimals)', () => {
  it('is active when every value equals its threshold exactly', () => {
    expect(evalWith({})).toMatchObject({ status: 'active', failedCriteria: [], transactions24h: 10 });
  });

  it('is inactive when reserve is below the threshold by less than float precision', () => {
    // As a JS float this rounds to 5000 and would wrongly pass.
    expect(Number('4999.99999999999999999')).toBe(5000);
    expect(evalWith({ reserveUsd: '4999.99999999999999999' })).toMatchObject({
      status: 'inactive',
      failedCriteria: ['reserveUsd'],
    });
  });

  it('is active one smallest unit above each threshold and accepts long or scientific decimals', () => {
    expect(evalWith({ reserveUsd: '5000.00000000000000000001', volume24hUsd: '1e3' }).status).toBe('active');
    expect(evalWith({ reserveUsd: '0.5e4' }).status).toBe('active');
  });

  it('checks each criterion independently and reports all that fail', () => {
    expect(evalWith({ volume24hUsd: '999.999999' }).failedCriteria).toEqual(['volume24hUsd']);
    expect(evalWith({ buyCount24h: 5, sellCount24h: 4 }).failedCriteria).toEqual(['transactions24h']);
    expect(evalWith({ reserveUsd: '0', volume24hUsd: '0', buyCount24h: 0, sellCount24h: 0 })).toMatchObject({
      status: 'inactive',
      failedCriteria: ['reserveUsd', 'volume24hUsd', 'transactions24h'],
    });
  });

  it('sums buys and sells for the transaction criterion', () => {
    expect(evalWith({ buyCount24h: 10, sellCount24h: 0 }).status).toBe('active');
    expect(evalWith({ buyCount24h: 0, sellCount24h: 9 }).status).toBe('inactive');
  });

  it('treats zero thresholds as "any non-negative value passes"', () => {
    const zero = { reserveUsd: 0, volume24hUsd: 0, transactions24h: 0 };
    expect(evalWith({ reserveUsd: '0', volume24hUsd: '0', buyCount24h: 0, sellCount24h: 0 }, zero).status).toBe('active');
  });
});

describe('missing and invalid values', () => {
  it.each([
    ['reserveUsd', { reserveUsd: null }],
    ['volume24hUsd', { volume24hUsd: null }],
    ['buyCount24h', { buyCount24h: null }],
    ['sellCount24h', { sellCount24h: null }],
  ] as const)('missing %s is unclassifiable, never inactive', (field, over) => {
    expect(evalWith(over)).toMatchObject({ status: 'unclassifiable', missingInputs: [field], failedCriteria: [] });
  });

  it('does not coerce missing counts to zero', () => {
    expect(evalWith({ sellCount24h: null }).transactions24h).toBeNull();
  });

  it('reports every missing input at once', () => {
    expect(evalWith({ reserveUsd: null, volume24hUsd: null, buyCount24h: null, sellCount24h: null }).missingInputs)
      .toEqual(['reserveUsd', 'volume24hUsd', 'buyCount24h', 'sellCount24h']);
  });

  it('distinguishes zero (a real reading) from missing', () => {
    expect(evalWith({ volume24hUsd: '0' }).status).toBe('inactive');
    expect(evalWith({ volume24hUsd: null }).status).toBe('unclassifiable');
  });

  it.each([
    ['negative USD', { reserveUsd: '-1' }, 'reserveUsd'],
    ['non-numeric USD', { volume24hUsd: 'abc' }, 'volume24hUsd'],
    ['NaN text', { reserveUsd: 'NaN' }, 'reserveUsd'],
    ['Infinity text', { reserveUsd: 'Infinity' }, 'reserveUsd'],
    ['empty string', { volume24hUsd: '' }, 'volume24hUsd'],
    ['negative count', { buyCount24h: -1 }, 'buyCount24h'],
    ['fractional count', { sellCount24h: 1.5 }, 'sellCount24h'],
    ['NaN count', { buyCount24h: Number.NaN }, 'buyCount24h'],
  ] as const)('%s is an invalid input (unclassifiable)', (_label, over, field) => {
    expect(evalWith(over)).toMatchObject({ status: 'unclassifiable', invalidInputs: [field] });
  });
});

describe('latest valid snapshot selection', () => {
  const classify = (candidates: SnapshotCandidate[], latest: Date | null = candidates[0]?.observedAt ?? null) =>
    classifyFromSnapshots(candidates, latest, T, ASOF, MAX_AGE);

  it('uses the newest snapshot when it is complete', () => {
    const r = classify([snap(10, { reserveUsd: '1' }), snap(120)]);
    expect(r).toMatchObject({ status: 'inactive', failedCriteria: ['reserveUsd'], usedEarlierSnapshot: false, snapshotAgeMinutes: 10 });
    expect(r.snapshotObservedAt).toBe(minsAgo(10).toISOString());
  });

  it('is order-independent (sorts by observedAt)', () => {
    expect(classify([snap(120, { reserveUsd: '1' }), snap(10)], minsAgo(10)).snapshotAgeMinutes).toBe(10);
  });

  it('falls back to an earlier complete snapshot when the newest is incomplete', () => {
    const r = classify([snap(10, { volume24hUsd: null }), snap(130)]);
    expect(r).toMatchObject({ status: 'active', usedEarlierSnapshot: true, snapshotAgeMinutes: 130, missingInputs: [] });
  });

  it('falls back past an invalid newest snapshot too', () => {
    expect(classify([snap(10, { reserveUsd: '-5' }), snap(60)])).toMatchObject({ status: 'active', usedEarlierSnapshot: true });
  });

  it('is unclassifiable (missing_inputs) when no snapshot in the window is complete, reporting the newest', () => {
    const r = classify([snap(10, { buyCount24h: null }), snap(60, { reserveUsd: null })]);
    expect(r).toMatchObject({ status: 'unclassifiable', reason: 'missing_inputs', missingInputs: ['buyCount24h'], snapshotAgeMinutes: 10 });
  });

  it('reports invalid_inputs when the newest unusable snapshot has an invalid value', () => {
    expect(classify([snap(10, { sellCount24h: -3 })])).toMatchObject({ reason: 'invalid_inputs', invalidInputs: ['sellCount24h'] });
  });

  it('accepts a snapshot exactly 24h old and rejects one a millisecond older', () => {
    expect(classify([snap(MAX_AGE)]).status).toBe('active');
    const older: SnapshotCandidate = { ...ok, observedAt: new Date(minsAgo(MAX_AGE).getTime() - 1) };
    expect(classify([older])).toMatchObject({ status: 'unclassifiable', reason: 'snapshot_expired' });
  });

  it('reports snapshot_expired with the age of the latest snapshot when only old ones exist', () => {
    const r = classify([], minsAgo(3000));
    expect(r).toMatchObject({ status: 'unclassifiable', reason: 'snapshot_expired', snapshotAgeMinutes: 3000 });
  });

  it('reports no_snapshot when the pool has never been observed', () => {
    expect(classify([], null)).toMatchObject({ status: 'unclassifiable', reason: 'no_snapshot', snapshotObservedAt: null });
  });

  it('ignores snapshots after asOf', () => {
    const future: SnapshotCandidate = { ...ok, observedAt: new Date(ASOF.getTime() + 60_000) };
    expect(classify([future], future.observedAt)).toMatchObject({ reason: 'no_snapshot' });
    expect(classify([future, snap(30, { reserveUsd: '1' })], minsAgo(30)).failedCriteria).toEqual(['reserveUsd']);
  });
});

describe('thresholds configuration', () => {
  const config = (values: Partial<Record<keyof AppEnvConfig, unknown>>) =>
    ({ get: (key: keyof AppEnvConfig) => values[key] }) as unknown as ConfigService<AppEnvConfig, true>;
  const service = new ActivityThresholdsService(
    config({ ACTIVE_MIN_RESERVE_USD: 5000, ACTIVE_MIN_VOLUME_24H_USD: 1000, ACTIVE_MIN_TRANSACTIONS_24H: 10 }),
  );

  it('uses configured defaults when nothing is overridden', () => {
    expect(service.resolve()).toEqual({ thresholds: T, source: 'config' });
  });

  it('applies partial per-request overrides on top of defaults', () => {
    expect(service.resolve({ activeMinReserveUsd: 0, activeMinTransactions24h: 1 })).toEqual({
      thresholds: { reserveUsd: 0, volume24hUsd: 1000, transactions24h: 1 },
      source: 'request',
    });
  });

  it.each([
    [{ ...T, reserveUsd: -1 }],
    [{ ...T, volume24hUsd: Number.NaN }],
    [{ ...T, volume24hUsd: Number.POSITIVE_INFINITY }],
    [{ ...T, transactions24h: 2.5 }],
    [{ ...T, transactions24h: -1 }],
  ])('rejects invalid thresholds %j', (bad) => {
    expect(() => assertValidThresholds(bad)).toThrow(/Invalid activity thresholds/);
  });

  it('fails fast at startup on an invalid configured threshold', () => {
    expect(() => new ActivityThresholdsService(
      config({ ACTIVE_MIN_RESERVE_USD: -5, ACTIVE_MIN_VOLUME_24H_USD: 1000, ACTIVE_MIN_TRANSACTIONS_24H: 10 }),
    )).toThrow(/reserveUsd/);
  });
});

describe('summary and rates', () => {
  it('counts statuses, reasons and failed criteria; rate excludes unclassifiable', () => {
    const details = [
      classifyFromSnapshots([snap(5)], minsAgo(5), T, ASOF, MAX_AGE),
      classifyFromSnapshots([snap(5, { reserveUsd: '1', volume24hUsd: '1' })], minsAgo(5), T, ASOF, MAX_AGE),
      classifyFromSnapshots([snap(5, { buyCount24h: 0, sellCount24h: 0 })], minsAgo(5), T, ASOF, MAX_AGE),
      classifyFromSnapshots([], null, T, ASOF, MAX_AGE),
      classifyFromSnapshots([], minsAgo(5000), T, ASOF, MAX_AGE),
    ];
    expect(summarizeActivity(details)).toEqual({
      totalPools: 5,
      active: 1,
      inactive: 2,
      unclassifiable: 2,
      unclassifiableByReason: { no_snapshot: 1, snapshot_expired: 1, missing_inputs: 0, invalid_inputs: 0 },
      inactiveByFailedCriterion: { reserveUsd: 1, volume24hUsd: 1, transactions24h: 1 },
      activityRate: 33.33,
    });
  });

  it('returns a null rate when nothing is classifiable', () => {
    expect(activityRatePct(0, 0)).toBeNull();
    expect(summarizeActivity([classifyFromSnapshots([], null, T, ASOF, MAX_AGE)]).activityRate).toBeNull();
  });

  it('keeps the legacy classifyPoolActivity wrapper consistent with the evaluator', () => {
    expect(classifyPoolActivity({ reserveUsd: '4999.99999999999999999', volume24hUsd: 1000, buyCount24h: 5, sellCount24h: 5 }, T)).toBe('inactive');
    expect(classifyPoolActivity({ reserveUsd: 5000, volume24hUsd: 1000, buyCount24h: 5, sellCount24h: 5 }, T)).toBe('active');
    expect(classifyPoolActivity({ reserveUsd: 5000, volume24hUsd: undefined, buyCount24h: 5, sellCount24h: 5 }, T)).toBe('unclassifiable');
  });
});
