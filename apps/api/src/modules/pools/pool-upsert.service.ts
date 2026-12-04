import { Inject, Injectable } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { PrismaService } from '../../common/database/prisma.service';
import type {
  NormalizedPoolBundle,
  NormalizedPoolSnapshotRecord,
  NormalizedTokenRecord,
} from '../../integrations/coingecko/mappers/coingecko.mappers';

export interface UpsertPoolBundleResult {
  poolId: string;
  snapshotId: string;
  tokenAddresses: string[];
}

export interface BatchUpsertPoolsResult {
  poolsUpserted: number;
  duplicatesSkipped: number;
  snapshotsRecorded: number;
  uniqueTokenAddresses: string[];
  uniquePoolAddresses: string[];
  byDex: Record<string, number>;
}

@Injectable()
export class PoolUpsertService {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  /**
   * Atomically upserts a pool, its base/quote tokens, and its observed market
   * snapshot inside a Prisma transaction:
   * - Idempotent on (networkId, address) for pools and tokens
   * - Never overwrites firstSeenAt on existing pools
   * - Preserves prior snapshots when observedAt differs (immutable time-series)
   * - Preserves null on missing numeric metrics (never coerces null to 0)
   */
  async upsertPoolBundle(
    bundle: NormalizedPoolBundle,
  ): Promise<UpsertPoolBundleResult> {
    return this.prisma.$transaction(async (tx) => {
      const tokenAddresses: string[] = [];

      const baseTokenId = await this.upsertTokenInTx(
        tx,
        bundle.pool.networkId,
        bundle.baseToken,
        bundle.pool.baseTokenAddress,
        tokenAddresses,
      );

      const quoteTokenId = await this.upsertTokenInTx(
        tx,
        bundle.pool.networkId,
        bundle.quoteToken,
        bundle.pool.quoteTokenAddress,
        tokenAddresses,
      );

      const pool = await tx.pool.upsert({
        where: {
          networkId_address: {
            networkId: bundle.pool.networkId,
            address: bundle.pool.address,
          },
        },
        update: {
          name: bundle.pool.name ?? undefined,
          baseTokenId: baseTokenId ?? undefined,
          quoteTokenId: quoteTokenId ?? undefined,
          poolCreatedAt: bundle.pool.poolCreatedAt ?? undefined,
          lastSeenAt: bundle.snapshot.observedAt,
          rawPayload: bundle.pool.rawPayload as Prisma.InputJsonValue,
        },
        create: {
          networkId: bundle.pool.networkId,
          address: bundle.pool.address,
          dexId: bundle.pool.dexId,
          name: bundle.pool.name,
          baseTokenId,
          quoteTokenId,
          poolCreatedAt: bundle.pool.poolCreatedAt,
          firstSeenAt: bundle.snapshot.observedAt,
          lastSeenAt: bundle.snapshot.observedAt,
          rawPayload: bundle.pool.rawPayload as Prisma.InputJsonValue,
        },
      });

      const snapshot = await this.upsertSnapshotInTx(
        tx,
        pool.id,
        bundle.snapshot,
      );

      return {
        poolId: pool.id,
        snapshotId: snapshot.id,
        tokenAddresses,
      };
    });
  }

  /**
   * Idempotently persists a batch of normalized pool bundles, deduplicating
   * repeated (networkId, address) entries within the same batch.
   */
  async upsertPoolBundles(
    bundles: NormalizedPoolBundle[],
  ): Promise<BatchUpsertPoolsResult> {
    const uniqueBundles = new Map<string, NormalizedPoolBundle>();
    let duplicatesSkipped = 0;

    for (const bundle of bundles) {
      const key = `${bundle.pool.networkId}:${bundle.pool.address}`;
      if (uniqueBundles.has(key)) {
        duplicatesSkipped += 1;
        continue;
      }
      uniqueBundles.set(key, bundle);
    }

    const tokenSet = new Set<string>();
    const poolAddresses: string[] = [];
    const byDex: Record<string, number> = {};
    let poolsUpserted = 0;
    let snapshotsRecorded = 0;

    for (const bundle of uniqueBundles.values()) {
      const result = await this.upsertPoolBundle(bundle);
      for (const addr of result.tokenAddresses) {
        tokenSet.add(addr);
      }
      poolAddresses.push(bundle.pool.address);
      poolsUpserted += 1;
      snapshotsRecorded += 1;
      byDex[bundle.pool.dexId] = (byDex[bundle.pool.dexId] ?? 0) + 1;
    }

    return {
      poolsUpserted,
      duplicatesSkipped,
      snapshotsRecorded,
      uniqueTokenAddresses: Array.from(tokenSet),
      uniquePoolAddresses: poolAddresses,
      byDex,
    };
  }

  /**
   * Records a standalone immutable pool snapshot without modifying pool metadata.
   */
  async recordPoolSnapshot(
    poolId: string,
    snapshot: NormalizedPoolSnapshotRecord,
  ): Promise<{ id: string }> {
    return this.prisma.$transaction((tx) =>
      this.upsertSnapshotInTx(tx, poolId, snapshot),
    );
  }

  private async upsertTokenInTx(
    tx: Prisma.TransactionClient,
    networkId: string,
    token: NormalizedTokenRecord | null,
    fallbackAddress: string | null,
    tracker: string[],
  ): Promise<string | null> {
    if (token) {
      const saved = await tx.token.upsert({
        where: {
          networkId_address: {
            networkId: token.networkId,
            address: token.address,
          },
        },
        update: {
          name: token.name ?? undefined,
          symbol: token.symbol ?? undefined,
          decimals: token.decimals ?? undefined,
          imageUrl: token.imageUrl ?? undefined,
          rawPayload: token.rawPayload as Prisma.InputJsonValue,
        },
        create: {
          networkId: token.networkId,
          address: token.address,
          name: token.name,
          symbol: token.symbol,
          decimals: token.decimals,
          imageUrl: token.imageUrl,
          rawPayload: token.rawPayload as Prisma.InputJsonValue,
        },
      });
      tracker.push(saved.address);
      return saved.id;
    }

    if (fallbackAddress) {
      const saved = await tx.token.upsert({
        where: {
          networkId_address: {
            networkId,
            address: fallbackAddress,
          },
        },
        update: {},
        create: {
          networkId,
          address: fallbackAddress,
          name: null,
          symbol: null,
          decimals: null,
          imageUrl: null,
          rawPayload: {
            address: fallbackAddress,
            source: 'relationship_only',
          } as Prisma.InputJsonValue,
        },
      });
      tracker.push(saved.address);
      return saved.id;
    }

    return null;
  }

  private async upsertSnapshotInTx(
    tx: Prisma.TransactionClient,
    poolId: string,
    snapshot: NormalizedPoolSnapshotRecord,
  ): Promise<{ id: string }> {
    return tx.poolSnapshot.upsert({
      where: {
        poolId_observedAt: {
          poolId,
          observedAt: snapshot.observedAt,
        },
      },
      update: {
        reserveUsd: snapshot.reserveUsd,
        fdvUsd: snapshot.fdvUsd,
        marketCapUsd: snapshot.marketCapUsd,
        baseTokenPriceUsd: snapshot.baseTokenPriceUsd,
        quoteTokenPriceUsd: snapshot.quoteTokenPriceUsd,
        volume24hUsd: snapshot.volume24hUsd,
        buyCount24h: snapshot.buyCount24h,
        sellCount24h: snapshot.sellCount24h,
        buyers24h: snapshot.buyers24h,
        sellers24h: snapshot.sellers24h,
        rawPayload: snapshot.rawPayload as Prisma.InputJsonValue,
      },
      create: {
        poolId,
        observedAt: snapshot.observedAt,
        reserveUsd: snapshot.reserveUsd,
        fdvUsd: snapshot.fdvUsd,
        marketCapUsd: snapshot.marketCapUsd,
        baseTokenPriceUsd: snapshot.baseTokenPriceUsd,
        quoteTokenPriceUsd: snapshot.quoteTokenPriceUsd,
        volume24hUsd: snapshot.volume24hUsd,
        buyCount24h: snapshot.buyCount24h,
        sellCount24h: snapshot.sellCount24h,
        buyers24h: snapshot.buyers24h,
        sellers24h: snapshot.sellers24h,
        rawPayload: snapshot.rawPayload as Prisma.InputJsonValue,
      },
      select: { id: true },
    });
  }
}
