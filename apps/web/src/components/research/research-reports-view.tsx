'use client';

import { BookmarkCheck, Check, Download, Printer, Share2, Trash2 } from 'lucide-react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import {
  useCohortsQuery,
  useDataReadinessQuery,
  useDexComparisonQuery,
  useLiquidityFlowQuery,
  useMarketActivityQuery,
  useMethodologyQuery,
  useOverviewQuery,
} from '../../hooks/use-pooltrace-queries';
import {
  formatCount,
  formatRateWithCount,
  formatUsd,
  formatUsdCompact,
  formatUtcTimestamp,
} from '../../lib/formatters';
import { DexComparison } from '../analytics/dex-comparison';
import { dexSeries } from '../charts/dex-series';
import { LpFlowChart } from '../charts/lp-flow-chart';
import { PoolCreationChart } from '../charts/pool-creation-chart';
import { Panel, TableSkeleton } from '../ui/data-state';
import { FilterChip, FilterGroup } from '../ui/filter-chip';
import { PageHeader } from '../ui/page-header';

const NETWORK = 'solana';
const STORAGE_KEY = 'pooltrace.savedReports.v1';

interface ReportTemplate {
  id: string;
  title: string;
  subtitle: string;
  defaultDays: '7' | '30' | '90';
  defaultDex: '' | 'pumpswap' | 'meteora-damm-v2';
  defaultSections: { cohorts: boolean; dexComparison: boolean; lpFlow: boolean; creation: boolean };
  starterNote: string;
}

const TEMPLATES: ReportTemplate[] = [
  {
    id: 'weekly-solana',
    title: 'Weekly Solana Liquidity Report',
    subtitle: 'Cross-sectional activity rates, recent launches, and event-time LP flows.',
    defaultDays: '7',
    defaultDex: '',
    defaultSections: { cohorts: true, dexComparison: true, lpFlow: true, creation: true },
    starterNote:
      'Summarize weekly launch volume, active pool rate against classifiable pools, and net LP flows observed across supported DEXs.',
  },
  {
    id: 'pumpswap-vs-meteora',
    title: 'PumpSwap vs Meteora Comparison',
    subtitle: 'Controlled DEX comparison with explicit sample sizes and pairwise verdicts.',
    defaultDays: '30',
    defaultDex: '',
    defaultSections: { cohorts: true, dexComparison: true, lpFlow: true, creation: false },
    starterNote:
      'Compare activity rates, median reserves, median 24h volume, and LP-event coverage between PumpSwap and Meteora DAMM v2.',
  },
  {
    id: 'new-pools',
    title: 'Newly Created Pool Analysis',
    subtitle: 'Discovery cohorts and early trading behavior across recently launched pools.',
    defaultDays: '30',
    defaultDex: '',
    defaultSections: { cohorts: true, dexComparison: false, lpFlow: false, creation: true },
    starterNote:
      'Track newly created pool counts per DEX and note how discovery windows shape the observed age distribution.',
  },
  {
    id: 'lp-removals',
    title: 'Liquidity Removal Investigation',
    subtitle: 'Event-time LP additions vs removals across covered pools, separated from TVL.',
    defaultDays: '30',
    defaultDex: '',
    defaultSections: { cohorts: false, dexComparison: true, lpFlow: true, creation: false },
    starterNote:
      'Examine net liquidity outflows and distinguish verified event-time LP removals from token price depreciation.',
  },
  {
    id: '30d-activity',
    title: '30-Day Pool Activity Review',
    subtitle: 'Matured 7d+ and 30d+ cohort activity rates with sample-adequacy notes.',
    defaultDays: '90',
    defaultDex: '',
    defaultSections: { cohorts: true, dexComparison: true, lpFlow: false, creation: true },
    starterNote:
      'Evaluate how 7d+ and 30d+ cohorts perform against the active thresholds, noting unclassifiable pools and sample sizes.',
  },
];

interface SavedReport {
  id: string;
  savedAt: string;
  templateId: string;
  title: string;
  dex: string;
  days: string;
  note: string;
}

export function ResearchReportsView() {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();

  const initialTemplate =
    TEMPLATES.find((t) => t.id === params.get('template')) ?? TEMPLATES[0]!;
  const [templateId, setTemplateId] = useState(initialTemplate.id);
  const [title, setTitle] = useState(params.get('title') ?? initialTemplate.title);
  const [dex, setDex] = useState(params.get('dex') ?? initialTemplate.defaultDex);
  const [days, setDays] = useState<'7' | '30' | '90'>(
    params.get('days') === '7' || params.get('days') === '30' || params.get('days') === '90'
      ? (params.get('days') as '7' | '30' | '90')
      : initialTemplate.defaultDays,
  );
  const [sections, setSections] = useState(initialTemplate.defaultSections);
  const [note, setNote] = useState(params.get('note') ?? initialTemplate.starterNote);
  const [copied, setCopied] = useState(false);
  const [savedReports, setSavedReports] = useState<SavedReport[]>([]);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) setSavedReports(JSON.parse(raw) as SavedReport[]);
    } catch {
      // Ignore storage restrictions
    }
  }, []);

  const overview = useOverviewQuery(NETWORK);
  const cohort7d = useCohortsQuery({ age: '7d', dex: dex || undefined, network: NETWORK });
  const cohort30d = useCohortsQuery({ age: '30d', dex: dex || undefined, network: NETWORK });
  const comparison = useDexComparisonQuery(NETWORK);
  const market = useMarketActivityQuery(NETWORK, Number(days));
  const flows = useLiquidityFlowQuery(NETWORK, dex || undefined);
  const readiness = useDataReadinessQuery(NETWORK);
  const methodology = useMethodologyQuery();

  const series = dexSeries(market.data?.dexes ?? []);
  const observedFlow = flows.data?.aggregates.find(
    (a) => a.window === 'observed' && (dex ? a.dexId === dex : a.dexId === null),
  );

  function selectTemplate(tpl: ReportTemplate) {
    setTemplateId(tpl.id);
    setTitle(tpl.title);
    setDex(tpl.defaultDex);
    setDays(tpl.defaultDays);
    setSections(tpl.defaultSections);
    setNote(tpl.starterNote);
  }

  function buildShareUrl(): string {
    const sp = new URLSearchParams();
    sp.set('template', templateId);
    if (dex) sp.set('dex', dex);
    sp.set('days', days);
    if (title.trim()) sp.set('title', title.trim());
    if (note.trim()) sp.set('note', note.trim().slice(0, 400));
    const query = sp.toString();
    router.replace(`${pathname}?${query}`, { scroll: false });
    return `${window.location.origin}${pathname}?${query}`;
  }

  async function handleCopyShare() {
    const url = buildShareUrl();
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Ignore clipboard failure
    }
  }

  function handleSaveReport() {
    const entry: SavedReport = {
      id: `${Date.now()}`,
      savedAt: new Date().toISOString(),
      templateId,
      title: title.trim() || 'Untitled Report',
      dex,
      days,
      note,
    };
    const next = [entry, ...savedReports].slice(0, 12);
    setSavedReports(next);
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Ignore storage error
    }
  }

  function handleDeleteSaved(id: string) {
    const next = savedReports.filter((r) => r.id !== id);
    setSavedReports(next);
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Ignore storage error
    }
  }

  function handleExportCsv() {
    const lines = [
      'section,metric,value,sample_or_notes',
      `overview,observation_utc,${overview.data?.asOf ?? ''},Live PoolTrace API`,
      `overview,tracked_pools,${overview.data?.trackedPools ?? ''},Solana`,
      `overview,active_pools,${overview.data?.activePools ?? ''},Active`,
      `overview,classifiable_pools,${overview.data?.classifiablePools ?? ''},Denominator`,
      `overview,unclassifiable_pools,${overview.data?.unclassifiablePools ?? ''},Excluded from denominator`,
      `overview,activity_rate_pct,${overview.data?.activity.activityRate ?? ''},Active / Classifiable * 100`,
      `overview,observed_reserves_usd,${overview.data?.observedReserveTotalUsd ?? ''},Latest snapshots`,
      `cohort_7d,activity_rate_pct,${cohort7d.data?.activityRate ?? ''},${cohort7d.data?.activePools ?? 0}/${cohort7d.data?.classifiablePools ?? 0} pools`,
      `cohort_30d,activity_rate_pct,${cohort30d.data?.activityRate ?? ''},${cohort30d.data?.activePools ?? 0}/${cohort30d.data?.classifiablePools ?? 0} pools`,
      `lp_flow,gross_adds_usd,${observedFlow?.totals.adds.usd ?? ''},${observedFlow?.coveredPools ?? 0} covered pools`,
      `lp_flow,gross_removals_usd,${observedFlow?.totals.removes.usd ?? ''},${observedFlow?.coveredPools ?? 0} covered pools`,
      `lp_flow,net_lp_flow_usd,${observedFlow?.totals.netUsd ?? ''},Event-time USD`,
    ];
    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `pooltrace-report-${templateId}-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Research Reports"
        description="Assemble reproducible Solana liquidity reports directly from live PoolTrace observations, complete with observation dates, sample sizes, exclusions, and CoinGecko attribution."
        meta={
          <div className="flex flex-wrap gap-2 print:hidden">
            <button
              type="button"
              onClick={handleSaveReport}
              className="inline-flex h-8 items-center gap-1.5 rounded-full bg-surface-raised px-3.5 text-[12px] font-medium text-ink shadow-card hover:bg-surface"
            >
              <BookmarkCheck className="size-3.5 text-accent" aria-hidden="true" />
              Save Report
            </button>
            <button
              type="button"
              onClick={() => void handleCopyShare()}
              className="inline-flex h-8 items-center gap-1.5 rounded-full bg-surface-raised px-3.5 text-[12px] font-medium text-ink shadow-card hover:bg-surface"
            >
              {copied ? <Check className="size-3.5 text-success" /> : <Share2 className="size-3.5" />}
              {copied ? 'Link Copied' : 'Share Link'}
            </button>
            <button
              type="button"
              onClick={handleExportCsv}
              className="inline-flex h-8 items-center gap-1.5 rounded-full bg-surface-raised px-3.5 text-[12px] font-medium text-ink shadow-card hover:bg-surface"
            >
              <Download className="size-3.5" aria-hidden="true" />
              Export CSV
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex h-8 items-center gap-1.5 rounded-full bg-accent px-3.5 text-[12px] font-medium text-on-accent hover:bg-accent-hover"
            >
              <Printer className="size-3.5" aria-hidden="true" />
              Print / PDF
            </button>
          </div>
        }
      />

      {/* Template Picker */}
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5 print:hidden">
        {TEMPLATES.map((tpl) => {
          const active = tpl.id === templateId;
          return (
            <button
              key={tpl.id}
              type="button"
              onClick={() => selectTemplate(tpl)}
              className={`rounded-2xl p-4 text-left transition-all ${
                active
                  ? 'bg-accent-soft text-accent shadow-card'
                  : 'bg-surface-raised text-ink shadow-card hover:-translate-y-0.5'
              }`}
            >
              <p className="text-[13.5px] font-semibold">{tpl.title}</p>
              <p className={`mt-1 text-[12px] leading-5 ${active ? 'text-ink-secondary' : 'text-muted'}`}>
                {tpl.subtitle}
              </p>
            </button>
          );
        })}
      </div>

      {/* Report Configuration */}
      <div className="space-y-4 rounded-2xl bg-surface-raised p-5 shadow-card print:hidden">
        <div className="grid gap-4 lg:grid-cols-2">
          <div>
            <label htmlFor="report-title" className="block text-[11px] font-semibold uppercase tracking-[0.06em] text-muted">
              Report Title
            </label>
            <input
              id="report-title"
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="mt-1.5 h-10 w-full rounded-xl bg-surface px-3.5 text-[14px] font-medium text-ink"
            />
          </div>
          <div className="flex flex-wrap gap-6">
            <FilterGroup label="DEX Scope">
              {[
                { value: '', label: 'All DEXs' },
                { value: 'pumpswap', label: 'PumpSwap' },
                { value: 'meteora-damm-v2', label: 'Meteora DAMM v2' },
              ].map((opt) => (
                <FilterChip key={opt.label} active={dex === opt.value} onClick={() => setDex(opt.value)}>
                  {opt.label}
                </FilterChip>
              ))}
            </FilterGroup>
            <FilterGroup label="Window">
              {(['7', '30', '90'] as const).map((w) => (
                <FilterChip key={w} active={days === w} onClick={() => setDays(w)}>
                  {w}D
                </FilterChip>
              ))}
            </FilterGroup>
          </div>
        </div>

        <div className="flex flex-wrap gap-4 text-[12.5px] text-ink-secondary">
          {(
            [
              ['cohorts', 'Cohort Activity'],
              ['dexComparison', 'DEX Comparison'],
              ['lpFlow', 'LP Event Flows'],
              ['creation', 'Creation Trends'],
            ] as const
          ).map(([key, label]) => (
            <label key={key} className="inline-flex cursor-pointer items-center gap-2">
              <input
                type="checkbox"
                checked={sections[key]}
                onChange={(e) => setSections((prev) => ({ ...prev, [key]: e.target.checked }))}
                className="accent-accent"
              />
              {label}
            </label>
          ))}
        </div>

        <div>
          <label htmlFor="report-note" className="block text-[11px] font-semibold uppercase tracking-[0.06em] text-muted">
            Written Interpretation
          </label>
          <textarea
            id="report-note"
            rows={3}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            className="mt-1.5 w-full rounded-xl bg-surface p-3.5 text-[13.5px] leading-6 text-ink"
          />
        </div>
      </div>

      {/* Rendered Reproducible Research Brief */}
      <article className="space-y-6 rounded-3xl bg-surface-raised p-6 shadow-card sm:p-8">
        <header className="space-y-2 border-b border-border/60 pb-5">
          <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-accent">
            PoolTrace Research Brief · Solana
          </p>
          <h2 className="text-[26px] font-semibold tracking-[-0.03em] text-ink sm:text-[32px]">
            {title || 'Untitled Research Report'}
          </h2>
          <p className="font-mono text-[12px] text-muted">
            Observation Date: {formatUtcTimestamp(overview.data?.asOf)} · Scope:{' '}
            {dex || 'All Tracked DEXs'} · Window: {days}D · Sample:{' '}
            {formatCount(overview.data?.trackedPools)} tracked pools (
            {formatCount(overview.data?.classifiablePools)} classifiable,{' '}
            {formatCount(overview.data?.unclassifiablePools)} unclassifiable)
          </p>
        </header>

        {note.trim() ? (
          <section className="rounded-2xl bg-surface p-5">
            <h3 className="text-[12px] font-semibold uppercase tracking-[0.06em] text-muted">
              Analyst Interpretation
            </h3>
            <p className="mt-2 whitespace-pre-wrap text-[14.5px] leading-7 text-ink-secondary">
              {note}
            </p>
          </section>
        ) : null}

        {/* Key Snapshot Figures */}
        {overview.data ? (
          <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <BriefMetric
              label="Active Pool Rate"
              value={formatRateWithCount(
                overview.data.activity.activityRate,
                overview.data.activePools,
                overview.data.classifiablePools,
              )}
            />
            <BriefMetric
              label="7d+ Cohort Rate"
              value={formatRateWithCount(
                cohort7d.data?.activityRate,
                cohort7d.data?.activePools,
                cohort7d.data?.classifiablePools,
              )}
            />
            <BriefMetric
              label="Observed Reserves"
              value={formatUsdCompact(overview.data.observedReserveTotalUsd)}
              sub={formatUsd(overview.data.observedReserveTotalUsd)}
            />
            <BriefMetric
              label="Observed Net LP Flow"
              value={formatUsdCompact(observedFlow?.totals.netUsd)}
              sub={`${formatCount(observedFlow?.coveredPools)} covered pools`}
            />
          </dl>
        ) : (
          <TableSkeleton rows={3} />
        )}

        {sections.cohorts && (cohort7d.data || cohort30d.data) ? (
          <section className="space-y-2">
            <h3 className="text-[16px] font-semibold text-ink">Cohort Summary</h3>
            <div className="grid gap-3 sm:grid-cols-2">
              {[
                { label: '7d+ Cohort', data: cohort7d.data },
                { label: '30d+ Cohort', data: cohort30d.data },
              ].map(({ label, data }) => (
                <div key={label} className="rounded-2xl bg-surface p-4 text-[13px]">
                  <p className="text-[11px] font-semibold uppercase tracking-[0.06em] text-muted">
                    {label}
                  </p>
                  <p className="mt-1 font-mono text-[18px] font-semibold text-ink">
                    {formatRateWithCount(data?.activityRate, data?.activePools, data?.classifiablePools)}
                  </p>
                  <p className="mt-1 text-[12px] text-muted">
                    {data
                      ? `${formatCount(data.activePools)} active · ${formatCount(data.inactivePools)} inactive · ${formatCount(data.unclassifiablePools)} unclassifiable`
                      : '—'}
                  </p>
                </div>
              ))}
            </div>
          </section>
        ) : null}

        {sections.dexComparison && comparison.data ? (
          <section className="space-y-3">
            <h3 className="text-[16px] font-semibold text-ink">DEX Comparison</h3>
            <DexComparison data={comparison.data} series={series} />
          </section>
        ) : null}

        {sections.lpFlow && market.data && market.data.lpFlow.coveredPools > 0 ? (
          <section className="space-y-3">
            <h3 className="text-[16px] font-semibold text-ink">Observed LP Event Flows ({days}D)</h3>
            <LpFlowChart
              days={market.data.lpFlow.buckets.map((b) => ({
                ...b,
                unvalued: b.unpricedOrExcludedEvents,
              }))}
            />
          </section>
        ) : null}

        {sections.creation && market.data && market.data.poolCreation.poolsInWindow > 0 ? (
          <section className="space-y-3">
            <h3 className="text-[16px] font-semibold text-ink">Pool Creation Cohorts ({days}D)</h3>
            <PoolCreationChart data={market.data} series={series} />
          </section>
        ) : null}

        {/* Mandatory Provenance, Exclusions & Definitions */}
        <footer className="space-y-2 border-t border-border/60 pt-5 text-[12px] leading-6 text-muted">
          <p>
            <strong className="text-ink-secondary">Definitions:</strong> Active requires Reserve ≥{' '}
            {formatUsd(methodology.data?.thresholds.reserveUsd ?? 5000)}, 24h Volume ≥{' '}
            {formatUsd(methodology.data?.thresholds.volume24hUsd ?? 1000)}, and 24h Transactions ≥{' '}
            {formatCount(methodology.data?.thresholds.transactions24h ?? 10)}. Unclassifiable pools
            are excluded from denominators rather than treated as zero.
          </p>
          {readiness.data && readiness.data.warnings.length > 0 ? (
            <p>
              <strong className="text-ink-secondary">Dataset Exclusions &amp; Caveats:</strong>{' '}
              {readiness.data.warnings
                .slice(0, 3)
                .map((w) => w.message)
                .join(' ')}
            </p>
          ) : null}
          <p>
            <strong className="text-ink-secondary">Data Source:</strong>{' '}
            {methodology.data?.attribution.statement ?? 'Market data by CoinGecko.'} Research only
            — not investment advice.
          </p>
        </footer>
      </article>

      {/* Saved Reports List */}
      {savedReports.length > 0 ? (
        <Panel
          title="Saved Reports"
          description="Saved in this browser for quick reopening."
          bleed
        >
          <ul className="divide-y divide-border/60">
            {savedReports.map((rep) => (
              <li key={rep.id} className="flex items-center justify-between gap-3 px-5 py-3">
                <button
                  type="button"
                  onClick={() => {
                    setTemplateId(rep.templateId);
                    setTitle(rep.title);
                    setDex(rep.dex);
                    setDays((rep.days === '7' || rep.days === '90' ? rep.days : '30') as '7' | '30' | '90');
                    setNote(rep.note);
                  }}
                  className="min-w-0 flex-1 text-left"
                >
                  <p className="truncate text-[13.5px] font-medium text-ink">{rep.title}</p>
                  <p className="text-[11.5px] text-muted">
                    Saved {formatUtcTimestamp(rep.savedAt)} · {rep.dex || 'All DEXs'} · {rep.days}D
                  </p>
                </button>
                <button
                  type="button"
                  onClick={() => handleDeleteSaved(rep.id)}
                  aria-label={`Delete ${rep.title}`}
                  className="rounded-full p-2 text-muted hover:bg-surface hover:text-danger"
                >
                  <Trash2 className="size-3.5" aria-hidden="true" />
                </button>
              </li>
            ))}
          </ul>
        </Panel>
      ) : null}
    </div>
  );
}

function BriefMetric({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="rounded-2xl bg-surface p-4">
      <dt className="text-[11px] font-semibold uppercase tracking-[0.06em] text-muted">{label}</dt>
      <dd className="mt-1 font-mono text-[15px] font-semibold text-ink tabular-nums">{value}</dd>
      {sub ? <dd className="mt-0.5 text-[11px] text-muted">{sub}</dd> : null}
    </div>
  );
}
