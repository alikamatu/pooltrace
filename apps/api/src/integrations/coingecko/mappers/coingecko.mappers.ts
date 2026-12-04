import { buildLiquidityEventFingerprint } from '../../../common/utils/activity-classifier';
import type {
  CoinGeckoDexResource,
  CoinGeckoIncludedResource,
  CoinGeckoLiquidityEventResource,
  CoinGeckoOhlcvTuple,
  CoinGeckoPoolResource,
} from '../types/coingecko.types';

const DEFAULT_EVENT_SUPPORTED_DEX_IDS = new Set([
  'pumpswap',
  'meteora-damm-v2',
]);

function readNonEmptyString(value: unknown): string | null {
  if (typeof value === 'string' && value.trim().length > 0) {
    return value.trim();
  }
  if (typeof value === 'number' && Number.isFinite(value)) {
    return String(value);
  }
  return null;
}

function readOptionalInt(value: unknown): number | null {
  if (typeof value === 'number' && Number.isInteger(value)) {
    return value;
  }
  return null;
}

function readUtcDate(value: unknown): Date | null {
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

function stripNetworkPrefix(resourceId: string, networkId: string): string {
  const prefix = `${networkId}_`;
  return resourceId.startsWith(prefix)
    ? resourceId.slice(prefix.length)
    : resourceId;
}

export interface NormalizedDexRecord {
  networkId: string;
  dexId: string;
  name: string;
  supportsLiquidityEvents: boolean;
  rawPayload: Record<string, unknown>;
}

export function mapCoinGeckoDex(
  resource: CoinGeckoDexResource,
  networkId: string,
  eventSupportedDexIds: Iterable<string> = DEFAULT_EVENT_SUPPORTED_DEX_IDS,
): NormalizedDexRecord {
  const supportedSet = new Set(
    Array.from(eventSupportedDexIds, (id) => id.trim().toLowerCase()),
  );
  const dexId = resource.id.trim();
  const name = readNonEmptyString(resource.attributes.name) ?? dexId;

  return {
    networkId,
    dexId,
    name,
    supportsLiquidityEvents: supportedSet.has(dexId.toLowerCase()),
    rawPayload: resource as unknown as Record<string, unknown>,
  };
}

export interface NormalizedTokenRecord {
  networkId: string;
  address: string;
  name: string | null;
  symbol: string | null;
  decimals: number | null;
  imageUrl: string | null;
  rawPayload: Record<string, unknown>;
}

export function mapCoinGeckoToken(
  resource: CoinGeckoIncludedResource,
  networkId: string,
): NormalizedTokenRecord | null {
  if (resource.type !== 'token') {
    return null;
  }
  const attrs = resource.attributes;
  const address =
    readNonEmptyString(attrs.address) ??
    stripNetworkPrefix(resource.id, networkId);
  if (!address) {
    return null;
  }

  const rawImageUrl = readNonEmptyString(attrs.image_url);
  const imageUrl =
    rawImageUrl && rawImageUrl !== 'missing.png' ? rawImageUrl : null;

  return {
    networkId,
    address,
    name: readNonEmptyString(attrs.name),
    symbol: readNonEmptyString(attrs.symbol),
    decimals: readOptionalInt(attrs.decimals),
    imageUrl,
    rawPayload: resource as unknown as Record<string, unknown>,
  };
}

export interface NormalizedPoolRecord {
  networkId: string;
  address: string;
  dexId: string;
  name: string | null;
  baseTokenAddress: string | null;
  quoteTokenAddress: string | null;
  poolCreatedAt: Date | null;
  rawPayload: Record<string, unknown>;
}

export interface NormalizedPoolSnapshotRecord {
  observedAt: Date;
  reserveUsd: string | null;
  fdvUsd: string | null;
  marketCapUsd: string | null;
  baseTokenPriceUsd: string | null;
  quoteTokenPriceUsd: string | null;
  volume24hUsd: string | null;
  buyCount24h: number | null;
  sellCount24h: number | null;
  buyers24h: number | null;
  sellers24h: number | null;
  rawPayload: Record<string, unknown>;
}

export interface NormalizedPoolBundle {
  pool: NormalizedPoolRecord;
  snapshot: NormalizedPoolSnapshotRecord;
  baseToken: NormalizedTokenRecord | null;
  quoteToken: NormalizedTokenRecord | null;
}

export function mapCoinGeckoPoolAndSnapshot(
  resource: CoinGeckoPoolResource,
  included: CoinGeckoIncludedResource[] = [],
  defaultNetworkId = 'solana',
  observedAt: Date = new Date(),
): NormalizedPoolBundle {
  const networkId =
    resource.relationships?.network?.data?.id?.trim() || defaultNetworkId;
  const dexId = resource.relationships?.dex?.data?.id?.trim() || 'unknown';
  const attrs = resource.attributes;

  const includedById = new Map<string, CoinGeckoIncludedResource>();
  for (const item of included) {
    includedById.set(`${item.type}:${item.id}`, item);
  }

  const baseTokenRefId = resource.relationships?.base_token?.data?.id ?? null;
  const quoteTokenRefId = resource.relationships?.quote_token?.data?.id ?? null;

  const baseIncluded = baseTokenRefId
    ? includedById.get(`token:${baseTokenRefId}`)
    : undefined;
  const quoteIncluded = quoteTokenRefId
    ? includedById.get(`token:${quoteTokenRefId}`)
    : undefined;

  const baseToken = baseIncluded
    ? mapCoinGeckoToken(baseIncluded, networkId)
    : null;
  const quoteToken = quoteIncluded
    ? mapCoinGeckoToken(quoteIncluded, networkId)
    : null;

  const baseTokenAddress =
    baseToken?.address ??
    (baseTokenRefId ? stripNetworkPrefix(baseTokenRefId, networkId) : null);
  const quoteTokenAddress =
    quoteToken?.address ??
    (quoteTokenRefId ? stripNetworkPrefix(quoteTokenRefId, networkId) : null);

  const tx24h = attrs.transactions?.h24 ?? null;

  return {
    pool: {
      networkId,
      address: attrs.address.trim(),
      dexId,
      name: readNonEmptyString(attrs.name ?? attrs.pool_name),
      baseTokenAddress,
      quoteTokenAddress,
      poolCreatedAt: readUtcDate(attrs.pool_created_at),
      rawPayload: resource as unknown as Record<string, unknown>,
    },
    snapshot: {
      observedAt,
      reserveUsd: attrs.reserve_in_usd ?? null,
      fdvUsd: attrs.fdv_usd ?? null,
      marketCapUsd: attrs.market_cap_usd ?? null,
      baseTokenPriceUsd: attrs.base_token_price_usd ?? null,
      quoteTokenPriceUsd: attrs.quote_token_price_usd ?? null,
      volume24hUsd: attrs.volume_usd?.h24 ?? null,
      buyCount24h: tx24h?.buys ?? null,
      sellCount24h: tx24h?.sells ?? null,
      buyers24h: tx24h?.buyers ?? null,
      sellers24h: tx24h?.sellers ?? null,
      rawPayload: resource as unknown as Record<string, unknown>,
    },
    baseToken,
    quoteToken,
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
  resource: CoinGeckoLiquidityEventResource,
): NormalizedLiquidityEvent | null {
  const attrs = resource.attributes;
  const rawKind = attrs.kind.trim().toLowerCase();
  if (rawKind !== 'add' && rawKind !== 'remove') {
    return null;
  }

  const blockTimestamp = readUtcDate(attrs.block_timestamp);
  if (!blockTimestamp) {
    return null;
  }

  const txHash = readNonEmptyString(attrs.tx_hash);
  const txFromAddress = readNonEmptyString(attrs.tx_from_address);
  const baseTokenAmount = attrs.base_token_amount ?? null;
  const quoteTokenAmount = attrs.quote_token_amount ?? null;
  const baseTokenPriceUsd = attrs.base_token_price_in_usd ?? null;
  const quoteTokenPriceUsd = attrs.quote_token_price_in_usd ?? null;
  const volumeInUsd = attrs.volume_in_usd ?? null;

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

export interface NormalizedOhlcvCandle {
  timeframe: 'day' | 'hour' | 'minute';
  candleTime: Date;
  openUsd: string;
  highUsd: string;
  lowUsd: string;
  closeUsd: string;
  volumeUsd: string;
  rawPayload: CoinGeckoOhlcvTuple;
}

export function mapCoinGeckoOhlcvCandles(
  timeframe: 'day' | 'hour' | 'minute',
  tuples: CoinGeckoOhlcvTuple[],
): NormalizedOhlcvCandle[] {
  const byTimestamp = new Map<number, NormalizedOhlcvCandle>();

  for (const tuple of tuples) {
    const [rawTs, open, high, low, close, volume] = tuple;
    if (
      !Number.isFinite(rawTs) ||
      !Number.isFinite(open) ||
      !Number.isFinite(high) ||
      !Number.isFinite(low) ||
      !Number.isFinite(close) ||
      !Number.isFinite(volume)
    ) {
      continue;
    }

    const candleTime = readUtcDate(rawTs);
    if (!candleTime) {
      continue;
    }

    byTimestamp.set(candleTime.getTime(), {
      timeframe,
      candleTime,
      openUsd: String(open),
      highUsd: String(high),
      lowUsd: String(low),
      closeUsd: String(close),
      volumeUsd: String(volume),
      rawPayload: tuple,
    });
  }

  return Array.from(byTimestamp.values()).sort(
    (a, b) => a.candleTime.getTime() - b.candleTime.getTime(),
  );
}
