import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { ScheduleModule } from '@nestjs/schedule';
import { validateEnv } from './common/config/env.config';
import { DatabaseModule } from './common/database/database.module';
import { CoinGeckoModule } from './integrations/coingecko/coingecko.module';
import { AnalyticsRefreshJob } from './jobs/analytics-refresh.job';
import { DexSyncJob } from './jobs/dex-sync.job';
import { LiquidityEventSyncJob } from './jobs/liquidity-event-sync.job';
import { OhlcvSyncJob } from './jobs/ohlcv-sync.job';
import { PoolDiscoveryJob } from './jobs/pool-discovery.job';
import { SnapshotRefreshJob } from './jobs/snapshot-refresh.job';
import { AnalyticsModule } from './modules/analytics/analytics.module';
import { DexesModule } from './modules/dexes/dexes.module';
import { PoolsModule } from './modules/pools/pools.module';
import { TokensModule } from './modules/tokens/tokens.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: ['../../.env', '.env'],
      validate: validateEnv,
    }),
    ScheduleModule.forRoot(),
    DatabaseModule,
    CoinGeckoModule,
    DexesModule,
    TokensModule,
    PoolsModule,
    AnalyticsModule,
  ],
  providers: [
    DexSyncJob,
    PoolDiscoveryJob,
    SnapshotRefreshJob,
    LiquidityEventSyncJob,
    OhlcvSyncJob,
    AnalyticsRefreshJob,
  ],
})
export class WorkerModule {}
