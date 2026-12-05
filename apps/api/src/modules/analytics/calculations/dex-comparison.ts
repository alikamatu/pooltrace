import type { CohortCell, DexComparisonItem, DexPairComparison } from '@pooltrace/contracts';
import { compareRates, MIN_SAMPLE_SIZE } from './cohorts';

const COMPARISON_SCOPES: Array<DexPairComparison['scope']> = ['allPools', '7dPlus', '30dPlus', '7to30d'];

/** Pairwise activity-rate comparisons between DEXs that serve LP events. */
export function pairwiseComparisons(items: DexComparisonItem[]): DexPairComparison[] {
  const eventDexes = items.filter((i) => i.supportsLiquidityEvents && i.totalPools > 0);
  const out: DexPairComparison[] = [];
  for (let i = 0; i < eventDexes.length; i += 1) {
    for (let j = i + 1; j < eventDexes.length; j += 1) {
      const a = eventDexes[i]!;
      const b = eventDexes[j]!;
      for (const scope of COMPARISON_SCOPES) {
        const pick = (x: DexComparisonItem): { active: number; n: number; rate: number | null } => {
          if (scope === 'allPools') return { active: x.activePools, n: x.sampleSize, rate: x.activityRate };
          const c = x.cohorts.find((cc: CohortCell) => cc.cohort === scope)!;
          return { active: c.activePools, n: c.sampleSize, rate: c.activityRatePct };
        };
        const pa = pick(a);
        const pb = pick(b);
        const cmp = compareRates(pa.active, pa.n, pb.active, pb.n);
        out.push({
          dexA: a.dexId,
          dexB: b.dexId,
          scope,
          rateAPct: pa.rate,
          rateBPct: pb.rate,
          sampleSizeA: pa.n,
          sampleSizeB: pb.n,
          differencePct: cmp.differencePct,
          differenceCi95: cmp.differenceCi95,
          verdict: cmp.verdict,
          summary: comparisonSummary(a.dexId, b.dexId, scope, pa, pb, cmp),
        });
      }
    }
  }
  return out;
}

function comparisonSummary(
  a: string,
  b: string,
  scope: DexPairComparison['scope'],
  pa: { n: number; rate: number | null },
  pb: { n: number; rate: number | null },
  cmp: ReturnType<typeof compareRates>,
): string {
  const label = scope === 'allPools' ? 'all tracked pools' : `the ${scope} cohort`;
  const rates = `${a} ${pa.rate ?? '—'}% (n=${pa.n}) vs ${b} ${pb.rate ?? '—'}% (n=${pb.n})`;
  const ci = cmp.differenceCi95 ? `; difference ${cmp.differencePct} pp, 95% CI ${cmp.differenceCi95.lowPct} to ${cmp.differenceCi95.highPct} pp` : '';
  switch (cmp.verdict) {
    case 'a_higher':
      return `In ${label}, ${a} has the higher activity rate: ${rates}${ci}.`;
    case 'b_higher':
      return `In ${label}, ${b} has the higher activity rate: ${rates}${ci}.`;
    case 'no_clear_difference':
      return `In ${label}, no clear difference: ${rates}${ci}.`;
    default:
      return `In ${label}, not enough classifiable pools to compare (need ${MIN_SAMPLE_SIZE} each): ${rates}${ci}.`;
  }
}
