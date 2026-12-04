import { buildLiquidityEventFingerprint } from '../../../common/utils/activity-classifier';
import type { CoinGeckoResource } from '../types/coingecko.types';

function readString(value: unknown): string | null {
  if (typeof value === 'string' && value.trim().length > 0) {
    return value.trim();
  }
  if (typeof value === 'number' && Number.isFinite(value)) {
    return String(value);
  }
  return null;
}

function readDate(value: unknown): Date | null {
  if (typeof value === 'number' && Number.isFinite(value)) {
    const ms = value > 1e12 ? value : value * 1000;
    const date = new Date(ms);
    return Number.isNaN(date.getTime()) ? null : date;
  }
  if (typeof value === 'string' && value.trim().length > 0) {
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? null : date;
  }
  return null;
}

export interface NormalizedDexRecord {
  networkId: string;
  dexId: string;
  name: string;
  supportsLiquidityEvents: boolean;
  rawPayload: Record<string, unknown>;
}

export function mapCoinGeckoDex(
  resource: CoinGeckoResource,
  networkId: string,
): NormalizedDexRecord {
  const name = readString(resource.attributes.name) ?? resource.id;
  const normalizedName = `${resource.id} ${name}`.toLowerCase();
  const supportsLiquidityEvents =
    normalizedName.includes('pumpswap') ||
    normalizedName.includes('pump-swap') ||
    (normalizedName.includes('meteora') && normalizedName.includes('damm'));

  return {
    networkId,
    dexId: resource.id,
    name,
    supportsLiquidityEvents,
    rawPayload: resource as unknown as Record<string, unknown>,
  };
}

export interface NormalizedLiquidityEvent {
  eventFingerprint: string;
  txHash: string | null;
  txFromAddress: string | null;
  blockTimestamp: Date;
  kind: 'add' | 'remove';
  baseTokenAmount: string | null;
  quoteTokenAmount: string | null;
  baseTokenPriceUsd: string | null;
  quoteTokenPriceUsd: string | null;
  volumeInUsd: string | null;
  rawPayload: Record<string, unknown>;
}

export function mapCoinGeckoLiquidityEvent(
  poolAddress: string,
  resource: CoinGeckoResource,
): NormalizedLiquidityEvent | null {
  const attrs = resource.attributes;
  const rawKind = readString(attrs.kind)?.toLowerCase();
  if (rawKind !== 'add' && rawKind !== 'remove') {
    return null;
  }

  const blockTimestamp = readDate(attrs.block_timestamp);
  if (!blockTimestamp) {
    return null;
  }

  const txHash = readString(attrs.tx_hash);
  const txFromAddress = readString(attrs.tx_from_address);
  const baseTokenAmount = readString(attrs.base_token_amount);
  const quoteTokenAmount = readString(attrs.quote_token_amount);
  const baseTokenPriceUsd = readString(attrs.base_token_price_in_usd);
  const quoteTokenPriceUsd = readString(attrs.quote_token_price_in_usd);
  const volumeInUsd = readString(attrs.volume_in_usd);

  const eventFingerprint = buildLiquidityEventFingerprint({
    poolAddress,
    txHash,
    kind: rawKind,
    blockTimestampIso: blockTimestamp.toISOString(),
    baseTokenAmount,
    quoteTokenAmount,
  });

  return {
    eventFingerprint,
    txHash,
    txFromAddress,
    blockTimestamp,
    kind: rawKind,
    baseTokenAmount,
    quoteTokenAmount,
    baseTokenPriceUsd,
    quoteTokenPriceUsd,
    volumeInUsd,
    rawPayload: resource as unknown as Record<string, unknown>,
  };
}
