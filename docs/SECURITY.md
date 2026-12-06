# PoolTrace Security & Privacy Audit

## Security Controls

| Control | Implementation |
| --- | --- |
| **API Key Isolation** | `COINGECKO_API_KEY` is read strictly in `@pooltrace/api` and sent only via the `x-cg-pro-api-key` HTTP header. Never exposed to `NEXT_PUBLIC_*`, query strings, error responses, or browser bundles. |
| **Repository Hygiene** | `.env` is gitignored and verified never committed to git history. `.env.example` contains safe placeholders only. |
| **Production Env Guardrails** | `validateEnv()` (`apps/api/src/common/config/env.config.ts`) fails fast on boot in `NODE_ENV=production` if `CORS_ORIGIN` contains `*` or is blank, or if `DATABASE_URL` uses local development credentials. |
| **CORS Restriction** | `main.ts` restricts CORS to explicit comma-separated `CORS_ORIGIN` entries and read-only HTTP methods (`GET`, `HEAD`, `OPTIONS`). |
| **HTTP Security Headers** | Express `x-powered-by` is disabled; responses include `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`, `Permissions-Policy`, and `Strict-Transport-Security` in production. |
| **Swagger Exposure** | OpenAPI docs (`/api/docs`) default to disabled in `NODE_ENV=production` unless explicitly enabled via `ENABLE_SWAGGER=true`. |
| **Input Validation** | Every public query parameter is validated through strict Zod schemas (`ZodValidationPipe`) with bounded limits (`limit <= 100`, `search <= 128 chars`, strict enum fields). |
| **Error Sanitization** | `CoinGeckoClient` and `ApiHttpExceptionFilter` strip request headers and upstream credentials before logging or returning HTTP errors. |
| **XSS & Bidi Safety** | Token symbols/names containing Unicode bidirectional override characters are isolated via CSS `[unicode-bidi:isolate]`. External token logos load with `referrerPolicy="no-referrer"`. |

## Automated Audit Results (December 12, 2026)

1. **Client Bundle Secret Scan:** Scanned `apps/web/src` and `apps/web/.next/static` for `COINGECKO_API_KEY`, `DATABASE_URL`, `x-cg-pro-api-key`, and default DB credentials — **0 matches**.
2. **Production Dependency Audit (`pnpm audit --prod`):**
   - `4` advisories in `postcss` (`<=8.5.22`, transitive under `next`): **build-time only** CSS bundler processing our own static stylesheets; never parses untrusted user CSS at runtime. Tracked for upstream Next.js patch.
   - `1` advisory in `zod` (`<4.6.6`, currently `3.25.76`): concerns unbounded collection memory exhaustion during validation; mitigated in PoolTrace because all public endpoints are read-only `GET` queries with short string/scalar schemas (`max(128)`), no large untrusted JSON request bodies. Upgrading to Zod v4 is deferred post-hackathon due to major-version API changes.

## Environment Variable Checklist

- **Server-Only Secrets (API & Worker only):** `DATABASE_URL`, `COINGECKO_API_KEY`
- **Server Operational Config:** `NODE_ENV`, `API_PORT`, `CORS_ORIGIN`, `ANALYTICS_CACHE_TTL_MS`, `ENABLE_SWAGGER`, `COINGECKO_*`, `ACTIVE_MIN_*`
- **Public Browser Config (Safe for client bundle):** `NEXT_PUBLIC_API_BASE_URL`, `NEXT_PUBLIC_SITE_URL`
