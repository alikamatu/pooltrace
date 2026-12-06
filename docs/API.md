# PoolTrace REST API Reference

Base prefix: `/api/v1` (local default: `http://localhost:4000/api/v1`).  
OpenAPI / Swagger UI (enabled in development, gated by `ENABLE_SWAGGER=true` in production): `/api/docs`.

All query inputs are validated with Zod (`ZodValidationPipe`) and all responses conform to `@pooltrace/contracts` schemas.

## Endpoints

### Health & Synchronization
| Method & Path | Description |
| --- | --- |
| `GET /api/v1/health` | Liveness & PostgreSQL connectivity probe. |
| `GET /api/v1/health/sync` | Resource-level sync tracking (`populated`, `empty`, `partial`, `failed`) and per-feed freshness rollups (`poolDiscovery`, `snapshots`, `liquidityEvents`, `ohlcv` → `fresh \| stale \| unavailable`). |

### DEXs & Pools
| Method & Path | Query Params | Description |
| --- | --- | --- |
| `GET /api/v1/dexes` | `network` (default `solana`) | Supported DEXs with `supportsLiquidityEvents` flag and `trackedPools` count. |
| `GET /api/v1/pools` | `network`, `dex`, `search`, `ageMinDays`, `ageMaxDays`, `minReserveUsd`, `minVolume24hUsd`, `status` (`active \| inactive \| unclassifiable`), `sort` (`createdAt \| reserveUsd \| volume24hUsd \| transactions24h \| lastSeenAt`), `order` (`asc \| desc`), `page`, `limit` (1–100) | Server-side paginated, searchable, filterable, sortable pool directory. |
| `GET /api/v1/pools/:network/:address` | `refresh` (`true \| false`) | Full pool detail: token metadata, composition, activity gate breakdown, LP flow windows, coverage flags, and persisted counts. Returns `404` for unknown addresses. |
| `GET /api/v1/pools/:network/:address/snapshots` | `limit` (default `100`) | Immutable UTC snapshot history, newest first. |
| `GET /api/v1/pools/:network/:address/events` | `page`, `limit` | Paginated LP add/remove events with price-checked `effectiveUsd`, daily buckets, and transaction hashes. |
| `GET /api/v1/pools/:network/:address/ohlcv` | `timeframe` (`day \| hour \| minute`), `limit`, `refresh` (`true \| false`) | Ascending chronological OHLCV candles from PostgreSQL (with optional on-demand CoinGecko refresh). |

### Analytics & Methodology
| Method & Path | Query Params | Description |
| --- | --- | --- |
| `GET /api/v1/overview` | `network`, `asOf` | Market overview KPIs (tracked, active, inactive, unclassifiable, activity rate, observed reserves, 24h volume, net LP flow, thresholds). |
| `GET /api/v1/analytics/cohorts` | `age` (`7d \| 30d \| 7to30d`), `dex`, `network`, `asOf` | Cohort activity rate with explicit `activePools`, `inactivePools`, `classifiablePools`, `unclassifiablePools`, 95% Wilson CI, and per-DEX breakdown. |
| `GET /api/v1/analytics/cohort-activity` | `network`, `asOf` | Matrix of all age cohorts overall and by DEX. |
| `GET /api/v1/analytics/dex-comparison` | `network`, `asOf` | Side-by-side DEX metrics (PumpSwap vs Meteora DAMM v2) with sample sizes, coverage shares, and pairwise statistical verdicts. |
| `GET /api/v1/analytics/market-activity` | `network`, `days` (7–180), `recentLimit` | Daily pool creation counts by DEX, daily LP additions vs removals, and recent pool activity feed. |
| `GET /api/v1/analytics/reserve-distribution` | `network`, `asOf` | Reserve size bands by DEX, median reserve, top-10% concentration, and activity reserve floor. |
| `GET /api/v1/analytics/volume-trend` | `network`, `days` (7–180) | Daily USD traded volume from persisted OHLCV candles by DEX, with daily contributing pool counts. |
| `GET /api/v1/analytics/liquidity-flow` | `network`, `dex`, `asOf` | Observed, first-7d, and first-30d gross adds, gross removals, and net LP flows with coverage status. |
| `GET /api/v1/analytics/pool-activity` | `network`, `dex`, `status`, `asOf` | Per-pool activity classification diagnostics. |
| `GET /api/v1/analytics/data-readiness` | `network`, `asOf` | Age distribution, snapshot freshness breakdown, LP-event/OHLCV coverage shares, and dataset warnings. |
| `GET /api/v1/methodology` | — | Live thresholds, formulas, refresh cadences, supported DEXs, caveats, and CoinGecko attribution statement. |

## Caching & Error Conventions

- **Read Caching:** `/overview`, `/analytics/*`, `/methodology`, and `/dexes` use bounded in-memory TTL caching (`X-PoolTrace-Cache: HIT | MISS`, `Cache-Control: public, max-age=...`). Pass `?refresh=true` to bypass.
- **Errors:** Normalized JSON payload via `ApiHttpExceptionFilter` (`statusCode`, `error`, `message`, `path`, `timestamp`). Upstream secrets and database connection strings are never included in error payloads.
