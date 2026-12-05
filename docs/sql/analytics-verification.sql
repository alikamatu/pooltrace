-- PoolTrace analytics: independent verification.
--
-- Recomputes the headline analytics directly from PostgreSQL, following
-- docs/methodology.md, without any application code. Run it with the same
-- asOf you pass to the API and compare (see docs/verifying-analytics.md):
--
--   docker exec -i pooltrace-db sh -c 'psql -U $POSTGRES_USER -d $POSTGRES_DB -v as_of=2026-12-05T01:00:00Z' \
--     < docs/sql/analytics-verification.sql
--
-- Optional variables (defaults shown): network=solana, reserve=5000, volume=1000, tx=10.
-- Omit as_of to use the current time (then pass that printed time to the API).

\set ON_ERROR_STOP on
\if :{?as_of}
\else
  SELECT to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"') AS as_of \gset
\endif
\if :{?network}
\else
  \set network solana
\endif
\if :{?reserve}
\else
  \set reserve 5000
\endif
\if :{?volume}
\else
  \set volume 1000
\endif
\if :{?tx}
\else
  \set tx 10
\endif

\echo
\echo 'as_of =' :'as_of' '  network =' :'network' '  thresholds: reserve >=' :reserve ', volume >=' :volume ', transactions >=' :tx

-- Per-pool activity from the latest *valid* snapshot of the last 24h (methodology §2).
DROP TABLE IF EXISTS v_activity;
CREATE TEMP TABLE v_activity AS
WITH scoped AS (
  SELECT p.* FROM pools p
  WHERE p.network_id = :'network'
    AND COALESCE(p.pool_created_at, p.first_seen_at) <= :'as_of'::timestamptz
),
valid AS (
  SELECT DISTINCT ON (s.pool_id)
         s.pool_id, s.reserve_usd r, s.volume_24h_usd v, s.buy_count_24h + s.sell_count_24h tx
  FROM pool_snapshots s JOIN scoped p ON p.id = s.pool_id
  WHERE s.observed_at <= :'as_of'::timestamptz
    AND s.observed_at >= :'as_of'::timestamptz - interval '24 hours'
    AND s.reserve_usd >= 0 AND s.volume_24h_usd >= 0
    AND s.buy_count_24h >= 0 AND s.sell_count_24h >= 0
  ORDER BY s.pool_id, s.observed_at DESC
)
SELECT p.id, p.address, p.dex_id,
       (:'as_of'::timestamptz - p.pool_created_at) AS age,
       CASE
         WHEN v.pool_id IS NULL THEN 'unclassifiable'
         WHEN v.r >= :reserve AND v.v >= :volume AND v.tx >= :tx THEN 'active'
         ELSE 'inactive'
       END AS status
FROM scoped p LEFT JOIN valid v ON v.pool_id = p.id;

\echo
\echo '== 1. Activity (API: /overview activity, /analytics/pool-activity summary)'
SELECT COALESCE(dex_id, 'ALL') AS scope,
       COUNT(*) AS tracked,
       COUNT(*) FILTER (WHERE status <> 'unclassifiable') AS classifiable,
       COUNT(*) FILTER (WHERE status = 'active') AS active,
       COUNT(*) FILTER (WHERE status = 'inactive') AS inactive,
       COUNT(*) FILTER (WHERE status = 'unclassifiable') AS excluded,
       ROUND(100.0 * COUNT(*) FILTER (WHERE status = 'active')
             / NULLIF(COUNT(*) FILTER (WHERE status <> 'unclassifiable'), 0), 2) AS activity_rate_pct
FROM v_activity
GROUP BY ROLLUP (dex_id)
ORDER BY dex_id NULLS FIRST;

\echo
\echo '== 2. Age cohorts with Wilson 95% interval (API: /analytics/cohorts, /analytics/cohort-activity)'
WITH c(cohort, min_d, max_d) AS (VALUES ('7d+', 7, NULL), ('30d+', 30, NULL), ('7-30d', 7, 30)),
counts AS (
  SELECT c.cohort, COALESCE(a.dex_id, 'ALL') AS scope,
         COUNT(*) AS eligible,
         COUNT(*) FILTER (WHERE a.status <> 'unclassifiable') AS n,
         COUNT(*) FILTER (WHERE a.status = 'active') AS k
  FROM c JOIN v_activity a
    ON a.age >= make_interval(days => c.min_d)
   AND (c.max_d IS NULL OR a.age < make_interval(days => c.max_d))
  GROUP BY c.cohort, ROLLUP (a.dex_id)
),
w AS (
  SELECT *, 1.959963984540054::float8 AS z, k::float8 / NULLIF(n, 0) AS p FROM counts
)
SELECT cohort, scope, eligible, n AS classifiable, k AS active, n - k AS inactive, eligible - n AS excluded,
       ROUND((100 * p)::numeric, 2) AS rate_pct,
       ROUND((100 * GREATEST(0, ((p + z*z/(2*n)) - z*sqrt(p*(1-p)/n + z*z/(4.0*n*n))) / (1 + z*z/n)))::numeric, 2) AS ci_low,
       ROUND((100 * LEAST(1, ((p + z*z/(2*n)) + z*sqrt(p*(1-p)/n + z*z/(4.0*n*n))) / (1 + z*z/n)))::numeric, 2) AS ci_high,
       CASE WHEN eligible = 0 THEN 'no_eligible_pools'
            WHEN n = 0 THEN 'no_classifiable_pools'
            WHEN n < 30 THEN 'insufficient_sample'
            ELSE 'sufficient' END AS data_status
FROM w
ORDER BY cohort, scope;

\echo
\echo '== 3. LP event flow per window, covered pools only (API: /analytics/liquidity-flow aggregates)'
WITH win(window_name, days) AS (VALUES ('observed', 0), ('first7d', 7), ('first30d', 30)),
pool_state AS (
  SELECT p.id, p.dex_id, p.pool_created_at, d.supports_liquidity_events AS supported,
         (SELECT st.last_successful_at FROM sync_states st
           WHERE st.resource_key = 'pool-events:' || p.network_id || ':' || p.address
             AND st.last_successful_at <= :'as_of'::timestamptz) AS synced_at
  FROM pools p JOIN dexes d ON d.network_id = p.network_id AND d.dex_id = p.dex_id
  WHERE p.network_id = :'network' AND COALESCE(p.pool_created_at, p.first_seen_at) <= :'as_of'::timestamptz
),
cov AS (
  SELECT w.window_name, w.days, s.*,
         CASE
           WHEN w.days = 0 THEN s.supported AND s.synced_at IS NOT NULL
           ELSE s.supported AND s.pool_created_at IS NOT NULL
             AND s.pool_created_at >= '2026-05-01'
             AND s.pool_created_at + make_interval(days => w.days) <= :'as_of'::timestamptz
             AND s.synced_at >= s.pool_created_at + make_interval(days => w.days)
         END AS covered,
         w.days = 0 OR (s.pool_created_at IS NOT NULL
                        AND s.pool_created_at + make_interval(days => w.days) <= :'as_of'::timestamptz) AS mature
  FROM win w CROSS JOIN pool_state s
),
ev AS (
  SELECT c.window_name, c.dex_id, c.id,
         SUM(e.effective_usd) FILTER (WHERE e.kind = 'add') AS adds,
         SUM(e.effective_usd) FILTER (WHERE e.kind = 'remove') AS removes,
         COUNT(e.id) AS events
  FROM cov c
  LEFT JOIN liquidity_events_priced e
    ON e.pool_id = c.id AND e.block_timestamp <= :'as_of'::timestamptz
   AND (c.days = 0 OR (e.block_timestamp >= c.pool_created_at
                       AND e.block_timestamp < c.pool_created_at + make_interval(days => c.days)))
  WHERE c.covered
  GROUP BY c.window_name, c.dex_id, c.id
)
SELECT c.window_name AS window, COALESCE(c.dex_id, 'ALL') AS scope,
       COUNT(*) FILTER (WHERE c.mature) AS mature_pools,
       COUNT(*) FILTER (WHERE c.covered) AS covered_pools,
       COALESCE(SUM(ev.adds), 0)::numeric(30, 2) AS gross_adds_usd,
       COALESCE(SUM(ev.removes), 0)::numeric(30, 2) AS gross_removals_usd,
       (COALESCE(SUM(ev.adds), 0) - COALESCE(SUM(ev.removes), 0))::numeric(30, 2) AS net_flow_usd,
       COALESCE(SUM(ev.events), 0) AS events
FROM cov c
LEFT JOIN ev ON ev.window_name = c.window_name AND ev.id = c.id
GROUP BY c.window_name, ROLLUP (c.dex_id)
ORDER BY CASE c.window_name WHEN 'observed' THEN 0 WHEN 'first7d' THEN 1 ELSE 2 END, c.dex_id NULLS FIRST;

\echo
\echo '== 4. DEX medians of the latest snapshot (API: /analytics/dex-comparison medianReserveUsd / medianVolume24hUsd)'
WITH latest AS (
  SELECT DISTINCT ON (s.pool_id) p.dex_id, s.reserve_usd, s.volume_24h_usd
  FROM pool_snapshots s JOIN pools p ON p.id = s.pool_id
  WHERE p.network_id = :'network' AND s.observed_at <= :'as_of'::timestamptz
    AND COALESCE(p.pool_created_at, p.first_seen_at) <= :'as_of'::timestamptz
  ORDER BY s.pool_id, s.observed_at DESC
),
r AS (
  SELECT dex_id, reserve_usd x, row_number() OVER (PARTITION BY dex_id ORDER BY reserve_usd) rn,
         COUNT(*) OVER (PARTITION BY dex_id) n
  FROM latest WHERE reserve_usd IS NOT NULL
),
v AS (
  SELECT dex_id, volume_24h_usd x, row_number() OVER (PARTITION BY dex_id ORDER BY volume_24h_usd) rn,
         COUNT(*) OVER (PARTITION BY dex_id) n
  FROM latest WHERE volume_24h_usd IS NOT NULL
)
SELECT r.dex_id,
       ROUND(AVG(r.x) FILTER (WHERE r.rn IN ((r.n + 1) / 2, (r.n + 2) / 2)), 2) AS median_reserve_usd,
       (SELECT ROUND(AVG(v.x), 2) FROM v WHERE v.dex_id = r.dex_id AND v.rn IN ((v.n + 1) / 2, (v.n + 2) / 2)) AS median_volume_24h_usd
FROM r GROUP BY r.dex_id ORDER BY r.dex_id;

\echo
\echo '== 5. Events whose provider USD value was repriced or excluded (API: /analytics/liquidity-flow pricingAdjustments)'
SELECT p.dex_id, p.address, e.block_timestamp, e.kind, e.price_check,
       e.volume_in_usd::numeric(30, 2) AS stated_usd, e.effective_usd::numeric(30, 2) AS counted_usd
FROM liquidity_events_priced e JOIN pools p ON p.id = e.pool_id
WHERE p.network_id = :'network' AND e.block_timestamp <= :'as_of'::timestamptz
  AND e.price_check IN ('side_mismatch', 'off_daily_range')
ORDER BY e.volume_in_usd DESC NULLS LAST;
