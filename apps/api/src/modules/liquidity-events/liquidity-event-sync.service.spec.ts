import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import type { PrismaService } from '../../common/database/prisma.service';
import {
  CoinGeckoApiError,
  type CoinGeckoClient,
} from '../../integrations/coingecko/coingecko.client';
import type { CoinGeckoConfig } from '../../integrations/coingecko/coingecko.config';
import { CoinGeckoLiquidityEventsResponseSchema } from '../../integrations/coingecko/schemas/coingecko.schemas';
import { LiquidityEventSyncService } from './liquidity-event-sync.service';

const FIXTURES_DIR = resolve(process.cwd(), '../../tests/fixtures');

function loadRealEvents() {
  const raw = JSON.parse(
    readFileSync(resolve(FIXTURES_DIR, 'liquidity-events-sample.json'), 'utf8'),
  ) as {
    reports: Array<{
      target: { address: string };
      pages: Array<{ sampleEvents: unknown[] }>;
    }>;
  };
  const firstReport = raw.reports[0]!;
  const parsed = CoinGeckoLiquidityEventsResponseSchema.parse({
    data: firstReport.pages[0]!.sampleEvents,
    meta: { next_cursor: null },
  });
  return {
    poolAddress: firstReport.target.address,
    events: parsed.data,
  };
}

function createMocks(options: {
  supportsLiquidityEvents?: boolean;
  savedNextCursor?: string | null;
} = {}) {
  const pool = {
    id: 'pool-uuid-1',
    networkId: 'solana',
    address: 'Benp4uHpQn9AiStcYkUvD5cwfEFm6Rufy9rsyzXm1PGg',
    dexId: options.supportsLiquidityEvents === false ? 'raydium' : 'pumpswap',
    poolCreatedAt: new Date('2026-12-04T17:00:00.000Z'),
    eventCoverageStartAt: null,
    dex: {
      supportsLiquidityEvents: options.supportsLiquidityEvents ?? true,
    },
  };

  const callOrder: string[] = [];
  const poolFindUnique = vi.fn().mockResolvedValue(pool);
  const poolUpdate = vi.fn().mockResolvedValue(pool);
  const syncStateUpsert = vi.fn().mockResolvedValue({
    id: 'state-uuid-1',
    nextCursor: options.savedNextCursor ?? null,
  });
  const syncStateUpdate = vi.fn(async (args: unknown) => {
    callOrder.push('syncState.update');
    return args;
  });
  const syncRunCreate = vi.fn().mockResolvedValue({ id: 'run-uuid-1' });
  const syncRunUpdate = vi.fn().mockResolvedValue({});
  const eventUpsert = vi.fn(async (args: unknown) => {
    callOrder.push('liquidityEvent.upsert');
    return args;
  });
  const transaction = vi.fn().mockResolvedValue([]);

  const prisma = {
    pool: { findUnique: poolFindUnique, update: poolUpdate },
    syncState: { upsert: syncStateUpsert, update: syncStateUpdate },
    syncRun: { create: syncRunCreate, update: syncRunUpdate },
    liquidityEvent: { upsert: eventUpsert },
    $transaction: transaction,
  } as unknown as PrismaService;

  const getLiquidityEvents = vi.fn();
  const coinGeckoClient = { getLiquidityEvents } as unknown as CoinGeckoClient;
  const coinGeckoConfig = {
    networkId: 'solana',
    hasApiKey: () => true,
  } as unknown as CoinGeckoConfig;

  const service = new LiquidityEventSyncService(
    prisma,
    coinGeckoClient,
    coinGeckoConfig,
  );

  return {
    service,
    callOrder,
    getLiquidityEvents,
    eventUpsert,
    syncStateUpdate,
    syncRunUpdate,
    syncRunCreate,
    poolUpdate,
  };
}

describe('LiquidityEventSyncService cursor pagination', () => {
  it('traverses multiple cursor pages, persists events BEFORE advancing next_cursor, and clears cursor when done', async () => {
    const { poolAddress, events } = loadRealEvents();
    const page1Events = events.slice(0, 2);
    const page2Events = events.slice(2, 4);

    const {
      service,
      callOrder,
      getLiquidityEvents,
      eventUpsert,
      syncStateUpdate,
      syncRunUpdate,
      poolUpdate,
    } = createMocks();

    getLiquidityEvents
      .mockResolvedValueOnce({
        data: page1Events,
        meta: { next_cursor: 'cursor_page_2' },
      })
      .mockResolvedValueOnce({
        data: page2Events,
        meta: { next_cursor: null },
      });

    const result = await service.syncPoolEvents('solana', poolAddress, {
      perPage: 2,
      maxPages: 5,
    });

    expect(result.status).toBe('succeeded');
    expect(result.completedFullHistory).toBe(true);
    expect(result.pagesFetched).toBe(2);
    expect(result.eventsPersisted).toBe(4);
    expect(result.nextCursor).toBeNull();
    expect(eventUpsert).toHaveBeenCalledTimes(4);

    // Cursor passed unchanged to page 2
    expect(getLiquidityEvents).toHaveBeenNthCalledWith(
      1,
      poolAddress,
      { perPage: 2, cursor: undefined },
      'solana',
    );
    expect(getLiquidityEvents).toHaveBeenNthCalledWith(
      2,
      poolAddress,
      { perPage: 2, cursor: 'cursor_page_2' },
      'solana',
    );

    // Events on page 1 persisted BEFORE syncState.update advanced nextCursor
    expect(callOrder.slice(0, 3)).toEqual([
      'liquidityEvent.upsert',
      'liquidityEvent.upsert',
      'syncState.update',
    ]);
    expect(poolUpdate).toHaveBeenCalledTimes(1);
    expect(syncRunUpdate).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ status: 'succeeded', apiRequests: 2 }),
      }),
    );
    expect(syncStateUpdate).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ nextCursor: null }),
      }),
    );
  });

  it('resumes from a saved next_cursor checkpoint after a previous partial sync', async () => {
    const { poolAddress, events } = loadRealEvents();
    const { service, getLiquidityEvents } = createMocks({
      savedNextCursor: 'saved_cursor_xyz',
    });

    getLiquidityEvents.mockResolvedValueOnce({
      data: events.slice(2, 4),
      meta: { next_cursor: null },
    });

    const result = await service.syncPoolEvents('solana', poolAddress, {
      perPage: 2,
    });

    expect(result.status).toBe('succeeded');
    expect(result.pagesFetched).toBe(1);
    expect(getLiquidityEvents).toHaveBeenCalledWith(
      poolAddress,
      { perPage: 2, cursor: 'saved_cursor_xyz' },
      'solana',
    );
  });

  it('preserves saved cursor and marks SyncRun partial when page 2 fails', async () => {
    const { poolAddress, events } = loadRealEvents();
    const { service, getLiquidityEvents, syncRunUpdate, poolUpdate } =
      createMocks();

    getLiquidityEvents
      .mockResolvedValueOnce({
        data: events.slice(0, 2),
        meta: { next_cursor: 'cursor_page_2' },
      })
      .mockRejectedValueOnce(new CoinGeckoApiError('HTTP 429', 429, true));

    const result = await service.syncPoolEvents('solana', poolAddress, {
      perPage: 2,
      maxPages: 5,
    });

    expect(result.status).toBe('partial');
    expect(result.completedFullHistory).toBe(false);
    expect(result.nextCursor).toBe('cursor_page_2');
    expect(result.eventsPersisted).toBe(2);
    expect(poolUpdate).not.toHaveBeenCalled();
    expect(syncRunUpdate).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          status: 'partial',
          errorCode: 'HTTP_429',
        }),
      }),
    );
  });

  it('stops safely if upstream repeats the same cursor (cycle protection)', async () => {
    const { poolAddress, events } = loadRealEvents();
    const { service, getLiquidityEvents } = createMocks();

    getLiquidityEvents
      .mockResolvedValueOnce({
        data: events.slice(0, 2),
        meta: { next_cursor: 'loop_cursor' },
      })
      .mockResolvedValueOnce({
        data: events.slice(0, 2),
        meta: { next_cursor: 'loop_cursor' },
      });

    const result = await service.syncPoolEvents('solana', poolAddress, {
      perPage: 2,
      maxPages: 10,
    });

    expect(result.pagesFetched).toBe(2);
    expect(result.status).toBe('partial');
    expect(result.completedFullHistory).toBe(false);
  });

  it('skips pools on DEXs that do not support Liquidity Events without calling CoinGecko', async () => {
    const { service, getLiquidityEvents, syncRunCreate } = createMocks({
      supportsLiquidityEvents: false,
    });

    const result = await service.syncPoolEvents(
      'solana',
      'SomeRaydiumPoolAddress111111111111111111111',
    );

    expect(result.status).toBe('skipped');
    expect(getLiquidityEvents).not.toHaveBeenCalled();
    // The skip is persisted so it can be queried from sync_runs.
    expect(syncRunCreate).toHaveBeenCalledWith({
      data: expect.objectContaining({
        status: 'skipped',
        resultKind: 'skipped',
        errorCode: 'SKIPPED_UNSUPPORTED_DEX',
        apiRequests: 0,
      }),
    });
  });

  it('skips already-persisted event fingerprints on re-ingestion without mutating existing rows', async () => {
    const { poolAddress, events } = loadRealEvents();
    const persisted = new Set<string>();

    const pool = {
      id: 'pool-uuid-1',
      networkId: 'solana',
      address: poolAddress,
      dexId: 'pumpswap',
      poolCreatedAt: new Date('2026-12-04T17:00:00.000Z'),
      eventCoverageStartAt: null,
      dex: { supportsLiquidityEvents: true },
    };

    const eventFindMany = vi.fn(
      async (args: { where: { eventFingerprint: { in: string[] } } }) =>
        args.where.eventFingerprint.in
          .filter((fp) => persisted.has(fp))
          .map((fp) => ({ eventFingerprint: fp })),
    );
    const eventUpsert = vi.fn(
      async (args: {
        where: { eventFingerprint: string };
        update: Record<string, unknown>;
      }) => {
        expect(args.update).toEqual({});
        persisted.add(args.where.eventFingerprint);
        return args;
      },
    );

    const prisma = {
      pool: {
        findUnique: vi.fn().mockResolvedValue(pool),
        update: vi.fn().mockResolvedValue(pool),
      },
      syncState: {
        upsert: vi
          .fn()
          .mockResolvedValue({ id: 'state-uuid-1', nextCursor: null }),
        update: vi.fn().mockResolvedValue({}),
      },
      syncRun: {
        create: vi.fn().mockResolvedValue({ id: 'run-uuid-1' }),
        update: vi.fn().mockResolvedValue({}),
      },
      liquidityEvent: { findMany: eventFindMany, upsert: eventUpsert },
      $transaction: vi.fn().mockResolvedValue([]),
    } as unknown as PrismaService;

    const getLiquidityEvents = vi
      .fn()
      .mockResolvedValue({ data: events.slice(0, 2), meta: { next_cursor: null } });

    const service = new LiquidityEventSyncService(
      prisma,
      { getLiquidityEvents } as unknown as CoinGeckoClient,
      { networkId: 'solana', hasApiKey: () => true } as unknown as CoinGeckoConfig,
    );

    const run1 = await service.syncPoolEvents('solana', poolAddress);
    expect(run1.eventsInserted).toBe(2);
    expect(run1.duplicatesSkipped).toBe(0);
    expect(eventUpsert).toHaveBeenCalledTimes(2);

    // Second run with the exact same upstream events skips all 2 with zero writes
    const run2 = await service.syncPoolEvents('solana', poolAddress);
    expect(run2.status).toBe('succeeded');
    expect(run2.resultKind).toBe('populated');
    expect(run2.eventsFetched).toBe(2);
    expect(run2.eventsInserted).toBe(0);
    expect(run2.duplicatesSkipped).toBe(2);
    expect(eventUpsert).toHaveBeenCalledTimes(2);
  });

  it('tracks HTTP 200 empty results (resultKind=empty, status=succeeded) separately from failed HTTP requests', async () => {
    const {
      service,
      getLiquidityEvents,
      syncRunUpdate,
      syncStateUpdate,
      poolUpdate,
    } = createMocks();

    // Case 1: Legitimate HTTP 200 empty event history
    getLiquidityEvents.mockResolvedValueOnce({
      data: [],
      meta: { next_cursor: null },
    });

    const emptyResult = await service.syncPoolEvents(
      'solana',
      'Benp4uHpQn9AiStcYkUvD5cwfEFm6Rufy9rsyzXm1PGg',
    );

    expect(emptyResult.status).toBe('succeeded');
    expect(emptyResult.resultKind).toBe('empty');
    expect(emptyResult.eventsFetched).toBe(0);
    expect(emptyResult.completedFullHistory).toBe(true);
    expect(poolUpdate).toHaveBeenCalledTimes(1);
    expect(syncRunUpdate).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ status: 'succeeded' }),
      }),
    );
    expect(syncStateUpdate).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          nextCursor: null,
          lastErrorCode: null,
          lastErrorMessage: null,
        }),
      }),
    );

    // Case 2: Failed HTTP request on page 1 must record failed, not empty
    poolUpdate.mockClear();
    syncRunUpdate.mockClear();
    getLiquidityEvents.mockRejectedValueOnce(
      new CoinGeckoApiError('Upstream 503 Service Unavailable', 503, true),
    );

    await expect(
      service.syncPoolEvents(
        'solana',
        'Benp4uHpQn9AiStcYkUvD5cwfEFm6Rufy9rsyzXm1PGg',
      ),
    ).rejects.toThrow(CoinGeckoApiError);

    expect(poolUpdate).not.toHaveBeenCalled();
    expect(syncRunUpdate).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          status: 'failed',
          errorCode: 'HTTP_503',
        }),
      }),
    );
  });
});
