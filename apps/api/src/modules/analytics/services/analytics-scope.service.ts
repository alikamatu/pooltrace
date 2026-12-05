import { BadRequestException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { AppEnvConfig } from '../../../common/config/env.config';
import { PrismaService } from '../../../common/database/prisma.service';
import { defaultFreshnessPolicy } from '../calculations/readiness';

/** Allow small client/server clock skew on asOf. */
const FUTURE_ASOF_TOLERANCE_MS = 60_000;

/** Request scope shared by every analytics service: validation and DEX ordering. */
@Injectable()
export class AnalyticsScopeService {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(ConfigService) private readonly config: ConfigService<AppEnvConfig, true>,
  ) {}

  /**
   * Validates the request scope and returns the reference time.
   * 404 for an untracked network or unknown DEX; 400 for a future asOf.
   */
  async resolveScope(network: string, dex?: string, asOfRaw?: string): Promise<Date> {
    const asOf = asOfRaw ? new Date(asOfRaw) : new Date();
    if (asOf.getTime() > Date.now() + FUTURE_ASOF_TOLERANCE_MS) {
      throw new BadRequestException('asOf cannot be in the future.');
    }
    const dexes = await this.prisma.dex.findMany({ where: { networkId: network }, select: { dexId: true } });
    if (!dexes.length) {
      throw new NotFoundException(`Network '${network}' is not tracked.`);
    }
    if (dex && !dexes.some((d) => d.dexId === dex)) {
      throw new NotFoundException(`DEX '${dex}' is not tracked on network '${network}'.`);
    }
    return asOf;
  }

  /** LP-event DEXs (PumpSwap, Meteora DAMM v2) first, then any other DEX with pools. */
  async reportDexIds(network: string, poolDexIds: string[]): Promise<string[]> {
    const eventDexes = await this.prisma.dex.findMany({
      where: { networkId: network, supportsLiquidityEvents: true },
      select: { dexId: true },
      orderBy: { dexId: 'asc' },
    });
    return [...eventDexes.map((d) => d.dexId), ...[...new Set(poolDexIds)].sort()].filter(
      (d, i, all) => all.indexOf(d) === i,
    );
  }

  staleAfterMinutes(): number {
    return defaultFreshnessPolicy(this.config.get('SNAPSHOT_REFRESH_INTERVAL_MINUTES', { infer: true })).staleAfterMinutes;
  }
}
