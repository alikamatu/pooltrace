import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { AppEnvConfig } from '../../common/config/env.config';

@Injectable()
export class CoinGeckoConfig {
  readonly baseUrl: string;
  readonly apiKey: string;
  readonly networkId: string;
  readonly pumpswapDexId: string;
  readonly meteoraDammV2DexId: string;
  readonly requestTimeoutMs = 15_000;
  readonly maxRetries = 3;

  constructor(private readonly configService: ConfigService<AppEnvConfig, true>) {
    this.baseUrl = this.configService
      .get('COINGECKO_API_BASE_URL', { infer: true })
      .replace(/\/+$/, '');
    this.apiKey = this.configService.get('COINGECKO_API_KEY', { infer: true });
    this.networkId = this.configService.get('COINGECKO_NETWORK_ID', {
      infer: true,
    });
    this.pumpswapDexId = this.configService.get('COINGECKO_PUMPSWAP_DEX_ID', {
      infer: true,
    });
    this.meteoraDammV2DexId = this.configService.get(
      'COINGECKO_METEORA_DAMM_V2_DEX_ID',
      { infer: true },
    );
  }

  hasApiKey(): boolean {
    return this.apiKey.trim().length > 0 && this.apiKey !== 'replace_me';
  }
}
