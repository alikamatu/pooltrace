# PoolTrace analytics methodology

How every number the PoolTrace backend reports is calculated, what it can and cannot support, and how each rule is tested. This document describes the implementation; the research intent is in [PoolTrace_Project_Overview.md §11](./PoolTrace_Project_Overview.md#11-metric-definitions-and-methodology).

Code lives in `apps/api/src/modules/analytics/`:

| Folder | Contents |
|---|---|
| `repositories/` | `analytics.repository.ts` — all SQL, scoped to a network and `asOf`, decimals returned as text |
| `calculations/` | pure, database-free rules: `activity-classification`, `cohorts`, `liquidity-flow`, `readiness`, `dex-comparison`, `pagination` |
| `services/` | one per question: `pool-activity`, `cohort-analytics`, `liquidity-flow`, `dex-comparison`, `coverage-analytics`, `overview`, plus `activity-thresholds` and `analytics-scope` (validation) |
| `controllers/` | `analytics.controller.ts` |
| `dto/` | `cohort-query.dto.ts`, `comparison-query.dto.ts`, `analytics-query.dto.ts` (Zod schemas shared with the web client via `@pooltrace/contracts`) |
| `tests/` | unit, PostgreSQL, golden and reconciliation suites (§9) |

Price checks live in the `liquidity_events_priced` view (`prisma/migrations/*_liquidity_event_price_checks/`). To recompute any figure yourself, see [verifying-analytics.md](./verifying-analytics.md).

---

## 1. Ground rules

| Rule | Detail |
|---|---|
| **Reference time (`asOf`)** | Every analytic is computed as of one instant. Rows created or observed after `asOf` are ignored, so a result can be reproduced later. `asOf` defaults to now; a future `asOf` is rejected (400). Sync completion times are only stored as "latest", so a past `asOf` can report a pool as not yet synced even if it was: past results are conservative, never optimistic. |
| **Exact decimals** | USD values are PostgreSQL `NUMERIC` and are compared and summed as exact decimals (Prisma `Decimal`, 100 significant digits). Floating point is never used for thresholds, sums, nets or medians. Display rounding (2 dp) happens only at the edge, e.g. `observedReserveTotalUsd`. |
| **Missing ≠ zero** | A missing input never becomes 0. Missing snapshots make a pool *unclassifiable*; missing event coverage makes a flow *unknown*. Both are excluded from denominators and totals and reported with a reason. |
| **Sample sizes travel with rates** | Every rate is returned with its denominator and, where applicable, a 95% interval and diagnostics. |
| **Scope** | Results describe the **tracked sample** (pools PoolTrace discovered), not Solana as a whole. Discovery windows shape the sample (see §8). |

---

## 2. Pool activity classification

### 2.1 Inputs and thresholds

| Input | Source |
|---|---|
| `reserve_usd` | snapshot `reserve_usd` |
| `volume_24h_usd` | snapshot `volume_24h_usd` |
| `transactions_24h` | snapshot `buy_count_24h + sell_count_24h` (both required) |

Default thresholds (configuration): `ACTIVE_MIN_RESERVE_USD = 5000`, `ACTIVE_MIN_VOLUME_24H_USD = 1000`, `ACTIVE_MIN_TRANSACTIONS_24H = 10`. They are validated at startup (non-negative; transactions an integer) and can be overridden per request with `activeMinReserveUsd`, `activeMinVolume24hUsd`, `activeMinTransactions24h` for sensitivity analysis; responses state `thresholdsSource: config | request`.

### 2.2 Rule

```text
active         reserve_usd >= R AND volume_24h_usd >= V AND transactions_24h >= T
inactive       all inputs present and valid, at least one below its threshold
unclassifiable no usable snapshot (see 2.3), or an input missing / invalid
```

- Thresholds are **inclusive**: a value exactly equal passes.
- **Exact comparison**: `4999.99999999999999999` is below 5000 (as a float it would round to 5000).
- **Invalid** inputs: negative or non-numeric USD values, negative or fractional counts. Zero is a valid reading (→ inactive), not missing.
- Inactive pools report `failedCriteria`; unclassifiable pools report `reason`.

### 2.3 Which snapshot decides: the latest *valid* snapshot

A snapshot's 24h volume and transaction counts only describe "now" if they overlap the last 24 hours. So:

1. Candidates are the pool's snapshots with `asOf − 24h ≤ observed_at ≤ asOf` (inclusive at both ends).
2. The **newest candidate with every input present and valid** decides. A newer incomplete snapshot does not hide an earlier complete one (`usedEarlierSnapshot = true`).
3. If no candidate is usable:

| `reason` | Condition |
|---|---|
| `no_snapshot` | the pool has no snapshot at or before `asOf` |
| `snapshot_expired` | snapshots exist, but the newest is older than 24h |
| `missing_inputs` | recent snapshots exist, none complete (reported for the newest) |
| `invalid_inputs` | recent snapshots exist, the newest has an invalid value |

### 2.4 Activity rate

```text
activity_rate_pct = active / (active + inactive) × 100      (2 dp; null when active + inactive = 0)
```

Unclassifiable pools are excluded from the denominator.

---

## 3. Snapshot freshness (data readiness)

| Status | Age of latest snapshot at `asOf` |
|---|---|
| `fresh` | ≤ 2 × `SNAPSHOT_REFRESH_INTERVAL_MINUTES` (240 min by default) |
| `stale` | above that, ≤ 1440 min — still usable for classification |
| `expired` | > 1440 min — not usable (its 24h metrics no longer describe now) |
| `missing` | no snapshot at or before `asOf` |

"Incomplete latest" counts pools whose latest snapshot lacks a required input.

---

## 4. Age and cohorts

```text
age_days = (asOf − pool_created_at) / 86 400 000 ms        (exact; future creation clamps to 0; null if unknown)
```

| Cohort | Range | Note |
|---|---|---|
| `7dPlus` | `age ≥ 7` | contains the 30d+ pools |
| `30dPlus` | `age ≥ 30` | |
| `7to30d` | `7 ≤ age < 30` | disjoint from 30d+, for side-by-side comparison |

Bounds are lower-inclusive, upper-exclusive, compared on exact milliseconds (a pool exactly 7 days old is in 7d+; one millisecond younger is not). Pools with unknown creation time are in no cohort. Age buckets for the readiness profile are `<1d, 1–7d, 7–30d, 30–90d, 90d+, unknown`, same convention.

For each cohort × scope (all DEXs, each DEX) the backend reports eligible, classifiable, active, inactive and unclassifiable counts (by reason), the rate and its interval, `sampleSize` (= classifiable) and `sampleAdequate` (≥ 30), age / creation-time / deciding-snapshot ranges, and coverage (classifiable share, pools with LP-event and OHLCV history). `GET /analytics/cohorts` also returns `excludedPools` (= unclassifiable pools left out of the rate) so that `totalPools = classifiablePools + excludedPools` and `classifiablePools = activePools + inactivePools`.

### 4.0 Insufficient data is reported, not manufactured

Every rate carries a `dataStatus`; anything other than `sufficient` must be presented as "insufficient data", not as a finding:

| `dataStatus` | Meaning |
|---|---|
| `sufficient` | ≥ 30 classifiable pools |
| `insufficient_sample` | 1–29 classifiable pools: the rate is computed and returned (with its interval) but is not a finding |
| `no_classifiable_pools` | eligible pools exist, none classifiable: no rate |
| `no_eligible_pools` | no tracked pool is in the age range yet (e.g. pools discovered on Dec 4 cannot be in 7d+ until Dec 11): no rate |

The overview exposes the same status next to each headline rate (`activityRate7dPlusStatus`, `activityRate30dPlusStatus`), and the DEX comparison per DEX (`dataStatus`).

**This is a cross-sectional rate among tracked pools at `asOf`, not a survival probability.** Pools that died before being discovered are not in the sample.

### 4.1 Confidence interval: Wilson score

For `k` active out of `n` classifiable, `p = k / n`, `z = 1.959964`:

```text
centre = (p + z²/2n) / (1 + z²/n)
half   = z · √(p(1−p)/n + z²/4n²) / (1 + z²/n)
CI95   = [centre − half, centre + half]  (clamped to [0, 1], reported in %, 2 dp)
```

Null when `n = 0`. Chosen over the normal approximation because it behaves at 0%, 100% and small n.

### 4.2 Cohort diagnostics

| Code | Trigger |
|---|---|
| `NO_ELIGIBLE_POOLS` | no pool in the age range |
| `NOTHING_CLASSIFIABLE` | eligible pools exist, none classifiable |
| `SMALL_SAMPLE` | 0 < n < 30 |
| `WIDE_INTERVAL` | n ≥ 30 and CI width > 20 points |
| `LOW_CLASSIFIABLE_SHARE` | classifiable / eligible < 0.9 (critical < 0.5) |
| `AGES_NEAR_THRESHOLD` | open-ended cohort whose oldest pool is < 1.5 × the threshold |
| `STALE_DECIDING_SNAPSHOTS` | median deciding snapshot older than the stale threshold |
| `USED_EARLIER_SNAPSHOTS` | some pools used an earlier complete snapshot |
| `LOW_LP_EVENT_COVERAGE` | < 50% of eligible pools have LP-event history |

---

## 5. DEX comparison

Per DEX: pool counts, activity rate with Wilson interval, `sampleSize`, `dataStatus`, a **data coverage** block (classifiable share, pools with a fresh snapshot, LP-event and OHLCV synced pools and shares), all three cohorts, LP flow for each window (§6), and exact medians of the latest snapshot's reserve and 24h volume (latest snapshot at or before `asOf`, regardless of age; even counts average the two middle values; rounded to 2 dp for display).

### 5.1 Pairwise comparison: Newcombe hybrid score interval

For DEX A vs B (each pair of LP-event DEXs, for all pools and each cohort), with Wilson bounds `[lA, uA]`, `[lB, uB]`:

```text
d    = pA − pB
low  = d − √((pA − lA)² + (uB − pB)²)
high = d + √((uA − pA)² + (pB − lB)²)
```

| Verdict | Condition |
|---|---|
| `insufficient_data` | either sample empty or < 30 (interval still reported when n > 0) |
| `a_higher` | low > 0 |
| `b_higher` | high < 0 |
| `no_clear_difference` | interval includes 0 |

Validated against Newcombe (1998)'s worked example (56/70 vs 48/80 → 0.0524 to 0.3339).

Comparisons describe the **collected sample**. For example, an all-removal event history for a DEX in the sample (as PumpSwap showed with its first nine persisted events) is not evidence that the DEX only has removals; diagnostics phrase one-sided data that way (`ONE_SIDED_EVENTS`).

---

## 6. LP event flows

### 6.1 Amounts

```text
gross_adds_usd     = Σ effective_usd  (kind = add)
gross_removals_usd = Σ effective_usd  (kind = remove)
net_flow_usd       = gross_adds_usd − gross_removals_usd
```

**Net LP event flow is not historical TVL change.** It sums the USD value the provider assigned to each add/remove at event time; it is not current TVL, historical TVL, or an exact reserve delta (reserves also move with swaps and prices).

`effective_usd` is the provider's `volume_in_usd` unless the event fails a price check (§6.4). Each amount also reports event counts, unpriced events, and price adjustments (repriced / excluded counts, stated vs counted USD). `usdComplete` is false when any event is unpriced or excluded (sums are then lower bounds).

### 6.2 Windows

| Window | Range |
|---|---|
| `observed` | from coverage start (pool creation, or the provider floor 2026-05-01 for older pools) to the pool's last complete LP-event sync — lengths differ per pool |
| `first7d` | `[pool_created_at, pool_created_at + 7d)` |
| `first30d` | `[pool_created_at, pool_created_at + 30d)` |

`first7d` and `first30d` are computed over different sets of covered pools; do not subtract one from the other.

### 6.3 Coverage — missing data vs genuine zero

A window counts only when it is **covered**; otherwise it has no amounts at all. Status precedence:

| Status | Meaning |
|---|---|
| `dex_unsupported` | DEX has no validated LP-events endpoint |
| `unknown_creation_time` | first-N window cannot be placed |
| `not_mature` | window has not ended (`created + N > asOf`); ending exactly at `asOf` is mature |
| `before_history_floor` | window starts before 2026-05-01 |
| `never_synced` | LP-event history never fully ingested (all cursor pages) |
| `synced_before_window_end` | last complete sync finished before the window ended |
| `covered` | all of the above pass |

Each aggregate has a `dataStatus`: `sufficient` (≥ 30 covered pools **and** ≥ 50% of eligible pools covered), `insufficient_coverage`, `no_covered_pools` (unknown, not zero) or `no_mature_pools` (no window has ended yet — pools discovered on Dec 4 have no first-7-day figure until Dec 11, and none is produced).

Per pool window `outcome` is `events`, `zero_events` (covered, genuinely no liquidity activity) or `no_coverage`. Aggregates sum covered pools only and report mature pools, covered pools (with events / zero events), coverage share, reasons for non-coverage, pools with positive / negative / zero net, and the exact median net per covered pool. An aggregate with no covered pools is `NO_COVERED_POOLS` (critical): unknown, not zero.

Flow diagnostics: `NO_MATURE_POOLS`, `NO_COVERED_POOLS`, `PARTIAL_COVERAGE` (< 90%; warning < 50%), `SMALL_SAMPLE` (< 30 covered), `GENUINE_ZERO_EVENTS`, `ONE_SIDED_EVENTS`, `SUSPECT_PRICING_ADJUSTED`, `UNPRICED_EVENTS`, `UNEQUAL_WINDOWS`.

### 6.4 Price checks (`liquidity_events_priced` view)

The provider computes `volume_in_usd = base_amount × base_price + quote_amount × quote_price`; a bad base-token price can mis-state an event by orders of magnitude (observed: a $100.36M "removal" from a pool holding ~$12.7k).

| `price_check` | Condition | `effective_usd` |
|---|---|---|
| `ok` | — | `volume_in_usd` |
| `unpriced` | `volume_in_usd` is null | null (not summed) |
| `side_mismatch` | DEX deposits proportionally (PumpSwap), both sides > 0, larger side > 5 × smaller | `2 × quote side` if the quote token is SOL / USDC / USDT, else null (excluded) |
| `off_daily_range` | pool has a daily candle that UTC day and `base_price ∉ [low ÷ 5, high × 5]` | `base_amount × day close + quote side` if quote is SOL / USDC / USDT, else null |

Single-sided deposits on Meteora DAMM v2 are legitimate and are never flagged by the side rule. Every adjusted event is listed in `pricingAdjustments` with stated, base-side, quote-side and counted values. The 5× threshold, proportional-DEX list and reference tokens are fixed in the migration SQL.

---

## 7. Endpoints

| Endpoint | Returns |
|---|---|
| `GET /api/v1/overview` | headline counts, 7d+/30d+ rates, activity summary, cohort cells, LP flow (observed, covered pools only) with coverage, data-quality warnings |
| `GET /api/v1/analytics/pool-activity` | per-pool classification with reason and deciding snapshot (paginated) |
| `GET /api/v1/analytics/cohorts` | one cohort (`age=7d|30d|7to30d`, optional `dex`) with full cell and per-DEX breakdown |
| `GET /api/v1/analytics/cohort-activity` | all cohorts × all scopes, eligibility, methodology |
| `GET /api/v1/analytics/liquidity-flow` | flow aggregates, price adjustments, per-pool windows (paginated, sortable) |
| `GET /api/v1/analytics/dex-comparison` | per-DEX metrics and pairwise verdicts |
| `GET /api/v1/analytics/data-readiness` | age profile, snapshot freshness, coverage by DEX, caveats |
| `GET /api/v1/pools/:network/:address` | pool detail plus `activity` and `analytics` (cohorts, snapshot freshness, flow windows, coverage, flags) |

All accept `network` and `asOf`; activity endpoints accept threshold overrides. Unknown network / DEX / pool → 404; invalid parameters or a future `asOf` → 400; all errors use the standard envelope `{ statusCode, error, message, path, timestamp }`.

CLI equivalents write Markdown reports: `pnpm analytics:readiness`, `pnpm analytics:cohorts`, `pnpm analytics:flows`.

---

## 8. Known limitations

- **Sampling.** The age profile reflects which discovery windows were run (fresh launches, 7–30d, 30–90d). Pools aged 1–7 days and over 90 days are currently absent, and "30d+" pools are all about 30 days old.
- **Point-in-time activity.** Most pools have one or two snapshots; activity is a single reading, not a trend. Without the snapshot worker running, every pool becomes `snapshot_expired` within 24 hours.
- **Small samples.** Per-DEX 30d+ cohorts are below 30 pools; rates there are indicative and DEX comparisons return `insufficient_data`.
- **Price-check reach.** The side-mismatch rule applies to PumpSwap only; elsewhere mispricing is caught only on days with a daily candle (OHLCV currently covers ~15% of pools).
- **Not survival.** Cohort rates are cross-sectional among surviving, discovered pools.

---

## 9. Verification

An independent, code-free recomputation of every headline figure is in [`sql/analytics-verification.sql`](./sql/analytics-verification.sql), with instructions and the latest matching results in [verifying-analytics.md](./verifying-analytics.md).

| What | Where |
|---|---|
| Threshold boundaries, exact decimals, missing / invalid inputs, latest-valid-snapshot selection, 24h cutoff to the millisecond | `tests/pool-activity.spec.ts` |
| Cohort boundaries (7, 29.999, 30 days), Wilson reference values, diagnostics, per-DEX separation | `tests/cohort-analytics.spec.ts` |
| Window coverage states, genuine zero vs missing, exact sums, aggregates, price-adjustment roll-up | `tests/liquidity-flow.spec.ts` |
| Newcombe reference values, pagination, sorting, pairwise verdicts, pool summary | `tests/dex-comparison.spec.ts` |
| Age buckets, freshness policy, readiness warnings | `tests/coverage-analytics.spec.ts` |
| Repository SQL against PostgreSQL: `asOf` cut-offs, latest snapshot, window boundaries, 78-digit precision | `tests/analytics.repository.integration.spec.ts` |
| Price-check view, every rule and outcome | `tests/price-checks.integration.spec.ts` |
| **Golden dataset**: 8 designed pools with hand-computed expected outputs for every endpoint, empty network (zero denominators), ±1 ms maturity boundaries, and a stored regression snapshot of all responses | `tests/analytics.golden.integration.spec.ts`, fixture `src/test-support/analytics-fixture.ts`, snapshot `tests/__snapshots__/analytics-golden.json` |
| **Reconciliation**: services vs independent SQL on the live dataset (activity, every cohort cell, every flow window to the last decimal, medians, freshness) | `tests/analytics.reconciliation.integration.spec.ts` |
| HTTP contracts, validation and error envelopes | `tests/analytics.http.integration.spec.ts` |

Test paths are relative to `apps/api/src/modules/analytics/` unless they start with `src/`. Run `pnpm --filter @pooltrace/api test` (all) or `pnpm test:integration` (PostgreSQL-backed suites). A change to any formula that alters an output fails the golden snapshot until the snapshot is deliberately updated (`vitest -u`) and the change explained.
