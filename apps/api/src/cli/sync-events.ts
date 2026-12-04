import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { AppModule } from '../app.module';
import {
  LiquidityEventSyncService,
  type PoolEventSyncResult,
} from '../modules/liquidity-events/liquidity-event-sync.service';

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  let networkId = 'solana';
  let limitPools = 5;
  let maxPages: number | undefined;
  let perPage: number | undefined;
  let resumeFromCheckpoint: boolean | undefined;
  const addresses: string[] = [];

  for (const arg of args) {
    if (arg.startsWith('--network=')) {
      const value = arg.slice('--network='.length).trim();
      if (value) networkId = value;
      continue;
    }
    if (arg.startsWith('--limit=')) {
      const n = Number.parseInt(arg.slice('--limit='.length), 10);
      if (Number.isFinite(n) && n > 0) limitPools = n;
      continue;
    }
    if (arg.startsWith('--max-pages=')) {
      const n = Number.parseInt(arg.slice('--max-pages='.length), 10);
      if (Number.isFinite(n) && n > 0) maxPages = n;
      continue;
    }
    if (arg.startsWith('--per-page=')) {
      const n = Number.parseInt(arg.slice('--per-page='.length), 10);
      if (Number.isFinite(n) && n > 0) perPage = n;
      continue;
    }
    if (arg === '--no-resume') {
      resumeFromCheckpoint = false;
      continue;
    }
    for (const part of arg.split(',')) {
      const trimmed = part.trim();
      if (trimmed) addresses.push(trimmed);
    }
  }

  const app = await NestFactory.createApplicationContext(AppModule, {
    logger: ['log', 'warn', 'error'],
  });
  try {
    const syncService = app.get(LiquidityEventSyncService);
    const options = {
      ...(maxPages !== undefined ? { maxPages } : {}),
      ...(perPage !== undefined ? { perPage } : {}),
      ...(resumeFromCheckpoint !== undefined ? { resumeFromCheckpoint } : {}),
    };

    if (addresses.length === 0) {
      const result = await syncService.syncSupportedPools(limitPools);
      console.log(JSON.stringify(result, null, 2));
      return;
    }

    if (addresses.length === 1) {
      const result = await syncService.syncPoolEvents(
        networkId,
        addresses[0]!,
        options,
      );
      console.log(JSON.stringify(result, null, 2));
      return;
    }

    const uniqueAddresses = Array.from(new Set(addresses));
    const results: PoolEventSyncResult[] = [];
    const failures: Array<{ poolAddress: string; error: string }> = [];

    for (const address of uniqueAddresses) {
      try {
        results.push(
          await syncService.syncPoolEvents(networkId, address, options),
        );
      } catch (error: unknown) {
        failures.push({
          poolAddress: address,
          error: error instanceof Error ? error.message : String(error),
        });
      }
    }

    console.log(
      JSON.stringify(
        {
          networkId,
          poolsTargeted: uniqueAddresses.length,
          poolsPopulated: results.filter((r) => r.resultKind === 'populated')
            .length,
          poolsEmpty: results.filter((r) => r.resultKind === 'empty').length,
          poolsPartial: results.filter((r) => r.resultKind === 'partial')
            .length,
          poolsSkipped: results.filter((r) => r.resultKind === 'skipped')
            .length,
          poolsFailed:
            failures.length +
            results.filter((r) => r.resultKind === 'failed').length,
          totalEventsFetched: results.reduce(
            (sum, r) => sum + r.eventsFetched,
            0,
          ),
          totalEventsInserted: results.reduce(
            (sum, r) => sum + r.eventsInserted,
            0,
          ),
          totalDuplicatesSkipped: results.reduce(
            (sum, r) => sum + r.duplicatesSkipped,
            0,
          ),
          totalApiRequests: results.reduce((sum, r) => sum + r.apiRequests, 0),
          results,
          failures,
        },
        null,
        2,
      ),
    );
  } finally {
    await app.close();
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
