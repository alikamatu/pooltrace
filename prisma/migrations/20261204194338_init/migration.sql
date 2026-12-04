-- CreateEnum
CREATE TYPE "SyncRunStatus" AS ENUM ('running', 'succeeded', 'partial', 'failed');

-- CreateTable
CREATE TABLE "dexes" (
    "id" UUID NOT NULL,
    "network_id" TEXT NOT NULL,
    "dex_id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "supports_liquidity_events" BOOLEAN NOT NULL DEFAULT false,
    "last_synced_at" TIMESTAMPTZ(6) NOT NULL,
    "raw_payload" JSONB NOT NULL,

    CONSTRAINT "dexes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "tokens" (
    "id" UUID NOT NULL,
    "network_id" TEXT NOT NULL,
    "address" TEXT NOT NULL,
    "name" TEXT,
    "symbol" TEXT,
    "decimals" INTEGER,
    "image_url" TEXT,
    "raw_payload" JSONB NOT NULL,

    CONSTRAINT "tokens_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "pools" (
    "id" UUID NOT NULL,
    "network_id" TEXT NOT NULL,
    "address" TEXT NOT NULL,
    "dex_id" TEXT NOT NULL,
    "name" TEXT,
    "base_token_id" UUID,
    "quote_token_id" UUID,
    "pool_created_at" TIMESTAMPTZ(6),
    "first_seen_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "last_seen_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "event_coverage_start_at" TIMESTAMPTZ(6),
    "raw_payload" JSONB NOT NULL,

    CONSTRAINT "pools_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "pool_snapshots" (
    "id" UUID NOT NULL,
    "pool_id" UUID NOT NULL,
    "observed_at" TIMESTAMPTZ(6) NOT NULL,
    "reserve_usd" DECIMAL(65,30),
    "fdv_usd" DECIMAL(65,30),
    "market_cap_usd" DECIMAL(65,30),
    "base_token_price_usd" DECIMAL(65,30),
    "quote_token_price_usd" DECIMAL(65,30),
    "volume_24h_usd" DECIMAL(65,30),
    "buy_count_24h" INTEGER,
    "sell_count_24h" INTEGER,
    "buyers_24h" INTEGER,
    "sellers_24h" INTEGER,
    "raw_payload" JSONB NOT NULL,

    CONSTRAINT "pool_snapshots_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "liquidity_events" (
    "id" UUID NOT NULL,
    "event_fingerprint" TEXT NOT NULL,
    "pool_id" UUID NOT NULL,
    "tx_hash" TEXT,
    "tx_from_address" TEXT,
    "block_timestamp" TIMESTAMPTZ(6) NOT NULL,
    "kind" TEXT NOT NULL,
    "base_token_amount" DECIMAL(65,30),
    "quote_token_amount" DECIMAL(65,30),
    "base_token_price_usd" DECIMAL(65,30),
    "quote_token_price_usd" DECIMAL(65,30),
    "volume_in_usd" DECIMAL(65,30),
    "raw_payload" JSONB NOT NULL,

    CONSTRAINT "liquidity_events_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "pool_ohlcv_candles" (
    "id" UUID NOT NULL,
    "pool_id" UUID NOT NULL,
    "timeframe" TEXT NOT NULL,
    "candle_time" TIMESTAMPTZ(6) NOT NULL,
    "open_usd" DECIMAL(65,30) NOT NULL,
    "high_usd" DECIMAL(65,30) NOT NULL,
    "low_usd" DECIMAL(65,30) NOT NULL,
    "close_usd" DECIMAL(65,30) NOT NULL,
    "volume_usd" DECIMAL(65,30) NOT NULL,
    "raw_payload" JSONB,

    CONSTRAINT "pool_ohlcv_candles_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "sync_states" (
    "id" UUID NOT NULL,
    "resource_key" TEXT NOT NULL,
    "next_cursor" TEXT,
    "last_successful_at" TIMESTAMPTZ(6),
    "last_attempted_at" TIMESTAMPTZ(6),
    "last_error_code" TEXT,
    "last_error_message" TEXT,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "sync_states_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "sync_runs" (
    "id" UUID NOT NULL,
    "sync_state_id" UUID NOT NULL,
    "status" "SyncRunStatus" NOT NULL,
    "started_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "ended_at" TIMESTAMPTZ(6),
    "api_requests" INTEGER NOT NULL DEFAULT 0,
    "error_code" TEXT,
    "error_message" TEXT,

    CONSTRAINT "sync_runs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "dexes_network_id_dex_id_key" ON "dexes"("network_id", "dex_id");

-- CreateIndex
CREATE UNIQUE INDEX "tokens_network_id_address_key" ON "tokens"("network_id", "address");

-- CreateIndex
CREATE INDEX "pools_dex_id_pool_created_at_idx" ON "pools"("dex_id", "pool_created_at" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "pools_network_id_address_key" ON "pools"("network_id", "address");

-- CreateIndex
CREATE INDEX "pool_snapshots_pool_id_observed_at_idx" ON "pool_snapshots"("pool_id", "observed_at" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "pool_snapshots_pool_id_observed_at_key" ON "pool_snapshots"("pool_id", "observed_at");

-- CreateIndex
CREATE UNIQUE INDEX "liquidity_events_event_fingerprint_key" ON "liquidity_events"("event_fingerprint");

-- CreateIndex
CREATE INDEX "liquidity_events_pool_id_block_timestamp_idx" ON "liquidity_events"("pool_id", "block_timestamp" DESC);

-- CreateIndex
CREATE INDEX "liquidity_events_pool_id_kind_block_timestamp_idx" ON "liquidity_events"("pool_id", "kind", "block_timestamp");

-- CreateIndex
CREATE INDEX "pool_ohlcv_candles_pool_id_timeframe_candle_time_idx" ON "pool_ohlcv_candles"("pool_id", "timeframe", "candle_time" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "pool_ohlcv_candles_pool_id_timeframe_candle_time_key" ON "pool_ohlcv_candles"("pool_id", "timeframe", "candle_time");

-- CreateIndex
CREATE UNIQUE INDEX "sync_states_resource_key_key" ON "sync_states"("resource_key");

-- CreateIndex
CREATE INDEX "sync_runs_sync_state_id_started_at_idx" ON "sync_runs"("sync_state_id", "started_at" DESC);

-- AddForeignKey
ALTER TABLE "pools" ADD CONSTRAINT "pools_network_id_dex_id_fkey" FOREIGN KEY ("network_id", "dex_id") REFERENCES "dexes"("network_id", "dex_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pools" ADD CONSTRAINT "pools_base_token_id_fkey" FOREIGN KEY ("base_token_id") REFERENCES "tokens"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pools" ADD CONSTRAINT "pools_quote_token_id_fkey" FOREIGN KEY ("quote_token_id") REFERENCES "tokens"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pool_snapshots" ADD CONSTRAINT "pool_snapshots_pool_id_fkey" FOREIGN KEY ("pool_id") REFERENCES "pools"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "liquidity_events" ADD CONSTRAINT "liquidity_events_pool_id_fkey" FOREIGN KEY ("pool_id") REFERENCES "pools"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pool_ohlcv_candles" ADD CONSTRAINT "pool_ohlcv_candles_pool_id_fkey" FOREIGN KEY ("pool_id") REFERENCES "pools"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sync_runs" ADD CONSTRAINT "sync_runs_sync_state_id_fkey" FOREIGN KEY ("sync_state_id") REFERENCES "sync_states"("id") ON DELETE CASCADE ON UPDATE CASCADE;
