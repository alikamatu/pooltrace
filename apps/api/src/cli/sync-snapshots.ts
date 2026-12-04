import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { AppModule } from '../app.module';
import { SnapshotSyncService } from '../modules/snapshots/snapshot-sync.service';

async function main(): Promise<void> {
  const arg = process.argv[2]?.trim();
  const limitArg = Number.parseInt(arg ?? '5', 10);

  const app = await NestFactory.createApplicationContext(AppModule, {
    logger: ['log', 'warn', 'error'],
  });
  try {
    const snapshotSync = app.get(SnapshotSyncService);
    const result =
      arg && !Number.isFinite(limitArg)
        ? await snapshotSync.refreshPoolSnapshot('solana', arg)
        : await snapshotSync.refreshMonitoredPools({
            limitPools: Number.isFinite(limitArg) ? limitArg : 5,
          });
    console.log(JSON.stringify(result, null, 2));
  } finally {
    await app.close();
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
