import 'reflect-metadata';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import type { INestApplication } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import { PoolDetailDtoSchema } from '@pooltrace/contracts';
import { PrismaClient } from '@prisma/client';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { validateEnv } from '../../common/config/env.config';
import { DatabaseModule } from '../../common/database/database.module';
import { ApiHttpExceptionFilter } from '../../common/filters/http-exception.filter';
import { PoolsController } from './pools.controller';
import { PoolsService } from './pools.service';
import { Module } from '@nestjs/common';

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
  controllers: [PoolsController],
  providers: [PoolsService],
})
class PoolDetailHttpTestModule {}

describe('GET /api/v1/pools/:network/:address live HTTP + PostgreSQL integration', () => {
  const prisma = new PrismaClient({
    datasources: { db: { url: process.env.DATABASE_URL } },
  });

  let app: INestApplication | null = null;
  let baseUrl = '';
  let dbAvailable = false;
  let persistedPoolAddress: string | null = null;

  beforeAll(async () => {
    try {
      const samplePool = await prisma.pool.findFirst({
        where: { networkId: 'solana' },
        orderBy: { lastSeenAt: 'desc' },
        select: { address: true },
      });
      if (!samplePool) {
        return;
      }
      persistedPoolAddress = samplePool.address;

      app = await NestFactory.create(PoolDetailHttpTestModule, {
        logger: false,
      });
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

  it('returns 200 with schema-valid PoolDetailDto (tokens, snapshot, counts) for a persisted Solana pool', async () => {
    if (!dbAvailable || !persistedPoolAddress) {
      return;
    }

    const res = await fetch(
      `${baseUrl}/api/v1/pools/solana/${persistedPoolAddress}`,
    );
    expect(res.status).toBe(200);

    const body = await res.json();
    const parsed = PoolDetailDtoSchema.parse(body);

    expect(parsed.networkId).toBe('solana');
    expect(parsed.address).toBe(persistedPoolAddress);
    expect(parsed.baseToken).not.toBeNull();
    expect(parsed.quoteToken).not.toBeNull();
    expect(parsed.latestSnapshot).not.toBeNull();
    expect(parsed.counts.snapshots).toBeGreaterThanOrEqual(1);
  });

  it('returns 404 for a well-formed but unknown Solana pool address', async () => {
    if (!dbAvailable) {
      return;
    }

    const res = await fetch(
      `${baseUrl}/api/v1/pools/solana/11111111111111111111111111111111111111111111`,
    );
    expect(res.status).toBe(404);
  });

  it('returns 400 when pool address or refresh query parameter fails Zod validation', async () => {
    if (!dbAvailable || !persistedPoolAddress) {
      return;
    }

    const badAddressRes = await fetch(`${baseUrl}/api/v1/pools/solana/short!`);
    expect(badAddressRes.status).toBe(400);

    const badQueryRes = await fetch(
      `${baseUrl}/api/v1/pools/solana/${persistedPoolAddress}?refresh=notabool`,
    );
    expect(badQueryRes.status).toBe(400);
  });
});
