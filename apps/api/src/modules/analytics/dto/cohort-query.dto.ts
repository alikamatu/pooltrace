/**
 * Query DTOs for the cohort endpoints. The Zod schemas live in
 * @pooltrace/contracts so the API and the web client validate identically;
 * these aliases are the API-side names used by controllers and services.
 */
import {
  CohortActivityQuerySchema,
  CohortQuerySchema,
  type CohortActivityQuery,
  type CohortQuery,
} from '@pooltrace/contracts';

/** GET /analytics/cohorts — `age` (7d | 30d | 7to30d), optional `dex`, `asOf`, threshold overrides. */
export const CohortQueryDtoSchema = CohortQuerySchema;
export type CohortQueryDto = CohortQuery;

/** GET /analytics/cohort-activity — all cohorts × all DEX scopes. */
export const CohortActivityQueryDtoSchema = CohortActivityQuerySchema;
export type CohortActivityQueryDto = CohortActivityQuery;
