import { Inject, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { AppEnvConfig } from '../../common/config/env.config';

const UNRESOLVED_PLACEHOLDER = 'resolve_from_api';

@Injectable()
export class CoinGeckoConfig {
  readonly baseUrl: string;
  readonly apiKey: string;
  readonly networkId: string;
  readonly pumpswapDexId: string;
  readonly meteoraDammV2DexId: string;
  readonly requestTimeoutMs: number;
  readonly maxRetries: number;
  readonly maxConcurrency: number;

  constructor(
    @Inject(ConfigService)
    private readonly configService: ConfigService<AppEnvConfig, true>,
  ) {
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
    this.requestTimeoutMs = this.configService.get(
      'COINGECKO_REQUEST_TIMEOUT_MS',
      { infer: true },
    );
    this.maxRetries = this.configService.get('COINGECKO_MAX_RETRIES', {
      infer: true,
    });
    this.maxConcurrency = this.configService.get('COINGECKO_MAX_CONCURRENCY', {
      infer: true,
    });
  }

  hasApiKey(): boolean {
    const trimmed = this.apiKey.trim();
    return trimmed.length > 0 && trimmed !== 'replace_me';
  }

  getEventSupportedDexIds(): string[] {
    const configured = [this.pumpswapDexId, this.meteoraDammV2DexId]
      .map((id) => id.trim())
      .filter((id) => id.length > 0 && id !== UNRESOLVED_PLACEHOLDER);

    return configured.length > 0 ? configured : ['pumpswap', 'meteora-damm-v2'];
  }
}
