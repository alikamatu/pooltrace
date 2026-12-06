# PoolTrace Production Deployment Guide

This guide prepares PoolTrace for public deployment (December 13 milestone) with managed PostgreSQL, a containerized NestJS API + scheduled worker, and a Next.js frontend.

## Recommended Production Topology

1. **PostgreSQL 16 (Managed):** Neon, Supabase, Railway Postgres, or Cloud SQL with SSL required (`?sslmode=require`).
2. **Backend API & Worker (`@pooltrace/api`):** Render, Railway, or Fly.io using [apps/api/Dockerfile](../apps/api/Dockerfile):
   - **Web Service:** `node apps/api/dist/main.js` (exposes `/api/v1/*`, healthcheck `GET /api/v1/health`).
   - **Worker Service (or Cron Jobs):** `node apps/api/dist/worker.js` running scheduled discovery, snapshots, LP events, and OHLCV syncs.
3. **Frontend Web App (`@pooltrace/web`):** Vercel with Root Directory set to `apps/web` (preconfigured via [apps/web/vercel.json](../apps/web/vercel.json) and `apps/web/package.json` building `@pooltrace/contracts` before `next build`).

## Required Production Environment Variables

### Backend (`@pooltrace/api` & worker)
```env
NODE_ENV=production
DATABASE_URL=postgresql://<user>:<strong_password>@<host>:5432/pooltrace?sslmode=require
COINGECKO_API_BASE_URL=https://pro-api.coingecko.com/api/v3
COINGECKO_API_KEY=<your_coingecko_analyst_or_pro_key>
COINGECKO_NETWORK_ID=solana
API_PORT=4000
CORS_ORIGIN=https://<your-production-domain>
ANALYTICS_CACHE_TTL_MS=30000
ENABLE_SWAGGER=false
```

### Frontend (`@pooltrace/web` on Vercel)
```env
NEXT_PUBLIC_API_BASE_URL=https://<your-api-domain>/api/v1
NEXT_PUBLIC_SITE_URL=https://<your-production-domain>
```

## Release Steps

1. **Provision PostgreSQL & Run Migrations**
   ```bash
   DATABASE_URL="<prod-url>" pnpm exec prisma migrate deploy
   ```
2. **Bootstrap Initial Dataset (Worker / One-Off Job)**
   ```bash
   pnpm sync:dexes
   pnpm sync:pools
   pnpm sync:snapshots
   pnpm sync:events
   pnpm sync:ohlcv
   pnpm sync:status
   ```
3. **Deploy API & Verify Health**
   ```bash
   curl -fsS https://<api-domain>/api/v1/health
   curl -fsS https://<api-domain>/api/v1/health/sync
   ```
4. **Deploy Frontend & Run Smoke Checks**
   - Verify `/` (marketing site), `/app` (Market Overview), `/app/pools` (Pool Explorer + filters/search/sort), `/app/pools/solana/<address>` (OHLCV + LP events), `/app/analytics` (cohorts + DEX comparison), and `/app/methodology`.
   - Confirm `X-PoolTrace-Cache: HIT` on repeated `/api/v1/overview` calls and confirm browser DevTools Network tab contains zero requests to `coingecko.com` and zero API keys.
   - Verify CoinGecko attribution link is visible in the footer on desktop and mobile.
