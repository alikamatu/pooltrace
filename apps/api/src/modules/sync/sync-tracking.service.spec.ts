import { Logger } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import { describe, expect, it, vi } from 'vitest';
import type { AppEnvConfig } from '../../common/config/env.config';
import type { PrismaService } from '../../common/database/prisma.service';
import { logStructured } from '../../common/logging/structured-logger';
import { SyncTrackingService } from './sync-tracking.service';


/** Mirrors the service's "latest non-skipped run per resource" query over mocked states. */
function attachDecisiveRuns(prisma: PrismaService): void {
  const p = prisma as unknown as {
    syncState: { findMany: () => Promise<Array<{ id: string; runs: Array<{ status: string }> }>> };
    syncRun: Record<string, unknown>;
  };
  p.syncRun.findMany = vi.fn(async () => {
    const states = await p.syncState.findMany();
    return states.flatMap((state) =>
      state.runs
        .filter((run) => run.status !== 'skipped')
        .slice(0, 1)
        .map((run) => ({ resultKind: null, ...run, syncStateId: state.id })),
    );
  });
}

describe('Structured operational logging & SyncTrackingService', () => {
  it('redacts API keys in structured JSON logs', () => {
    const logger = new Logger('TestLogger');
    const spy = vi.spyOn(logger, 'warn').mockImplementation(() => {});

    logStructured(logger, 'warn', 'sync.partial', {
      resourceKey: 'pool-discovery:solana',
      apiKey: 'should-never-appear',
      detail: 'Upstream error with CG-SuperSecretKey999999',
    });

    expect(spy).toHaveBeenCalledTimes(1);
    const logged = spy.mock.calls[0]?.[0] as string;
    const parsed = JSON.parse(logged) as Record<string, unknown>;
    expect(parsed.event).toBe('sync.partial');
    expect(parsed.apiKey).toBe('[REDACTED]');
    expect(parsed.detail).toBe('Upstream error with [REDACTED]');
    expect(logged).not.toContain('CG-SuperSecretKey999999');
    expect(logged).not.toContain('should-never-appear');
  });

  it('tracks startRun, advanceCursor, and finishRun with redacted error messages', async () => {
    const syncStateUpsert = vi.fn().mockResolvedValue({
      id: 'state-1',
      nextCursor: 'prev_cur',
    });
    const syncStateUpdate = vi.fn().mockResolvedValue({});
    const syncRunCreate = vi.fn().mockResolvedValue({ id: 'run-1' });
    const syncRunUpdate = vi.fn().mockResolvedValue({});
    const transaction = vi.fn().mockResolvedValue([]);

    const prisma = {
      syncState: { upsert: syncStateUpsert, update: syncStateUpdate },
      syncRun: { create: syncRunCreate, update: syncRunUpdate },
      $transaction: transaction,
    } as unknown as PrismaService;

    const service = new SyncTrackingService(prisma);
    const handle = await service.startRun('pool-events:solana:TestPool');

    expect(handle.previousCursor).toBe('prev_cur');

    await service.advanceCursor(handle, 'cursor_page_2');
    expect(syncStateUpdate).toHaveBeenCalledWith({
      where: { id: 'state-1' },
      data: { nextCursor: 'cursor_page_2' },
    });

    await service.finishRun(handle, {
      status: 'failed',
      apiRequests: 3,
      errorCode: 'HTTP_503',
      errorMessage: 'Failed with CG-SecretKey12345678',
    });

    expect(syncRunUpdate).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          status: 'failed',
          apiRequests: 3,
          errorCode: 'HTTP_503',
          errorMessage: 'Failed with [REDACTED]',
        }),
      }),
    );
  });

  it('summarizes sync status, ages, pending cursors, and 24h API request totals', async () => {
    const now = Date.now();
    const tenMinAgo = new Date(now - 10 * 60_000);
    const fiveMinAgo = new Date(now - 5 * 60_000);

    const prisma = {
      syncState: {
        findMany: vi.fn().mockResolvedValue([
          {
            id: 'state-1',
            resourceKey: 'dex-registry:solana',
            nextCursor: null,
            lastSuccessfulAt: tenMinAgo,
            lastAttemptedAt: tenMinAgo,
            lastErrorCode: null,
            lastErrorMessage: null,
            runs: [
              {
                id: '11111111-1111-1111-1111-111111111111',
                status: 'succeeded',
                startedAt: tenMinAgo,
                endedAt: new Date(tenMinAgo.getTime() + 1200),
                apiRequests: 1,
                errorCode: null,
                errorMessage: null,
              },
            ],
          },
          {
            id: 'state-2',
            resourceKey: 'pool-discovery:solana',
            nextCursor: '3',
            lastSuccessfulAt: null,
            lastAttemptedAt: fiveMinAgo,
            lastErrorCode: 'HTTP_429',
            lastErrorMessage: 'Rate limited with CG-HiddenKey123456',
            runs: [
              {
                id: '22222222-2222-2222-2222-222222222222',
                status: 'partial',
                startedAt: fiveMinAgo,
                endedAt: new Date(fiveMinAgo.getTime() + 2500),
                apiRequests: 2,
                errorCode: 'HTTP_429',
                errorMessage: 'Rate limited with CG-HiddenKey123456',
              },
            ],
          },
        ]),
      },
      syncRun: {
        aggregate: vi.fn().mockResolvedValue({ _sum: { apiRequests: 12 } }),
      },
    } as unknown as PrismaService;
    attachDecisiveRuns(prisma);

    const service = new SyncTrackingService(prisma);
    const summary = await service.getSyncStatusSummary();

    expect(summary.totalResources).toBe(2);
    expect(summary.healthyResources).toBe(1);
    expect(summary.failingOrPartialResources).toBe(1);
    expect(summary.totalApiRequestsLast24h).toBe(12);
    expect(summary.lastSuccessfulSyncAt).toBe(tenMinAgo.toISOString());

    const dexRes = summary.resources[0]!;
    expect(dexRes.hasPendingCursor).toBe(false);
    expect(dexRes.ageMinutes).toBeGreaterThanOrEqual(9.9);
    expect(dexRes.recentRuns[0]?.durationMs).toBe(1200);

    const poolRes = summary.resources[1]!;
    expect(poolRes.hasPendingCursor).toBe(true);
    expect(poolRes.lastErrorMessage).toBe('Rate limited with [REDACTED]');
    expect(poolRes.lastErrorMessage).not.toContain('CG-HiddenKey123456');
  });

  it('tracks succeeded empty pool-events resources separately from failed requests in sync status summary', async () => {
    const now = new Date();
    const prisma = {
      syncState: {
        findMany: vi.fn().mockResolvedValue([
          {
            id: 'state-3',
            resourceKey: 'pool-events:solana:PopulatedPoolAddr11111111111111111111111',
            nextCursor: null,
            lastSuccessfulAt: now,
            lastAttemptedAt: now,
            lastErrorCode: null,
            lastErrorMessage: null,
            runs: [
              {
                id: '11111111-1111-1111-1111-111111111111',
                status: 'succeeded',
                startedAt: now,
                endedAt: now,
                apiRequests: 1,
                errorCode: null,
                errorMessage: null,
              },
            ],
          },
          {
            id: 'state-4',
            resourceKey: 'pool-events:solana:EmptyLockedPoolAddr111111111111111111111',
            nextCursor: null,
            lastSuccessfulAt: now,
            lastAttemptedAt: now,
            lastErrorCode: null,
            lastErrorMessage: null,
            runs: [
              {
                id: '22222222-2222-2222-2222-222222222222',
                status: 'succeeded',
                startedAt: now,
                endedAt: now,
                apiRequests: 1,
                errorCode: null,
                errorMessage: null,
              },
            ],
          },
          {
            id: 'state-5',
            resourceKey: 'pool-events:solana:FailedPoolAddr11111111111111111111111111',
            nextCursor: null,
            lastSuccessfulAt: null,
            lastAttemptedAt: now,
            lastErrorCode: 'HTTP_503',
            lastErrorMessage: 'Service unavailable',
            runs: [
              {
                id: '33333333-3333-3333-3333-333333333333',
                status: 'failed',
                startedAt: now,
                endedAt: now,
                apiRequests: 1,
                errorCode: 'HTTP_503',
                errorMessage: 'Service unavailable',
              },
            ],
          },
        ]),
      },
      syncRun: {
        aggregate: vi.fn().mockResolvedValue({ _sum: { apiRequests: 3 } }),
      },
      pool: {
        findMany: vi.fn().mockResolvedValue([
          {
            networkId: 'solana',
            address: 'PopulatedPoolAddr11111111111111111111111',
          },
        ]),
      },
      poolOhlcvCandle: {
        findMany: vi.fn().mockResolvedValue([]),
      },
    } as unknown as PrismaService;
    attachDecisiveRuns(prisma);

    const service = new SyncTrackingService(prisma);
    const summary = await service.getSyncStatusSummary();

    expect(summary.totalResources).toBe(3);
    expect(summary.healthyResources).toBe(2);
    expect(summary.emptyResultResources).toBe(1);
    expect(summary.failedResources).toBe(1);
    expect(summary.partialResources).toBe(0);
    expect(summary.failingOrPartialResources).toBe(1);

    expect(summary.resources[0]?.isEmptyResult).toBe(false);
    expect(summary.resources[1]?.isEmptyResult).toBe(true);
    expect(summary.resources[1]?.lastStatus).toBe('succeeded');
    expect(summary.resources[2]?.isEmptyResult).toBe(false);
    expect(summary.resources[2]?.lastStatus).toBe('failed');
  });

  it('does not let a skipped run mask a failed one, and counts skipped-only and never-run resources', async () => {
    const t = new Date();
    const run = (id: string, status: string, ms: number, extra = {}) => ({
      id,
      status,
      startedAt: new Date(t.getTime() - ms),
      endedAt: new Date(t.getTime() - ms + 10),
      apiRequests: 0,
      errorCode: null,
      errorMessage: null,
      resultKind: status === 'skipped' ? 'skipped' : status,
      recordsWritten: 0,
      ...extra,
    });
    const base = {
      nextCursor: null,
      lastSuccessfulAt: null,
      lastAttemptedAt: t,
      lastErrorCode: null,
      lastErrorMessage: null,
    };
    const prisma = {
      syncState: {
        findMany: vi.fn().mockResolvedValue([
          {
            ...base,
            id: 'a',
            resourceKey: 'pool-ohlcv:solana:A:day',
            runs: [
              run('00000000-0000-0000-0000-00000000000a', 'skipped', 1000, { errorCode: 'SKIPPED_IN_PROGRESS' }),
              run('00000000-0000-0000-0000-00000000000b', 'failed', 5000, { errorCode: 'HTTP_503' }),
            ],
          },
          {
            ...base,
            id: 'b',
            resourceKey: 'pool-events:solana:B',
            runs: [run('00000000-0000-0000-0000-00000000000c', 'skipped', 1000)],
          },
          {
            ...base,
            id: 'c',
            resourceKey: 'pool-events:solana:C',
            runs: [run('00000000-0000-0000-0000-00000000000d', 'succeeded', 1000, { resultKind: 'empty' })],
          },
          { ...base, id: 'd', resourceKey: 'ohlcv-sync:solana', runs: [] },
        ]),
      },
      syncRun: {
        aggregate: vi.fn().mockResolvedValue({ _sum: { apiRequests: 0 } }),
      },
      pool: { findMany: vi.fn().mockResolvedValue([]) },
      poolOhlcvCandle: { findMany: vi.fn().mockResolvedValue([]) },
    } as unknown as PrismaService;
    attachDecisiveRuns(prisma);

    const summary = await new SyncTrackingService(prisma).getSyncStatusSummary();
    const byKey = new Map(summary.resources.map((r) => [r.resourceKey, r]));

    expect(byKey.get('pool-ohlcv:solana:A:day')?.lastStatus).toBe('failed');
    expect(byKey.get('pool-ohlcv:solana:A:day')?.recentRuns[0]?.status).toBe('skipped');
    expect(byKey.get('pool-events:solana:B')?.lastStatus).toBe('skipped');
    expect(byKey.get('pool-events:solana:C')?.lastResultKind).toBe('empty');
    expect(byKey.get('pool-events:solana:C')?.isEmptyResult).toBe(true);
    expect(summary.failedResources).toBe(1);
    expect(summary.skippedResources).toBe(1);
    expect(summary.emptyResultResources).toBe(1);
    expect(summary.neverRunResources).toBe(1);
  });

  it('rolls sync resources into fresh, stale, and unavailable feeds', async () => {
    const now = Date.now();
    const minutesAgo = (minutes: number) => new Date(now - minutes * 60_000);
    const state = (
      id: string,
      resourceKey: string,
      lastSuccessfulAt: Date | null,
      status: 'succeeded' | 'failed',
      resultKind?: 'populated' | 'empty' | 'failed',
    ) => ({
      id,
      resourceKey,
      nextCursor: null,
      lastSuccessfulAt,
      lastAttemptedAt: lastSuccessfulAt ?? minutesAgo(1),
      lastErrorCode: status === 'failed' ? 'HTTP_503' : null,
      lastErrorMessage: null,
      runs: [
        {
          id: `${id}000000-0000-0000-0000-000000000000`.slice(0, 36),
          status,
          resultKind: resultKind ?? (status === 'succeeded' ? 'populated' : 'failed'),
          startedAt: lastSuccessfulAt ?? minutesAgo(1),
          endedAt: lastSuccessfulAt ?? minutesAgo(1),
          apiRequests: 1,
          recordsWritten: status === 'succeeded' ? 1 : 0,
          errorCode: status === 'failed' ? 'HTTP_503' : null,
          errorMessage: null,
        },
      ],
    });

    const prisma = {
      syncState: {
        findMany: vi.fn().mockResolvedValue([
          state('a', 'pool-discovery:solana', minutesAgo(10), 'succeeded'),
          state('b', 'pool-discovery:solana:0h-6h', minutesAgo(40), 'succeeded'),
          state('c', 'snapshot-refresh:solana', minutesAgo(300), 'succeeded'),
          state('d', 'pool-events:solana:Empty', minutesAgo(30), 'succeeded', 'empty'),
          state('e', 'pool-events:solana:Failed', null, 'failed'),
          state('f', 'pool-ohlcv:solana:A:day', minutesAgo(60 * 24 * 3), 'succeeded'),
          state('g', 'ohlcv-sync:solana', minutesAgo(60 * 24 * 3), 'succeeded'),
          state('h', 'dex-registry:solana', minutesAgo(5), 'succeeded'),
        ]),
      },
      syncRun: {
        aggregate: vi.fn().mockResolvedValue({ _sum: { apiRequests: 8 } }),
      },
      pool: { findMany: vi.fn().mockResolvedValue([]) },
      poolOhlcvCandle: { findMany: vi.fn().mockResolvedValue([]) },
    } as unknown as PrismaService;
    attachDecisiveRuns(prisma);

    const config = {
      get: (key: string) =>
        ({
          POOL_DISCOVERY_INTERVAL_MINUTES: 15,
          SNAPSHOT_REFRESH_INTERVAL_MINUTES: 120,
          LIQUIDITY_EVENT_REFRESH_INTERVAL_MINUTES: 360,
        })[key],
    } as unknown as ConfigService<AppEnvConfig, true>;

    const summary = await new SyncTrackingService(prisma, config).getSyncStatusSummary();
    const byId = new Map(summary.freshness.map((feed) => [feed.id, feed]));

    expect(summary.freshness.map((feed) => feed.id)).toEqual([
      'poolDiscovery',
      'snapshots',
      'liquidityEvents',
      'ohlcv',
    ]);

    const discovery = byId.get('poolDiscovery');
    expect(discovery?.status).toBe('fresh');
    expect(discovery?.expectedWindowMinutes).toBe(30);
    expect(discovery?.lastSuccessfulAt).toBe(minutesAgo(10).toISOString());
    expect(discovery?.resourceCount).toBe(2);

    const snapshots = byId.get('snapshots');
    expect(snapshots?.status).toBe('stale');
    expect(snapshots?.expectedWindowMinutes).toBe(240);

    const events = byId.get('liquidityEvents');
    expect(events?.status).toBe('fresh');
    expect(events?.expectedWindowMinutes).toBe(720);
    expect(events?.failedResources).toBe(1);
    expect(events?.emptyResources).toBe(1);
    expect(events?.resourceCount).toBe(2);

    const ohlcv = byId.get('ohlcv');
    expect(ohlcv?.status).toBe('stale');
    expect(ohlcv?.expectedWindowMinutes).toBe(2 * 24 * 60);
    expect(ohlcv?.resourceCount).toBe(2);

    const emptyPrisma = {
      syncState: { findMany: vi.fn().mockResolvedValue([]) },
      syncRun: { aggregate: vi.fn().mockResolvedValue({ _sum: { apiRequests: 0 } }) },
    } as unknown as PrismaService;
    attachDecisiveRuns(emptyPrisma);
    const none = await new SyncTrackingService(emptyPrisma).getSyncStatusSummary();
    expect(none.freshness.every((feed) => feed.status === 'unavailable')).toBe(true);
    expect(none.freshness.every((feed) => feed.lastSuccessfulAt === null)).toBe(true);
  });
});
