import type { PrismaService } from '../database/prisma.service';

/**
 * Outcome of one ingestion run, persisted on `sync_runs.result_kind`.
 *
 * - populated: the run succeeded and returned data
 * - empty:     the run succeeded (HTTP 200) but upstream had nothing to return
 * - partial:   some pages/items were stored before a failure or the page budget ran out
 * - failed:    nothing was stored; the error is on `error_code` / `error_message`
 * - skipped:   the run did not call upstream (overlap lock, unsupported DEX, unknown pool)
 */
export type IngestionResultKind =
  | 'populated'
  | 'empty'
  | 'partial'
  | 'failed'
  | 'skipped';

export type SkipReasonCode =
  | 'SKIPPED_IN_PROGRESS'
  | 'SKIPPED_UNSUPPORTED_DEX'
  | 'SKIPPED_POOL_NOT_FOUND';

/**
 * Records a skipped run so skips are visible in PostgreSQL alongside other
 * outcomes. The skip reason goes in `error_code` / `error_message`; the
 * resource's own `last_error_*` and `last_attempted_at` are left untouched.
 */
export async function recordSkippedRun(
  prisma: PrismaService,
  resourceKey: string,
  reasonCode: SkipReasonCode,
  reason: string,
): Promise<void> {
  const now = new Date();
  const state = await prisma.syncState.upsert({
    where: { resourceKey },
    update: {},
    create: { resourceKey },
  });
  await prisma.syncRun.create({
    data: {
      syncStateId: state.id,
      status: 'skipped',
      resultKind: 'skipped',
      startedAt: now,
      endedAt: now,
      apiRequests: 0,
      recordsWritten: 0,
      errorCode: reasonCode,
      errorMessage: reason,
    },
  });
}

/** populated vs empty for a run that completed without errors. */
export function completedKind(recordsSeen: number): IngestionResultKind {
  return recordsSeen > 0 ? 'populated' : 'empty';
}
