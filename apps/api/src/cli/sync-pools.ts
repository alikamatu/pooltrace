import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { AppModule } from '../app.module';
import { PoolDiscoveryService } from '../modules/pools/pool-discovery.service';

async function main(): Promise<void> {
  const maxPagesArg = Number.parseInt(process.argv[2] ?? '2', 10);
  const maxPages = Number.isFinite(maxPagesArg) ? maxPagesArg : 2;

  const app = await NestFactory.createApplicationContext(AppModule, {
    logger: ['log', 'warn', 'error'],
  });
  try {
    const poolDiscovery = app.get(PoolDiscoveryService);
    const result = await poolDiscovery.discoverPools({ maxPages });
    console.log(JSON.stringify(result, null, 2));
  } finally {
    await app.close();
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
