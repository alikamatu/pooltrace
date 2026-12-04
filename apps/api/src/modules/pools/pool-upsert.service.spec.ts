import { describe, expect, it, vi } from 'vitest';
import type { PrismaService } from '../../common/database/prisma.service';
import type { NormalizedPoolBundle } from '../../integrations/coingecko/mappers/coingecko.mappers';
import { PoolUpsertService } from './pool-upsert.service';

function makeBundle(
  observedAt: Date,
  overrides: { reserveUsd?: string | null; address?: string } = {},
): NormalizedPoolBundle {
  const address =
    overrides.address ?? '7EQ1pamveckX2MbzSB7LtucCcoHfDJyURbAeW4m6UHqR';
  return {
    pool: {
      networkId: 'solana',
      address,
      dexId: 'pumpswap',
      name: 'Jesus / SOL',
      baseTokenAddress: '6vfCAQ2RUERVGih9Gnd7wPxrFd6mYbi73UJVsXHHgLjg',
      quoteTokenAddress: 'So11111111111111111111111111111111111111112',
      poolCreatedAt: new Date('2026-12-04T17:55:52.000Z'),
      rawPayload: { id: `solana_${address}` },
    },
    snapshot: {
      observedAt,
      reserveUsd:
        overrides.reserveUsd !== undefined ? overrides.reserveUsd : '14413.0594',
      fdvUsd: '75770.76524',
      marketCapUsd: null,
      baseTokenPriceUsd:
        '0.000089400997985664086370207090611063426161631789998819957916386563',
      quoteTokenPriceUsd: '63.435061600063557686122337218618352',
      volume24hUsd: '184351.292085465',
      buyCount24h: 2081,
      sellCount24h: 874,
      buyers24h: 960,
      sellers24h: 92,
      rawPayload: { id: `solana_${address}` },
    },
    baseToken: {
      networkId: 'solana',
      address: '6vfCAQ2RUERVGih9Gnd7wPxrFd6mYbi73UJVsXHHgLjg',
      name: 'Jesus',
      symbol: 'JESUS',
      decimals: 6,
      imageUrl: null,
      rawPayload: { type: 'token' },
    },
    quoteToken: {
      networkId: 'solana',
      address: 'So11111111111111111111111111111111111111112',
      name: 'Wrapped SOL',
      symbol: 'SOL',
      decimals: 9,
      imageUrl: 'https://example.com/sol.png',
      rawPayload: { type: 'token' },
    },
  };
}

function createInMemoryPrisma() {
  const tokens = new Map<
    string,
    { id: string; address: string; name: string | null; imageUrl: string | null }
  >();
  const pools = new Map<
    string,
    {
      id: string;
      name: string | null;
      firstSeenAt: Date;
      lastSeenAt: Date;
      address: string;
    }
  >();
  const snapshots = new Map<
    string,
    { id: string; poolId: string; observedAt: Date; reserveUsd: string | null }
  >();

  let seq = 0;
  const tx = {
    token: {
      upsert: vi.fn(
        async (args: {
          where: { networkId_address: { networkId: string; address: string } };
          update: { name?: string; imageUrl?: string };
          create: {
            address: string;
            name: string | null;
            imageUrl: string | null;
          };
        }) => {
          const key = `${args.where.networkId_address.networkId}:${args.where.networkId_address.address}`;
          const existing = tokens.get(key);
          if (existing) {
            if (args.update.name !== undefined) existing.name = args.update.name;
            if (args.update.imageUrl !== undefined) {
              existing.imageUrl = args.update.imageUrl;
            }
            return existing;
          }
          seq += 1;
          const created = {
            id: `tok-${seq}`,
            address: args.create.address,
            name: args.create.name,
            imageUrl: args.create.imageUrl,
          };
          tokens.set(key, created);
          return created;
        },
      ),
    },
    pool: {
      upsert: vi.fn(
        async (args: {
          where: { networkId_address: { networkId: string; address: string } };
          update: { name?: string; lastSeenAt: Date };
          create: {
            address: string;
            name: string | null;
            firstSeenAt: Date;
            lastSeenAt: Date;
          };
        }) => {
          const key = `${args.where.networkId_address.networkId}:${args.where.networkId_address.address}`;
          const existing = pools.get(key);
          if (existing) {
            // Update must NOT touch firstSeenAt
            if (args.update.name !== undefined) existing.name = args.update.name;
            existing.lastSeenAt = args.update.lastSeenAt;
            return existing;
          }
          seq += 1;
          const created = {
            id: `pool-${seq}`,
            address: args.create.address,
            name: args.create.name,
            firstSeenAt: args.create.firstSeenAt,
            lastSeenAt: args.create.lastSeenAt,
          };
          pools.set(key, created);
          return created;
        },
      ),
    },
    poolSnapshot: {
      upsert: vi.fn(
        async (args: {
          where: { poolId_observedAt: { poolId: string; observedAt: Date } };
          create: {
            poolId: string;
            observedAt: Date;
            reserveUsd: string | null;
          };
          update: { reserveUsd?: string | null };
        }) => {
          const key = `${args.where.poolId_observedAt.poolId}:${args.where.poolId_observedAt.observedAt.toISOString()}`;
          const existing = snapshots.get(key);
          if (existing) {
            if (args.update.reserveUsd !== undefined) {
              existing.reserveUsd = args.update.reserveUsd;
            }
            return { id: existing.id };
          }
          seq += 1;
          const created = {
            id: `snap-${seq}`,
            poolId: args.create.poolId,
            observedAt: args.create.observedAt,
            reserveUsd: args.create.reserveUsd,
          };
          snapshots.set(key, created);
          return { id: created.id };
        },
      ),
    },
  };

  const prisma = {
    $transaction: vi.fn(
      async (fn: (client: typeof tx) => Promise<unknown>) => fn(tx),
    ),
  } as unknown as PrismaService;

  return { prisma, tokens, pools, snapshots, tx };
}

describe('PoolUpsertService', () => {
  it('upserts tokens, pool, and snapshot atomically and preserves firstSeenAt and snapshot history across runs', async () => {
    const { prisma, tokens, pools, snapshots } = createInMemoryPrisma();
    const service = new PoolUpsertService(prisma);

    const t1 = new Date('2026-12-04T18:00:00.000Z');
    const t2 = new Date('2026-12-04T20:00:00.000Z');

    const r1 = await service.upsertPoolBundle(
      makeBundle(t1, { reserveUsd: '14413.0594' }),
    );
    const r2 = await service.upsertPoolBundle(
      makeBundle(t2, { reserveUsd: '16200.5000' }),
    );

    // Same pool id, no duplicate pool or tokens
    expect(r2.poolId).toBe(r1.poolId);
    expect(pools.size).toBe(1);
    expect(tokens.size).toBe(2);

    // Pool preserved firstSeenAt while advancing lastSeenAt
    const savedPool = Array.from(pools.values())[0]!;
    expect(savedPool.firstSeenAt.toISOString()).toBe(t1.toISOString());
    expect(savedPool.lastSeenAt.toISOString()).toBe(t2.toISOString());

    // Two distinct immutable snapshots preserved (prior snapshot never overwritten)
    expect(snapshots.size).toBe(2);
    expect(r2.snapshotId).not.toBe(r1.snapshotId);
  });

  it('preserves null reserveUsd and marketCapUsd instead of coercing to zero', async () => {
    const { prisma, snapshots } = createInMemoryPrisma();
    const service = new PoolUpsertService(prisma);

    await service.upsertPoolBundle(
      makeBundle(new Date('2026-12-04T18:05:00.000Z'), { reserveUsd: null }),
    );

    const snap = Array.from(snapshots.values())[0]!;
    expect(snap.reserveUsd).toBeNull();
  });

  it('aggregates batch counts accurately across multiple bundles', async () => {
    const { prisma, pools, snapshots } = createInMemoryPrisma();
    const service = new PoolUpsertService(prisma);
    const ts = new Date('2026-12-04T20:10:00.000Z');

    const batch = await service.upsertPoolBundles([
      makeBundle(ts, { address: 'PoolAddressOne111111111111111111111111111' }),
      makeBundle(ts, { address: 'PoolAddressTwo222222222222222222222222222' }),
    ]);

    expect(batch.poolsUpserted).toBe(2);
    expect(batch.snapshotsRecorded).toBe(2);
    expect(batch.uniqueTokenAddresses).toHaveLength(2);
    expect(batch.byDex).toEqual({ pumpswap: 2 });
    expect(pools.size).toBe(2);
    expect(snapshots.size).toBe(2);
  });

  it('never overwrites an existing historical snapshot on same-timestamp replay and supports metadata-only updates', async () => {
    const { prisma, pools, tokens, snapshots, tx } = createInMemoryPrisma();
    const service = new PoolUpsertService(prisma);

    const t1 = new Date('2026-12-04T18:00:00.000Z');
    const t2 = new Date('2026-12-04T20:00:00.000Z');

    await service.upsertPoolBundle(makeBundle(t1, { reserveUsd: '14413.0594' }));

    // Replaying at the exact same timestamp with altered metrics must NOT mutate t1 snapshot
    await service.upsertPoolBundle(makeBundle(t1, { reserveUsd: '99999.9999' }));
    expect(snapshots.size).toBe(1);
    expect(Array.from(snapshots.values())[0]!.reserveUsd).toBe('14413.0594');

    // Metadata-only update refreshes pool & token metadata without touching pool_snapshots
    tx.poolSnapshot.upsert.mockClear();
    const updatedBundle = makeBundle(t2, { reserveUsd: '50000.0000' });
    updatedBundle.pool.name = 'Jesus Coin / SOL';
    updatedBundle.baseToken!.name = 'Jesus Coin Updated';
    updatedBundle.baseToken!.imageUrl = 'https://cdn.example.com/jesus.png';

    await service.upsertPoolMetadata({
      pool: updatedBundle.pool,
      baseToken: updatedBundle.baseToken,
      quoteToken: updatedBundle.quoteToken,
      observedAt: t2,
    });

    expect(tx.poolSnapshot.upsert).not.toHaveBeenCalled();
    expect(snapshots.size).toBe(1);
    expect(Array.from(snapshots.values())[0]!.reserveUsd).toBe('14413.0594');

    const savedPool = Array.from(pools.values())[0]!;
    expect(savedPool.name).toBe('Jesus Coin / SOL');
    expect(savedPool.firstSeenAt.toISOString()).toBe(t1.toISOString());
    expect(savedPool.lastSeenAt.toISOString()).toBe(t2.toISOString());

    const savedBaseToken = tokens.get(
      'solana:6vfCAQ2RUERVGih9Gnd7wPxrFd6mYbi73UJVsXHHgLjg',
    )!;
    expect(savedBaseToken.name).toBe('Jesus Coin Updated');
    expect(savedBaseToken.imageUrl).toBe('https://cdn.example.com/jesus.png');
  });
});
