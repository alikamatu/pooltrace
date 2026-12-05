/**
 * Earliest LP-event history the provider serves for supported Solana DEXs
 * (CoinGecko Liquidity Events, Section 6). Windows starting before this date
 * cannot be fully covered, whatever the sync state.
 */
export const LP_EVENT_HISTORY_FLOOR_UTC = new Date('2026-05-01T00:00:00.000Z');
