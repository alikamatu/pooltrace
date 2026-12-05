import { Inject, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type {
  ActiveThresholds,
  ActivityThresholdOverrides,
  ThresholdsSource,
} from '@pooltrace/contracts';
import type { AppEnvConfig } from '../../../common/config/env.config';
import { defaultFreshnessPolicy } from '../calculations/readiness';
import { assertValidThresholds } from '../calculations/activity-classification';

/** Reads and validates the configured default thresholds. */
export function thresholdsFromConfig(
  configService: ConfigService<AppEnvConfig, true>,
): ActiveThresholds {
  return assertValidThresholds({
    reserveUsd: configService.get('ACTIVE_MIN_RESERVE_USD', { infer: true }),
    volume24hUsd: configService.get('ACTIVE_MIN_VOLUME_24H_USD', { infer: true }),
    transactions24h: configService.get('ACTIVE_MIN_TRANSACTIONS_24H', { infer: true }),
  });
}

/** Max snapshot age (minutes) usable for classification: its 24h metrics must overlap the last 24h. */
export function snapshotMaxAgeFromConfig(
  configService: ConfigService<AppEnvConfig, true>,
): number {
  return defaultFreshnessPolicy(
    configService.get('SNAPSHOT_REFRESH_INTERVAL_MINUTES', { infer: true }),
  ).expiredAfterMinutes;
}

/**
 * Activity thresholds. Defaults come from configuration
 * (ACTIVE_MIN_RESERVE_USD, ACTIVE_MIN_VOLUME_24H_USD,
 * ACTIVE_MIN_TRANSACTIONS_24H); callers may override any of them per request
 * for sensitivity analysis.
 */
@Injectable()
export class ActivityThresholdsService {
  private readonly defaults: ActiveThresholds;

  constructor(
    @Inject(ConfigService)
    configService: ConfigService<AppEnvConfig, true>,
  ) {
    this.defaults = thresholdsFromConfig(configService);
  }

  getDefaults(): ActiveThresholds {
    return { ...this.defaults };
  }

  resolve(overrides: ActivityThresholdOverrides = {}): {
    thresholds: ActiveThresholds;
    source: ThresholdsSource;
  } {
    const overridden =
      overrides.activeMinReserveUsd !== undefined ||
      overrides.activeMinVolume24hUsd !== undefined ||
      overrides.activeMinTransactions24h !== undefined;
    return {
      thresholds: assertValidThresholds({
        reserveUsd: overrides.activeMinReserveUsd ?? this.defaults.reserveUsd,
        volume24hUsd: overrides.activeMinVolume24hUsd ?? this.defaults.volume24hUsd,
        transactions24h:
          overrides.activeMinTransactions24h ?? this.defaults.transactions24h,
      }),
      source: overridden ? 'request' : 'config',
    };
  }
}
