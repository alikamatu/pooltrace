import type { CohortAnalyticsResponse, CohortDataStatus } from '@pooltrace/contracts';
import { formatCount, formatPercent, formatRateWithCount } from '../../lib/formatters';
import { ErrorNotice, KpiSkeleton } from '../ui/data-state';

export const DATA_STATUS_LABEL: Record<CohortDataStatus, string> = {
  sufficient: 'Sufficient sample',
  insufficient_sample: 'Insufficient sample',
  no_classifiable_pools: 'Nothing classifiable',
  no_eligible_pools: 'No pools this old yet',
};

/**
 * Headline 7d+ and 30d+ activity rates, each with the sample and interval it
 * rests on. A rate from an insufficient sample is shown, but marked as
 * indicative rather than a finding.
 */
export function CohortOverview({
  cohorts,
  loading,
  error,
  onRetry,
}: {
  cohorts: Array<{ label: string; description: string; data: CohortAnalyticsResponse | undefined }>;
  loading: boolean;
  error: string | null;
  onRetry: () => void;
}) {
  if (loading) return <KpiSkeleton count={cohorts.length} />;
  if (error) return <ErrorNotice title="Unable to load cohort analytics" detail={error} onRetry={onRetry} />;
  return (
    <div className="grid gap-3 md:grid-cols-2">
      {cohorts.map(({ label, description, data }) => (
        <CohortCard key={label} label={label} description={description} data={data} />
      ))}
    </div>
  );
}

function CohortCard({
  label,
  description,
  data,
}: {
  label: string;
  description: string;
  data: CohortAnalyticsResponse | undefined;
}) {
  const detail = data?.detail;
  const sufficient = data?.dataStatus === 'sufficient';
  const ci = detail?.activityRateCi95;
  return (
    <div className="card-elevated rounded-2xl px-5 py-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-[11px] font-semibold uppercase tracking-[0.06em] text-muted">{label}</p>
        {data ? (
          <span
            className={`rounded border px-1.5 text-[10px] font-medium ${
              sufficient ? 'border-border text-ink-secondary' : 'border-border text-muted'
            }`}
          >
            {DATA_STATUS_LABEL[data.dataStatus]}
          </span>
        ) : null}
      </div>
      <p
        className={`mt-2 font-mono text-[22px] font-medium leading-snug tracking-[-0.03em] tabular-nums ${
          sufficient ? 'text-accent' : 'text-ink-secondary'
        }`}
      >
        {formatRateWithCount(data?.activityRate, data?.activePools, data?.classifiablePools)}
      </p>
      <p className="mt-1.5 text-[12px] text-ink-secondary">
        {data
          ? `${formatCount(data.activePools)} active · ${formatCount(data.inactivePools)} inactive · ${formatCount(data.unclassifiablePools)} unclassifiable`
          : '—'}
      </p>
      <p className="mt-1 font-mono text-[12px] tabular-nums text-muted">
        {ci ? `95% CI ${formatPercent(ci.lowPct)}–${formatPercent(ci.highPct)}` : 'No interval'}
      </p>
      <p className="mt-2 text-[12px] leading-5 text-muted">
        {data ? `Pools aged ${description}.` : '—'}
        {detail?.ageDays ? ` Ages span ${detail.ageDays.min.toFixed(1)}–${detail.ageDays.max.toFixed(1)} days.` : ''}
        {data && !sufficient ? ' Treat this rate as indicative, not a finding.' : ''}
      </p>
    </div>
  );
}
