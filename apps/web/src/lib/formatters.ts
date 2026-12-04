export function formatUsd(value: string | number | null | undefined): string {
  if (value === null || value === undefined || value === '') {
    return '—';
  }
  const num = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(num)) {
    return '—';
  }
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    maximumFractionDigits: num >= 1000 ? 0 : 2,
  }).format(num);
}

export function formatPercent(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return '—';
  }
  return `${value.toFixed(1)}%`;
}

export function formatAgeDays(days: number | null | undefined): string {
  if (days === null || days === undefined || !Number.isFinite(days)) {
    return 'Unknown';
  }
  if (days < 1) {
    return `${Math.max(1, Math.round(days * 24))}h`;
  }
  return `${days.toFixed(1)}d`;
}

export function truncateAddress(address: string, chars = 4): string {
  if (address.length <= chars * 2 + 3) {
    return address;
  }
  return `${address.slice(0, chars)}…${address.slice(-chars)}`;
}

export function formatUtcTimestamp(iso: string | null | undefined): string {
  if (!iso) {
    return '—';
  }
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return '—';
  }
  return `${date.toISOString().slice(0, 16).replace('T', ' ')} UTC`;
}

export function solanaTxExplorerUrl(txHash: string): string {
  return `https://solscan.io/tx/${encodeURIComponent(txHash)}`;
}

export function solanaAccountExplorerUrl(address: string): string {
  return `https://solscan.io/account/${encodeURIComponent(address)}`;
}
