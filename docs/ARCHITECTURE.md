# PoolTrace Architecture

PoolTrace is a pnpm TypeScript monorepo that turns CoinGecko Onchain API observations for Solana DEX pools into reproducible, auditable market analytics.

## Monorepo Layout

```text
pooltrace/
├── apps/
│   ├── api/                 # NestJS 11 REST API + scheduled ingestion worker + CLI runners
│   └── web/                 # Next.js 15 App Router frontend (marketing site + /app research suite)
├── packages/
│   └── contracts/           # Shared Zod schemas & TypeScript DTOs imported by both web and api
├── prisma/                  # PostgreSQL 16 schema, additive SQL migrations, and seed
└── docs/                    # Architecture, ingestion, methodology, API, security & deployment docs
```

## End-to-End Data Flow

```mermaid
flowchart LR
  CG["CoinGecko Onchain API\n(6 Solana Endpoints)"] --> CLIENT["CoinGeckoClient\n(Axios + Retry + Zod)"]
  CLIENT --> INGEST["Ingestion Services\n(Stage A-E + SyncTracking)"]
  INGEST --> PG[("PostgreSQL 16\nUnconstrained NUMERIC")]
  PG --> ANALYTICS["NestJS Analytics Engine\n(Cohorts, Flows, DEX Comparison)"]
  ANALYTICS --> CACHE["ReadCacheInterceptor\n(Bounded In-Memory TTL)"]
  CACHE --> WEB["Next.js Web App\n(TanStack Query + Zod)"]
```

### Design Invariants

1. **No browser calls to CoinGecko:** Every upstream API call originates from `@pooltrace/api` using server-side credentials.
2. **Backend owns all analytics:** React components render API responses and formatting only; activity gates, 95% Wilson intervals, cohort denominators, and price-checked LP flows are computed in NestJS.
3. **End-to-end Zod contracts:** `@pooltrace/contracts` defines the request/response schemas validated both at the NestJS controller boundary (`ZodValidationPipe`) and in the browser API client (`poolTraceApi`).
4. **High-precision arithmetic:** Token amounts, prices, reserves, and USD flows are stored as PostgreSQL unconstrained `NUMERIC` (`@db.Decimal`) and summed using high-precision `Prisma.Decimal.clone({ precision: 80–100 })`.
5. **Immutable history:** Pool snapshots append by `(pool_id, observed_at)` and are never overwritten; liquidity events deduplicate idempotently via canonical `event_fingerprint`.

## Database Schema & Indexing Strategy

Core tables in [prisma/schema.prisma](../prisma/schema.prisma):

- `dexes` — unique `(network_id, dex_id)`, tracks `supports_liquidity_events`.
- `tokens` — unique `(network_id, address)`, SPL metadata (`decimals`, `symbol`, `name`, `image_url`).
- `pools` — unique `(network_id, address)`; indexed by `(network_id, pool_created_at DESC)`, `(network_id, dex_id)`, and `(dex_id, pool_created_at DESC)`.
- `pool_snapshots` — unique `(pool_id, observed_at)`; indexed by `(pool_id, observed_at DESC)`.
- `liquidity_events` — unique `event_fingerprint`; indexed by `(pool_id, block_timestamp DESC)`, `(pool_id, kind, block_timestamp)`, and `(block_timestamp DESC)`.
- `pool_ohlcv_candles` — unique `(pool_id, timeframe, candle_time)`; indexed by `(pool_id, timeframe, candle_time DESC)` and `(timeframe, candle_time DESC)`.
- `sync_states` & `sync_runs` — per-resource cursor checkpoints, outcome kinds (`populated | empty | partial | failed | skipped`), and freshness rollups.

### Query Performance & Caching Decision

Verified against live PostgreSQL (`638` Solana pools, `231` LP events, `191` OHLCV candles):
- Latest-snapshot lateral join (`GET /pools`): `~1.44 ms` execution time; `PoolsService.listPools()` uses an explicit Prisma `select` omitting all 5 `raw_payload` JSONB columns and pushes `ageMinDays`/`ageMaxDays` into SQL `WHERE pool_created_at`.
- Daily OHLCV volume aggregation (`GET /analytics/volume-trend`): `~0.31 ms`.
- Recent LP event feed (`GET /analytics/market-activity`): `~0.36 ms`.
- **Caching without Redis:** `ReadCacheInterceptor` provides a bounded in-memory TTL cache (`ANALYTICS_CACHE_TTL_MS`, default `30000 ms`, max `120` entries, skipped in `test` and on `?refresh=true`) plus HTTP `Cache-Control` and `X-PoolTrace-Cache: HIT|MISS` headers. PostgreSQL + application-level caching is more than sufficient for current scale without introducing Redis operational complexity.
