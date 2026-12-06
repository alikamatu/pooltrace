const ANY_AGE = { id: 'any', label: 'Any age' } as const;
const ANY_RESERVE = { id: 'any', label: 'Any reserve' } as const;
const ANY_VOLUME = { id: 'any', label: 'Any volume' } as const;
const ANY_TXNS = { id: 'any', label: 'Any txns' } as const;

export const AGE_PRESETS = [
  ANY_AGE,
  { id: 'lt1', label: '< 1d', ageMaxDays: 1 },
  { id: 'd1to7', label: '1–7d', ageMinDays: 1, ageMaxDays: 7 },
  { id: 'd7to30', label: '7–30d', ageMinDays: 7, ageMaxDays: 30 },
  { id: 'd30', label: '30d+', ageMinDays: 30 },
] as const;

export const RESERVE_PRESETS = [
  ANY_RESERVE,
  { id: '1k', label: '≥ $1k', minReserveUsd: 1_000 },
  { id: '10k', label: '≥ $10k', minReserveUsd: 10_000 },
  { id: '100k', label: '≥ $100k', minReserveUsd: 100_000 },
  { id: '1m', label: '≥ $1M', minReserveUsd: 1_000_000 },
] as const;

export const VOLUME_PRESETS = [
  ANY_VOLUME,
  { id: '1k', label: '≥ $1k', minVolume24hUsd: 1_000 },
  { id: '10k', label: '≥ $10k', minVolume24hUsd: 10_000 },
  { id: '100k', label: '≥ $100k', minVolume24hUsd: 100_000 },
] as const;

export const TXN_PRESETS = [
  ANY_TXNS,
  { id: '10', label: '≥ 10', minTransactions24h: 10 },
  { id: '100', label: '≥ 100', minTransactions24h: 100 },
  { id: '1000', label: '≥ 1k', minTransactions24h: 1_000 },
] as const;

export function agePreset(id: string) {
  return AGE_PRESETS.find((item) => item.id === id) ?? ANY_AGE;
}

export function reservePreset(id: string) {
  return RESERVE_PRESETS.find((item) => item.id === id) ?? ANY_RESERVE;
}

export function volumePreset(id: string) {
  return VOLUME_PRESETS.find((item) => item.id === id) ?? ANY_VOLUME;
}

export function txnPreset(id: string) {
  return TXN_PRESETS.find((item) => item.id === id) ?? ANY_TXNS;
}
