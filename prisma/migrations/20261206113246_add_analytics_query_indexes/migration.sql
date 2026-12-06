-- CreateIndex
CREATE INDEX "liquidity_events_block_timestamp_idx" ON "liquidity_events"("block_timestamp" DESC);

-- CreateIndex
CREATE INDEX "pool_ohlcv_candles_timeframe_candle_time_idx" ON "pool_ohlcv_candles"("timeframe", "candle_time" DESC);

-- CreateIndex
CREATE INDEX "pools_network_id_pool_created_at_idx" ON "pools"("network_id", "pool_created_at" DESC);

-- CreateIndex
CREATE INDEX "pools_network_id_dex_id_idx" ON "pools"("network_id", "dex_id");
