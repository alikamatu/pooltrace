import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { MethodologyResponse } from '@pooltrace/contracts';
import type { AppEnvConfig } from '../../common/config/env.config';
import { PrismaService } from '../../common/database/prisma.service';
import { DexesService } from '../dexes/dexes.service';
import { PoolsService } from '../pools/pools.service';

@Injectable()
export class MethodologyService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly configService: ConfigService<AppEnvConfig, true>,
    private readonly dexesService: DexesService,
    private readonly poolsService: PoolsService,
  ) {}

  async getMethodology(): Promise<MethodologyResponse> {
    const thresholds = this.poolsService.getActiveThresholds();
    const [{ data: supportedDexes }, latestSync] = await Promise.all([
      this.dexesService.listDexes(
        this.configService.get('COINGECKO_NETWORK_ID', { infer: true }),
      ),
      this.prisma.syncState.findFirst({
        where: { lastSuccessfulAt: { not: null } },
        orderBy: { lastSuccessfulAt: 'desc' },
        select: { lastSuccessfulAt: true },
      }),
    ]);

    return {
      version: '1.0.0',
      attribution: {
        provider: 'CoinGecko',
        statement:
          'Solana on-chain pool, OHLCV, and liquidity event data powered by the CoinGecko API.',
        url: 'https://www.coingecko.com/en/api',
      },
      thresholds,
      definitions: [
        {
          id: 'active-pool',
          title: 'Current Active-Pool Classification',
          formula: `reserve_usd >= ${thresholds.reserveUsd} AND volume_24h_usd >= ${thresholds.volume24hUsd} AND transactions_24h >= ${thresholds.transactions24h}`,
          notes:
            'Thresholds are inclusive and USD values are compared as exact decimals. transactions_24h = buys_24h + sells_24h. The pool is classified from its latest valid snapshot: the newest snapshot from the last 24 hours that has every input present and non-negative (a newer incomplete snapshot does not hide an earlier complete one). With no such snapshot the pool is unclassifiable, with a reason (no_snapshot, snapshot_expired, missing_inputs, invalid_inputs), and is excluded from activity-rate denominators rather than marked inactive. Thresholds can be overridden per request (activeMinReserveUsd, activeMinVolume24hUsd, activeMinTransactions24h) for sensitivity analysis.',
        },
        {
          id: 'age-activity-rate',
          title: 'Age-Based Activity Rates (7d+ / 30d+)',
          formula:
            'active_pools_aged_>=_N / classifiable_pools_aged_>=_N * 100',
          notes:
            'Cross-sectional activity rate among pools currently at least N days old; not a continuous survival probability.',
        },
        {
          id: 'lp-event-flow',
          title: 'Liquidity Event Flow',
          formula:
            'net_lp_event_flow_usd = SUM(volume_in_usd WHERE kind = add) - SUM(volume_in_usd WHERE kind = remove)',
          notes:
            'Event-time USD flow measure across supported DEXs only. Not current TVL, historical TVL, or exact reserve delta.',
        },
        {
          id: 'ohlcv-volume',
          title: 'OHLCV Trading Activity',
          formula: 'SUM(daily_ohlcv_volume_usd)',
          notes:
            'Trading price and volume series only; never substituted for historical liquidity reserves.',
        },
      ],
      supportedDexes,
      coverageCaveats: [
        'Initial liquidity-event analysis covers PumpSwap and Meteora DAMM v2 only.',
        'CoinGecko liquidity event history begins from May 2026 onwards; incomplete pre-coverage windows are excluded from fixed first-7d/first-30d LP flow calculations.',
        'Current reserve snapshots cannot retroactively reconstruct historical reserve at pool creation.',
        'Missing or null API fields are never coerced to zero.',
      ],
      refreshCadenceMinutes: {
        poolDiscovery: this.configService.get(
          'POOL_DISCOVERY_INTERVAL_MINUTES',
          { infer: true },
        ),
        snapshotRefresh: this.configService.get(
          'SNAPSHOT_REFRESH_INTERVAL_MINUTES',
          { infer: true },
        ),
        liquidityEventRefresh: this.configService.get(
          'LIQUIDITY_EVENT_REFRESH_INTERVAL_MINUTES',
          { infer: true },
        ),
        analyticsRefresh: this.configService.get(
          'ANALYTICS_REFRESH_INTERVAL_MINUTES',
          { infer: true },
        ),
      },
      lastSuccessfulSyncAt: latestSync?.lastSuccessfulAt?.toISOString() ?? null,
      asOf: new Date().toISOString(),
    };
  }
}
