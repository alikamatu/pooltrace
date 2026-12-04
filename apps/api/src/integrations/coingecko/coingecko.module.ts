import { Module } from '@nestjs/common';
import {
  COINGECKO_AXIOS_INSTANCE,
  CoinGeckoClient,
  createCoinGeckoAxiosInstance,
} from './coingecko.client';
import { CoinGeckoConfig } from './coingecko.config';

@Module({
  providers: [
    CoinGeckoConfig,
    {
      provide: COINGECKO_AXIOS_INSTANCE,
      inject: [CoinGeckoConfig],
      useFactory: (config: CoinGeckoConfig) =>
        createCoinGeckoAxiosInstance(config),
    },
    CoinGeckoClient,
  ],
  exports: [CoinGeckoConfig, CoinGeckoClient, COINGECKO_AXIOS_INSTANCE],
})
export class CoinGeckoModule {}
