import { createHash } from 'crypto';
import type { ActiveThresholds, PoolActivityStatus } from '@pooltrace/contracts';

export interface PoolActivityInputs {
  reserveUsd: string | number | null | undefined;
  volume24hUsd: string | number | null | undefined;
  buyCount24h: number | null | undefined;
  sellCount24h: number | null | undefined;
}

function toFiniteNumber(value: string | number | null | undefined): number | null {
  if (value === null || value === undefined) {
    return null;
  }
  const parsed = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

/**
 * Returns total 24h transactions (buys + sells) only when both counts are present.
 * Missing observations remain null rather than being coerced to zero.
 */
export function computeTransactions24h(
  buyCount24h: number | null | undefined,
  sellCount24h: number | null | undefined,
): number | null {
  if (buyCount24h === null || buyCount24h === undefined) {
    return null;
  }
  if (sellCount24h === null || sellCount24h === undefined) {
    return null;
  }
  return buyCount24h + sellCount24h;
}

/**
 * Classifies a pool according to Section 11.1 of PoolTrace_Project_Overview.md:
 * - Missing required inputs -> 'unclassifiable' (never treated as inactive or zero)
 * - All thresholds satisfied -> 'active'
 * - Otherwise -> 'inactive'
 */
export function classifyPoolActivity(
  inputs: PoolActivityInputs,
  thresholds: ActiveThresholds,
): PoolActivityStatus {
  const reserve = toFiniteNumber(inputs.reserveUsd);
  const volume24h = toFiniteNumber(inputs.volume24hUsd);
  const transactions24h = computeTransactions24h(
    inputs.buyCount24h,
    inputs.sellCount24h,
  );

  if (reserve === null || volume24h === null || transactions24h === null) {
    return 'unclassifiable';
  }

  const isActive =
    reserve >= thresholds.reserveUsd &&
    volume24h >= thresholds.volume24hUsd &&
    transactions24h >= thresholds.transactions24h;

  return isActive ? 'active' : 'inactive';
}

export function computePoolAgeDays(
  poolCreatedAt: Date | null | undefined,
  referenceTime: Date = new Date(),
): number | null {
  if (!poolCreatedAt) {
    return null;
  }
  const diffMs = referenceTime.getTime() - poolCreatedAt.getTime();
  if (diffMs < 0) {
    return 0;
  }
  return Number((diffMs / (1000 * 60 * 60 * 24)).toFixed(2));
}

export function computeActivityRate(
  activePools: number,
  classifiablePools: number,
): number | null {
  if (classifiablePools <= 0) {
    return null;
  }
  return Number(((activePools / classifiablePools) * 100).toFixed(2));
}

export function computeMedianDecimalString(values: number[]): string | null {
  if (values.length === 0) {
    return null;
  }
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  const median =
    sorted.length % 2 === 0
      ? ((sorted[mid - 1] ?? 0) + (sorted[mid] ?? 0)) / 2
      : (sorted[mid] ?? 0);
  return median.toFixed(2);
}

export interface LiquidityEventFingerprintInput {
  poolAddress: string;
  txHash: string | null | undefined;
  kind: string;
  blockTimestampIso: string;
  baseTokenAmount: string | null | undefined;
  quoteTokenAmount: string | null | undefined;
}

/**
 * Canonicalizes decimal strings (including scientific notation) for
 * deterministic fingerprinting so equivalent representations such as
 * "100.5000", "100.5", "1e-8", and "0.0000000100" hash identically.
 */
export function normalizeDecimalForFingerprint(
  value: string | null | undefined,
): string {
  if (!value) {
    return '';
  }
  const trimmed = value.trim();
  const match = trimmed.match(/^(-?)(\d+)(?:\.(\d+))?(?:[eE]([+-]?\d+))?$/);
  if (!match) {
    return trimmed;
  }

  const sign = match[1] === '-' ? '-' : '';
  const rawInt = match[2] ?? '0';
  const rawFrac = match[3] ?? '';
  const exponent = match[4] ? Number.parseInt(match[4], 10) : 0;

  let digits = `${rawInt}${rawFrac}`;
  const decimalPos = rawInt.length + exponent;

  let fixed: string;
  if (decimalPos <= 0) {
    fixed = `0.${'0'.repeat(-decimalPos)}${digits}`;
  } else if (decimalPos >= digits.length) {
    fixed = `${digits}${'0'.repeat(decimalPos - digits.length)}`;
  } else {
    fixed = `${digits.slice(0, decimalPos)}.${digits.slice(decimalPos)}`;
  }

  const [intRaw = '0', fracRaw] = fixed.split('.');
  const intPart = intRaw.replace(/^0+(?=\d)/, '') || '0';
  const fracPart = fracRaw ? fracRaw.replace(/0+$/, '') : '';
  const combined = fracPart.length > 0 ? `${intPart}.${fracPart}` : intPart;

  if (combined === '0') {
    return '0';
  }
  return `${sign}${combined}`;
}

/**
 * Deterministic deduplication key built from stable event attributes (Section 10).
 */
export function buildLiquidityEventFingerprint(
  input: LiquidityEventFingerprintInput,
): string {
  const canonical = [
    input.poolAddress.trim(),
    input.txHash?.trim() ?? '',
    input.kind.trim().toLowerCase(),
    input.blockTimestampIso.trim(),
    normalizeDecimalForFingerprint(input.baseTokenAmount),
    normalizeDecimalForFingerprint(input.quoteTokenAmount),
  ].join('|');

  return createHash('sha256').update(canonical).digest('hex');
}
