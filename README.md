# PoolTrace

> **Track liquidity. Measure activity.**

Solana liquidity intelligence and on-chain market analytics platform built for the **CoinGecko / Superteam Earn — Long Tail: Analytics, Data & Media** track.

PoolTrace discovers Solana decentralized-exchange (DEX) pools, tracks their current market state through immutable snapshots, records liquidity-addition and liquidity-removal events, stores historical OHLCV candles, and computes transparent, reproducible activity metrics across supported DEXs.

> **Project status:** Monorepo workspaces (`apps/web`, `apps/api`, `packages/contracts`), Docker Compose PostgreSQL 16 (`pooltrace-db`), Prisma migrations (unconstrained `NUMERIC`), authenticated Axios CoinGecko client with strict Zod request/response validation, live ingestion services (`DexDiscoveryService`, `PoolDiscoveryService`, `PoolUpsertService`, `SnapshotSyncService`, `LiquidityEventSyncService`, `OhlcvSyncService`, `SyncTrackingService`), structured operational logging (`GET /api/v1/health/sync`), live API validation ([`docs/api-validation.md`](./docs/api-validation.md)), and **68 unit & PostgreSQL/HTTP integration tests** are complete and verified against live Solana records. Expanded historical OHLCV/LP-event backfills, UI polish, live deployment, and screenshots are in progress per [PoolTrace_Project_Overview.md](./docs/PoolTrace_Project_Overview.md).

---

## Table of contents

1. [Problem and target users](#problem-and-target-users)
2. [Product screenshots and live demo](#product-screenshots-and-live-demo)
3. [Features](#features)
4. [Architecture overview](#architecture-overview)
5. [Technology stack](#technology-stack)
6. [Local setup and environment variables](#local-setup-and-environment-variables)
7. [Database migration and seed instructions](#database-migration-and-seed-instructions)
8. [How CoinGecko API is used](#how-coingecko-api-is-used)
9. [How Solana is used](#how-solana-is-used)
10. [Metric definitions and limitations](#metric-definitions-and-limitations)
11. [Data attribution](#data-attribution)
12. [Tests and deployment](#tests-and-deployment)
13. [Known limitations](#known-limitations)

---

## Problem and target users

Solana launches a high volume of DEX pools every day, yet a raw list of tokens or current prices does not show whether liquidity and trading activity persist as pools age. PoolTrace is built around a single research question:

> **Which Solana liquidity pools remain active as they age, and what observable patterns distinguish active pools from pools that lose activity?**

PoolTrace is **not** a trading terminal, token-promotion site, price-prediction engine, or investment-advice product. It turns on-chain market observations into transparent, reproducible research.

| User | Job to be done | PoolTrace value |
| --- | --- | --- |
| **Crypto researcher** | Study pool activity and launch cohorts | Comparable, documented cohort metrics with explicit sample coverage |
| **DEX trader** | Inspect market activity and liquidity quickly | Current pool state, OHLCV history, and LP event context |
| **Market analyst** | Compare DEX activity using consistent rules | Standardized filters, charts, and auditable methodology |
| **Solana ecosystem participant** | Understand pool creation and market behavior | Discoverable Solana pool, token, and LP-event datasets |

---

## Product screenshots and live demo

- **Live demo:** _Pending deployment (planned for MVP completion)_
- **Demo video (<= 3 min):** _Pending recording (planned after live deployment)_

The public site is `/` (product, how it works, preview, about). The research app lives under `/app`.

Screenshots will be added under `screenshots/` once the web routes are built from validated live data:

| Screen | Route | Planned screenshot |
| --- | --- | --- |
| Public site | `/` | `screenshots/home.png` |
| Market Overview | `/app` | `screenshots/overview.png` |
| Pool Explorer | `/app/pools` | `screenshots/pool-explorer.png` |
| Pool Detail | `/app/pools/[network]/[address]` | `screenshots/pool-detail.png` |
| Analytics | `/app/analytics` | `screenshots/analytics.png` |

---

## Features

### MVP scope (P0)

- **Solana DEX registry lookup** — resolves authoritative DEX identifiers from CoinGecko at runtime instead of hardcoding guesses.
- **Pool discovery & persistence** — discovers Solana pools via Megafilter without excluding low-reserve pools during initial cohort collection.
- **Immutable market snapshots** — periodically captures reserve, volume, price, and transaction observations with UTC `observed_at` timestamps.
- **Liquidity event ingestion** — cursor-paginated, idempotently deduplicated LP add/remove event tracking for supported DEXs.
- **Historical OHLCV candles** — daily (and optional additional timeframe) USD price and trading-volume series.
- **Public site (`/`, `/product`, `/how-it-works`, `/preview`, `/about`)** — marketing pages for the research question, method, and an illustrative sample book. Live figures are not shown there.
- **Five focused research screens:**
  - **Market Overview (`/app`)** — tracked pools, classifiable counts, 7d+ and 30d+ activity rates, observed reserve totals, LP event flows, and freshness metadata.
  - **Pool Explorer (`/app/pools`)** — server-side paginated, sortable, filterable pool screener.
  - **Pool Detail (`/app/pools/[network]/[address]`)** — pool identity, token addresses, current metrics, OHLCV chart, snapshot history, LP events, and Solana explorer links.
  - **Analytics (`/app/analytics`)** — age-based activity cohorts, weekly creation cohorts, LP event flows, and DEX comparison with sample sizes and coverage disclosures.
  - **Methodology (`/app/methodology`)** — metric formulas, configurable thresholds, coverage caveats, refresh cadence, and CoinGecko attribution.

---

## Architecture overview

PoolTrace uses a **modular monolith + separate scheduled ingestion worker** inside a pnpm monorepo. The browser communicates only with the PoolTrace API; CoinGecko API credentials remain strictly server-side.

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

### Monorepo structure

```text
pooltrace/
├── apps/
│   ├── web/                # Next.js + React + TypeScript frontend (@pooltrace/web)
│   └── api/                # NestJS REST API + scheduled ingestion worker (@pooltrace/api)
├── packages/
│   └── contracts/          # Shared TypeScript schemas and API contracts (@pooltrace/contracts)
├── prisma/                 # PostgreSQL schema, migrations, and seed script
├── docker/
│   └── postgres/init/      # PostgreSQL UTC timezone & pgcrypto init script
├── scripts/                # CoinGecko API validation and discovery scripts
├── tests/
│   ├── fixtures/           # Sanitized live CoinGecko JSON samples (all 6 endpoints)
│   └── integration/        # Integration test workspace
├── docs/
│   ├── PoolTrace_Project_Overview.md
│   └── api-validation.md
├── docker-compose.yml
├── .env.example
├── .gitignore
├── package.json
├── pnpm-workspace.yaml
├── tsconfig.base.json
├── tsconfig.json
└── README.md
```

---

## Technology stack

| Layer | Technology | Responsibility |
| --- | --- | --- |
| Monorepo | pnpm workspaces | Workspace and package management |
| Language | TypeScript (strict mode) | End-to-end type safety across web, API, and contracts |
| Frontend | Next.js + React + Tailwind CSS | Research UI and application routes |
| Client state & UI | TanStack Query, TanStack Table, Recharts | Data fetching, server-side tables, and charts |
| Backend | NestJS + `@nestjs/schedule` + Axios | Internal `/api/v1` REST API, scheduled sync jobs, and authenticated CoinGecko HTTP client |
| Validation & Safety | Zod + Global Timeout Interceptor & Exception Filter | Strict incoming/outgoing validation, request timeouts, and secret-redacted error envelopes |
| Database & ORM | PostgreSQL 16 + Prisma (`@db.Decimal` / plain `NUMERIC`) | Arbitrary-precision persistence for snapshots, events, and OHLCV candles |
| Testing | Vitest + `@nestjs/testing` | Unit, live-fixture mapper, and HTTP authentication integration tests |
| Deployment | Docker + Docker Compose | Reproducible multi-service deployment (`web`, `api`, `worker`, `db`) |

---

## Local setup and environment variables

### Prerequisites

- **Node.js** `>= 20.0.0`
- **pnpm** `>= 9.0.0` (workspace configured with `pnpm@12.21.0`)
- **Docker Desktop / PostgreSQL 16** (managed via `docker-compose.yml`, defaulting to `127.0.0.1:5434`)
- **CoinGecko Pro / Analyst API key** (stored server-side only)

### Quick start

1. **Clone the repository and install dependencies:**

   ```bash
   git clone https://github.com/alikamatu/pooltrace.git
   cd pooltrace
   pnpm install
   ```

2. **Create your local environment file:**

   ```bash
   cp .env.example .env
   ```

   Update `COINGECKO_API_KEY` and `DATABASE_URL` in `.env`. Never commit `.env` or prefix `COINGECKO_API_KEY` with `NEXT_PUBLIC_`.

3. **Generate the Prisma client, build, typecheck, and run unit tests:**

   ```bash
   pnpm db:generate
   pnpm build
   pnpm typecheck
   pnpm test
   ```

4. **Start PostgreSQL and local services:**

   ```bash
   pnpm db:up        # Starts postgres:16-alpine (pooltrace-db) on 127.0.0.1:5434
   pnpm db:migrate
   pnpm db:seed
   pnpm dev:api      # NestJS API on http://localhost:4000/api/v1 (Swagger: /api/docs)
   pnpm dev:worker   # Scheduled CoinGecko ingestion worker
   pnpm dev:web      # Next.js app on http://localhost:3000
   ```

5. **Run live ingestion into PostgreSQL (requires PostgreSQL running & valid `COINGECKO_API_KEY` in `.env`):**

   ```bash
   pnpm sync:dexes       # Stage A: sync Solana DEX registry (resolves pumpswap & meteora-damm-v2)
   pnpm sync:pools       # Stage B: paginated Megafilter discovery + idempotent token/pool/snapshot upserts
   pnpm sync:snapshots   # Stage C: fetch current pool details + append immutable snapshots
   pnpm sync:events      # Stage D: cursor-paginated LP event sync for supported DEXs
   pnpm sync:status      # Inspect sync_states freshness, pending cursors, and recent sync_runs
   ```

6. **Run CoinGecko API validation scripts (read-only fixture capture):**

   ```bash
   pnpm discover:dexes      # Verify /onchain/networks and resolve Solana DEX IDs
   pnpm discover:pools      # Query Megafilter for 20+ Solana pools
   pnpm inspect:pools       # Fetch representative pool details with composition
   pnpm sample:events       # Validate add/remove LP events and cursor pagination
   pnpm sample:ohlcv        # Validate daily & hourly OHLCV candles
   pnpm validate:coingecko  # Quick end-to-end endpoint smoke check
   ```

### Environment variables

All placeholders are documented in [`.env.example`](./.env.example):

| Variable | Description |
| --- | --- |
| `NODE_ENV` | Runtime environment (`development`, `test`, `production`) |
| `POSTGRES_USER` / `POSTGRES_PASSWORD` / `POSTGRES_DB` / `POSTGRES_PORT` | Docker Compose PostgreSQL settings (default port `5434` on `127.0.0.1`) |
| `DATABASE_URL` | PostgreSQL connection string (default: `postgresql://postgres:postgres@localhost:5434/pooltrace`) |
| `COINGECKO_API_BASE_URL` | CoinGecko Pro API base URL (`https://pro-api.coingecko.com/api/v3`) |
| `COINGECKO_API_KEY` | Server-side CoinGecko API key (`x-cg-pro-api-key`); never expose to browser |
| `COINGECKO_NETWORK_ID` | Target network ID (`solana`, verified via `/onchain/networks`) |
| `COINGECKO_PUMPSWAP_DEX_ID` | Resolved PumpSwap DEX ID (`pumpswap`) |
| `COINGECKO_METEORA_DAMM_V2_DEX_ID` | Resolved Meteora DAMM v2 DEX ID (`meteora-damm-v2`) |
| `COINGECKO_REQUEST_TIMEOUT_MS` | Outgoing Axios request timeout in ms (default: `15000`) |
| `COINGECKO_MAX_RETRIES` | Max retries on `429`/`5xx`/timeout errors (default: `3`) |
| `COINGECKO_MAX_CONCURRENCY` | Max concurrent CoinGecko requests (default: `4`) |
| `POOL_DISCOVERY_INTERVAL_MINUTES` | Pool discovery job cadence (default: `15`) |
| `SNAPSHOT_REFRESH_INTERVAL_MINUTES` | Snapshot refresh cadence (default: `120`) |
| `LIQUIDITY_EVENT_REFRESH_INTERVAL_MINUTES` | Liquidity event sync cadence (default: `360`) |
| `ANALYTICS_REFRESH_INTERVAL_MINUTES` | Analytics summary recalculation cadence (default: `120`) |
| `ACTIVE_MIN_RESERVE_USD` | Active classification threshold: minimum reserve USD (default: `5000`) |
| `ACTIVE_MIN_VOLUME_24H_USD` | Active classification threshold: minimum 24h volume USD (default: `1000`) |
| `ACTIVE_MIN_TRANSACTIONS_24H` | Active classification threshold: minimum 24h transactions (default: `10`) |
| `NEXT_PUBLIC_API_BASE_URL` | Public URL of the PoolTrace internal API (`http://localhost:4000/api/v1`) |
| `API_PORT` | Port for the NestJS API server (default: `4000`) |
| `API_REQUEST_TIMEOUT_MS` | Global NestJS HTTP request timeout in ms (default: `15000`) |

---

## Database migration and seed instructions

The PostgreSQL schema lives in [`prisma/schema.prisma`](./prisma/schema.prisma) and models `dexes`, `tokens`, `pools`, `pool_snapshots`, `liquidity_events`, `pool_ohlcv_candles`, `sync_states`, and `sync_runs`.

```bash
# Start local PostgreSQL 16 (UTC timezone + pgcrypto) via Docker Compose
pnpm db:up

# Check container status or inspect logs
pnpm db:status
pnpm db:logs

# Validate schema and generate Prisma Client
pnpm db:validate
pnpm db:generate

# Apply migrations
pnpm db:migrate

# Initialize baseline sync_states checkpoints (no fabricated market data)
pnpm db:seed
```

All monetary, price, and token-amount columns use unconstrained PostgreSQL `NUMERIC` (`@db.Decimal` with no precision/scale cap, preserving 80+ fractional digits observed on long-tail Solana tokens) and all timestamps are stored in UTC (`TIMESTAMPTZ`).

---

## How CoinGecko API is used

CoinGecko's Onchain API is the core data engine behind PoolTrace. All requests are sent from a centralized server-side Axios client (`apps/api/src/integrations/coingecko/`) using `https://pro-api.coingecko.com/api/v3` with the `x-cg-pro-api-key` header, outgoing and incoming Zod validation, configurable timeouts (`AbortSignal.timeout`), bounded concurrency, `Retry-After` + exponential backoff with jitter on retryable failures, and raw JSON payload preservation.

| Purpose | Method & Endpoint |
| --- | --- |
| Supported networks | `GET /onchain/networks` |
| DEXs on Solana | `GET /onchain/networks/solana/dexes` |
| Pool discovery & filtering | `GET /onchain/pools/megafilter` |
| Individual pool details & composition | `GET /onchain/networks/solana/pools/{pool_address}` |
| Liquidity add/remove events | `GET /onchain/networks/solana/pools/{pool_address}/liquidity_events` |
| Pool OHLCV candles | `GET /onchain/networks/solana/pools/{pool_address}/ohlcv/{timeframe}` |

All 6 endpoints have been validated against live Solana responses; full schemas, nullable-field audits, cursor pagination checks, and caveats are recorded in [`docs/api-validation.md`](./docs/api-validation.md) with sanitized JSON fixtures under `tests/fixtures/`.

---

## How Solana is used

PoolTrace's analytics are built directly on Solana on-chain market data:

- **Solana pool addresses** serve as the canonical pool identifiers across discovery, snapshots, OHLCV, and event tracking.
- **Solana DEX identifiers** are resolved dynamically from `/onchain/networks/solana/dexes`, focusing initial liquidity-event coverage on **PumpSwap** and **Meteora DAMM v2**.
- **Solana token mint addresses** track base and quote token identities independently of individual pools.
- **Solana LP events and transaction hashes (`tx_hash`, `tx_from_address`)** power liquidity-flow analytics and link out to a public Solana block explorer for independent verification.

---

## Metric definitions and limitations

PoolTrace enforces strict separation between source observations and derived calculations, and never coerces missing (`NULL`) values to `0`.

### Active-pool classification

A pool is classified as **currently active** only when all required fields are present and meet configurable backend thresholds:

- Current reserve `>= 5,000 USD`
- 24-hour trading volume `>= 1,000 USD`
- 24-hour transactions (buys + sells) `>= 10`

If any required field is missing, the pool is marked **unclassifiable** (excluded from active-rate denominators), never inactive.

### Age-based activity rates

- `activity_rate_7d_plus = (active pools aged >= 7 days / classifiable pools aged >= 7 days) * 100`
- `activity_rate_30d_plus = (active pools aged >= 30 days / classifiable pools aged >= 30 days) * 100`

These are **cross-sectional activity rates**, not continuous survival probabilities.

### Liquidity event flows

- `gross_adds_usd = SUM(volume_in_usd WHERE kind = 'add')`
- `gross_removals_usd = SUM(volume_in_usd WHERE kind = 'remove')`
- `net_lp_event_flow_usd = gross_adds_usd - gross_removals_usd`

LP event USD volume is an event-time flow measure, **not** current TVL, historical TVL, or exact reserve delta. Fixed post-creation windows (first 7d / 30d) are calculated only when the window has elapsed, event history covers the entire window, pagination succeeded completely, and events are deduplicated.

### OHLCV and DEX comparison

- OHLCV captures trading price and volume only and is never used as a proxy for historical liquidity reserves.
- DEX comparisons always use identical age windows, thresholds, currency, observation rules, and coverage rules, and display total, classifiable, and unclassifiable sample sizes.

---

## Data attribution

Market, pool, OHLCV, and on-chain liquidity event data is powered by the [CoinGecko API](https://www.coingecko.com/en/api). CoinGecko attribution is required and displayed wherever CoinGecko data appears in the PoolTrace application and documentation.

---

## Tests and deployment

### Current workspace scripts

```bash
pnpm build               # Build @pooltrace/contracts, @pooltrace/api, and @pooltrace/web
pnpm typecheck           # Run TypeScript typechecking across all workspaces and scripts
pnpm test                # Run all 16 Vitest unit & integration suites (68 tests)
pnpm test:integration    # Run NestJS HTTP auth + live PostgreSQL persistence & idempotency tests
pnpm db:up               # Start local PostgreSQL container via Docker Compose
pnpm db:down             # Stop local Docker Compose services
pnpm db:validate         # Validate prisma/schema.prisma
pnpm db:generate         # Generate Prisma Client from prisma/schema.prisma
pnpm db:migrate          # Apply Prisma migrations
pnpm db:seed             # Seed baseline sync_states checkpoints
pnpm sync:dexes          # Sync Solana DEX registry into PostgreSQL
pnpm sync:pools          # Run paginated Megafilter discovery into PostgreSQL
pnpm sync:snapshots      # Refresh current pool snapshots into PostgreSQL
pnpm sync:events         # Run cursor-paginated LP event sync into PostgreSQL
pnpm sync:status         # Print synchronization status summary from PostgreSQL
pnpm discover:dexes      # Capture /onchain/networks & Solana DEXs fixture
pnpm discover:pools      # Capture 20-pool Megafilter fixture
pnpm inspect:pools       # Capture representative pool details fixture
pnpm sample:events       # Capture LP events & cursor pagination fixture
pnpm sample:ohlcv        # Capture daily & hourly OHLCV fixture
```

### Current & planned test coverage

- **Implemented (`68/68` passing across 16 suites):**
  - Activity classification, null handling, age cohorts, median calculation, canonical decimal fingerprinting, and single-flight resource locks (`activity-classifier.spec.ts`, `idempotency.spec.ts`)
  - Pagination checkpoint parsing, cursor extraction, and OHLCV `before_timestamp` monotonicity (`pagination.spec.ts`)
  - Strict Zod external response invariants & live-fixture mapper verification across all 5 JSON fixtures (`coingecko.schemas.spec.ts`, `coingecko.mappers.spec.ts`)
  - Axios CoinGecko client auth, request validation, retries, timeouts, and error sanitization (`coingecko.client.spec.ts`)
  - NestJS DI + local HTTP CoinGecko authentication integration tests (`coingecko.auth.integration.spec.ts`)
  - Global exception filter, secret redaction, `TimeoutInterceptor`, and `ZodValidationPipe` (`http-exception.filter.spec.ts`)
  - `DexDiscoveryService`, `PoolDiscoveryService`, `PoolUpsertService`, `SnapshotSyncService`, `LiquidityEventSyncService`, and `SyncTrackingService` unit suites
  - **Live PostgreSQL integration tests** verifying pool/token/snapshot/event/OHLCV duplicate prevention, `first_seen_at` & snapshot history retention, null-reserve `unclassifiable` read-back, and partial-failure checkpoint resumption (`ingestion-idempotency.integration.spec.ts`, `pool-discovery.persistence.integration.spec.ts`)
- **Upcoming:** fixture-backed analytics API endpoint integration tests and frontend route smoke tests.
- **Deployment topology:** Docker Compose running `db` (PostgreSQL 16, configured), plus `api`, `worker`, and `web` services for production deployment.

---

## Known limitations

- **DEX LP-event coverage:** Liquidity-event analysis initially targets **PumpSwap** and **Meteora DAMM v2** only, matching documented endpoint support. Other Solana DEXs, if discovered, are labeled separately and never compared as event-equivalent.
- **Event history start date:** Liquidity event history is noted as available from May 2026 onwards; pools created earlier or with partial pagination are excluded from first-7-day / first-30-day LP flow calculations.
- **Historical reserve curves:** Snapshot collection begins when PoolTrace starts running; the MVP reports cross-sectional age-based activity rates and observed LP flows rather than retroactively inventing historical reserve-retention curves.
- **Naming:** `PoolTrace` is the working project name; domain, trademark, and handle clearance have not been performed.
- **Non-advisory:** PoolTrace provides research analytics only and does not offer financial, trading, or investment advice.

For full product specifications, database schema design, and the build roadmap, see [`docs/PoolTrace_Project_Overview.md`](./docs/PoolTrace_Project_Overview.md).
