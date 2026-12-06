import Link from 'next/link';
import { Container } from '../../../components/marketing/container';
import {
  ActivityGateDiagram,
  LiquidityFlowDiagram,
  PipelineArchitectureDiagram,
} from '../../../components/marketing/diagrams';
import { Reveal, Stagger, StaggerItem } from '../../../components/marketing/motion';
import { ClosingBand, PageIntro } from '../../../components/marketing/page-intro';
import { marketingMeta } from '../../../lib/marketing-meta';

export const metadata = marketingMeta(
  'How It Works',
  'How PoolTrace uses the CoinGecko Onchain API to discover Solana pools, store liquidity events, and classify activity without treating missing data as zero.',
  '/how-it-works',
);

const ENDPOINTS = [
  ['Supported Networks', 'GET /onchain/networks'],
  ['DEXs On Solana', 'GET /onchain/networks/solana/dexes'],
  ['Pool Discovery & Filtering', 'GET /onchain/pools/megafilter'],
  ['Pool Details & Composition', 'GET /onchain/networks/solana/pools/{pool_address}'],
  ['Liquidity Add & Remove Events', 'GET /onchain/networks/solana/pools/{pool_address}/liquidity_events'],
  ['Pool OHLCV Candles', 'GET /onchain/networks/solana/pools/{pool_address}/ohlcv/{timeframe}'],
] as const;

const TOC = [
  ['#sources', 'Sources'],
  ['#pipeline', 'What Is Stored'],
  ['#classification', 'Classification'],
  ['#formulas', 'Formulas'],
  ['#limits', 'Limits'],
  ['#cadence', 'Cadence'],
] as const;

export default function HowItWorksPage() {
  return (
    <>
      <PageIntro
        eyebrow="How It Works"
        title="Observed Facts, Then A Rate."
        lede="PoolTrace never invents a reserve history. It stores what the CoinGecko Onchain API returned for Solana pools, then applies explicit rules that leave unknown values unknown."
      />

      <section className="pb-12 sm:pb-20">
        <Container>
          <Reveal>
            <PipelineArchitectureDiagram />
          </Reveal>
        </Container>
      </section>

      <Container className="grid gap-14 py-12 sm:py-20 lg:grid-cols-[200px_minmax(0,1fr)]">
        <nav className="hidden lg:block" aria-label="On this page">
          <ul className="sticky top-24 space-y-1 text-[13.5px]">
            {TOC.map(([href, label]) => (
              <li key={href}>
                <a
                  href={href}
                  className="block rounded-full px-3.5 py-2 font-medium text-muted transition-colors hover:bg-surface hover:text-ink"
                >
                  {label}
                </a>
              </li>
            ))}
          </ul>
        </nav>

        <article className="space-y-20">
          <section id="sources" className="scroll-mt-24">
            <Reveal>
              <p className="text-[12px] font-semibold tracking-[0.08em] text-accent uppercase">
                01 · Sources
              </p>
              <h2 className="mt-3 text-[2rem] font-semibold tracking-[-0.035em] text-ink sm:text-[2.6rem]">
                Where The Data Comes From
              </h2>
              <p className="mt-4 max-w-[66ch] text-[16px] leading-8 text-ink-secondary">
                CoinGecko&apos;s Onchain API is the data engine. Requests leave from a server-side
                client while the API key stays off the browser. Responses are Zod-validated before
                persistence, and raw payloads remain stored for full auditability.
              </p>
              <Stagger className="mt-8 grid gap-3 sm:grid-cols-2">
                {ENDPOINTS.map(([purpose, path]) => (
                  <StaggerItem key={path}>
                    <div className="card-surface rounded-2xl p-5">
                      <p className="text-[14.5px] font-semibold text-ink">{purpose}</p>
                      <code className="mt-1.5 block break-all font-mono text-[12px] text-muted">
                        {path}
                      </code>
                    </div>
                  </StaggerItem>
                ))}
              </Stagger>
              <p className="mt-6 max-w-[66ch] text-[14.5px] leading-7 text-muted">
                Solana enters as canonical pool addresses, DEX identifiers, token mints, and
                transaction hashes. Those hashes link to a public explorer while analytics stay
                grounded in persisted CoinGecko observations.
              </p>
            </Reveal>
          </section>

          <section id="pipeline" className="scroll-mt-24">
            <Reveal>
              <p className="text-[12px] font-semibold tracking-[0.08em] text-accent uppercase">
                02 · Storage Model
              </p>
              <h2 className="mt-3 text-[2rem] font-semibold tracking-[-0.035em] text-ink sm:text-[2.6rem]">
                What Gets Stored
              </h2>
              <Stagger className="mt-8 grid gap-4 sm:grid-cols-2">
                {[
                  [
                    'DEX Registry',
                    'PumpSwap and Meteora DAMM v2 are resolved dynamically from the Solana DEX list at runtime.',
                  ],
                  [
                    'Pools',
                    'Megafilter pages are upserted without dropping low-reserve pools from the initial cohort.',
                  ],
                  [
                    'Immutable Snapshots',
                    'Reserve, volume, price, and transaction counts append with a UTC observed_at and are never overwritten.',
                  ],
                  [
                    'Liquidity Events',
                    'Adds and removals are cursor-paginated and idempotently deduplicated. USD volume is an event-time flow, not TVL.',
                  ],
                  [
                    'Daily OHLCV',
                    'Candles capture USD price and traded volume and are never treated as a substitute for historical reserves.',
                  ],
                ].map(([title, body]) => (
                  <StaggerItem key={title}>
                    <div className="card-surface h-full rounded-2xl p-6">
                      <h3 className="text-[16px] font-semibold text-ink">{title}</h3>
                      <p className="mt-2 text-[14px] leading-6 text-ink-secondary">{body}</p>
                    </div>
                  </StaggerItem>
                ))}
              </Stagger>
            </Reveal>
          </section>

          <section id="classification" className="scroll-mt-24">
            <Reveal>
              <p className="text-[12px] font-semibold tracking-[0.08em] text-accent uppercase">
                03 · Classification
              </p>
              <h2 className="mt-3 text-[2rem] font-semibold tracking-[-0.035em] text-ink sm:text-[2.6rem]">
                When A Pool Counts As Active
              </h2>
              <p className="mt-4 max-w-[66ch] text-[16px] leading-8 text-ink-secondary">
                All three inputs must be present and all three gates must clear at once. If any
                input is missing or expired, the pool is marked unclassifiable and excluded from
                the denominator — never marked inactive and never coerced to zero.
              </p>
              <div className="mt-8">
                <ActivityGateDiagram />
              </div>
              <dl className="mt-6 grid gap-4 sm:grid-cols-3">
                {[
                  ['Reserve', '≥ $5,000'],
                  ['24h Volume', '≥ $1,000'],
                  ['24h Transactions', '≥ 10'],
                ].map(([label, value]) => (
                  <div key={label} className="rounded-2xl bg-surface p-5">
                    <dt className="text-[12px] font-medium text-muted">{label}</dt>
                    <dd className="mt-1.5 font-mono text-[22px] font-semibold text-ink tabular-nums">
                      {value}
                    </dd>
                  </div>
                ))}
              </dl>
            </Reveal>
          </section>

          <section id="formulas" className="scroll-mt-24">
            <Reveal>
              <p className="text-[12px] font-semibold tracking-[0.08em] text-accent uppercase">
                04 · Formulas
              </p>
              <h2 className="mt-3 text-[2rem] font-semibold tracking-[-0.035em] text-ink sm:text-[2.6rem]">
                Auditable Formulas
              </h2>
              <div className="mt-8 space-y-5">
                <Formula
                  title="Age-Based Activity"
                  code={`activity_rate_7d_plus  = (active pools aged >= 7 days  / classifiable pools aged >= 7 days)  * 100
activity_rate_30d_plus = (active pools aged >= 30 days / classifiable pools aged >= 30 days) * 100`}
                  note="Cross-sectional rates paired with classifiable sample denominators and 95% Wilson intervals."
                />
                <Formula
                  title="Liquidity Event Flow"
                  code={`gross_adds_usd        = SUM(effective_usd WHERE kind = 'add')
gross_removals_usd    = SUM(effective_usd WHERE kind = 'remove')
net_lp_event_flow_usd = gross_adds_usd - gross_removals_usd`}
                  note="An event-time flow at price-checked USD — never presented as current TVL or historical reserve delta."
                />
              </div>
              <div className="mt-8">
                <LiquidityFlowDiagram />
              </div>
            </Reveal>
          </section>

          <section id="limits" className="scroll-mt-24">
            <Reveal>
              <p className="text-[12px] font-semibold tracking-[0.08em] text-accent uppercase">
                05 · Scope Limits
              </p>
              <h2 className="mt-3 text-[2rem] font-semibold tracking-[-0.035em] text-ink sm:text-[2.6rem]">
                What This Will Not Claim
              </h2>
              <div className="mt-6 grid gap-4 sm:grid-cols-2">
                {[
                  'Liquidity events are not claimed for every Solana DEX. Initial validated coverage targets PumpSwap and Meteora DAMM v2.',
                  'Event history starts from May 2026. Earlier pools are left out of launch-window flow calculations.',
                  'Snapshots begin when PoolTrace starts observing. There is never a retrofitted reserve curve.',
                  'DEX comparisons use identical age windows, thresholds, currency, and coverage rules with explicit sample sizes.',
                ].map((limit) => (
                  <div key={limit} className="rounded-2xl bg-surface p-6 text-[14.5px] leading-7 text-ink-secondary">
                    {limit}
                  </div>
                ))}
              </div>
            </Reveal>
          </section>

          <section id="cadence" className="scroll-mt-24">
            <Reveal>
              <p className="text-[12px] font-semibold tracking-[0.08em] text-accent uppercase">
                06 · Refresh Cadence
              </p>
              <h2 className="mt-3 text-[2rem] font-semibold tracking-[-0.035em] text-ink sm:text-[2.6rem]">
                How Often It Refreshes
              </h2>
              <p className="mt-4 max-w-[66ch] text-[16px] leading-8 text-ink-secondary">
                Scheduled jobs persist observations into PostgreSQL and track per-feed freshness
                statuses (Fresh, Stale, or Unavailable).
              </p>
              <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                {[
                  ['Pool Discovery', '15 min'],
                  ['Snapshots', '120 min'],
                  ['Liquidity Events', '360 min'],
                  ['Analytics Summary', '120 min'],
                ].map(([job, interval]) => (
                  <div key={job} className="rounded-2xl bg-surface p-5">
                    <p className="text-[13px] font-medium text-muted">{job}</p>
                    <p className="mt-1.5 font-mono text-[22px] font-semibold text-ink">{interval}</p>
                  </div>
                ))}
              </div>
              <p className="mt-8 max-w-[66ch] text-[15px] leading-7 text-ink-secondary">
                Live thresholds, formulas, and attribution served by the running API appear on the{' '}
                <Link
                  href="/app/methodology"
                  className="font-medium text-accent underline-offset-4 hover:underline"
                >
                  Live Methodology Screen
                </Link>
                . Market data is powered by the{' '}
                <a
                  href="https://www.coingecko.com/en/api"
                  target="_blank"
                  rel="noreferrer"
                  className="font-medium text-ink underline-offset-4 hover:underline"
                >
                  CoinGecko API
                </a>
                .
              </p>
            </Reveal>
          </section>
        </article>
      </Container>

      <ClosingBand
        title="See The Gates Applied To A Sample Book."
        body="The preview classifies six fictional rows with the real classification rules, so you can watch passes, misses, and missing inputs interactively."
        primary={{ href: '/preview', label: 'Open The Preview' }}
        secondary={{ href: '/app/methodology', label: 'Live Methodology' }}
      />
    </>
  );
}

function Formula({ title, code, note }: { title: string; code: string; note: string }) {
  return (
    <div className="rounded-3xl bg-surface p-6 sm:p-7">
      <h3 className="text-[16px] font-semibold text-ink">{title}</h3>
      <pre className="mt-3 overflow-x-auto rounded-2xl bg-surface-raised px-4 py-4 font-mono text-[12px] leading-6 text-ink shadow-card">
        {code}
      </pre>
      <p className="mt-3 text-[13.5px] leading-6 text-muted">{note}</p>
    </div>
  );
}
