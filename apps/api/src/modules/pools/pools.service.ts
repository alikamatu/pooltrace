import { Injectable, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type {
  ActiveThresholds,
  PoolDetailDto,
  PoolListQuery,
  PoolListResponse,
  PoolSnapshotDto,
  PoolSummaryDto,
} from '@pooltrace/contracts';
import type { Prisma } from '@prisma/client';
import type { AppEnvConfig } from '../../common/config/env.config';
import { PrismaService } from '../../common/database/prisma.service';
import {
  classifyPoolActivity,
  computePoolAgeDays,
  computeTransactions24h,
} from '../../common/utils/activity-classifier';

type PoolWithRelations = Prisma.PoolGetPayload<{
  include: {
    dex: true;
    baseToken: true;
    quoteToken: true;
    snapshots: {
      orderBy: { observedAt: 'desc' };
      take: 1;
    };
  };
}>;

@Injectable()
export class PoolsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly configService: ConfigService<AppEnvConfig, true>,
  ) {}

  getActiveThresholds(): ActiveThresholds {
    return {
      reserveUsd: this.configService.get('ACTIVE_MIN_RESERVE_USD', {
        infer: true,
      }),
      volume24hUsd: this.configService.get('ACTIVE_MIN_VOLUME_24H_USD', {
        infer: true,
      }),
      transactions24h: this.configService.get('ACTIVE_MIN_TRANSACTIONS_24H', {
        infer: true,
      }),
    };
  }

  async listPools(query: PoolListQuery): Promise<PoolListResponse> {
    const now = new Date();
    const thresholds = this.getActiveThresholds();

    const where: Prisma.PoolWhereInput = {
      networkId: query.network,
      ...(query.dex ? { dexId: query.dex } : {}),
      ...(query.search
        ? {
            OR: [
              { address: { contains: query.search, mode: 'insensitive' } },
              { name: { contains: query.search, mode: 'insensitive' } },
              {
                baseToken: {
                  symbol: { contains: query.search, mode: 'insensitive' },
                },
              },
              {
                quoteToken: {
                  symbol: { contains: query.search, mode: 'insensitive' },
                },
              },
            ],
          }
        : {}),
    };

    const rows = await this.prisma.pool.findMany({
      where,
      include: {
        dex: true,
        baseToken: true,
        quoteToken: true,
        snapshots: {
          orderBy: { observedAt: 'desc' },
          take: 1,
        },
      },
      orderBy: [{ poolCreatedAt: 'desc' }, { firstSeenAt: 'desc' }],
    });

    let mapped = rows.map((row) => this.mapPoolSummary(row, thresholds, now));

    if (query.ageMinDays !== undefined) {
      mapped = mapped.filter(
        (pool) => pool.ageDays !== null && pool.ageDays >= query.ageMinDays!,
      );
    }
    if (query.ageMaxDays !== undefined) {
      mapped = mapped.filter(
        (pool) => pool.ageDays !== null && pool.ageDays <= query.ageMaxDays!,
      );
    }
    if (query.minReserveUsd !== undefined) {
      mapped = mapped.filter((pool) => {
        const val = pool.latestSnapshot?.reserveUsd;
        return val !== null && val !== undefined && Number(val) >= query.minReserveUsd!;
      });
    }
    if (query.minVolume24hUsd !== undefined) {
      mapped = mapped.filter((pool) => {
        const val = pool.latestSnapshot?.volume24hUsd;
        return (
          val !== null && val !== undefined && Number(val) >= query.minVolume24hUsd!
        );
      });
    }
    if (query.status) {
      mapped = mapped.filter((pool) => pool.activityStatus === query.status);
    }

    mapped.sort((a, b) => this.comparePools(a, b, query.sort, query.order));

    const total = mapped.length;
    const totalPages = total === 0 ? 0 : Math.ceil(total / query.limit);
    const offset = (query.page - 1) * query.limit;
    const pageData = mapped.slice(offset, offset + query.limit);

    return {
      data: pageData,
      pagination: {
        page: query.page,
        limit: query.limit,
        total,
        totalPages,
      },
      asOf: now.toISOString(),
    };
  }

  async getPoolDetail(network: string, address: string): Promise<PoolDetailDto> {
    const now = new Date();
    const row = await this.prisma.pool.findUnique({
      where: {
        networkId_address: {
          networkId: network,
          address,
        },
      },
      include: {
        dex: true,
        baseToken: true,
        quoteToken: true,
        snapshots: {
          orderBy: { observedAt: 'desc' },
          take: 1,
        },
      },
    });

    if (!row) {
      throw new NotFoundException(
        `Pool ${address} on network ${network} was not found.`,
      );
    }

    return {
      ...this.mapPoolSummary(row, this.getActiveThresholds(), now),
      asOf: now.toISOString(),
    };
  }

  private mapPoolSummary(
    row: PoolWithRelations,
    thresholds: ActiveThresholds,
    now: Date,
  ): PoolSummaryDto {
    const latest = row.snapshots[0] ?? null;
    const latestSnapshot: PoolSnapshotDto | null = latest
      ? {
          id: latest.id,
          observedAt: latest.observedAt.toISOString(),
          reserveUsd: latest.reserveUsd?.toString() ?? null,
          fdvUsd: latest.fdvUsd?.toString() ?? null,
          marketCapUsd: latest.marketCapUsd?.toString() ?? null,
          baseTokenPriceUsd: latest.baseTokenPriceUsd?.toString() ?? null,
          quoteTokenPriceUsd: latest.quoteTokenPriceUsd?.toString() ?? null,
          volume24hUsd: latest.volume24hUsd?.toString() ?? null,
          buyCount24h: latest.buyCount24h,
          sellCount24h: latest.sellCount24h,
          buyers24h: latest.buyers24h,
          sellers24h: latest.sellers24h,
        }
      : null;

    const transactions24h = computeTransactions24h(
      latestSnapshot?.buyCount24h,
      latestSnapshot?.sellCount24h,
    );

    const activityStatus = classifyPoolActivity(
      {
        reserveUsd: latestSnapshot?.reserveUsd,
        volume24hUsd: latestSnapshot?.volume24hUsd,
        buyCount24h: latestSnapshot?.buyCount24h,
        sellCount24h: latestSnapshot?.sellCount24h,
      },
      thresholds,
    );

    return {
      id: row.id,
      networkId: row.networkId,
      address: row.address,
      dexId: row.dexId,
      dexName: row.dex.name,
      supportsLiquidityEvents: row.dex.supportsLiquidityEvents,
      name: row.name,
      baseToken: row.baseToken
        ? {
            address: row.baseToken.address,
            name: row.baseToken.name,
            symbol: row.baseToken.symbol,
            decimals: row.baseToken.decimals,
            imageUrl: row.baseToken.imageUrl,
          }
        : null,
      quoteToken: row.quoteToken
        ? {
            address: row.quoteToken.address,
            name: row.quoteToken.name,
            symbol: row.quoteToken.symbol,
            decimals: row.quoteToken.decimals,
            imageUrl: row.quoteToken.imageUrl,
          }
        : null,
      poolCreatedAt: row.poolCreatedAt?.toISOString() ?? null,
      ageDays: computePoolAgeDays(row.poolCreatedAt, now),
      firstSeenAt: row.firstSeenAt.toISOString(),
      lastSeenAt: row.lastSeenAt.toISOString(),
      eventCoverageStartAt: row.eventCoverageStartAt?.toISOString() ?? null,
      latestSnapshot,
      transactions24h,
      activityStatus,
    };
  }

  private comparePools(
    a: PoolSummaryDto,
    b: PoolSummaryDto,
    sort: PoolListQuery['sort'],
    order: PoolListQuery['order'],
  ): number {
    const direction = order === 'asc' ? 1 : -1;
    const getSortVal = (pool: PoolSummaryDto): number => {
      switch (sort) {
        case 'createdAt':
          return pool.poolCreatedAt ? Date.parse(pool.poolCreatedAt) : -1;
        case 'reserveUsd':
          return pool.latestSnapshot?.reserveUsd !== null &&
            pool.latestSnapshot?.reserveUsd !== undefined
            ? Number(pool.latestSnapshot.reserveUsd)
            : -1;
        case 'volume24hUsd':
          return pool.latestSnapshot?.volume24hUsd !== null &&
            pool.latestSnapshot?.volume24hUsd !== undefined
            ? Number(pool.latestSnapshot.volume24hUsd)
            : -1;
        case 'transactions24h':
          return pool.transactions24h ?? -1;
        case 'lastSeenAt':
          return Date.parse(pool.lastSeenAt);
      }
    };

    const diff = getSortVal(a) - getSortVal(b);
    return diff === 0 ? a.address.localeCompare(b.address) : diff * direction;
  }
}
