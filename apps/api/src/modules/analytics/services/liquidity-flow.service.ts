import { Inject, Injectable } from '@nestjs/common';
import type { LiquidityFlowQuery, LiquidityFlowResponse, PoolFlowItem } from '@pooltrace/contracts';
import { LP_EVENT_HISTORY_FLOOR_UTC } from '../../../common/utils/lp-event-history';
import {
  buildFlowReport,
  buildPoolFlows,
  FLOW_METHODOLOGY,
  FLOW_WINDOWS,
  flowWindowOf,
  sortFlowItems,
} from '../calculations/liquidity-flow';
import { paginate } from '../calculations/pagination';
import { AnalyticsRepository, type AnalyticsScope } from '../repositories/analytics.repository';
import { AnalyticsScopeService } from './analytics-scope.service';

/**
 * LP event flows: gross additions, removals and net flow per pool, per DEX and
 * overall, for the observed history and each pool's first 7 / 30 days, with
 * explicit coverage so missing data is never reported as zero flow.
 */
@Injectable()
export class LiquidityFlowService {
  constructor(
    @Inject(AnalyticsRepository) private readonly repo: AnalyticsRepository,
    @Inject(AnalyticsScopeService) private readonly scope: AnalyticsScopeService,
  ) {}

  /** Per-pool flow windows (with coverage status) for every pool in scope. */
  async loadFlowItems(scope: AnalyticsScope): Promise<PoolFlowItem[]> {
    const [pools, windowRows] = await Promise.all([
      this.repo.findPoolsWithLatestSnapshot(scope),
      this.repo.findPoolEventWindows(scope, FLOW_WINDOWS.map((w) => w.days)),
    ]);
    return buildPoolFlows(pools, windowRows, scope.asOf);
  }

  /** GET /analytics/liquidity-flow */
  async getLiquidityFlow(query: LiquidityFlowQuery): Promise<LiquidityFlowResponse> {
    const asOf = await this.scope.resolveScope(query.network, query.dex, query.asOf);
    const scope: AnalyticsScope = { network: query.network, asOf, ...(query.dex ? { dexId: query.dex } : {}) };
    const [items, adjustments] = await Promise.all([
      this.loadFlowItems(scope),
      this.repo.findPricingAdjustments(scope),
    ]);
    const dexIds = query.dex ? [query.dex] : await this.scope.reportDexIds(query.network, items.map((p) => p.dexId));
    const listed = query.includePools
      ? sortFlowItems(
          items.filter((i) => !query.outcome || flowWindowOf(i, query.sortWindow).outcome === query.outcome),
          query.sortWindow,
          query.sort,
          query.order,
        )
      : [];
    const page = paginate(listed, query.page, query.limit);
    return {
      network: query.network,
      dexIds,
      historyFloor: LP_EVENT_HISTORY_FLOOR_UTC.toISOString(),
      aggregates: buildFlowReport(items, dexIds),
      pricingAdjustments: adjustments.map((a) => ({ ...a, blockTimestamp: a.blockTimestamp.toISOString() })),
      pools: page.data,
      pagination: page.pagination,
      methodology: FLOW_METHODOLOGY,
      asOf: asOf.toISOString(),
    };
  }
}
