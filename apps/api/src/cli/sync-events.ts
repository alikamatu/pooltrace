import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { AppModule } from '../app.module';
import { LiquidityEventSyncService } from '../modules/liquidity-events/liquidity-event-sync.service';

async function main(): Promise<void> {
  const poolAddress = process.argv[2]?.trim();
  const limitArg = Number.parseInt(process.argv[3] ?? '5', 10);
  const limitPools = Number.isFinite(limitArg) ? limitArg : 5;

  const app = await NestFactory.createApplicationContext(AppModule, {
    logger: ['log', 'warn', 'error'],
  });
  try {
    const syncService = app.get(LiquidityEventSyncService);
    const result = poolAddress
      ? await syncService.syncPoolEvents('solana', poolAddress)
      : await syncService.syncSupportedPools(limitPools);
    console.log(JSON.stringify(result, null, 2));
  } finally {
    await app.close();
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
