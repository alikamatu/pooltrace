/**
 * Fictional sample book for marketing mockups only.
 * These rows are not Solana pools and not CoinGecko observations.
 *
 * A row is active only when reserve >= 5000, 24h volume >= 1000, and
 * 24h transactions >= 10. Missing inputs are unclassifiable, not inactive.
 * 7d+ rate = active classifiable pools aged >= 7 / classifiable pools aged >= 7.
 * 30d+ uses the same rule at 30 days.
 *
 * From this book: 7d+ is 3/4 = 75% (A, D, E active; B inactive; C and F are
 * too new or unclassifiable). 30d+ is 1/2 = 50% (E active, B inactive).
 * Known reserves sum to 79800. The book has no liquidity events.
 */

export type SampleStatus = 'active' | 'inactive' | 'unclassifiable';
export type SampleDex = 'PumpSwap' | 'Meteora DAMM v2';

export type SamplePool = {
  id: string;
  pair: string;
  dex: SampleDex;
  dexId: 'pumpswap' | 'meteora';
  status: SampleStatus;
  ageDays: number;
  reserveUsd: number | null;
  volume24hUsd: number | null;
  transactions24h: number | null;
  label: string;
};

export const SAMPLE_THRESHOLDS = {
  reserveUsd: 5000,
  volume24hUsd: 1000,
  transactions24h: 10,
} as const;

export const SAMPLE_POOLS: readonly SamplePool[] = [
  {
    id: 'a',
    pair: 'Sample A / USD',
    dex: 'PumpSwap',
    dexId: 'pumpswap',
    status: 'active',
    ageDays: 18,
    reserveUsd: 48200,
    volume24hUsd: 6400,
    transactions24h: 86,
    label: 'Sample…A001',
  },
  {
    id: 'b',
    pair: 'Sample B / USD',
    dex: 'Meteora DAMM v2',
    dexId: 'meteora',
    status: 'inactive',
    ageDays: 34,
    reserveUsd: 1200,
    volume24hUsd: 40,
    transactions24h: 2,
    label: 'Sample…B002',
  },
  {
    id: 'c',
    pair: 'Sample C / USD',
    dex: 'PumpSwap',
    dexId: 'pumpswap',
    status: 'unclassifiable',
    ageDays: 4,
    reserveUsd: null,
    volume24hUsd: 900,
    transactions24h: null,
    label: 'Sample…C003',
  },
  {
    id: 'd',
    pair: 'Sample D / USD',
    dex: 'Meteora DAMM v2',
    dexId: 'meteora',
    status: 'active',
    ageDays: 9,
    reserveUsd: 22000,
    volume24hUsd: 3100,
    transactions24h: 41,
    label: 'Sample…D004',
  },
  {
    id: 'e',
    pair: 'Sample E / USD',
    dex: 'PumpSwap',
    dexId: 'pumpswap',
    status: 'active',
    ageDays: 61,
    reserveUsd: 8400,
    volume24hUsd: 2400,
    transactions24h: 22,
    label: 'Sample…E005',
  },
  {
    id: 'f',
    pair: 'Sample F / USD',
    dex: 'Meteora DAMM v2',
    dexId: 'meteora',
    status: 'unclassifiable',
    ageDays: 2,
    reserveUsd: null,
    volume24hUsd: null,
    transactions24h: 4,
    label: 'Sample…F006',
  },
];

export const SAMPLE_OVERVIEW = {
  tracked: 6,
  classifiable: 4,
  unclassifiable: 2,
  activity7d: 0.75,
  activity7dLabel: '3/4',
  activity30d: 0.5,
  activity30dLabel: '1/2',
  reservesUsd: 79800,
} as const;

export const SAMPLE_DEXES = [
  {
    name: 'PumpSwap',
    tracked: 3,
    classifiable: 2,
    unclassifiable: 1,
    active7d: 2,
    classifiable7d: 2,
  },
  {
    name: 'Meteora DAMM v2',
    tracked: 3,
    classifiable: 2,
    unclassifiable: 1,
    active7d: 1,
    classifiable7d: 2,
  },
] as const;

export function sampleUsd(value: number | null): string {
  if (value == null) {
    return '—';
  }
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    maximumFractionDigits: 0,
  }).format(value);
}

export function sampleCount(value: number | null): string {
  if (value == null) {
    return '—';
  }
  return new Intl.NumberFormat('en-US').format(value);
}

export function samplePct(value: number): string {
  return `${Math.round(value * 100)}%`;
}

export const SAMPLE_NOTE =
  'Illustrative sample book of six fictional rows. Counts and rates are the documented classification rules applied to this book, not CoinGecko observations.';
