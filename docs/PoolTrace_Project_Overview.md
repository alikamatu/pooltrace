# PoolTrace — Project Overview & Engineering Blueprint

> **Tagline:** Track liquidity. Measure activity.
>
> **Product category:** Solana liquidity intelligence and on-chain market analytics  
> **Hackathon track:** CoinGecko Long Tail — Analytics, Data & Media  
> **Specification:** MVP v1.0  
> **Document date:** 4 December 2026  
> **Status:** Proposed implementation blueprint; API behavior must be validated against the active CoinGecko Analyst documentation before it is treated as final.

---

## 1. Executive summary

**PoolTrace** is a research and analytics platform for understanding the activity and liquidity behavior of Solana decentralized-exchange (DEX) pools.

It discovers pools, tracks their current market state, records liquidity-addition and liquidity-removal events, stores historical OHLCV candles, and calculates comparable activity metrics across supported DEXs.

The product is built around one research question:

> **Which Solana liquidity pools remain active as they age, and what observable patterns distinguish active pools from pools that lose activity?**

PoolTrace is not a trading terminal, token-promotion site, price-prediction engine, or investment-advice product. Its value is in turning on-chain market data into transparent, reproducible research.

### Product promise

A researcher should be able to:

1. Discover recently created Solana liquidity pools.
2. Inspect a pool's current reserve, volume, transactions, price and age.
3. Review historical price and trading-volume activity.
4. Inspect liquidity additions and removals where event coverage is supported.
5. Compare activity across pool-age cohorts and supported DEXs.
6. Understand exactly how each metric is calculated and where data is incomplete.

### Naming note

**PoolTrace** is the current working product name. Domain, trademark, company-name and social-handle availability have not been legally cleared. Complete those checks before a public commercial launch.

---

## 2. Hackathon context and constraints

The project is being prepared for the CoinGecko / Superteam Earn **Long Tail: Analytics, Data & Media** track.

The track asks builders to turn CoinGecko market data into something people can read, watch, use or share: research tools, dashboards, charts, reports, newsletters and data stories. The judging criteria emphasize usefulness, meaningful CoinGecko API usage, execution, Solana integration, design/demo quality and original, accurate insight.

### Requirements to satisfy

- CoinGecko API data must be a core part of the product, not a token integration added for appearance.
- The project must use Solana meaningfully through on-chain data, a wallet interaction, a transaction, a payment or a Solana program.
- The product must work end to end. Mockups, slides or a concept video alone do not qualify.
- Publish a public GitHub repository.
- Provide a live application or demo; an agent/bot without a UI may submit a repository link.
- Provide a public demo video of up to three minutes.
- Include setup instructions, `.env.example`, a CoinGecko API usage section, a Solana usage section, and two to four screenshots/GIFs in the README.
- Attribute CoinGecko data wherever it is displayed.
- Never commit API keys or fabricate data/results.
- The track is one project per track. Different projects are required for multiple track entries.
- Existing projects are only eligible if the submitted work is a new, clearly separate feature built from 1 December 2026 and documented in the README.

### Dates and access recorded from the listing

- Build window shown by the listing: approximately two weeks, with about 11 days remaining on 4 December 2026. **Target submission: 15 December 2026; confirm the live countdown in Superteam Earn.**
- Winner announcement: 22 December 2026, as scheduled by the sponsor.
- Complimentary Analyst access application deadline: 12 December 2026 at 23:59 UTC.
- Complimentary Analyst access: listing states 500,000 calls and 500 RPM, available until 31 December 2026.
- Prize breakdown: first place $3,000 USDC plus a one-year CoinGecko API Lite plan; second $2,000 USDC plus the plan; third $1,250 USDC plus the plan. Fourth and fifth places receive an Analyst plan, not cash.

**Operational note:** Confirm all dates, API limits, eligibility, payment/payout requirements and prize terms on the live listing before relying on them. Regional eligibility and payout conditions may apply.

---

## 3. Target users and jobs to be done

| User | Job to be done | PoolTrace value |
|---|---|---|
| Crypto researcher | Study pool activity and launch cohorts | Comparable, documented cohort metrics |
| DEX trader | Quickly inspect market activity and liquidity | Current pool metrics and historical context |
| Market analyst | Compare DEX activity using consistent rules | Filters, charts and methodology |
| Solana ecosystem participant | Understand pool creation and market behavior | Discoverable pool and LP-event data |

### Primary user journey

1. A user opens the market overview.
2. They see tracked pool counts, current activity rates, observed reserve and recent LP event flow.
3. They open Pool Explorer and filter by DEX, age, reserve, volume or status.
4. They select a pool and inspect its details, OHLCV chart and LP events.
5. They open Analytics to compare age cohorts or DEXs.
6. They verify the metric definitions and coverage limitations in Methodology.

---

## 4. Product scope

### MVP — P0 (must ship)

- Solana DEX registry lookup.
- Pool discovery and persisted pool records.
- Current pool details and periodic snapshots.
- Liquidity-event ingestion for DEXs explicitly supported by the endpoint.
- Daily OHLCV ingestion or retrieval for selected pools.
- Pool Explorer with search, filters and sorting.
- Pool Detail page.
- Overview dashboard.
- Cohort/activity analytics with explicit denominator and coverage reporting.
- DEX comparison for equivalent supported datasets.
- Methodology and data-freshness disclosures.
- API attribution and public README.

### P1 — build only after P0 works

- Shareable pool research pages/links.
- CSV export for filtered pool and analytics tables.
- Weekly auto-generated research brief using deterministic templates.
- More OHLCV intervals if the API budget and demo value justify them.
- Additional DEXs for discovery and current market metrics, clearly distinguished from DEXs with LP-event coverage.

### Explicitly out of scope for the hackathon MVP

- Swap/trade execution.
- Wallet connection or user accounts.
- Smart-contract development.
- Token launchpad creation.
- Copy trading or investment recommendations.
- AI chatbot or AI-generated market forecasts.
- Automated token safety scoring unless its inputs and methodology can be independently defended.
- Full market coverage across every Solana DEX.

**Scope rule:** Do not add a feature unless it strengthens the core research question or is necessary to satisfy submission requirements.

---

## 5. Core product and data principles

1. **Data before UI.** Validate the external data and calculations before spending time on the dashboard.
2. **Observed facts before inferred claims.** Display what the API returned separately from PoolTrace-derived calculations.
3. **Unknown is not zero.** Missing, unavailable or incomplete values remain `NULL`/unknown and are excluded from calculations that require them.
4. **Current reserve is not historical reserve.** A current reserve snapshot cannot be used to invent the pool's reserve at launch or 7/30 days ago.
5. **LP event value is not TVL change.** Sum of event USD values is a flow measure, not a reserve balance or exact TVL delta.
6. **Coverage must be visible.** Every comparison should expose sample count, classifiable count and data-coverage limitations.
7. **Reproducibility.** Derived metrics must be calculated in the backend from persisted source observations and documented rules.
8. **No fabricated demo numbers.** Use genuine API responses or visibly labeled fixtures in development only.

---

## 6. Supported data and DEX coverage

### Initial event-analysis scope

The supplied hackathon listing identifies CoinGecko Onchain API data for Solana and notes that the Liquidity Events endpoint supports **PumpSwap** and **Meteora DAMM v2**. Therefore:

- Start LP-event analysis with PumpSwap and Meteora DAMM v2 only.
- Resolve their exact DEX IDs from the network's supported DEX endpoint; do not guess identifiers.
- Do not claim that LP events cover all Solana DEXs.
- Other DEXs may be included in pool discovery/current market metrics if the API returns them, but must be labeled as having different data coverage.

### Important historical coverage caveat

The supplied listing says liquidity event history is available from May 2026 onwards. A pool created before the available event-history start may not have complete launch-to-present event coverage. Mark the start of verified event coverage per pool and exclude incomplete windows from first-7-day/first-30-day LP event calculations.

### Solana integration

PoolTrace's meaningful Solana integration is the use of Solana-network pool addresses, DEX identifiers, LP-event data, token addresses and transaction hashes. The application can link returned transaction hashes to a public Solana explorer, but the explorer link is supplementary; the actual analytics must be driven by CoinGecko's Solana on-chain data.

---

## 7. Technical stack

Use TypeScript across the frontend, backend and shared contracts to reduce context switching and keep API types consistent.

| Layer | Technology | Responsibility |
|---|---|---|
| Monorepo | pnpm workspaces | Workspace/package management |
| Frontend | Next.js + React + TypeScript | Web application and routes |
| Styling | Tailwind CSS | Layout and responsive styling |
| UI primitives | shadcn/ui or a small local component system | Accessible reusable controls |
| Data fetching | TanStack Query | Client-side query caching and refetching |
| Tables | TanStack Table | Pool Explorer and event tables |
| Charts | Recharts; Lightweight Charts if candlesticks are needed | Analytics charts and OHLCV visualization |
| Backend | NestJS + TypeScript | REST API, ingestion and analytics |
| Database | PostgreSQL | Relational and time-series observations |
| ORM | Prisma | Schema, migrations and typed persistence |
| External response validation | Zod | Runtime validation of CoinGecko payloads |
| HTTP client | Axios or native `fetch` | CoinGecko requests |
| Scheduling | `@nestjs/schedule` | MVP scheduled ingestion jobs |
| API documentation | NestJS Swagger / OpenAPI | Internal API documentation |
| Logging | Pino or NestJS structured logger | Operational logging |
| Testing | Vitest/Jest + Supertest | Unit and API integration tests |
| Deployment | Docker + Docker Compose | Reproducible application and database |
| Version control | GitHub | Public source repository and issue tracking |

### Avoid for the MVP

- Redis: unnecessary until there is a demonstrated cache/queue need.
- Kafka: excessive for this ingestion volume and timeline.
- Microservices: keep a modular monolith.
- Smart contracts: not necessary to satisfy the stated Solana data requirement.
- AI/LLM integration: does not improve the core metric reliability enough to justify the time.

### Architecture style

**Modular monolith + separate scheduled ingestion process.** The web API and ingestion worker can share domain modules and database code while running as separate processes/commands. Do not split the project into independently deployed microservices during the hackathon.

---

## 8. High-level architecture

```mermaid
flowchart TD
    USER[Researcher / Trader] --> WEB[Next.js Web App]
    WEB --> API[NestJS REST API]

    API --> POOL[Pool Module]
    API --> ANALYTICS[Analytics Module]
    API --> EVENTS[Liquidity Events Module]
    API --> OHLCV[OHLCV Module]
    API --> METHOD[Methodology Module]

    POOL --> DB[(PostgreSQL)]
    ANALYTICS --> DB
    EVENTS --> DB
    OHLCV --> DB

    SCHED[Scheduler / Worker] --> CGCLIENT[CoinGecko Client]
    CGCLIENT --> CG[CoinGecko Onchain API]
    CG --> SCHED
    SCHED --> DB
```

### Request flow

1. The browser requests data from the PoolTrace API.
2. NestJS validates query parameters and calls the appropriate domain service.
3. Domain services read persisted data from PostgreSQL.
4. Analytics services calculate aggregates from stored observations or read precomputed summaries.
5. The API returns data plus `asOf`, coverage and methodology metadata where relevant.
6. The UI shows freshness and coverage states next to the metric.

### Ingestion flow

1. A scheduled job starts a sync run.
2. The CoinGecko client makes a rate-controlled request.
3. Zod validates the payload shape.
4. The ingestion service normalizes fields and preserves the raw payload.
5. Prisma upserts pools, snapshots, events or candles idempotently.
6. The job stores its cursor/checkpoint and outcome.
7. Analytics summaries are recalculated after successful ingestion.

### Deployment topology

For the MVP, run:

- `web`: Next.js application.
- `api`: NestJS HTTP API.
- `worker`: NestJS scheduled ingestion process.
- `db`: PostgreSQL.

A single worker instance is sufficient. If multiple worker replicas are introduced later, add distributed locking/leader election so scheduled jobs do not execute concurrently and duplicate work.

---

## 9. External CoinGecko API integration

### API host and authentication

For the Pro API:

```text
Base URL: https://pro-api.coingecko.com/api/v3
Header:   x-cg-pro-api-key: <COINGECKO_API_KEY>
```

The key must remain server-side. Never prefix it with `NEXT_PUBLIC_`, return it from an API response, log it, or commit it.

### Required endpoints

| Purpose | Method and path |
|---|---|
| Supported networks | `GET /onchain/networks` |
| DEXs on Solana | `GET /onchain/networks/solana/dexes` |
| Pool discovery/filter | `GET /onchain/pools/megafilter` |
| Individual pool | `GET /onchain/networks/solana/pools/{pool_address}` |
| Liquidity events | `GET /onchain/networks/solana/pools/{pool_address}/liquidity_events` |
| Pool OHLCV | `GET /onchain/networks/solana/pools/{pool_address}/ohlcv/{timeframe}` |

### Pool discovery example

```http
GET /onchain/pools/megafilter
    ?page=1
    &networks=solana
    &dexes={PUMPSWAP_DEX_ID},{METEORA_DAMM_V2_DEX_ID}
    &include=base_token,quote_token,dex,network
    &sort=pool_created_at_desc
    &pool_created_hour_max=2160
```

Notes:

- `solana` is the network ID shown in the supplied hackathon listing; still verify through `/onchain/networks` at runtime.
- Resolve DEX IDs from `/onchain/networks/solana/dexes`.
- The example uses a 90-day age window (`2160` hours) for initial discovery; tune only after observing API response volume and rate limits.
- Paginate with the endpoint's documented page parameter.
- Do not exclude low-reserve pools during initial cohort discovery, or the cohort denominator will be biased toward survivors.
- Validate accepted filter names and sort values against the active Analyst API reference and an actual response before implementation.

### Individual pool example

```http
GET /onchain/networks/solana/pools/{pool_address}
    ?include=base_token,quote_token,dex
    &include_composition=true
```

Use the endpoint to refresh pool details, current price/reserve information and composition where returned. Validate actual response fields; do not assume every pool has every optional value.

### Liquidity events example

```http
GET /onchain/networks/solana/pools/{pool_address}/liquidity_events
    ?per_page=50
```

Potential filters documented in the supplied listing:

```text
kind=add
kind=remove
volume_in_usd_greater_than=1000
```

The response includes event attributes such as:

- `block_timestamp`
- `kind`
- `base_token_amount`
- `quote_token_amount`
- `base_token_price_in_usd`
- `quote_token_price_in_usd`
- `volume_in_usd`
- `tx_hash`
- `tx_from_address`

Pagination uses `meta.next_cursor`; pass the returned cursor back unchanged. The documented page size is 1–50 events per request. Confirm the current response envelope and cursor parameter name from the active endpoint reference before coding.

### OHLCV example

```http
GET /onchain/networks/solana/pools/{pool_address}/ohlcv/day
    ?aggregate=1
    &limit=1000
    &currency=usd
```

Supported timeframe path segments include `day`, `hour`, `minute` and `second`, with aggregation options depending on timeframe. Common parameters include:

- `aggregate`
- `limit` (maximum 1,000 candles)
- `before_timestamp`
- `currency`
- `include_empty_intervals`

The response candle structure is documented as:

```text
[timestamp, open, high, low, close, volume]
```

Store timestamps as UTC instants. Do not mistake OHLCV volume for pool reserve or TVL.

### API client requirements

- Centralize base URL and authentication in one CoinGecko client.
- Add request timeout and controlled concurrency.
- Handle `429`, `5xx`, network timeouts and malformed payloads.
- Use exponential backoff with jitter for retryable errors.
- Do not retry non-retryable `4xx` responses blindly.
- Persist request/job metadata without logging credentials.
- Validate payloads at runtime with Zod.
- Keep raw response JSON for debugging/audit, subject to storage limits.
- Track API call count and last successful sync per resource.

---

## 10. Data model and database design

PostgreSQL is the source of truth. Persist every observation with its observation/event timestamp. Never overwrite the only copy of a historical snapshot with a newer value.

### Entity relationships

```mermaid
erDiagram
    DEX ||--o{ POOL : lists
    TOKEN ||--o{ POOL : base_token
    TOKEN ||--o{ POOL : quote_token
    POOL ||--o{ POOL_SNAPSHOT : observed_as
    POOL ||--o{ LIQUIDITY_EVENT : has
    POOL ||--o{ OHLCV_CANDLE : trades_as
    SYNC_RUN }o--|| SYNC_STATE : updates
```

### `dexes`

Stores the DEX registry returned by CoinGecko.

| Column | Type | Notes |
|---|---|---|
| `id` | UUID | Primary key |
| `network_id` | TEXT | CoinGecko network identifier |
| `dex_id` | TEXT | CoinGecko DEX identifier |
| `name` | TEXT | Display name |
| `supports_liquidity_events` | BOOLEAN | PoolTrace capability flag based on documented/validated support |
| `last_synced_at` | TIMESTAMPTZ | Last registry refresh |
| `raw_payload` | JSONB | Original response fragment |

Unique: `(network_id, dex_id)`.

### `tokens`

Stores token identity independently of pools.

| Column | Type | Notes |
|---|---|---|
| `id` | UUID | Primary key |
| `network_id` | TEXT | Solana network identifier |
| `address` | TEXT | Token mint/address |
| `name` | TEXT nullable | Token name |
| `symbol` | TEXT nullable | Token symbol |
| `decimals` | INTEGER nullable | Only when supplied |
| `image_url` | TEXT nullable | Only when supplied |
| `raw_payload` | JSONB | Original token payload |

Unique: `(network_id, address)`.

### `pools`

One record per pool address on a network.

| Column | Type | Notes |
|---|---|---|
| `id` | UUID | Primary key |
| `network_id` | TEXT | CoinGecko network identifier |
| `address` | TEXT | Pool address |
| `dex_id` | TEXT | References `dexes` |
| `name` | TEXT nullable | Pool/pair label |
| `base_token_id` | UUID nullable | References `tokens` |
| `quote_token_id` | UUID nullable | References `tokens` |
| `pool_created_at` | TIMESTAMPTZ nullable | API-reported creation timestamp |
| `first_seen_at` | TIMESTAMPTZ | First observed by PoolTrace |
| `last_seen_at` | TIMESTAMPTZ | Latest successful discovery/detail observation |
| `event_coverage_start_at` | TIMESTAMPTZ nullable | Earliest verified point of event-history coverage |
| `raw_payload` | JSONB | Latest normalized source payload |

Unique: `(network_id, address)`. Index: `(dex_id, pool_created_at DESC)`.

### `pool_snapshots`

Immutable time-series snapshots of current market state.

| Column | Type | Notes |
|---|---|---|
| `id` | UUID | Primary key |
| `pool_id` | UUID | References `pools` |
| `observed_at` | TIMESTAMPTZ | Time PoolTrace received/recorded snapshot |
| `reserve_usd` | NUMERIC nullable | Current reserve at observation time |
| `fdv_usd` | NUMERIC nullable | If provided |
| `market_cap_usd` | NUMERIC nullable | If provided |
| `base_token_price_usd` | NUMERIC nullable | If provided |
| `quote_token_price_usd` | NUMERIC nullable | If provided |
| `volume_24h_usd` | NUMERIC nullable | If provided |
| `buy_count_24h` | INTEGER nullable | If provided |
| `sell_count_24h` | INTEGER nullable | If provided |
| `buyers_24h` | INTEGER nullable | If provided |
| `sellers_24h` | INTEGER nullable | If provided |
| `raw_payload` | JSONB | Source response |

Unique: `(pool_id, observed_at)`. Index: `(pool_id, observed_at DESC)`.

### `liquidity_events`

One record per distinct LP event returned by the supported endpoint.

| Column | Type | Notes |
|---|---|---|
| `id` | UUID | Internal primary key |
| `event_fingerprint` | TEXT | Stable deterministic deduplication key |
| `pool_id` | UUID | References `pools` |
| `tx_hash` | TEXT nullable | Transaction signature/hash |
| `tx_from_address` | TEXT nullable | Initiating address if returned |
| `block_timestamp` | TIMESTAMPTZ | Event time |
| `kind` | TEXT | `add` or `remove` after validation |
| `base_token_amount` | NUMERIC nullable | API-reported amount |
| `quote_token_amount` | NUMERIC nullable | API-reported amount |
| `base_token_price_usd` | NUMERIC nullable | Event-time price |
| `quote_token_price_usd` | NUMERIC nullable | Event-time price |
| `volume_in_usd` | NUMERIC nullable | Event value as returned |
| `raw_payload` | JSONB | Original event payload |

Unique: `event_fingerprint`. Index: `(pool_id, block_timestamp DESC)`, `(pool_id, kind, block_timestamp)`.

**Deduplication note:** Do not assume the API returns a globally unique event ID unless the live schema confirms it. Build a deterministic fingerprint from stable event attributes (pool, transaction hash, event kind, event timestamp and token amounts) and preserve the raw event for auditing.

### `pool_ohlcv_candles`

| Column | Type | Notes |
|---|---|---|
| `id` | UUID | Primary key |
| `pool_id` | UUID | References `pools` |
| `timeframe` | TEXT | `day`, `hour`, etc. |
| `candle_time` | TIMESTAMPTZ | Candle start/returned timestamp |
| `open_usd` | NUMERIC | Open |
| `high_usd` | NUMERIC | High |
| `low_usd` | NUMERIC | Low |
| `close_usd` | NUMERIC | Close |
| `volume_usd` | NUMERIC | Volume |
| `raw_payload` | JSONB nullable | Original record if useful |

Unique: `(pool_id, timeframe, candle_time)`. Index: `(pool_id, timeframe, candle_time DESC)`.

### `sync_states` and `sync_runs`

`sync_states` stores the latest cursor/checkpoint for each resource. `sync_runs` stores execution history.

Suggested fields:

- Resource key (for example `pool-events:{network}:{poolAddress}`).
- Next cursor/page checkpoint.
- Last successful sync timestamp.
- Last attempted sync timestamp.
- Last error code/message (sanitized).
- Run status (`running`, `succeeded`, `partial`, `failed`).
- Start/end timestamps and number of API requests.

### Financial and timestamp storage rules

- Use PostgreSQL `NUMERIC` and Prisma `Decimal` for all token quantities and monetary values.
- Never use JavaScript floating-point arithmetic as the source of truth for money calculations.
- Store timestamps as `TIMESTAMPTZ` in UTC.
- Keep source-reported values and derived values separate.
- Do not replace unknown data with zero.

---

## 11. Metric definitions and methodology

Every metric below must have a backend implementation, a unit test, a documented definition and an `asOf` timestamp where applicable.

### 11.1 Current active-pool classification

Initial configurable thresholds:

- Current reserve: at least **$5,000**.
- 24-hour trading volume: at least **$1,000**.
- 24-hour transactions: at least **10** (buys + sells, if returned consistently).

A pool is classified as currently active if all required values are present and all thresholds are met:

```text
active = reserve_usd >= reserve_threshold
      AND volume_24h_usd >= volume_threshold
      AND transactions_24h >= transaction_threshold
```

These are initial research thresholds, not universal definitions of a healthy pool. Expose the thresholds in Methodology and keep them configurable in the backend. If a required value is missing, the pool is **unclassifiable**, not inactive.

### 11.2 Age-based activity rates

For pools whose creation timestamp and current metrics are classifiable:

```text
activity_rate_7d_plus =
  active pools aged >= 7 days
  / classifiable pools aged >= 7 days
  * 100

activity_rate_30d_plus =
  active pools aged >= 30 days
  / classifiable pools aged >= 30 days
  * 100
```

**Naming warning:** These are cross-sectional activity rates among pools that are currently at least 7/30 days old. They are not continuous survival probabilities and do not prove that liquidity remained above a threshold for every day in the period.

### 11.3 Liquidity event flows

For a pool and an eligible time window:

```text
gross_adds_usd    = SUM(volume_in_usd WHERE kind = 'add')
gross_removals_usd = SUM(volume_in_usd WHERE kind = 'remove')
net_lp_event_flow_usd = gross_adds_usd - gross_removals_usd
```

Calculate the first 7-day and first 30-day windows after pool creation only if:

- The full time window has elapsed.
- The event endpoint covers the complete requested window.
- Pagination completed successfully.
- Event records can be deduplicated.

LP event volume is valued using the API's event-time USD data. It is **not** current TVL, historical TVL, or exact reserve change.

### 11.4 OHLCV/trading metrics

- Trailing 7-day/30-day volume: sum of daily OHLCV volume over the requested window.
- Active trading days: number of candles with volume greater than zero.
- Average daily volume: total period volume divided by observed days (also show observed-day count).
- Current turnover proxy: latest 24-hour volume divided by latest observed reserve, if both are present and reserve is non-zero.

OHLCV is a trading-price/volume series. It must not be used as a substitute for historical liquidity reserves.

### 11.5 DEX comparison

Compare DEXs using the same:

- Age windows.
- Activity thresholds.
- Currency.
- Observation time rules.
- Event-history coverage rules.

Show at least:

- Total discovered pools.
- Classifiable pools.
- Unclassifiable pools.
- Currently active pools.
- Activity rate.
- Median current reserve.
- Median 24-hour volume.
- Gross adds/removals where event coverage exists.

Always show the sample size and coverage. Do not compare a DEX's event-complete dataset with another DEX's event-incomplete dataset as though they are equivalent.

### 11.6 Future true-retention metrics

A defensible historical reserve-retention curve requires historical reserve observations at known relative ages (for example, reserve at 1 hour, 24 hours, day 7 and day 30 after creation). PoolTrace begins collecting snapshots during the hackathon; it cannot retroactively create observations that were never stored.

For the MVP, use precise language such as **age-based activity rate**, **observed LP event flow** and **trading activity**. Add true reserve-retention metrics only after sufficient time-series observations exist or a source endpoint with validated historical reserve coverage is confirmed.

---

## 12. Internal REST API

Base path: `/api/v1`

The frontend calls only PoolTrace's own API. The CoinGecko API key is never exposed to the browser.

| Method | Route | Purpose |
|---|---|---|
| `GET` | `/api/v1/health` | Health/readiness check |
| `GET` | `/api/v1/overview` | Dashboard KPIs and chart summaries |
| `GET` | `/api/v1/dexes` | Supported DEXs and data capabilities |
| `GET` | `/api/v1/pools` | Pool search, filters, sort and pagination |
| `GET` | `/api/v1/pools/:network/:address` | Pool details and latest snapshot |
| `GET` | `/api/v1/pools/:network/:address/snapshots` | Snapshot history |
| `GET` | `/api/v1/pools/:network/:address/events` | LP event history |
| `GET` | `/api/v1/pools/:network/:address/ohlcv` | OHLCV candles |
| `GET` | `/api/v1/analytics/cohorts` | Age-based cohort analysis |
| `GET` | `/api/v1/analytics/dex-comparison` | Comparable DEX metrics |
| `GET` | `/api/v1/methodology` | Definitions, thresholds and coverage notes |

### Suggested Pool Explorer query parameters

```text
GET /api/v1/pools
  ?network=solana
  &dex=pumpswap
  &ageMinDays=7
  &minReserveUsd=5000
  &minVolume24hUsd=1000
  &status=active
  &sort=createdAt
  &order=desc
  &page=1
  &limit=25
```

Validate and clamp pagination values. Use an allowlist for sort fields. Never concatenate arbitrary sort input into SQL.

### Cohort request example

```text
GET /api/v1/analytics/cohorts?age=30d&dex=pumpswap
```

Illustrative response shape (values are examples, not observed results):

```json
{
  "cohort": "30d+",
  "dex": "pumpswap",
  "totalPools": 250,
  "classifiablePools": 225,
  "unclassifiablePools": 25,
  "activePools": 72,
  "activityRate": 32.0,
  "thresholds": {
    "reserveUsd": 5000,
    "volume24hUsd": 1000,
    "transactions24h": 10
  },
  "asOf": "2026-12-04T12:00:00Z"
}
```

### API response conventions

- Return ISO-8601 UTC timestamps.
- Return monetary values as decimal strings where precision matters.
- Include pagination metadata for list endpoints.
- Include `asOf`/`lastUpdatedAt` on time-sensitive responses.
- Include coverage metadata for analytics.
- Use standard HTTP status codes and a consistent error envelope.

---

## 13. Frontend screens and UX requirements

Build five focused screens. The application should feel like a serious research tool: data-dense, readable, fast and transparent. A dark theme is suitable, but avoid decorative effects that reduce table/chart clarity.

### 13.1 Market overview — `/`

**Purpose:** Let a user understand the monitored market at a glance.

Components:

- Tracked pools.
- Currently classifiable pools.
- 7-day-plus activity rate.
- 30-day-plus activity rate.
- Observed pool reserve total (label as a sum of latest observed reserves; do not call it market-wide TVL unless coverage is complete).
- Net LP event flow over a clearly defined period and supported DEX set.
- Pool creation trend.
- Activity rate by DEX.
- LP additions vs removals.
- Data freshness and coverage disclaimer.

### 13.2 Pool Explorer — `/pools`

**Purpose:** Find and screen individual pools.

Columns:

- Pair/token symbols.
- DEX.
- Pool address (copyable/truncated).
- Pool age.
- Current reserve USD.
- 24-hour volume USD.
- 24-hour transaction count.
- Activity classification.
- Pool creation time.
- Last observed time.

Filters:

- DEX.
- Minimum/maximum age.
- Minimum reserve.
- Minimum 24-hour volume.
- Activity status.
- Token/pool address search.

Requirements: server-side pagination, stable sorting, empty state, loading state, error state and clear indication when a record is missing required classification data.

### 13.3 Pool detail — `/pools/[network]/[address]`

**Purpose:** Give a full research view of one pool.

Sections:

- Pool identity: pair, DEX, pool address, creation date and token addresses.
- Current metrics: reserve, token prices, 24-hour volume and transactions.
- OHLCV chart with timeframe selection.
- Pool snapshot history observed by PoolTrace.
- Liquidity event totals and event table (only when supported).
- Token composition, when API returns it.
- Transaction hash links to a Solana explorer.
- Data freshness and endpoint coverage.

### 13.4 Analytics — `/analytics`

**Purpose:** Explain aggregate behavior, not just display a wall of charts.

Sections:

- 7-day-plus and 30-day-plus activity rates.
- Pool creation cohorts by week.
- Gross LP additions and removals for fully covered windows.
- DEX comparison.
- Median reserve and volume.
- Classifiable vs unclassifiable sample sizes.
- Date range and DEX filters.

### 13.5 Methodology — `/methodology`

**Purpose:** Make claims auditable.

Include:

- CoinGecko attribution.
- Supported DEX list and per-endpoint coverage.
- Metric formulae and threshold values.
- Definition of active and unclassifiable.
- Event history start date/coverage caveat.
- Snapshot collection start date.
- Refresh cadence and last successful sync.
- Known limitations and exclusions.

---

## 14. Folder structure

Recommended pnpm monorepo:

```text
pooltrace/
├── apps/
│   ├── web/                              # Next.js frontend
│   │   ├── public/
│   │   └── src/
│   │       ├── app/
│   │       │   ├── page.tsx              # Market overview
│   │       │   ├── pools/
│   │       │   │   ├── page.tsx          # Pool explorer
│   │       │   │   └── [network]/
│   │       │   │       └── [address]/
│   │       │   │           └── page.tsx   # Pool detail
│   │       │   ├── analytics/
│   │       │   │   └── page.tsx
│   │       │   ├── methodology/
│   │       │   │   └── page.tsx
│   │       │   └── layout.tsx
│   │       ├── components/
│   │       │   ├── layout/
│   │       │   ├── dashboard/
│   │       │   ├── pools/
│   │       │   ├── events/
│   │       │   ├── charts/
│   │       │   └── ui/
│   │       ├── hooks/
│   │       ├── lib/
│   │       │   ├── api-client.ts
│   │       │   ├── query-client.ts
│   │       │   └── formatters.ts
│   │       └── styles/
│
│   └── api/                              # NestJS backend
│       └── src/
│           ├── main.ts
│           ├── app.module.ts
│           ├── common/
│           │   ├── config/
│           │   ├── database/
│           │   ├── filters/
│           │   ├── interceptors/
│           │   ├── pipes/
│           │   └── utils/
│           ├── integrations/
│           │   └── coingecko/
│           │       ├── coingecko.module.ts
│           │       ├── coingecko.client.ts
│           │       ├── coingecko.config.ts
│           │       ├── schemas/
│           │       ├── mappers/
│           │       └── types/
│           ├── modules/
│           │   ├── health/
│           │   ├── dexes/
│           │   ├── tokens/
│           │   ├── pools/
│           │   ├── snapshots/
│           │   ├── liquidity-events/
│           │   ├── ohlcv/
│           │   ├── analytics/
│           │   └── methodology/
│           ├── jobs/
│           │   ├── dex-sync.job.ts
│           │   ├── pool-discovery.job.ts
│           │   ├── snapshot-refresh.job.ts
│           │   ├── liquidity-event-sync.job.ts
│           │   ├── ohlcv-sync.job.ts
│           │   └── analytics-refresh.job.ts
│           └── worker.ts                  # Worker bootstrap/entrypoint
│
├── packages/
│   └── contracts/                        # Shared schemas/types
│       ├── src/
│       │   ├── api/
│       │   ├── analytics/
│       │   └── index.ts
│       └── package.json
│
├── prisma/
│   ├── schema.prisma
│   ├── migrations/
│   └── seed.ts
│
├── docs/
│   ├── architecture.md
│   ├── methodology.md
│   ├── api-validation.md
│   └── demo-script.md
│
├── scripts/
│   ├── validate-coingecko.ts
│   ├── discover-dexes.ts
│   └── sample-pool-events.ts
│
├── tests/
│   ├── fixtures/
│   └── integration/
│
├── .env.example
├── .gitignore
├── docker-compose.yml
├── package.json
├── pnpm-workspace.yaml
├── turbo.json                           # Optional; use only if Turborepo adds value
├── tsconfig.base.json
└── README.md
```

### Module ownership

- Controllers validate input and map HTTP requests to services.
- Services own domain logic and calculations.
- Repositories own database access if the module needs a repository abstraction.
- CoinGecko integration owns all external HTTP requests and external response mapping.
- Jobs orchestrate sync; they should not contain metric formulas.
- Shared contracts contain only types/schemas genuinely used by both apps.

---

## 15. Ingestion and refresh plan

Initial frequencies are operational defaults, not API guarantees. Adjust them after observing endpoint cache behavior, rate limits, pool count and Analyst-plan usage.

| Job | Initial cadence | Notes |
|---|---|---|
| DEX registry sync | Daily | Resolve exact IDs; keep raw response |
| New pool discovery | Every 15 minutes | Paginate; upsert pools |
| Current snapshot refresh | Every 2 hours | Prioritize monitored/recent pools |
| Liquidity event sync | Every 6 hours | Supported DEXs only; persist cursor/checkpoint |
| OHLCV refresh | Daily or on-demand | Cache by pool/timeframe; avoid repeated backfills |
| Analytics summary refresh | Every 2 hours after ingestion | Calculate from persisted data |

### Ingestion stages

**Stage A — DEX registry**

- Fetch Solana DEX list.
- Resolve PumpSwap and Meteora DAMM v2 IDs.
- Store names and capability flags.
- Record when capability was validated.

**Stage B — Pool discovery**

- Call Megafilter with Solana and configured DEX IDs.
- Paginate all relevant results.
- Normalize tokens and pools.
- Preserve raw payloads.
- Do not filter out low reserve pools in the initial research universe.

**Stage C — Snapshots**

- Fetch current pool details for monitored pools.
- Record `observed_at` as the time the observation was collected.
- Persist all available current metrics.
- Missing values remain null.

**Stage D — Liquidity events**

- Fetch events only for DEXs validated as supported.
- Iterate every cursor page until the API indicates completion.
- Persist events idempotently.
- Store the event-coverage start and last successful sync.
- Mark a pool's event data as incomplete if any page fails.

**Stage E — OHLCV**

- Fetch supported timeframe candles.
- Upsert on `(pool_id, timeframe, candle_time)`.
- Keep API limits and history window in mind.
- Avoid treating missing candle intervals as confirmed zero activity unless the request explicitly returns empty intervals and the semantics are validated.

**Stage F — Analytics**

- Recalculate derived metrics after source data changes.
- Store calculation time and metric version.
- Expose data coverage and `asOf` metadata.

---

## 16. Environment variables and configuration

`.env.example` should contain placeholders only:

```dotenv
NODE_ENV=development

# Database
DATABASE_URL=postgresql://postgres:postgres@localhost:5432/pooltrace

# CoinGecko Pro API — never expose to the browser
COINGECKO_API_BASE_URL=https://pro-api.coingecko.com/api/v3
COINGECKO_API_KEY=replace_me
COINGECKO_NETWORK_ID=solana

# Resolved at runtime or stored in database after DEX discovery
COINGECKO_PUMPSWAP_DEX_ID=resolve_from_api
COINGECKO_METEORA_DAMM_V2_DEX_ID=resolve_from_api

# Ingestion defaults
POOL_DISCOVERY_INTERVAL_MINUTES=15
SNAPSHOT_REFRESH_INTERVAL_MINUTES=120
LIQUIDITY_EVENT_REFRESH_INTERVAL_MINUTES=360
ANALYTICS_REFRESH_INTERVAL_MINUTES=120

# Classification thresholds
ACTIVE_MIN_RESERVE_USD=5000
ACTIVE_MIN_VOLUME_24H_USD=1000
ACTIVE_MIN_TRANSACTIONS_24H=10

# Public frontend/backend connection
NEXT_PUBLIC_API_BASE_URL=http://localhost:4000/api/v1
API_PORT=4000
```

The actual DEX IDs should be resolved from the API and verified. Do not use the literal strings `resolve_from_api` as runtime IDs.

---

## 17. Security, reliability and data quality

### Security

- Store the CoinGecko key only in server-side environment variables or secret storage.
- Keep `.env` out of Git.
- Include `.env.example` with fake placeholders only.
- Never return secrets through configuration or diagnostic endpoints.
- Sanitize upstream errors before logging or returning them.
- Validate all incoming query parameters.
- Restrict CORS to known frontend origins in production.
- Add basic rate limiting to public API routes if deployment exposure requires it.

### Reliability

- Use request timeouts and controlled concurrency.
- Retry only transient failures with bounded exponential backoff and jitter.
- Persist job outcomes and resume from saved cursor/checkpoint.
- Do not advance a pagination cursor until the corresponding page is successfully persisted.
- Mark partially completed syncs as partial rather than successful.
- Serve the last successful observation during upstream outages and display its age.

### Data quality

- Distinguish zero from null.
- Distinguish no events returned from event endpoint failure.
- Validate timestamp parsing and numeric conversion.
- Deduplicate events and candles.
- Compare aggregate calculations with raw stored records.
- Expose count of classifiable/unclassifiable records.
- Never present an incomplete pool cohort as complete.

---

## 18. Testing strategy

### Unit tests

- Active/inactive/unclassifiable classification.
- Age cohort inclusion and exclusion.
- 7-day/30-day window boundaries.
- LP additions, removals and net flow.
- Null and zero denominator handling.
- Event deduplication fingerprint.
- Decimal arithmetic and rounding.
- Pagination cursor handling.

### Integration tests

- CoinGecko client authentication and error handling using mocked HTTP responses.
- Pool upsert idempotency.
- Snapshot inserts do not overwrite prior observations.
- Event ingestion resumes from cursor.
- OHLCV upsert does not duplicate candles.
- Analytics API returns expected aggregates from fixture database records.

### Manual acceptance tests

- Load the live overview.
- Search and filter pools.
- Open a pool detail page.
- Inspect a real OHLCV chart.
- Inspect LP events for a pool on each supported DEX.
- Verify at least one analytics calculation by hand from stored records.
- Check the methodology page and stale-data warnings.
- Test desktop and mobile layouts.

---

## 19. Definition of done

PoolTrace is ready for submission only when all of the following are true:

- [ ] App can be installed and run from the README.
- [ ] CoinGecko key is stored only on the backend.
- [ ] Supported Solana DEX IDs are resolved from the API.
- [ ] At least 20 real Solana pool records have been retrieved and persisted for the initial prototype.
- [ ] Representative pool details load successfully.
- [ ] LP events have been fetched and validated for representative pools from each supported DEX.
- [ ] Event pagination completes and ingestion is idempotent.
- [ ] OHLCV history is fetched and charted for real pools.
- [ ] Snapshots preserve observation history.
- [ ] At least one cohort/activity metric is calculated from persisted records and independently checked.
- [ ] Incomplete or missing data is not misrepresented as zero/inactive.
- [ ] Dashboard, Pool Explorer, Pool Detail, Analytics and Methodology routes work.
- [ ] CoinGecko attribution is visible wherever required.
- [ ] Solana integration is explained in the UI/README.
- [ ] No fabricated production data or exposed API keys.
- [ ] Public GitHub repository and live demo are available.
- [ ] Demo video is no longer than three minutes.

---

## 20. Development roadmap: 4–15 December 2026

The schedule is intentionally aggressive. Reduce scope before reducing correctness.

| Date | Focus | Expected output |
|---|---|---|
| **4 Dec** | API validation and project initialization | Repo, API key configured, resolved DEX IDs, 20+ pool sample, representative event/OHLCV samples, validation report |
| **5 Dec** | Database and backend foundation | pnpm workspace, NestJS, PostgreSQL, Prisma schema/migrations, CoinGecko client |
| **6 Dec** | Pool ingestion | DEX registry sync, Megafilter pagination, pool/token upserts |
| **7 Dec** | Historical data ingestion | Snapshot persistence, LP event cursor sync, OHLCV persistence |
| **8 Dec** | Core frontend | App shell, overview, Pool Explorer |
| **9 Dec** | Pool detail | Pool detail page, charts, event table, explorer links |
| **10 Dec** | Analytics | Activity classification, cohort calculations, LP flow aggregation |
| **11 Dec** | DEX comparison | Comparison view, sample size and data coverage disclosures |
| **12 Dec** | Validation and hardening | Tests, edge cases, API access deadline, security review |
| **13 Dec** | Product polish | Responsive UX, loading/error/empty states, methodology copy |
| **14 Dec** | Deployment and demo | Live URL, README, screenshots, 3-minute demo recording |
| **15 Dec** | Submission target | Final verification and Superteam Earn submission; confirm actual live deadline |

### December 4 — today's specific activity

**Objective:** Prove that the data required for PoolTrace exists and can be retrieved.

1. Create the GitHub repository `pooltrace`.
2. Initialize pnpm and TypeScript workspace configuration.
3. Claim complimentary Analyst access and store the key locally.
4. Call `/onchain/networks` and `/onchain/networks/solana/dexes`.
5. Resolve PumpSwap and Meteora DAMM v2 IDs.
6. Call Megafilter and save at least 20 real pool records.
7. Fetch individual pool details for representative records.
8. Retrieve LP event history and paginate for at least one representative pool from each supported DEX.
9. Retrieve daily OHLCV for representative pools.
10. Write `docs/api-validation.md` with exact request URLs (without secrets), response samples, fields confirmed, missing fields, coverage limitations and outstanding questions.

**Today's success criterion:** Real data in, validated data out. Do not begin elaborate dashboard work until this is achieved.

Suggested initial commit:

```text
chore: initialize PoolTrace and validate CoinGecko data integration
```

---

## 21. Hackathon submission package

The public repository should include:

```text
README.md
.env.example
docs/
  architecture.md
  methodology.md
  api-validation.md
  demo-script.md
screenshots/
  overview.png
  pool-explorer.png
  pool-detail.png
  analytics.png
```

### README sections

1. Project name and one-line description.
2. Problem and target users.
3. Product screenshots and live demo URL.
4. Features.
5. Architecture overview.
6. Technology stack.
7. Local setup and environment variables.
8. Database migration and seed instructions.
9. How CoinGecko API is used (list actual endpoints).
10. How Solana is used (explain pool addresses, LP events and transaction hashes).
11. Metric definitions and limitations.
12. Data attribution.
13. Tests and deployment.
14. Known limitations.

### Three-minute demo narrative

- **0:00–0:20 — Problem:** Solana has many pools; a list of tokens does not explain whether liquidity and trading activity persist.
- **0:20–0:50 — Overview:** Show tracked pools, activity rates and coverage metadata.
- **0:50–1:25 — Pool Explorer:** Filter pools by DEX, age and activity; open one pool.
- **1:25–2:00 — Pool Detail:** Show current state, OHLCV and actual LP events.
- **2:00–2:35 — Analytics:** Compare cohorts/DEXs and explain a useful finding using real data.
- **2:35–3:00 — Credibility:** Show methodology, CoinGecko integration, Solana data and repository/setup.

Do not script a conclusion that the data does not support. Choose the strongest real finding discovered during the build.

---

## 22. Key risks and mitigations

| Risk | Impact | Mitigation |
|---|---|---|
| LP events do not cover all DEXs | Biased comparison | Restrict LP-event comparisons to explicitly supported DEXs |
| Incomplete event history | Incorrect first-7/30-day flow | Track event coverage start; exclude incomplete windows |
| Historical reserve unavailable | False retention claims | Use observed snapshots and LP flows; do not invent historical TVL |
| Megafilter filter names/response change | Ingestion failure | Validate live Analyst docs and Zod schemas; retain raw payloads |
| Rate limiting | Stale or incomplete data | Concurrency control, caching, backoff and saved cursors |
| Missing creation timestamps | Incorrect pool age | Mark age unknown; exclude from age cohorts |
| Incomplete pool sample | Biased activity rate | Display discovery coverage and avoid unsupported market-wide claims |
| Duplicate event records | Inflated LP flows | Stable fingerprint and unique constraint |
| Overbuilding frontend | Missed deadline | Data vertical slice first; enforce P0/P1 scope |
| Prize/access regional restrictions | Eligibility/payout uncertainty | Verify the live hackathon terms and account requirements |

---

## 23. Open decisions to resolve during implementation

These are deliberate validation items, not assumptions to bury in code:

1. Confirm the exact Analyst API filter names and response structure for Megafilter.
2. Confirm the exact cursor query parameter name and event response envelope for Liquidity Events.
3. Confirm the two DEX IDs at runtime and verify endpoint coverage with real pool addresses.
4. Confirm how the API represents a pool with no LP events versus an event-query failure.
5. Confirm whether transaction signatures are present for every event and whether they can safely participate in the deduplication key.
6. Confirm available historical OHLCV depth for the selected Solana pools.
7. Decide the initial monitored pool universe size based on API call budget and ingestion speed.
8. Decide whether all DEXs are shown in Pool Explorer or whether the MVP restricts the visible universe to the two event-supported DEXs.
9. Confirm official submission deadline and eligibility/payout terms on Superteam Earn.
10. Complete domain, trademark and brand availability checks for PoolTrace before public commercial positioning.

---

## 24. Official references

Use the live API documentation as the source of truth for endpoint parameters, response schemas, plan restrictions and rate limits.

- [CoinGecko API documentation](https://docs.coingecko.com/reference/introduction)
- [CoinGecko On-chain DEX API overview](https://www.coingecko.com/en/api/dex)
- [CoinGecko Megafilter endpoint guide](https://www.coingecko.com/learn/megafilter-endpoint)
- [CoinGecko OHLCV data overview](https://www.coingecko.com/en/api/ohlc-data)
- [CoinGecko API product overview](https://www.coingecko.com/en/api)

The hackathon listing supplied for this project is the source for track-specific eligibility, deliverables, complimentary access and prize details. Check the live Superteam Earn listing for changes before submission.

---

## 25. Final product direction

PoolTrace should become a focused, credible research product—not another generic crypto dashboard.

The build order is:

1. Validate CoinGecko data.
2. Persist and normalize it correctly.
3. Prove the metrics with tests.
4. Build the screens around those metrics.
5. Deploy, document and demonstrate the complete product.

**Engineering principle: accurate insight before visual complexity.**
