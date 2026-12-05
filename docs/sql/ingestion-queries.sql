-- PoolTrace: querying ingested data directly in PostgreSQL.
--
-- Run all of them against the local database:
--   docker exec -i pooltrace-db sh -c 'psql -U $POSTGRES_USER -d $POSTGRES_DB' < docs/sql/ingestion-queries.sql
--
-- Natural keys (enforced by unique indexes, so repeated ingestion cannot duplicate rows):
--   liquidity_events    event_fingerprint             (sha256 of pool|tx|kind|timestamp|amounts)
--   pool_ohlcv_candles  (pool_id, timeframe, candle_time)
--   pool_snapshots      (pool_id, observed_at)
-- Prices, amounts and volumes are unconstrained NUMERIC; timestamps are TIMESTAMPTZ (UTC).

\echo '== 1. Liquidity events per supported DEX'
SELECT p.dex_id,
       COUNT(DISTINCT p.id)                         AS pools_with_events,
       COUNT(*) FILTER (WHERE e.kind = 'add')       AS adds,
       COUNT(*) FILTER (WHERE e.kind = 'remove')    AS removes,
       SUM(e.volume_in_usd) FILTER (WHERE e.kind = 'add')    AS gross_adds_usd,
       SUM(e.volume_in_usd) FILTER (WHERE e.kind = 'remove') AS gross_removals_usd,
       MIN(e.block_timestamp)                       AS earliest_event,
       MAX(e.block_timestamp)                       AS latest_event
FROM liquidity_events e
JOIN pools p ON p.id = e.pool_id
GROUP BY p.dex_id
ORDER BY p.dex_id;

\echo '== 2. Most recent liquidity events (full precision)'
SELECT p.dex_id, p.address, e.block_timestamp, e.kind, e.tx_hash,
       e.base_token_amount, e.quote_token_amount, e.volume_in_usd
FROM liquidity_events e
JOIN pools p ON p.id = e.pool_id
ORDER BY e.block_timestamp DESC
LIMIT 10;

\echo '== 3. Net liquidity flow per pool (USD)'
SELECT p.dex_id, p.address, p.name,
       COUNT(*) AS events,
       COALESCE(SUM(e.volume_in_usd) FILTER (WHERE e.kind = 'add'), 0)
     - COALESCE(SUM(e.volume_in_usd) FILTER (WHERE e.kind = 'remove'), 0) AS net_flow_usd
FROM liquidity_events e
JOIN pools p ON p.id = e.pool_id
GROUP BY p.dex_id, p.address, p.name
ORDER BY events DESC
LIMIT 10;

\echo '== 4. Daily OHLCV coverage per pool'
SELECT p.dex_id, p.address, COUNT(*) AS daily_candles,
       MIN(c.candle_time)::date AS first_day,
       MAX(c.candle_time)::date AS last_day,
       (MAX(c.candle_time)::date - MIN(c.candle_time)::date + 1) - COUNT(*) AS missing_days
FROM pool_ohlcv_candles c
JOIN pools p ON p.id = c.pool_id
WHERE c.timeframe = 'day'
GROUP BY p.dex_id, p.address
ORDER BY daily_candles DESC
LIMIT 10;

\echo '== 5. Last 7 daily candles for the pool with the longest history'
WITH top_pool AS (
  SELECT pool_id FROM pool_ohlcv_candles WHERE timeframe = 'day'
  GROUP BY pool_id ORDER BY COUNT(*) DESC LIMIT 1
)
SELECT c.candle_time::date AS day, c.open_usd, c.high_usd, c.low_usd, c.close_usd, c.volume_usd
FROM pool_ohlcv_candles c
JOIN top_pool t ON t.pool_id = c.pool_id
WHERE c.timeframe = 'day'
ORDER BY c.candle_time DESC
LIMIT 7;

\echo '== 6. Duplicate check on natural keys (all counts must be 0)'
SELECT
  (SELECT COUNT(*) FROM (SELECT 1 FROM liquidity_events GROUP BY event_fingerprint HAVING COUNT(*) > 1) d)               AS duplicate_events,
  (SELECT COUNT(*) FROM (SELECT 1 FROM pool_ohlcv_candles GROUP BY pool_id, timeframe, candle_time HAVING COUNT(*) > 1) d) AS duplicate_candles,
  (SELECT COUNT(*) FROM (SELECT 1 FROM pool_snapshots GROUP BY pool_id, observed_at HAVING COUNT(*) > 1) d)              AS duplicate_snapshots;

\echo '== 7. Precision check: stored values vs raw CoinGecko payload (all counts must be 0)'
SELECT
  (SELECT COUNT(*) FROM liquidity_events
    WHERE block_timestamp <> (raw_payload->'attributes'->>'block_timestamp')::timestamptz
       OR volume_in_usd IS DISTINCT FROM (raw_payload->'attributes'->>'volume_in_usd')::numeric
       OR base_token_amount IS DISTINCT FROM (raw_payload->'attributes'->>'base_token_amount')::numeric
       OR quote_token_amount IS DISTINCT FROM (raw_payload->'attributes'->>'quote_token_amount')::numeric) AS event_mismatches,
  (SELECT COUNT(*) FROM pool_ohlcv_candles
    WHERE raw_payload IS NOT NULL
      AND (candle_time <> to_timestamp((raw_payload->>0)::bigint)
        OR open_usd <> (raw_payload->>1)::numeric OR high_usd <> (raw_payload->>2)::numeric
        OR low_usd <> (raw_payload->>3)::numeric OR close_usd <> (raw_payload->>4)::numeric
        OR volume_usd <> (raw_payload->>5)::numeric))                                               AS candle_mismatches;

\echo '== 8. Ingestion outcome per stage (latest run of every resource)'
WITH latest AS (
  SELECT DISTINCT ON (r.sync_state_id) r.sync_state_id, r.status, r.result_kind, r.records_written, r.error_code
  FROM sync_runs r
  ORDER BY r.sync_state_id, r.started_at DESC
)
SELECT split_part(s.resource_key, ':', 1) AS stage,
       COUNT(*)                                                    AS resources,
       COUNT(*) FILTER (WHERE l.result_kind = 'populated')         AS populated,
       COUNT(*) FILTER (WHERE l.result_kind = 'empty')             AS empty,
       COUNT(*) FILTER (WHERE l.result_kind = 'partial')           AS partial,
       COUNT(*) FILTER (WHERE l.result_kind = 'failed')            AS failed,
       COUNT(*) FILTER (WHERE l.result_kind = 'skipped')           AS skipped,
       COUNT(*) FILTER (WHERE l.sync_state_id IS NULL)             AS never_run,
       COUNT(*) FILTER (WHERE l.sync_state_id IS NOT NULL AND l.result_kind IS NULL) AS before_outcome_tracking
FROM sync_states s
LEFT JOIN latest l ON l.sync_state_id = s.id
GROUP BY 1
ORDER BY 1;

\echo '== 9. Recent failed or skipped runs, with reason'
SELECT s.resource_key, r.status, r.result_kind, r.error_code, LEFT(r.error_message, 80) AS reason, r.started_at
FROM sync_runs r
JOIN sync_states s ON s.id = r.sync_state_id
WHERE r.status IN ('failed', 'skipped', 'partial')
ORDER BY r.started_at DESC
LIMIT 10;

\echo '== 10. Pending backfill checkpoints (resume points for the next run)'
SELECT resource_key, next_cursor, last_successful_at, last_attempted_at
FROM sync_states
WHERE next_cursor IS NOT NULL
ORDER BY last_attempted_at DESC NULLS LAST;
