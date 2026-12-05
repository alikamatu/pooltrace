-- Price checks for LP events.
--
-- CoinGecko's volume_in_usd = base_amount × base_price + quote_amount × quote_price.
-- A bad base-token price can inflate or deflate an event by orders of magnitude
-- (observed: a $100M "removal" from a pool holding ~$12.7k). This view flags
-- such events and gives an effective USD value used by all flow analytics.
--
-- price_check:
--   ok               stated volume_in_usd is used as-is
--   unpriced         no volume_in_usd
--   side_mismatch    proportional-deposit DEX (PumpSwap) and the two sides'
--                    USD values differ by more than 5×
--   off_daily_range  pool has a daily candle that UTC day and the event's base
--                    price is outside [low ÷ 5, high × 5]
--
-- effective_usd (NULL = excluded from USD totals):
--   ok               volume_in_usd
--   side_mismatch    2 × quote side, when the quote token is SOL / USDC / USDT
--   off_daily_range  base_amount × candle close + quote side, when the quote
--                    token is SOL / USDC / USDT
CREATE VIEW "liquidity_events_priced" AS
WITH base AS (
  SELECT
    e.*,
    p.dex_id,
    e.base_token_amount * e.base_token_price_usd AS base_value_usd,
    e.quote_token_amount * e.quote_token_price_usd AS quote_value_usd,
    (e.raw_payload -> 'attributes' ->> 'quote_token_address') IN (
      'So11111111111111111111111111111111111111112',  -- wrapped SOL
      'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v', -- USDC
      'Es9vMFrzaCERmJfrF4H2FYD4KLNy7Q4Q8CwPfPC8Y6c'   -- USDT
    ) AS quote_is_reference,
    c.low_usd AS day_low_usd,
    c.high_usd AS day_high_usd,
    c.close_usd AS day_close_usd
  FROM "liquidity_events" e
  JOIN "pools" p ON p.id = e.pool_id
  LEFT JOIN "pool_ohlcv_candles" c
    ON c.pool_id = e.pool_id
   AND c.timeframe = 'day'
   AND c.candle_time = date_trunc('day', e.block_timestamp AT TIME ZONE 'UTC') AT TIME ZONE 'UTC'
),
checked AS (
  SELECT
    b.*,
    CASE
      WHEN b.volume_in_usd IS NULL THEN 'unpriced'
      WHEN b.dex_id IN ('pumpswap')
       AND b.base_value_usd > 0 AND b.quote_value_usd > 0
       AND GREATEST(b.base_value_usd, b.quote_value_usd)
           > 5 * LEAST(b.base_value_usd, b.quote_value_usd) THEN 'side_mismatch'
      WHEN b.day_low_usd IS NOT NULL AND b.base_token_price_usd IS NOT NULL
       AND (b.base_token_price_usd < b.day_low_usd / 5
         OR b.base_token_price_usd > b.day_high_usd * 5) THEN 'off_daily_range'
      ELSE 'ok'
    END AS price_check
  FROM base b
)
SELECT
  k.*,
  CASE k.price_check
    WHEN 'ok' THEN k.volume_in_usd
    WHEN 'side_mismatch' THEN
      CASE WHEN k.quote_is_reference THEN 2 * k.quote_value_usd END
    WHEN 'off_daily_range' THEN
      CASE WHEN k.quote_is_reference AND k.base_token_amount IS NOT NULL
           THEN k.base_token_amount * k.day_close_usd + k.quote_value_usd END
  END AS effective_usd
FROM checked k;
