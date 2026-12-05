/**
 * Query DTO for GET /analytics/dex-comparison: `network`, `asOf`,
 * `includeEmpty`, and activity threshold overrides. Schema shared with the
 * web client via @pooltrace/contracts.
 */
import { DexComparisonQuerySchema, type DexComparisonQuery } from '@pooltrace/contracts';

export const ComparisonQueryDtoSchema = DexComparisonQuerySchema;
export type ComparisonQueryDto = DexComparisonQuery;
