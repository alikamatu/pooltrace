const EM_DASH = '—';

const SUBSCRIPT = '₀₁₂₃₄₅₆₇₈₉';

/**
 * Sub-cent amounts keep four significant digits, so token prices like
 * 0.000000000239 never round to $0.00. Five or more leading zeros are written
 * the DEX way, with the zero count as a subscript: $0.0₉2388.
 */
function formatSubCent(num: number): string {
  const sign = num < 0 ? '-' : '';
  const abs = Math.abs(num);
  let exponent = Math.floor(Math.log10(abs));
  let digits = Math.round(abs * 10 ** (3 - exponent));
  if (digits >= 10_000) {
    exponent += 1;
    digits = Math.round(digits / 10);
  }
  const sig = String(digits).replace(/0+$/, '');
  const zeros = -exponent - 1;
  if (zeros >= 5) {
    const sub = [...String(zeros)].map((d) => SUBSCRIPT[Number(d)]).join('');
    return `${sign}$0.0${sub}${sig}`;
  }
  return `${sign}$0.${'0'.repeat(zeros)}${sig}`;
}

/**
 * Format an observed USD amount.
 * Null, blank, and non-numeric values are unknown and render as an em dash.
 * A real zero renders as $0.00. Non-zero amounts never collapse to $0.00.
 */
export function formatUsd(value: string | number | null | undefined): string {
  if (value === null || value === undefined || value === '') {
    return EM_DASH;
  }
  const num = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(num)) {
    return EM_DASH;
  }

  const abs = Math.abs(num);
  if (abs > 0 && abs < 0.01) {
    return formatSubCent(num);
  }
  const fractionDigits = abs >= 1000 ? 0 : 2;
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    maximumFractionDigits: fractionDigits,
    minimumFractionDigits: fractionDigits,
  }).format(num);
}

export function formatUsdAxis(value: number): string {
  if (!Number.isFinite(value)) {
    return EM_DASH;
  }
  const abs = Math.abs(value);
  if (abs !== 0 && abs < 0.01) {
    return formatUsd(value);
  }
  if (abs >= 1000) {
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: 'USD',
      notation: 'compact',
      maximumFractionDigits: 1,
    }).format(value);
  }
  return formatUsd(value);
}

/**
 * Compact USD for headline figures ($667.4K, -$2.13M). Pair with formatUsd
 * wherever the exact amount matters (hint, tooltip, title attribute).
 */
export function formatUsdCompact(value: string | number | null | undefined): string {
  if (value === null || value === undefined || value === '') {
    return EM_DASH;
  }
  const num = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(num)) {
    return EM_DASH;
  }
  if (Math.abs(num) < 10_000) {
    return formatUsd(num);
  }
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    notation: 'compact',
    maximumFractionDigits: Math.abs(num) >= 1_000_000 ? 2 : 1,
  }).format(num);
}

/** UTC calendar day (YYYY-MM-DD) as a short label, e.g. "Nov 4". */
export function formatUtcDay(day: string): string {
  const date = new Date(`${day}T00:00:00Z`);
  if (Number.isNaN(date.getTime())) {
    return EM_DASH;
  }
  return new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' }).format(date);
}

export function formatCount(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return EM_DASH;
  }
  return new Intl.NumberFormat('en-US').format(value);
}

export function formatPercent(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return EM_DASH;
  }
  return `${value.toFixed(1)}%`;
}

/**
 * A pool-count rate with the counts it divides.
 * Example: 42.9% (18 / 42 pools). The percentage is the API's rate, not a
 * figure recomputed in the browser.
 */
export function formatRateWithCount(
  rate: number | null | undefined,
  numerator: number | null | undefined,
  denominator: number | null | undefined,
): string {
  const pct = formatPercent(rate);
  if (
    numerator === null ||
    numerator === undefined ||
    denominator === null ||
    denominator === undefined ||
    !Number.isFinite(numerator) ||
    !Number.isFinite(denominator)
  ) {
    return pct;
  }
  return `${pct} (${formatCount(numerator)} / ${formatCount(denominator)} pools)`;
}

export function formatAgeDays(days: number | null | undefined): string {
  if (days === null || days === undefined || !Number.isFinite(days)) {
    return EM_DASH;
  }
  if (days < 1) {
    return `${Math.max(1, Math.round(days * 24))}h`;
  }
  return `${days.toFixed(1)}d`;
}

export function truncateAddress(address: string, chars = 4): string {
  if (address.length <= chars * 2 + 1) {
    return address;
  }
  return `${address.slice(0, chars)}…${address.slice(-chars)}`;
}

export function formatUtcTimestamp(iso: string | null | undefined): string {
  if (!iso) {
    return EM_DASH;
  }
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return EM_DASH;
  }
  return `${date.toISOString().slice(0, 16).replace('T', ' ')} UTC`;
}

export function formatRelativeTime(iso: string | null | undefined, now = Date.now()): string {
  if (!iso) {
    return EM_DASH;
  }
  const time = new Date(iso).getTime();
  if (Number.isNaN(time)) {
    return EM_DASH;
  }
  const delta = now - time;
  const minutes = Math.round(delta / 60_000);
  if (Math.abs(minutes) < 1) {
    return 'just now';
  }
  if (Math.abs(minutes) < 60) {
    return `${minutes}m ago`;
  }
  const hours = Math.round(minutes / 60);
  if (Math.abs(hours) < 48) {
    return `${hours}h ago`;
  }
  const days = Math.round(hours / 24);
  return `${days}d ago`;
}

const STALE_AFTER_MS = 24 * 60 * 60 * 1000;

export function isStaleTimestamp(
  iso: string | null | undefined,
  now = Date.now(),
  maxAgeMs = STALE_AFTER_MS,
): boolean {
  if (!iso) {
    return false;
  }
  const time = new Date(iso).getTime();
  if (Number.isNaN(time)) {
    return false;
  }
  return now - time > maxAgeMs;
}

export function solanaTxExplorerUrl(txHash: string): string {
  return `https://solscan.io/tx/${encodeURIComponent(txHash)}`;
}

export function solanaAccountExplorerUrl(address: string): string {
  return `https://solscan.io/account/${encodeURIComponent(address)}`;
}
