/**
 * Bidirectional control characters (LRM/RLM, embeddings, overrides, isolates).
 * Token names are set by whoever mints the token; an override can make
 * "YNA / SOL" render as "LOS / ANY", so they are removed before display.
 */
const BIDI_CONTROLS = /[\u200E\u200F\u202A-\u202E\u2066-\u2069]/g;

export function displayLabel(value: string | null | undefined): string | null {
  if (value === null || value === undefined) return null;
  const clean = value.replace(BIDI_CONTROLS, '').trim();
  return clean.length > 0 ? clean : null;
}

export function poolPairLabel(pool: {
  name: string | null;
  baseToken: { symbol: string | null } | null;
  quoteToken: { symbol: string | null } | null;
}): string {
  const base = displayLabel(pool.baseToken?.symbol);
  const quote = displayLabel(pool.quoteToken?.symbol);
  if (base && quote) {
    return `${base} / ${quote}`;
  }
  const name = displayLabel(pool.name);
  if (name) {
    return name;
  }
  if (base || quote) {
    return base ?? quote ?? '—';
  }
  return '—';
}

export function poolHref(networkId: string, address: string): string {
  return `/app/pools/${encodeURIComponent(networkId)}/${encodeURIComponent(address)}`;
}
