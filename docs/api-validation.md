# PoolTrace — CoinGecko Onchain API Validation Report

> **Validation date:** 4 December 2026  
> **API host:** `https://pro-api.coingecko.com/api/v3`  
> **Authentication:** Server-side `x-cg-pro-api-key` header (no credentials stored in fixtures or docs)  
> **Status:** All 6 required CoinGecko Onchain API endpoints validated against live Solana responses

---

## 1. Executive Summary

Live API validation confirms that all six CoinGecko Onchain API endpoints required for PoolTrace MVP v1.0 return usable, structured Solana data:

1. `GET /onchain/networks` confirms `solana` among 221 supported networks.
2. `GET /onchain/networks/solana/dexes` resolves the exact target DEX IDs: **`pumpswap`** (`PumpSwap`) and **`meteora-damm-v2`** (`Meteora DAMM V2`).
3. `GET /onchain/pools/megafilter` returns 20 real Solana pools per page across both DEXs without filtering out low-reserve pools.
4. `GET /onchain/networks/solana/pools/{pool_address}` with `include_composition=true` returns 22 attributes including token balances, liquidity USD splits, and `locked_liquidity_percentage`.
5. `GET /onchain/networks/solana/pools/{pool_address}/liquidity_events` returns `add` and `remove` events on both `pumpswap` and `meteora-damm-v2`, with verified cursor pagination (`meta.next_cursor` -> `?cursor=...`), zero page overlap, and descending ISO-8601 UTC timestamps.
6. `GET /onchain/networks/solana/pools/{pool_address}/ohlcv/{timeframe}` returns clean `[timestamp, open, high, low, close, volume]` candles across `day` and `hour` timeframes reaching back to pool creation (observed back to July 2025).

---

## 2. Saved Sanitized JSON Fixtures

All raw live responses (sanitized with zero API credentials) are persisted under `tests/fixtures/` for reproducible parser/mapper development and unit tests:

| Fixture file | Endpoint(s) captured | Scope |
| --- | --- | --- |
| [`tests/fixtures/networks-and-dexes-sample.json`](../tests/fixtures/networks-and-dexes-sample.json) | `GET /onchain/networks`, `GET /onchain/networks/solana/dexes` | 221 networks verified, all 40 Solana DEXs |
| [`tests/fixtures/megafilter-sample.json`](../tests/fixtures/megafilter-sample.json) | `GET /onchain/pools/megafilter` | 20 Solana pools (11 `pumpswap`, 9 `meteora-damm-v2`) + 22 included resources |
| [`tests/fixtures/pool-details-sample.json`](../tests/fixtures/pool-details-sample.json) | `GET /onchain/networks/solana/pools/{pool_address}` | 4 representative pools (2 per DEX, `include_composition=true`) |
| [`tests/fixtures/liquidity-events-sample.json`](../tests/fixtures/liquidity-events-sample.json) | `GET /onchain/networks/solana/pools/{pool_address}/liquidity_events` | 4 pools (`per_page=50`) + `per_page=2` multi-page cursor verification on both DEXs |
| [`tests/fixtures/ohlcv-sample.json`](../tests/fixtures/ohlcv-sample.json) | `GET /onchain/networks/solana/pools/{pool_address}/ohlcv/{timeframe}` | 4 pools daily (`day`) + 1 hourly (`hour`) verification |

Re-run any validation script locally via `pnpm discover:dexes`, `pnpm discover:pools`, `pnpm inspect:pools`, `pnpm sample:events`, or `pnpm sample:ohlcv`.

---

## 3. Validated Request URLs & Endpoint Findings

### 3.1 Networks & Solana DEX Registry

```http
GET https://pro-api.coingecko.com/api/v3/onchain/networks?page=1
GET https://pro-api.coingecko.com/api/v3/onchain/networks/solana/dexes?page=1
```

- **Confirmed network:** `id = "solana"`, `name = "Solana"` (`221` total networks across paginated pages).
- **Confirmed Solana DEX count:** `40` DEXs.
- **Resolved LP-event target DEX IDs:**
  - `COINGECKO_PUMPSWAP_DEX_ID=pumpswap` (`name: "PumpSwap"`)
  - `COINGECKO_METEORA_DAMM_V2_DEX_ID=meteora-damm-v2` (`name: "Meteora DAMM V2"`)
- **Related Solana DEX IDs observed (do not confuse with targets):**
  - `pump-fun` (`Pump.fun`)
  - `meteora` (`Meteora`), `meteora-dbc` (`Meteora DBC`), `meteora-dlmm-pro` (`Meteora DLMM Pro`)

---

### 3.2 Pool Discovery (Megafilter)

```http
GET https://pro-api.coingecko.com/api/v3/onchain/pools/megafilter
  ?page=1
  &networks=solana
  &dexes=pumpswap,meteora-damm-v2
  &include=base_token,quote_token,dex,network
  &sort=pool_created_at_desc
  &pool_created_hour_max=2160
```

- **Result:** `20` pools on page 1 (`11` `pumpswap`, `9` `meteora-damm-v2`), plus `22` `included` resources (`19` tokens, `2` dexes, `1` network).
- **Confirmed `data[].attributes` keys (15):** `address`, `name`, `pool_created_at`, `reserve_in_usd`, `fdv_usd`, `market_cap_usd`, `base_token_price_usd`, `quote_token_price_usd`, `base_token_price_native_currency`, `quote_token_price_native_currency`, `base_token_price_quote_token`, `quote_token_price_base_token`, `price_change_percentage`, `volume_usd`, `transactions`.
- **Confirmed `data[].relationships` keys (4):** `base_token`, `quote_token`, `dex`, `network`.
- **ID convention:** `data[].id` is network-prefixed (`solana_<pool_address>`), while `data[].attributes.address` is the raw Solana base58 address.

---

### 3.3 Individual Pool Details

```http
GET https://pro-api.coingecko.com/api/v3/onchain/networks/solana/pools/{pool_address}
  ?include=base_token,quote_token,dex
  &include_composition=true
```

- **Sampled pools (4):**
  - `pumpswap`: `7EQ1pamveckX2MbzSB7LtucCcoHfDJyURbAeW4m6UHqR` (`Jesus / SOL`), `G8CoV9yChzHZypUWr3XaaPcguJaoJmooG1GBuZRotJCR` (`Quantum AI / SOL`)
  - `meteora-damm-v2`: `jtkLNcHjtHPQnohHAbzwoHch3b5SQHaLnLumXK2jLZ5` (`ZEME / SOL`), `CZ3j7SmsbV8tCNhXkWGHGFQasJDE1eMuHgvLNuavLmb7` (`BTC / SOL`)
- **Additional `data.attributes` keys returned vs. Megafilter (+7 -> 22 total):**
  - Composition fields (`include_composition=true`): `base_token_balance`, `base_token_liquidity_usd`, `quote_token_balance`, `quote_token_liquidity_usd`.
  - Additional metadata: `pool_name`, `locked_liquidity_percentage`, `pool_fee_percentage`.
- **Windowed objects:** `price_change_percentage`, `volume_usd`, and `transactions` all contain 6 windows: `m5`, `m15`, `m30`, `h1`, `h6`, `h24`.
- **`transactions.h24` sub-fields:** `buys`, `sells`, `buyers`, `sellers`, `unique_traders`.
- **`included` token keys:** `address`, `name`, `symbol`, `decimals`, `image_url`, `coingecko_coin_id`.

Representative excerpt (`7EQ1pamveckX2MbzSB7LtucCcoHfDJyURbAeW4m6UHqR`):

```json
{
  "id": "solana_7EQ1pamveckX2MbzSB7LtucCcoHfDJyURbAeW4m6UHqR",
  "type": "pool",
  "attributes": {
    "address": "7EQ1pamveckX2MbzSB7LtucCcoHfDJyURbAeW4m6UHqR",
    "name": "Jesus / SOL",
    "pool_created_at": "2026-12-04T17:55:52Z",
    "reserve_in_usd": "14413.0594",
    "base_token_balance": "84574648.827168",
    "base_token_liquidity_usd": "7176.7470903566514738044213484205743887301126979847222",
    "quote_token_balance": "114.296407675",
    "quote_token_liquidity_usd": "7236.3123096453523294673531238053841802086708",
    "fdv_usd": "75770.76524",
    "market_cap_usd": null,
    "pool_fee_percentage": null,
    "locked_liquidity_percentage": "0.00000000304954720121839"
  }
}
```

---

### 3.4 Liquidity Events & Cursor Pagination

```http
GET https://pro-api.coingecko.com/api/v3/onchain/networks/solana/pools/{pool_address}/liquidity_events
  ?per_page=50
  [&cursor=<meta.next_cursor>]
```

- **Confirmed `data[].type`:** `"liquidity_event"`.
- **Confirmed `data[].id` format:** `solana_{block_number}_{tx_hash}_{index}_{epoch_seconds}` (unique across all sampled events).
- **Confirmed `data[].attributes` keys (12):** `block_number`, `block_timestamp`, `kind` (`"add"` | `"remove"`), `tx_hash`, `tx_from_address`, `base_token_address`, `base_token_amount`, `quote_token_address`, `quote_token_amount`, `base_token_price_in_usd`, `quote_token_price_in_usd`, `volume_in_usd`.
- **Timestamp format & ordering:** ISO-8601 UTC strings (e.g. `"2026-12-04T18:32:28Z"`), strictly descending within and across pages (`0` parse errors, `0` ordering inversions).
- **Pagination verified on both DEXs (`per_page=2`):**
  - `pumpswap` (`Benp4uHpQn9AiStcYkUvD5cwfEFm6Rufy9rsyzXm1PGg`): Page 1 returned 2 events + non-null `meta.next_cursor`; Page 2 (`?cursor=<next_cursor>`) returned 2 remaining events + `meta.next_cursor: null`. `0` overlap, `0` duplicate IDs, `0` duplicate fingerprints.
  - `meteora-damm-v2` (`EDJdCNijPJwEL28mHWQteNDoRC1RfZG1iqB5XezW9bp7`): Page 1 returned 2 events + non-null `meta.next_cursor`; Page 2 (`?cursor=<next_cursor>`) returned 2 remaining events + `meta.next_cursor: null`. `0` overlap, `0` duplicate IDs, `0` duplicate fingerprints.

Representative excerpt (`Benp4uHpQn9AiStcYkUvD5cwfEFm6Rufy9rsyzXm1PGg`):

```json
{
  "id": "solana_477475703_2g8vDX7oY7cRfSHc8M3eErnJGQoRBAgZsUKq2vYuQpjf7TPBHWLfidmzCHuWJRnmnQtr13rjxYHZaBCG45fJAf9n_50_1796409148",
  "type": "liquidity_event",
  "attributes": {
    "block_number": 477475703,
    "tx_hash": "2g8vDX7oY7cRfSHc8M3eErnJGQoRBAgZsUKq2vYuQpjf7TPBHWLfidmzCHuWJRnmnQtr13rjxYHZaBCG45fJAf9n",
    "tx_from_address": "7KNUnVgAktHSP7h8gfvAyJkQrqFhVAff89F73rSPp3t2",
    "block_timestamp": "2026-12-04T18:32:28Z",
    "kind": "add",
    "base_token_address": "3cHV8ycpo5jYMMUF5S7Pq16DKCXd5etXC29YVbikUjFH",
    "base_token_amount": "4253.789783",
    "quote_token_address": "So11111111111111111111111111111111111111112",
    "quote_token_amount": "0.009999607",
    "base_token_price_in_usd": "0.00015112637510554217272709175525027217812733752115867094039528205",
    "quote_token_price_in_usd": "63.554209160369388405828468001514871385700713709",
    "volume_in_usd": "1.27837694516527469991076534521436851779977697720681313111245276569329515"
  }
}
```

---

### 3.5 Historical OHLCV Candles

```http
GET https://pro-api.coingecko.com/api/v3/onchain/networks/solana/pools/{pool_address}/ohlcv/day
  ?aggregate=1&limit=1000&currency=usd

GET https://pro-api.coingecko.com/api/v3/onchain/networks/solana/pools/{pool_address}/ohlcv/hour
  ?aggregate=1&limit=168&currency=usd
```

- **Confirmed `data.type`:** `"ohlcv_request_response"`.
- **Confirmed `meta`:** includes `base` and `quote` token descriptors (`name`, `symbol`, `address`, `coingecko_coin_id`).
- **Tuple shape:** `[timestamp_epoch_seconds, open, high, low, close, volume]`.
- **Integrity audit across all 4 daily samples + 1 hourly sample:** `0` invalid tuples, `0` duplicate timestamps, `0` OHLC invariant violations (`low <= open, close <= high`), `0` negative volumes.
- **Depth & ordering:** Candles reach back to pool creation (`2025-07-26` on `DEBT / SOL`, 491-day span; `2026-05-16` on `UBCT / SOL`, 199-day span) and are returned in **descending** chronological order (newest first).

---

## 4. Missing & Nullable Fields Audit

Observed null/missing counts across the saved live fixtures:

| Endpoint / Object | Field | Null / Missing Rate | Engineering Handling |
| --- | --- | --- | --- |
| Megafilter (`n=20`) | `market_cap_usd` | `20 / 20` (100%) | Keep nullable (`Decimal?`); never fall back to `fdv_usd` silently. |
| Megafilter (`n=20`) | `reserve_in_usd` | `1 / 20` (5%) | Keep `null`; classify pool as **`unclassifiable`**, never `inactive` or `0`. |
| Megafilter (`n=20`) | `*_price_native_currency`, `*_price_quote_token`, `*_price_base_token` | `1 / 20` (5%) | Optional nullable fields on brand-new pools prior to full indexing. |
| Pool Detail (`n=4`) | `market_cap_usd` | `4 / 4` (100%) | Keep nullable. |
| Pool Detail (`n=4`) | `pool_fee_percentage` | `4 / 4` (100%) | Keep nullable; do not assume fee tier is returned on Solana pools. |
| Pool Detail (`n=4`) | `locked_liquidity_percentage` | `1 / 4` (25%) | Keep nullable; treat missing as unknown, not `0%`. |
| Included `token` (`n=19` MF / `n=8` PD) | `coingecko_coin_id` | `18 / 19` MF, `4 / 8` PD | Expected for long-tail Solana mints (only `SOL` matched). Do not key tokens by `coingecko_coin_id`; key by `(network_id, address)`. |
| Included `token` (`n=19` MF / `n=8` PD) | `image_url` | `9 / 19` MF, `2 / 8` PD | Render fallback token avatar in UI when null/missing. |
| Liquidity Events (`n=13`) | All 12 attributes | `0 / 13` (0%) | Still validate with Zod and keep amounts/hashes nullable in schema for resilience. |

---

## 5. Recorded API Limitations & Caveats

1. **Liquidity Events DEX scope:** Only `pumpswap` and `meteora-damm-v2` are validated for Liquidity Events in the MVP. Other Solana DEXs (`pump-fun`, `meteora`, `meteora-dbc`, `meteora-dlmm-pro`, etc.) must not be compared as event-equivalent.
2. **Event history start date:** CoinGecko's liquidity event history begins in **May 2026**. Pools created prior to May 2026 (such as `DEBT / SOL`, created July 2025) cannot be included in fixed first-7-day or first-30-day post-creation LP flow windows.
3. **Transient `null` reserves on newly created pools:** `CZ3j7SmsbV8tCNhXkWGHGFQasJDE1eMuHgvLNuavLmb7` returned `reserve_in_usd: null` minutes after creation in Megafilter, then populated to `4503.6018` on detail fetch ~4 minutes later. PoolTrace must preserve `null` and mark such snapshots `unclassifiable` until a non-null reserve is observed.
4. **Sparse OHLCV intervals by default:** Without `include_empty_intervals=true`, CoinGecko omits zero-volume intervals (e.g., `DEBT / SOL` returned `3` daily candles across a `491`-day span; `UBCT / SOL` returned `51` candles across `199` days). Analytics must always display observed active-day counts alongside period volume and avoid dividing sparse candle totals by calendar days without explicit labeling.
5. **High-precision decimal strings & scientific notation:**
   - Pool detail and liquidity event USD/price fields contain up to **66–71 fractional digits** as strings (e.g., `base_token_price_usd`, `volume_in_usd`).
   - OHLCV JSON tuples use floating-point numbers including scientific notation (e.g., `1.8724233153007066e-9`).
   - **Rule:** Store all monetary and token quantities as PostgreSQL `NUMERIC` / Prisma `Decimal`; avoid JS float arithmetic for aggregation totals.
6. **Descending chronological order:** Both Liquidity Events and OHLCV candles return newest records first. Charting queries must sort ascending by timestamp before rendering (already enforced in `OhlcvService`).
7. **No retroactive historical reserve series:** CoinGecko exposes current `reserve_in_usd` snapshots, not historical reserve TVL curves. MVP analytics must strictly report cross-sectional age-based activity rates and observed LP event flows rather than claiming historical reserve retention.
8. **Page size & call-budget discipline:** Megafilter returns `20` pools/page; Liquidity Events caps at `per_page=50`; OHLCV caps at `limit=1000`. All sync jobs must checkpoint cursors (`sync_states`), bound concurrency, and honor the Analyst plan limits (`500 RPM`, `500,000` calls).

---

## 6. Section 23 Open Decisions — Resolution Tracker

| # | Open Decision | Status | Observed Resolution |
| --- | --- | --- | --- |
| 1 | Megafilter filter names & response shape | **Resolved** | `networks`, `dexes`, `include`, `sort=pool_created_at_desc`, `pool_created_hour_max=2160`, `page` all confirmed (20 pools/page, 15 attrs, 4 relationships). |
| 2 | Liquidity Events cursor param & envelope | **Resolved** | Response uses `meta.next_cursor` (`string \| null`); request uses `?cursor=<next_cursor>`. Zero page overlap verified on both DEXs. |
| 3 | Confirm both Solana DEX IDs at runtime | **Resolved** | `pumpswap` (`PumpSwap`) and `meteora-damm-v2` (`Meteora DAMM V2`). |
| 4 | Empty events vs. event query failure | **Partially resolved** | Validated successful responses return HTTP `200` with `data: []` and `meta: { next_cursor: null }`; failures return non-2xx HTTP status (distinguished by `CoinGeckoClient`). Still verify on a zero-event pool during full ingestion. |
| 5 | `tx_hash` presence & deduplication safety | **Resolved** | `tx_hash` was present on `13/13` (100%) of sampled events; resource `id` also embeds block number, `tx_hash`, index, and epoch timestamp. Deterministic SHA-256 fingerprint + unique constraint confirmed zero collisions. |
| 6 | Historical OHLCV depth | **Resolved** | Daily OHLCV extends back to pool creation (verified 491 days back to July 2025); sparse intervals omitted unless `include_empty_intervals=true`. |
| 7 | Initial monitored pool universe size | **Open (Day 2/3)** | Tune after first full PostgreSQL ingestion run and rate-limit measurement. |
| 8 | Pool Explorer DEX visibility scope | **Open (Day 4)** | Default recommendation: restrict MVP universe to `pumpswap` and `meteora-damm-v2` so all comparisons share consistent LP-event coverage. |
| 9 | Confirm live Superteam Earn deadline & terms | **Open (Operational)** | Verify directly on the Superteam Earn listing before submission. |
| 10 | Domain/trademark clearance for PoolTrace | **Open (Post-hackathon)** | Complete before any commercial launch. |
