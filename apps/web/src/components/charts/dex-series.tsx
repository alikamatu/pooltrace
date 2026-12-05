import { seriesOther, seriesSlots } from './chart-theme';

/** A DEX (or the folded "Other" group) as it appears in charts. */
export interface DexSeries {
  key: string;
  label: string;
  color: string;
  dexIds: string[];
}

/**
 * Assigns each DEX a fixed categorical slot by its position in `dexes`
 * (the API returns them sorted by id), so a DEX keeps its color in every
 * chart on the page. DEXs past the last slot fold into "Other".
 */
export function dexSeries(dexes: { dexId: string; dexName: string }[]): DexSeries[] {
  const named = dexes.slice(0, seriesSlots.length).map((d, i) => ({
    key: `dex_${i}`,
    label: d.dexName,
    color: seriesSlots[i]!,
    dexIds: [d.dexId],
  }));
  const rest = dexes.slice(seriesSlots.length);
  if (rest.length === 0) return named;
  return [
    ...named,
    { key: 'dex_other', label: `Other (${rest.length})`, color: seriesOther, dexIds: rest.map((d) => d.dexId) },
  ];
}

export function dexColor(series: DexSeries[], dexId: string): string {
  return series.find((s) => s.dexIds.includes(dexId))?.color ?? seriesOther;
}

export function SeriesLegend({ series }: { series: { key: string; label: string; color: string }[] }) {
  if (series.length < 2) return null;
  return (
    <ul className="flex flex-wrap gap-x-4 gap-y-1" aria-label="Legend">
      {series.map((s) => (
        <li key={s.key} className="flex items-center gap-1.5 text-[12px] text-ink-secondary">
          <span className="size-2.5 rounded-sm" style={{ background: s.color }} aria-hidden />
          {s.label}
        </li>
      ))}
    </ul>
  );
}
