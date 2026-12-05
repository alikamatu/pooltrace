import { Inject, Injectable } from '@nestjs/common';
import type { DexDto, DexListResponse } from '@pooltrace/contracts';
import type { Prisma } from '@prisma/client';
import { PrismaService } from '../../common/database/prisma.service';
import type { NormalizedDexRecord } from '../../integrations/coingecko/mappers/coingecko.mappers';

@Injectable()
export class DexesService {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  async listDexes(networkId = 'solana'): Promise<DexListResponse> {
    const rows = await this.prisma.dex.findMany({
      where: { networkId },
      orderBy: [{ supportsLiquidityEvents: 'desc' }, { name: 'asc' }],
      include: { _count: { select: { pools: true } } },
    });

    const data: DexDto[] = rows.map((row) => ({
      id: row.id,
      networkId: row.networkId,
      dexId: row.dexId,
      name: row.name,
      supportsLiquidityEvents: row.supportsLiquidityEvents,
      lastSyncedAt: row.lastSyncedAt.toISOString(),
      trackedPools: row._count.pools,
    }));

    return {
      data,
      asOf: new Date().toISOString(),
    };
  }

  async upsertDexes(records: NormalizedDexRecord[]): Promise<number> {
    // Deduplicate in-batch by (networkId, dexId) so overlapping pages never write twice
    const uniqueRecords = new Map<string, NormalizedDexRecord>();
    for (const record of records) {
      uniqueRecords.set(`${record.networkId}:${record.dexId}`, record);
    }

    const now = new Date();
    for (const record of uniqueRecords.values()) {
      await this.prisma.dex.upsert({
        where: {
          networkId_dexId: {
            networkId: record.networkId,
            dexId: record.dexId,
          },
        },
        update: {
          name: record.name,
          supportsLiquidityEvents: record.supportsLiquidityEvents,
          lastSyncedAt: now,
          rawPayload: record.rawPayload as Prisma.InputJsonValue,
        },
        create: {
          networkId: record.networkId,
          dexId: record.dexId,
          name: record.name,
          supportsLiquidityEvents: record.supportsLiquidityEvents,
          lastSyncedAt: now,
          rawPayload: record.rawPayload as Prisma.InputJsonValue,
        },
      });
    }
    return uniqueRecords.size;
  }
}
