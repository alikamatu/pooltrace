const POOLS_QUERY_KEY = 'pooltrace.poolsQuery';

/** Remember the explorer's current query so pool detail can return to it. */
export function rememberPoolsQuery(search: string): void {
  if (typeof window === 'undefined') return;
  try {
    const query = search.replace(/^\?/, '');
    if (query.length === 0) {
      sessionStorage.removeItem(POOLS_QUERY_KEY);
      return;
    }
    sessionStorage.setItem(POOLS_QUERY_KEY, query);
  } catch {
    // Private mode can refuse storage. The unfiltered explorer is still a valid return.
  }
}

/** Explorer href, including the last filters when this tab has visited pools. */
export function poolsExplorerHref(): string {
  if (typeof window === 'undefined') return '/app/pools';
  try {
    const query = sessionStorage.getItem(POOLS_QUERY_KEY);
    return query ? `/app/pools?${query}` : '/app/pools';
  } catch {
    return '/app/pools';
  }
}
