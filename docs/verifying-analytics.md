# Verifying PoolTrace analytics independently

Every headline figure the API returns can be recomputed from PostgreSQL with plain SQL, without running or trusting the application code. This guide shows how.

The SQL in [`sql/analytics-verification.sql`](./sql/analytics-verification.sql) implements the rules in [methodology.md](./methodology.md) directly — latest valid snapshot, inclusive thresholds, exact age boundaries, Wilson intervals, LP-flow coverage and the price-check view — and shares no code with the API.

## 1. Pick one reference time

Analytics are computed "as of" an instant. Use the same one for both sides:

```bash
export AS_OF=2026-12-05T01:26:33Z
export API=http://localhost:$(grep '^API_PORT=' .env | cut -d= -f2)/api/v1   # API_PORT from .env
```

## 2. Recompute from the database

```bash
docker exec -i pooltrace-db sh -c "psql -q -U \$POSTGRES_USER -d \$POSTGRES_DB -v as_of=$AS_OF" < docs/sql/analytics-verification.sql
```

Optional: `-v network=solana -v reserve=5000 -v volume=1000 -v tx=10` (pass the same thresholds to the API as `activeMinReserveUsd`, `activeMinVolume24hUsd`, `activeMinTransactions24h`).

## 3. Ask the API for the same instant

```bash
curl -s "$API/overview?asOf=$AS_OF"
curl -s "$API/analytics/cohort-activity?asOf=$AS_OF"
curl -s "$API/analytics/liquidity-flow?asOf=$AS_OF&includePools=false"
curl -s "$API/analytics/dex-comparison?asOf=$AS_OF"
```

## 4. Compare

| SQL section | Column | API field |
|---|---|---|
| 1. Activity | `tracked`, `classifiable`, `active`, `inactive`, `excluded`, `activity_rate_pct` | `/overview`: `trackedPools`, `classifiablePools`, `activePools`, `activity.inactive`, `unclassifiablePools`, `activity.activityRate` |
| 2. Cohorts | `eligible`, `classifiable`, `active`, `rate_pct`, `ci_low`, `ci_high`, `data_status` | `/analytics/cohort-activity` `cells[]` (`cohort` + `dexId`): `eligiblePools`, `classifiablePools`, `activePools`, `activityRatePct`, `activityRateCi95.lowPct/highPct`, `dataStatus`; `/analytics/cohorts?age=7d` → `totalPools`, `excludedPools` |
| 3. LP flow | `mature_pools`, `covered_pools`, `gross_adds_usd`, `gross_removals_usd`, `net_flow_usd`, `events` | `/analytics/liquidity-flow` `aggregates[]` (`window` + `dexId`): `maturePools`, `coveredPools`, `totals.adds.usd`, `totals.removes.usd`, `totals.netUsd`, `totals.eventCount` (API USD values are exact; SQL rounds to cents) |
| 4. Medians | `median_reserve_usd`, `median_volume_24h_usd` | `/analytics/dex-comparison` `dexes[]`: `medianReserveUsd`, `medianVolume24hUsd` |
| 5. Price adjustments | `stated_usd`, `counted_usd` | `/analytics/liquidity-flow` `pricingAdjustments[]`: `statedUsd`, `effectiveUsd` |

Cohort scope labels: SQL `7d+` / `30d+` / `7-30d` = API `7dPlus` / `30dPlus` / `7to30d`; SQL `ALL` = API `dexId: null`.

## 5. Result on the current dataset

Run at `2026-12-05T01:26:33Z` (159 pools). Every figure matched exactly.

| Figure | SQL | API |
|---|---|---|
| Tracked / classifiable / active | 159 / 159 / 17 | 159 / 159 / 17 |
| 7d+ rate (95% CI), all DEXs | 1.25% (0.22–6.75), n = 80 | 1.25% (0.22–6.75), n = 80 |
| 30d+ rate, PumpSwap | 4.76% (0.85–22.67), n = 21, insufficient_sample | identical |
| 30d+ rate, Meteora DAMM v2 | 0.00% (0–16.82), n = 19, insufficient_sample | identical |
| Observed LP flow, all DEXs | +$43,397.83 / −$2,169,585.22 / net −$2,126,187.39 (231 events) | identical |
| First-30-day flow, PumpSwap | +$24,904.99 / −$17,416.91 / net +$7,488.08 (21 pools) | identical, insufficient_coverage |
| Median reserve, PumpSwap / Meteora | $492.16 / $0.68 | identical |

The same comparison runs automatically in `apps/api/src/modules/analytics/tests/analytics.reconciliation.integration.spec.ts` at the time of each test run.

## What "matched" does and does not prove

It proves the API applies the documented rules to the stored records correctly. It does not prove the stored records are complete or representative: see the known limitations in [methodology.md §8](./methodology.md#8-known-limitations) and the live caveats from `GET /api/v1/analytics/data-readiness`.
