export function poolPairLabel(pool: {
  name: string | null;
  baseToken: { symbol: string | null } | null;
  quoteToken: { symbol: string | null } | null;
}): string {
  const base = pool.baseToken?.symbol;
  const quote = pool.quoteToken?.symbol;
  if (base && quote) {
    return `${base} / ${quote}`;
  }
  if (pool.name && pool.name.trim().length > 0) {
    return pool.name;
  }
  if (base || quote) {
    return base ?? quote ?? '—';
  }
  return '—';
}

export function poolHref(networkId: string, address: string): string {
  return `/app/pools/${encodeURIComponent(networkId)}/${encodeURIComponent(address)}`;
}
