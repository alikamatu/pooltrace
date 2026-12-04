import { Module } from '@nestjs/common';
import { CoinGeckoClient } from './coingecko.client';
import { CoinGeckoConfig } from './coingecko.config';

@Module({
  providers: [CoinGeckoConfig, CoinGeckoClient],
  exports: [CoinGeckoConfig, CoinGeckoClient],
})
export class CoinGeckoModule {}
