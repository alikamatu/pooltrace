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
      version: '1.1.0',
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
          formula: 'active_pools_aged_>=_N / classifiable_pools_aged_>=_N * 100',
          notes:
            'Cross-sectional: of the tracked pools at least N days old now, the share that is active now. Not a survival probability: pools that died before discovery are not in the sample. Unclassifiable pools are left out of the denominator. Each rate carries a 95% Wilson score interval and its sample size; below 30 classifiable pools a rate is reported as an insufficient sample, not a finding.',
        },
        {
          id: 'lp-event-flow',
          title: 'Liquidity Event Flow (price-checked)',
          formula:
            'net_lp_event_flow_usd = SUM(effective_usd WHERE kind = add) - SUM(effective_usd WHERE kind = remove)',
          notes:
            "Each LP event is valued at the moment it happened. The provider's stated USD is used unless it fails a price check: side_mismatch (PumpSwap deposits are proportional, so the two sides' USD values must be within 5x) or off_daily_range (the event's base price is outside 1/5 of the day's low to 5x the day's high). Failed events are re-derived from the quote side (2 x quote value) or the daily close when the quote token is SOL, USDC or USDT; otherwise, and when no USD is stated, they are excluded and counted, making totals lower bounds. Only pools whose event history is fully ingested count, and only PumpSwap and Meteora DAMM v2 have event coverage.",
        },
        {
          id: 'flow-vs-tvl',
          title: 'Event Flow Is Not TVL',
          formula: 'reserve_change != net_lp_event_flow_usd',
          notes:
            'Reserve (TVL) also moves with token prices and trading fees and swaps, while LP flow counts only deposits and withdrawals valued at event time. A pool can show positive net flow and a falling reserve. PoolTrace never derives historical reserve from flow, and current reserve comes only from snapshots.',
        },
        {
          id: 'ohlcv-volume',
          title: 'Historical OHLCV',
          formula: 'candle(pool, timeframe, candle_time) from CoinGecko OHLCV; trend = SUM(daily volume_usd) per UTC day',
          notes:
            'Daily candles are synced from CoinGecko for a subset of pools and stored once per pool, timeframe and candle time; hourly and minute candles are fetched on demand and stored the same way. Days with no trades have no candle. Candles feed the price and volume charts and the volume trend, which covers only pools with stored candles and reports that count each day. They are never used as a substitute for historical reserve.',
        },
        {
          id: 'reserve-distribution',
          title: 'Reserve Distribution',
          formula: "band(latest_snapshot.reserve_usd), median, top-10% share = SUM(top ceil(10%) reserves) / SUM(reserves)",
          notes:
            "Each tracked pool's reserve from its latest snapshot, the same figure the overview total sums, grouped into bands whose $5K edge matches the activity reserve floor.",
        },
        {
          id: 'dex-comparison',
          title: 'DEX Comparison',
          formula: 'difference = rate_A - rate_B, 95% Newcombe hybrid-score interval',
          notes:
            'Every DEX is measured with the same rules. A difference is called only when both DEXs have at least 30 classifiable pools and the interval excludes zero; otherwise the result is no clear difference or insufficient data. Results describe the tracked sample, not each DEX as a whole.',
        },
      ],
      supportedDexes,
      coverageCaveats: [
        'Initial liquidity-event analysis covers PumpSwap and Meteora DAMM v2 only.',
        'CoinGecko liquidity event history begins from May 2026 onwards; incomplete pre-coverage windows are excluded from fixed first-7d/first-30d LP flow calculations.',
        'Current reserve snapshots cannot retroactively reconstruct historical reserve at pool creation.',
        'Missing or null API fields are never coerced to zero.',
        'Snapshot history is shallow (often one snapshot per pool), so activity is a point-in-time reading, not a trend.',
        'Pool discovery covers selected creation windows, so the tracked sample is not every pool launched on Solana.',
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
