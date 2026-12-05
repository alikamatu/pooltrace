-- AlterEnum
ALTER TYPE "SyncRunStatus" ADD VALUE 'skipped';

-- AlterTable
ALTER TABLE "sync_runs" ADD COLUMN     "records_written" INTEGER,
ADD COLUMN     "result_kind" TEXT;

-- Backfill outcomes that are unambiguous from the existing status. Older
-- succeeded runs stay NULL: whether they were populated or empty was not recorded.
UPDATE "sync_runs" SET "result_kind" = 'failed'  WHERE "status" = 'failed'  AND "result_kind" IS NULL;
UPDATE "sync_runs" SET "result_kind" = 'partial' WHERE "status" = 'partial' AND "result_kind" IS NULL;

ALTER TABLE "sync_runs" ADD CONSTRAINT "sync_runs_result_kind_check"
  CHECK ("result_kind" IS NULL OR "result_kind" IN ('populated', 'empty', 'partial', 'failed', 'skipped'));
