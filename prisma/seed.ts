import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { PrismaClient } from '@prisma/client';

const envPath = resolve(process.cwd(), '.env');
if (existsSync(envPath) && typeof process.loadEnvFile === 'function') {
  process.loadEnvFile(envPath);
}

const prisma = new PrismaClient();

const DEFAULT_SYNC_RESOURCE_KEYS = [
  'dex-registry:solana',
  'pool-discovery:solana',
  'snapshot-refresh:solana',
  'liquidity-events:solana',
  'ohlcv-sync:solana',
  'analytics-refresh:solana',
] as const;

/**
 * Initializes baseline sync-state checkpoints without fabricating market data.
 * Real DEX, pool, snapshot, event, and OHLCV rows are populated exclusively from
 * validated CoinGecko Onchain API responses.
 */
async function main(): Promise<void> {
  for (const resourceKey of DEFAULT_SYNC_RESOURCE_KEYS) {
    await prisma.syncState.upsert({
      where: { resourceKey },
      update: {},
      create: { resourceKey },
    });
  }

  console.log(
    `Initialized ${DEFAULT_SYNC_RESOURCE_KEYS.length} baseline sync_states records.`,
  );
}

main()
  .catch((error: unknown) => {
    console.error('Database seed failed:', error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
