import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { AppModule } from '../app.module';
import { PoolDetailSyncService } from '../modules/pools/pool-detail-sync.service';

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  let networkId = 'solana';
  const addresses: string[] = [];

  for (const arg of args) {
    if (arg.startsWith('--network=')) {
      const value = arg.slice('--network='.length).trim();
      if (value) {
        networkId = value;
      }
      continue;
    }
    for (const part of arg.split(',')) {
      const trimmed = part.trim();
      if (trimmed) {
        addresses.push(trimmed);
      }
    }
  }

  if (addresses.length === 0) {
    console.error(
      'Usage: pnpm sync:pool-detail <pool_address> [pool_address_2 ...] [--network=solana]',
    );
    process.exitCode = 1;
    return;
  }

  const app = await NestFactory.createApplicationContext(AppModule, {
    logger: ['log', 'warn', 'error'],
  });

  try {
    const detailSync = app.get(PoolDetailSyncService);
    const result =
      addresses.length === 1
        ? await detailSync.fetchAndPersistPoolDetail(networkId, addresses[0]!)
        : await detailSync.fetchAndPersistPoolDetails(networkId, addresses);
    console.log(JSON.stringify(result, null, 2));
  } finally {
    await app.close();
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
