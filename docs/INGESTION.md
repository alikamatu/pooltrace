# PoolTrace Ingestion Pipeline

PoolTrace ingests Solana market data exclusively on the server through `@pooltrace/api`, validating every CoinGecko response with Zod before writing to PostgreSQL.

## Ingestion Stages

| Stage | Service | CLI Command | CoinGecko Endpoint | Persistence Semantics |
| --- | --- | --- | --- | --- |
| **A. DEX Registry** | `DexDiscoveryService` | `pnpm sync:dexes` | `GET /onchain/networks/solana/dexes` | Upserts Solana DEXs; flags `pumpswap` and `meteora-damm-v2` as `supports_liquidity_events = true`. |
| **B. Pool Discovery** | `PoolDiscoveryService` | `pnpm sync:pools` | `GET /onchain/pools/megafilter` | Supports windowed age-cohort discovery (`pool_created_hour_min/max`); keeps low-reserve pools in the sample; appends immutable snapshots. |
| **C. Pool Detail & Snapshots** | `PoolDetailSyncService` / `SnapshotSyncService` | `pnpm sync:pool-detail` / `pnpm sync:snapshots` | `GET /onchain/networks/solana/pools/{address}` | Upserts pool/token metadata and appends immutable UTC snapshots (`update: {}` on `(pool_id, observed_at)`). |
| **D. Liquidity Events** | `LiquidityEventSyncService` | `pnpm sync:events` | `GET /onchain/networks/solana/pools/{address}/liquidity_events` | Cursor-paginated (`next_cursor`), persists rows *before* advancing checkpoint, deduplicates via canonical `event_fingerprint`, cycle-protected. |
| **E. Daily OHLCV** | `OhlcvSyncService` | `pnpm sync:ohlcv` | `GET /onchain/networks/solana/pools/{address}/ohlcv/{timeframe}` | Backward pagination via `before_timestamp`, validates OHLC invariants (`high >= low`, `open/close in [low, high]`, non-negative volume), idempotent upserts. |

## Reliability, Rate Limiting & Retry Policy

Implemented in `CoinGeckoClient` (`apps/api/src/integrations/coingecko/coingecko.client.ts`):
- **Authentication:** Injects `x-cg-pro-api-key` strictly via Axios request header; never places credentials in URL query strings or logs; blocks execution locally if key is blank or `replace_me`.
- **Concurrency & Timeout:** Bounded concurrency (`COINGECKO_MAX_CONCURRENCY`, default `4`) and per-request timeout + `AbortSignal` (`COINGECKO_REQUEST_TIMEOUT_MS`, default `15000 ms`).
- **Retries:**
  - `HTTP 429`: Honors `Retry-After` header with jittered exponential backoff up to `COINGECKO_MAX_RETRIES` (default `3`).
  - `HTTP 5xx` & network timeouts (`ECONNABORTED`): Exponential backoff with sanitized errors.
  - `HTTP 401`, `403`, `404`: Fail fast without retrying and without leaking secrets.
  - Malformed payloads: Rejected at Zod boundary with sanitized `HTTP 502` `CoinGeckoApiError`.

## Outcome Classification & Freshness Rollups

Every ingestion run records a `SyncRun` with an explicit `resultKind`:
- **`populated`** — HTTP 200 with ≥ 1 record persisted.
- **`empty`** — HTTP 200 with 0 records (tracked separately from failures so legitimate empty histories are never flagged as errors).
- **`partial`** — Mid-pagination failure or page limit reached; `sync_states.next_cursor` is preserved so the next run resumes cleanly without duplicates.
- **`failed`** — Upstream or persistence error; error code and sanitized message stored on `sync_states`.
- **`skipped`** — Resource intentionally skipped (e.g., LP events requested for an unsupported DEX).

`GET /api/v1/health/sync` rolls resource states into four product feeds (`poolDiscovery`, `snapshots`, `liquidityEvents`, `ohlcv`) with status **`fresh`** (within 2× configured interval), **`stale`** (older than 2× interval), or **`unavailable`** (no successful run yet).

## Operational Commands

```bash
pnpm sync:dexes          # Stage A: Sync Solana DEX registry
pnpm sync:pools          # Stage B: Discover pools via Megafilter
pnpm sync:pool-detail    # Stage C: Fetch pool detail & token composition
pnpm sync:snapshots      # Stage C: Append fresh snapshots for tracked pools
pnpm sync:events         # Stage D: Sync LP add/remove events (resumable)
pnpm sync:ohlcv          # Stage E: Sync daily OHLCV candles
pnpm sync:status         # Inspect per-feed freshness & resource health
```
