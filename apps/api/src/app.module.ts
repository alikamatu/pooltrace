import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { validateEnv } from './common/config/env.config';
import { DatabaseModule } from './common/database/database.module';
import { CoinGeckoModule } from './integrations/coingecko/coingecko.module';
import { AnalyticsModule } from './modules/analytics/analytics.module';
import { DexesModule } from './modules/dexes/dexes.module';
import { HealthModule } from './modules/health/health.module';
import { LiquidityEventsModule } from './modules/liquidity-events/liquidity-events.module';
import { MethodologyModule } from './modules/methodology/methodology.module';
import { OhlcvModule } from './modules/ohlcv/ohlcv.module';
import { PoolsModule } from './modules/pools/pools.module';
import { SnapshotsModule } from './modules/snapshots/snapshots.module';
import { SyncModule } from './modules/sync/sync.module';
import { TokensModule } from './modules/tokens/tokens.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: ['../../.env', '.env'],
      validate: validateEnv,
    }),
    DatabaseModule,
    SyncModule,
    CoinGeckoModule,
    HealthModule,
    DexesModule,
    TokensModule,
    PoolsModule,
    SnapshotsModule,
    LiquidityEventsModule,
    OhlcvModule,
    AnalyticsModule,
    MethodologyModule,
  ],
})
export class AppModule {}
