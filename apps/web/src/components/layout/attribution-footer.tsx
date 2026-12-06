'use client';

import { useMethodologyQuery } from '../../hooks/use-pooltrace-queries';

const FALLBACK_STATEMENT = 'Market data by CoinGecko.';
const FALLBACK_URL = 'https://www.coingecko.com/en/api';

/**
 * CoinGecko attribution on every app page, including when the sidebar is
 * closed on a small screen. The wording comes from GET /methodology.
 */
export function AttributionFooter() {
  const methodology = useMethodologyQuery();
  const statement = methodology.data?.attribution.statement ?? FALLBACK_STATEMENT;
  const url = methodology.data?.attribution.url ?? FALLBACK_URL;
  const marker = 'CoinGecko';
  const index = statement.indexOf(marker);

  return (
    <footer className="px-4 py-5 text-[12px] leading-5 text-muted sm:px-6 lg:px-8">
      {index === -1 ? (
        <a href={url} target="_blank" rel="noreferrer" className="underline-offset-2 hover:text-ink hover:underline">
          {statement}
        </a>
      ) : (
        <>
          {statement.slice(0, index)}
          <a href={url} target="_blank" rel="noreferrer" className="text-ink-secondary underline-offset-2 hover:text-ink hover:underline">
            {marker}
          </a>
          {statement.slice(index + marker.length)}
        </>
      )}
      <span> Research only — not investment advice.</span>
    </footer>
  );
}
