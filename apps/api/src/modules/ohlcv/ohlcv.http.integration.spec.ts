import 'reflect-metadata';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { Module, type INestApplication } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import { PoolOhlcvResponseSchema } from '@pooltrace/contracts';
import { PrismaClient } from '@prisma/client';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { validateEnv } from '../../common/config/env.config';
import { DatabaseModule } from '../../common/database/database.module';
import { ApiHttpExceptionFilter } from '../../common/filters/http-exception.filter';
import { OhlcvController } from './ohlcv.controller';
import { OhlcvService } from './ohlcv.service';

const envPath = resolve(process.cwd(), '../../.env');
if (existsSync(envPath) && typeof process.loadEnvFile === 'function') {
  process.loadEnvFile(envPath);
}

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      validate: validateEnv,
    }),
    DatabaseModule,
  ],
  controllers: [OhlcvController],
  providers: [OhlcvService],
})
class OhlcvHttpTestModule {}

describe('GET /api/v1/pools/:network/:address/ohlcv live HTTP + PostgreSQL integration', () => {
  const prisma = new PrismaClient({
    datasources: { db: { url: process.env.DATABASE_URL } },
  });

  let app: INestApplication | null = null;
  let baseUrl = '';
  let dbAvailable = false;
  let poolWithCandlesAddress: string | null = null;

  beforeAll(async () => {
    try {
      const candleRow = await prisma.poolOhlcvCandle.findFirst({
        where: { timeframe: 'day', pool: { networkId: 'solana' } },
        select: { pool: { select: { address: true } } },
      });
      const fallbackPool = candleRow
        ? null
        : await prisma.pool.findFirst({
            where: { networkId: 'solana' },
            select: { address: true },
          });

      poolWithCandlesAddress =
        candleRow?.pool.address ?? fallbackPool?.address ?? null;
      if (!poolWithCandlesAddress) {
        return;
      }

      app = await NestFactory.create(OhlcvHttpTestModule, { logger: false });
      app.setGlobalPrefix('api/v1');
      app.useGlobalFilters(new ApiHttpExceptionFilter());
      await app.listen(0, '127.0.0.1');
      baseUrl = await app.getUrl();
      dbAvailable = true;
    } catch {
      dbAvailable = false;
    }
  });

  afterAll(async () => {
    if (app) {
      await app.close();
    }
    await prisma.$disconnect();
  });

  it('returns 200 with schema-valid daily OHLCV candles in ascending chronological order', async () => {
    if (!dbAvailable || !poolWithCandlesAddress) {
      return;
    }

    const res = await fetch(
      `${baseUrl}/api/v1/pools/solana/${poolWithCandlesAddress}/ohlcv?timeframe=day`,
    );
    expect(res.status).toBe(200);

    const parsed = PoolOhlcvResponseSchema.parse(await res.json());
    expect(parsed.networkId).toBe('solana');
    expect(parsed.poolAddress).toBe(poolWithCandlesAddress);
    expect(parsed.timeframe).toBe('day');

    for (let i = 1; i < parsed.data.length; i += 1) {
      expect(Date.parse(parsed.data[i]!.candleTime)).toBeGreaterThan(
        Date.parse(parsed.data[i - 1]!.candleTime),
      );
    }
  });

  it('returns 404 for unknown pool and 400 for invalid timeframe', async () => {
    if (!dbAvailable || !poolWithCandlesAddress) {
      return;
    }

    const notFoundRes = await fetch(
      `${baseUrl}/api/v1/pools/solana/11111111111111111111111111111111111111111111/ohlcv?timeframe=day`,
    );
    expect(notFoundRes.status).toBe(404);

    const badTimeframeRes = await fetch(
      `${baseUrl}/api/v1/pools/solana/${poolWithCandlesAddress}/ohlcv?timeframe=week`,
    );
    expect(badTimeframeRes.status).toBe(400);
  });
});
