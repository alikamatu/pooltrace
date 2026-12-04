/**
 * Safely parses a saved numeric page checkpoint from sync_states.next_cursor.
 * Falls back to 1 when null, empty, or non-numeric.
 */
export function parsePageCheckpoint(
  cursor: string | null | undefined,
  maxPage = 1000,
): number {
  if (!cursor) {
    return 1;
  }
  const parsed = Number.parseInt(cursor.trim(), 10);
  if (!Number.isInteger(parsed) || parsed < 1) {
    return 1;
  }
  return Math.min(parsed, maxPage);
}

/**
 * Extracts a normalized non-empty next cursor from CoinGecko's meta envelope,
 * falling back to the `cursor` query parameter on `links.next` when present.
 */
export function extractNextCursor(
  meta: { next_cursor?: string | null } | null | undefined,
  links?: { next?: string | null } | null,
): string | null {
  const raw = meta?.next_cursor;
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (trimmed.length > 0) {
      return trimmed;
    }
  }

  const nextLink = links?.next;
  if (typeof nextLink === 'string' && nextLink.trim().length > 0) {
    try {
      const parsed = new URL(nextLink, 'https://pro-api.coingecko.com');
      const linkCursor = parsed.searchParams.get('cursor')?.trim();
      if (linkCursor) {
        return linkCursor;
      }
    } catch {
      return null;
    }
  }

  return null;
}

/**
 * Computes the next backward before_timestamp (Unix epoch seconds) for OHLCV
 * pagination given a batch of normalized candles. Returns null if the batch is
 * empty or cannot advance strictly earlier than the previous timestamp.
 */
export function extractNextOhlcvBeforeTimestamp(
  candles: Array<{ candleTime: Date }>,
  previousBeforeTimestamp?: number,
): number | null {
  if (candles.length === 0) {
    return null;
  }

  let earliestMs = candles[0]!.candleTime.getTime();
  for (const candle of candles) {
    const ms = candle.candleTime.getTime();
    if (ms < earliestMs) {
      earliestMs = ms;
    }
  }

  const nextBeforeSec = Math.floor(earliestMs / 1000);
  if (
    previousBeforeTimestamp !== undefined &&
    nextBeforeSec >= previousBeforeTimestamp
  ) {
    return null;
  }

  return nextBeforeSec > 0 ? nextBeforeSec : null;
}
