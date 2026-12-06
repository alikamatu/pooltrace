import { Inject, Injectable, Logger, Optional } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type {
  DataFreshnessStatus,
  IngestionResultKind,
  SyncFreshnessRollup,
  SyncResourceStatusDto,
  SyncRunDto,
  SyncStatusResponse,
} from '@pooltrace/contracts';
import type { AppEnvConfig } from '../../common/config/env.config';
import { PrismaService } from '../../common/database/prisma.service';
import { sanitizeErrorMessage } from '../../common/filters/http-exception.filter';
import { logStructured } from '../../common/logging/structured-logger';
import { defaultFreshnessPolicy } from '../analytics/calculations/readiness';

/** OHLCV sync is a daily cron. Two missed days is the stale window. */
const OHLCV_REFRESH_INTERVAL_MINUTES = 24 * 60;

interface SyncCadence {
  poolDiscoveryMinutes: number;
  snapshotRefreshMinutes: number;
  liquidityEventMinutes: number;
  ohlcvMinutes: number;
}

const DEFAULT_CADENCE: SyncCadence = {
  poolDiscoveryMinutes: 15,
  snapshotRefreshMinutes: 120,
  liquidityEventMinutes: 360,
  ohlcvMinutes: OHLCV_REFRESH_INTERVAL_MINUTES,
};

function cadenceFromConfig(config?: ConfigService<AppEnvConfig, true>): SyncCadence {
  if (!config) return DEFAULT_CADENCE;
  return {
    poolDiscoveryMinutes: config.get('POOL_DISCOVERY_INTERVAL_MINUTES', { infer: true }),
    snapshotRefreshMinutes: config.get('SNAPSHOT_REFRESH_INTERVAL_MINUTES', { infer: true }),
    liquidityEventMinutes: config.get('LIQUIDITY_EVENT_REFRESH_INTERVAL_MINUTES', { infer: true }),
    ohlcvMinutes: OHLCV_REFRESH_INTERVAL_MINUTES,
  };
}

function twoIntervals(minutes: number): number {
  return Math.max(1, Math.round(minutes * 2));
}

/**
 * Roll resource rows into the four feeds the product shows.
 * A feed is unavailable with no successful run, stale when the newest success
 * is older than its window, and fresh inside that window.
 */
export function buildSyncFreshness(
  resources: SyncResourceStatusDto[],
  cadence: SyncCadence,
  now: Date,
): SyncFreshnessRollup[] {
  const feeds: Array<{
    id: SyncFreshnessRollup['id'];
    label: string;
    match: (key: string) => boolean;
    expectedWindowMinutes: number;
  }> = [
    {
      id: 'poolDiscovery',
      label: 'Pool synchronization',
      match: (key) => key.startsWith('pool-discovery:'),
      expectedWindowMinutes: twoIntervals(cadence.poolDiscoveryMinutes),
    },
    {
      id: 'snapshots',
      label: 'Snapshot refresh',
      match: (key) => key.startsWith('snapshot-refresh:'),
      expectedWindowMinutes: defaultFreshnessPolicy(cadence.snapshotRefreshMinutes).staleAfterMinutes,
    },
    {
      id: 'liquidityEvents',
      label: 'Liquidity events',
      match: (key) => key.startsWith('pool-events:'),
      expectedWindowMinutes: twoIntervals(cadence.liquidityEventMinutes),
    },
    {
      id: 'ohlcv',
      label: 'OHLCV',
      match: (key) => key.startsWith('pool-ohlcv:') || key.startsWith('ohlcv-sync:'),
      expectedWindowMinutes: twoIntervals(cadence.ohlcvMinutes),
    },
  ];

  return feeds.map((feed) => {
    const matched = resources.filter((resource) => feed.match(resource.resourceKey));
    let latestMs = -1;
    let lastSuccessfulAt: string | null = null;
    let failedResources = 0;
    let emptyResources = 0;
    for (const resource of matched) {
      if (resource.lastStatus === 'failed') failedResources += 1;
      if (resource.isEmptyResult) emptyResources += 1;
      if (!resource.lastSuccessfulAt) continue;
      const ms = new Date(resource.lastSuccessfulAt).getTime();
      if (Number.isNaN(ms) || ms <= latestMs) continue;
      latestMs = ms;
      lastSuccessfulAt = resource.lastSuccessfulAt;
    }
    const ageMinutes =
      lastSuccessfulAt === null
        ? null
        : Number(Math.max(0, (now.getTime() - latestMs) / 60_000).toFixed(1));
    const status: DataFreshnessStatus =
      lastSuccessfulAt === null || ageMinutes === null
        ? 'unavailable'
        : ageMinutes > feed.expectedWindowMinutes
          ? 'stale'
          : 'fresh';
    return {
      id: feed.id,
      label: feed.label,
      status,
      lastSuccessfulAt,
      ageMinutes,
      expectedWindowMinutes: feed.expectedWindowMinutes,
      resourceCount: matched.length,
      failedResources,
      emptyResources,
    };
  });
}

export interface ActiveSyncHandle {
  resourceKey: string;
  syncStateId: string;
  syncRunId: string;
  startedAt: Date;
  previousCursor: string | null;
}

@Injectable()
export class SyncTrackingService {
  private readonly logger = new Logger(SyncTrackingService.name);
  private readonly cadence: SyncCadence;

  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Optional()
    @Inject(ConfigService)
    config?: ConfigService<AppEnvConfig, true>,
  ) {
    this.cadence = cadenceFromConfig(config);
  }

  async startRun(resourceKey: string): Promise<ActiveSyncHandle> {
    const startedAt = new Date();
    const state = await this.prisma.syncState.upsert({
      where: { resourceKey },
      update: { lastAttemptedAt: startedAt },
      create: { resourceKey, lastAttemptedAt: startedAt },
    });

    const run = await this.prisma.syncRun.create({
      data: {
        syncStateId: state.id,
        status: 'running',
        startedAt,
      },
    });

    logStructured(this.logger, 'log', 'sync.started', {
      resourceKey,
      syncRunId: run.id,
      hasSavedCursor: Boolean(state.nextCursor),
    });

    return {
      resourceKey,
      syncStateId: state.id,
      syncRunId: run.id,
      startedAt,
      previousCursor: state.nextCursor,
    };
  }

  async advanceCursor(
    handle: ActiveSyncHandle,
    nextCursor: string | null,
  ): Promise<void> {
    await this.prisma.syncState.update({
      where: { id: handle.syncStateId },
      data: { nextCursor },
    });

    logStructured(this.logger, 'log', 'sync.checkpoint', {
      resourceKey: handle.resourceKey,
      syncRunId: handle.syncRunId,
      hasNextCursor: Boolean(nextCursor),
    });
  }

  async finishRun(
    handle: ActiveSyncHandle,
    outcome: {
      status: 'succeeded' | 'partial' | 'failed';
      apiRequests: number;
      /** Defaults to status (partial/failed) or 'populated' for succeeded. */
      resultKind?: IngestionResultKind;
      recordsWritten?: number | null;
      nextCursor?: string | null;
      errorCode?: string | null;
      errorMessage?: string | null;
      metrics?: Record<string, unknown>;
    },
  ): Promise<void> {
    const endedAt = new Date();
    const durationMs = Math.max(0, endedAt.getTime() - handle.startedAt.getTime());
    const sanitizedMessage = outcome.errorMessage
      ? sanitizeErrorMessage(outcome.errorMessage)
      : null;

    await this.prisma.$transaction([
      this.prisma.syncRun.update({
        where: { id: handle.syncRunId },
        data: {
          status: outcome.status,
          resultKind:
            outcome.resultKind ??
            (outcome.status === 'succeeded' ? 'populated' : outcome.status),
          recordsWritten: outcome.recordsWritten ?? null,
          endedAt,
          apiRequests: outcome.apiRequests,
          errorCode: outcome.errorCode ?? null,
          errorMessage: sanitizedMessage,
        },
      }),
      this.prisma.syncState.update({
        where: { id: handle.syncStateId },
        data: {
          ...(outcome.nextCursor !== undefined
            ? { nextCursor: outcome.nextCursor }
            : {}),
          ...(outcome.status === 'succeeded'
            ? {
                lastSuccessfulAt: endedAt,
                lastErrorCode: null,
                lastErrorMessage: null,
              }
            : {
                lastErrorCode: outcome.errorCode ?? null,
                lastErrorMessage: sanitizedMessage,
              }),
        },
      }),
    ]);

    logStructured(
      this.logger,
      outcome.status === 'succeeded'
        ? 'log'
        : outcome.status === 'partial'
          ? 'warn'
          : 'error',
      `sync.${outcome.status}`,
      {
        resourceKey: handle.resourceKey,
        syncRunId: handle.syncRunId,
        durationMs,
        apiRequests: outcome.apiRequests,
        errorCode: outcome.errorCode ?? undefined,
        errorMessage: sanitizedMessage ?? undefined,
        ...(outcome.metrics ?? {}),
      },
    );
  }

  async getSyncStatusSummary(recentRunsPerResource = 5): Promise<SyncStatusResponse> {
    const now = new Date();
    const last24h = new Date(now.getTime() - 24 * 60 * 60 * 1000);

    const [
      states,
      apiRequestsAgg,
      populatedEventResources,
      populatedOhlcvResources,
      decisiveRuns,
    ] = await Promise.all([
        this.prisma.syncState.findMany({
          orderBy: [{ lastAttemptedAt: 'desc' }, { resourceKey: 'asc' }],
          include: {
            runs: {
              orderBy: { startedAt: 'desc' },
              take: Math.min(Math.max(1, recentRunsPerResource), 20),
            },
          },
        }),
        this.prisma.syncRun.aggregate({
          where: { startedAt: { gte: last24h } },
          _sum: { apiRequests: true },
        }),
        this.findPopulatedEventResourceKeys(),
        this.findPopulatedOhlcvResourceKeys(),
        // Latest non-skipped run per resource: a skip (e.g. overlap lock)
        // must not hide that the last real run failed.
        this.prisma.syncRun.findMany({
          where: { status: { not: 'skipped' } },
          orderBy: [{ syncStateId: 'asc' }, { startedAt: 'desc' }],
          distinct: ['syncStateId'],
        }),
      ]);
    const decisiveByState = new Map(
      decisiveRuns.map((run) => [run.syncStateId, run]),
    );

    let healthyResources = 0;
    let emptyResultResources = 0;
    let failedResources = 0;
    let partialResources = 0;
    let skippedResources = 0;
    let neverRunResources = 0;
    let latestSuccessMs: number | null = null;

    const resources: SyncResourceStatusDto[] = states.map((state) => {
      const recentRuns: SyncRunDto[] = state.runs.map((run) => ({
        id: run.id,
        status: run.status,
        startedAt: run.startedAt.toISOString(),
        endedAt: run.endedAt?.toISOString() ?? null,
        durationMs: run.endedAt
          ? Math.max(0, run.endedAt.getTime() - run.startedAt.getTime())
          : null,
        apiRequests: run.apiRequests,
        resultKind: (run.resultKind as IngestionResultKind | null) ?? null,
        recordsWritten: run.recordsWritten,
        errorCode: run.errorCode,
        errorMessage: run.errorMessage
          ? sanitizeErrorMessage(run.errorMessage)
          : null,
      }));

      const decisive = decisiveByState.get(state.id);
      const lastStatus =
        decisive?.status ?? (state.runs.length > 0 ? 'skipped' : null);
      const lastResultKind =
        (decisive?.resultKind as IngestionResultKind | null | undefined) ??
        (state.runs.length > 0 && !decisive ? 'skipped' : null);
      const isEmptyResult =
        lastResultKind === 'empty' ||
        (lastResultKind === null &&
        lastStatus === 'succeeded' &&
        ((state.resourceKey.startsWith('pool-events:') &&
          !populatedEventResources.has(state.resourceKey)) ||
          (state.resourceKey.startsWith('pool-ohlcv:') &&
            !populatedOhlcvResources.has(state.resourceKey))));

      if (lastStatus === 'succeeded') {
        healthyResources += 1;
        if (isEmptyResult) {
          emptyResultResources += 1;
        }
      } else if (lastStatus === 'failed') {
        failedResources += 1;
      } else if (lastStatus === 'partial') {
        partialResources += 1;
      } else if (lastStatus === 'skipped') {
        skippedResources += 1;
      } else if (lastStatus === null) {
        neverRunResources += 1;
      }

      if (state.lastSuccessfulAt) {
        const ms = state.lastSuccessfulAt.getTime();
        if (latestSuccessMs === null || ms > latestSuccessMs) {
          latestSuccessMs = ms;
        }
      }

      const ageMinutes = state.lastSuccessfulAt
        ? Number(
            Math.max(
              0,
              (now.getTime() - state.lastSuccessfulAt.getTime()) / 60_000,
            ).toFixed(1),
          )
        : null;

      return {
        resourceKey: state.resourceKey,
        lastStatus,
        lastResultKind,
        isEmptyResult,
        hasPendingCursor: Boolean(state.nextCursor),
        lastSuccessfulAt: state.lastSuccessfulAt?.toISOString() ?? null,
        lastAttemptedAt: state.lastAttemptedAt?.toISOString() ?? null,
        ageMinutes,
        lastErrorCode: state.lastErrorCode,
        lastErrorMessage: state.lastErrorMessage
          ? sanitizeErrorMessage(state.lastErrorMessage)
          : null,
        recentRuns,
      };
    });

    return {
      totalResources: resources.length,
      healthyResources,
      emptyResultResources,
      failedResources,
      partialResources,
      skippedResources,
      neverRunResources,
      failingOrPartialResources: failedResources + partialResources,
      totalApiRequestsLast24h: apiRequestsAgg._sum.apiRequests ?? 0,
      lastSuccessfulSyncAt:
        latestSuccessMs !== null ? new Date(latestSuccessMs).toISOString() : null,
      freshness: buildSyncFreshness(resources, this.cadence, now),
      resources,
      asOf: now.toISOString(),
    };
  }

  private async findPopulatedEventResourceKeys(): Promise<Set<string>> {
    if (typeof this.prisma.pool?.findMany !== 'function') {
      return new Set<string>();
    }
    const poolsWithEvents = await this.prisma.pool.findMany({
      where: { liquidityEvents: { some: {} } },
      select: { networkId: true, address: true },
    });
    return new Set(
      poolsWithEvents.map((p) => `pool-events:${p.networkId}:${p.address}`),
    );
  }

  private async findPopulatedOhlcvResourceKeys(): Promise<Set<string>> {
    if (typeof this.prisma.poolOhlcvCandle?.findMany !== 'function') {
      return new Set<string>();
    }
    const candlePools = await this.prisma.poolOhlcvCandle.findMany({
      distinct: ['poolId', 'timeframe'],
      select: {
        timeframe: true,
        pool: { select: { networkId: true, address: true } },
      },
    });
    return new Set(
      candlePools.map(
        (c) => `pool-ohlcv:${c.pool.networkId}:${c.pool.address}:${c.timeframe}`,
      ),
    );
  }
}
