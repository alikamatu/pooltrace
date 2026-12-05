/** Query DTOs for the remaining analytics endpoints (schemas in @pooltrace/contracts). */
import {
  DataReadinessQuerySchema,
  LiquidityFlowQuerySchema,
  OverviewQuerySchema,
  PoolActivityQuerySchema,
  type DataReadinessQuery,
  type LiquidityFlowQuery,
  type OverviewQuery,
  type PoolActivityQuery,
} from '@pooltrace/contracts';

export const OverviewQueryDtoSchema = OverviewQuerySchema;
export type OverviewQueryDto = OverviewQuery;
export const PoolActivityQueryDtoSchema = PoolActivityQuerySchema;
export type PoolActivityQueryDto = PoolActivityQuery;
export const LiquidityFlowQueryDtoSchema = LiquidityFlowQuerySchema;
export type LiquidityFlowQueryDto = LiquidityFlowQuery;
export const DataReadinessQueryDtoSchema = DataReadinessQuerySchema;
export type DataReadinessQueryDto = DataReadinessQuery;
