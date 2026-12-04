import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { AppModule } from '../app.module';
import { PoolDiscoveryService } from '../modules/pools/pool-discovery.service';

function parseOptionalIntFlag(args: string[], prefix: string): number | undefined {
  const match = args.find((arg) => arg.startsWith(prefix));
  if (!match) {
    return undefined;
  }
  const value = Number.parseInt(match.slice(prefix.length), 10);
  return Number.isFinite(value) ? value : undefined;
}

function parseOptionalStringFlag(args: string[], prefix: string): string | undefined {
  const match = args.find((arg) => arg.startsWith(prefix));
  return match ? match.slice(prefix.length).trim() || undefined : undefined;
}

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  const positionalMaxPages = args.find((arg) => !arg.startsWith('--'));
  const maxPagesArg = Number.parseInt(positionalMaxPages ?? '2', 10);
  const maxPages = Number.isFinite(maxPagesArg) ? maxPagesArg : 2;
  const poolCreatedHourMin = parseOptionalIntFlag(args, '--min-hours=');
  const poolCreatedHourMax = parseOptionalIntFlag(args, '--max-hours=');
  const sort = parseOptionalStringFlag(args, '--sort=');
  const dexesRaw = parseOptionalStringFlag(args, '--dexes=');
  const dexIds = dexesRaw
    ? dexesRaw
        .split(',')
        .map((item) => item.trim())
        .filter(Boolean)
    : undefined;

  const app = await NestFactory.createApplicationContext(AppModule, {
    logger: ['log', 'warn', 'error'],
  });
  try {
    const poolDiscovery = app.get(PoolDiscoveryService);
    const result = await poolDiscovery.discoverPools({
      maxPages,
      ...(poolCreatedHourMin !== undefined ? { poolCreatedHourMin } : {}),
      ...(poolCreatedHourMax !== undefined ? { poolCreatedHourMax } : {}),
      ...(sort ? { sort } : {}),
      ...(dexIds && dexIds.length > 0 ? { dexIds } : {}),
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
