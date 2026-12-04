import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import type { OhlcvTimeframe } from '@pooltrace/contracts';
import { AppModule } from '../app.module';
import {
  OhlcvSyncService,
  type OhlcvSyncResult,
} from '../modules/ohlcv/ohlcv-sync.service';

function parseTimeframe(raw: string): OhlcvTimeframe {
  if (raw === 'day' || raw === 'hour' || raw === 'minute') {
    return raw;
  }
  return 'day';
}

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  let networkId = 'solana';
  let timeframe: OhlcvTimeframe = 'day';
  let limitPools = 10;
  let maxPages: number | undefined;
  let limitPerPage: number | undefined;
  let includeEmptyIntervals = false;
  let resumeFromCheckpoint: boolean | undefined;
  const addresses: string[] = [];

  for (const arg of args) {
    if (arg.startsWith('--network=')) {
      const val = arg.slice('--network='.length).trim();
      if (val) networkId = val;
      continue;
    }
    if (arg.startsWith('--timeframe=')) {
      timeframe = parseTimeframe(arg.slice('--timeframe='.length).trim());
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
    if (arg.startsWith('--limit-per-page=')) {
      const n = Number.parseInt(arg.slice('--limit-per-page='.length), 10);
      if (Number.isFinite(n) && n > 0) limitPerPage = n;
      continue;
    }
    if (arg === '--include-empty') {
      includeEmptyIntervals = true;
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
    const syncService = app.get(OhlcvSyncService);
    const options = {
      timeframe,
      includeEmptyIntervals,
      ...(maxPages !== undefined ? { maxPages } : {}),
      ...(limitPerPage !== undefined ? { limitPerPage } : {}),
      ...(resumeFromCheckpoint !== undefined ? { resumeFromCheckpoint } : {}),
    };

    if (addresses.length === 0) {
      const results = await syncService.syncRecentPools(limitPools, options);
      console.log(JSON.stringify(results, null, 2));
      return;
    }

    if (addresses.length === 1) {
      const result = await syncService.syncPoolOhlcv(
        networkId,
        addresses[0]!,
        options,
      );
      console.log(JSON.stringify(result, null, 2));
      return;
    }

    const uniqueAddresses = Array.from(new Set(addresses));
    const results: OhlcvSyncResult[] = [];
    const failures: Array<{ poolAddress: string; error: string }> = [];

    for (const address of uniqueAddresses) {
      try {
        results.push(
          await syncService.syncPoolOhlcv(networkId, address, options),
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
          timeframe,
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
          totalCandlesFetched: results.reduce(
            (sum, r) => sum + r.candlesFetched,
            0,
          ),
          totalCandlesUpserted: results.reduce(
            (sum, r) => sum + r.candlesUpserted,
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
