import { ArrowUpRight } from 'lucide-react';
import Link from 'next/link';
import { Container } from '../../../components/marketing/container';
import { ActivityGateDiagram } from '../../../components/marketing/diagrams';
import { Reveal, Stagger, StaggerItem } from '../../../components/marketing/motion';
import { ClosingBand, PageIntro } from '../../../components/marketing/page-intro';
import { ScreenMock } from '../../../components/marketing/screen-mock';
import { marketingMeta } from '../../../lib/marketing-meta';

export const metadata = marketingMeta(
  'Product',
  'Overview, pool explorer, pool detail, analytics, and methodology. What each PoolTrace screen shows, and what it refuses to infer.',
  '/product',
);

const SCREENS = [
  {
    eyebrow: 'Overview',
    title: 'The Market, As Currently Observed',
    body: 'Tracked pools, how many can be classified, 7-day and 30-day activity rates, the sum of observed reserves, and net LP event flow. Freshness sits next to the numbers. Empty fields stay an em dash until a sync has landed.',
    points: [
      'Activity rates are cross-sectional, not survival curves.',
      'Observed reserves are the latest snapshots, not market-wide TVL.',
      'Net flow appears only after liquidity events have been stored.',
    ],
    href: '/app',
    cta: 'Open Overview',
    variant: 'overview',
  },
  {
    eyebrow: 'Pool Explorer',
    title: 'A Screener With The Holes Left In',
    body: 'Server-side search, DEX, status, age, reserve, and volume filters. Sortable columns with shareable URLs. Unknown reserves render as an em dash rather than a zero that would distort a sort.',
    points: [
      'Status is active, inactive, or unclassifiable.',
      'PumpSwap and Meteora DAMM v2 are the event-covered DEXs.',
      'Other discovered DEXs stay labeled as a different coverage set.',
    ],
    href: '/app/pools',
    cta: 'Open Pool Explorer',
    variant: 'pools',
  },
  {
    eyebrow: 'Pool Detail',
    title: 'One Pool, With A Way To Check It',
    body: 'Identity, token mints, current metrics, an OHLCV chart, snapshot history, and liquidity events. Transaction hashes link directly to a public Solana explorer.',
    points: [
      'OHLCV is price and trading volume only.',
      'LP events are the add and remove record, not a reserve reconstruction.',
      'The pool address is the Solana pool address CoinGecko returned.',
    ],
    href: '/app/pools',
    cta: 'Browse Pools',
    variant: 'detail',
  },
  {
    eyebrow: 'Analytics',
    title: 'Cohorts You Can Audit',
    body: 'Age-based activity, creation cohorts, LP event flows, and a DEX comparison that uses the same windows, thresholds, and currency. Every comparison shows the sample size and how many pools could not be classified.',
    points: [
      '7d+ and 30d+ rates share one definition of active.',
      'First-week and first-month flows require a complete event window.',
      'A DEX without event coverage is never graphed as if it had it.',
    ],
    href: '/app/analytics',
    cta: 'Open Analytics',
    variant: 'analytics',
  },
  {
    eyebrow: 'Methodology',
    title: 'The Definitions Travel With The Figures',
    body: 'The in-app methodology page reads thresholds, formulas, supported DEXs, refresh cadence, and the CoinGecko attribution directly from the running API.',
    points: [
      'Defaults are reserve ≥ $5,000, 24h volume ≥ $1,000, and 24h transactions ≥ 10.',
      'The API can serve different thresholds. The page displays those live.',
      'Coverage notes stay visible on the page, never hidden in fine print.',
    ],
    href: '/app/methodology',
    cta: 'Open Methodology',
    variant: 'overview',
  },
] as const;

const PERSONAS = [
  {
    role: 'Crypto Researcher',
    job: 'Study pool activity and launch cohorts',
    value: 'Comparable cohort metrics with explicit classifiable denominators',
  },
  {
    role: 'DEX Trader',
    job: 'Inspect pool health and liquidity quickly',
    value: 'Current state, OHLCV history, and LP events in one calm view',
  },
  {
    role: 'Market Analyst',
    job: 'Compare DEXs under identical rules',
    value: 'Shared filters, statistical intervals, and an auditable methodology',
  },
  {
    role: 'Ecosystem Participant',
    job: 'Track how Solana pools launch and evolve',
    value: 'Discoverable pools, verified token mints, and deduplicated LP flows',
  },
] as const;

export default function ProductPage() {
  return (
    <>
      <PageIntro
        eyebrow="Product"
        title="Five Screens For One Research Question."
        lede="PoolTrace is a reading room for Solana liquidity, not a trading terminal. Each screen shows an observation or a rate derived from observations, and states plainly when an input is missing."
      />
      {SCREENS.map((screen, index) => (
        <section key={screen.eyebrow} className="py-20 sm:py-28">
          <Container
            className={`grid items-center gap-12 lg:grid-cols-2 ${
              index % 2 === 1 ? 'lg:[&>*:first-child]:order-2' : ''
            }`}
          >
            <Reveal>
              <p className="text-[12px] font-semibold tracking-[0.08em] text-accent uppercase">
                {screen.eyebrow}
              </p>
              <h2 className="mt-4 text-balance text-[2.1rem] font-semibold leading-[1.04] tracking-[-0.04em] text-ink sm:text-[2.85rem]">
                {screen.title}
              </h2>
              <p className="mt-4 text-[16px] leading-8 text-ink-secondary">{screen.body}</p>
              <ul className="mt-5 space-y-2.5 text-[14.5px] leading-6 text-ink-secondary">
                {screen.points.map((point) => (
                  <li key={point} className="flex gap-3">
                    <span className="mt-2 size-2 shrink-0 rounded-full bg-accent" aria-hidden="true" />
                    <span>{point}</span>
                  </li>
                ))}
              </ul>
              <div className="mt-7">
                <Link
                  href={screen.href}
                  className="group inline-flex items-center gap-1.5 rounded-full bg-surface px-5 py-2.5 text-[14px] font-medium text-ink transition-all duration-200 hover:-translate-y-0.5 hover:bg-surface-tint"
                >
                  <span>{screen.cta}</span>
                  <ArrowUpRight
                    className="size-4 text-accent transition-transform duration-200 group-hover:translate-x-0.5 group-hover:-translate-y-0.5"
                    aria-hidden="true"
                  />
                </Link>
              </div>
            </Reveal>
            <Reveal delay={0.08}>
              {screen.eyebrow === 'Methodology' ? (
                <MethodologyCard />
              ) : (
                <ScreenMock variant={screen.variant} />
              )}
            </Reveal>
          </Container>
        </section>
      ))}

      <section className="py-20 sm:py-28">
        <Container>
          <Reveal>
            <p className="text-[12px] font-semibold tracking-[0.08em] text-accent uppercase">
              Classification Logic
            </p>
            <h2 className="mt-4 max-w-[18ch] text-balance text-[2.25rem] font-semibold leading-[1.03] tracking-[-0.04em] text-ink sm:text-[3.25rem]">
              Three Gates. Zero Assumptions.
            </h2>
          </Reveal>
          <Reveal delay={0.08} className="mt-10">
            <ActivityGateDiagram />
          </Reveal>
        </Container>
      </section>

      <section className="py-20 sm:py-28">
        <Container>
          <Reveal>
            <p className="text-[12px] font-semibold tracking-[0.08em] text-accent uppercase">
              Built For
            </p>
            <h2 className="mt-4 text-balance text-[2.25rem] font-semibold leading-[1.03] tracking-[-0.04em] text-ink sm:text-[3.25rem]">
              Who Uses PoolTrace.
            </h2>
          </Reveal>
          <Stagger className="mt-12 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {PERSONAS.map((persona) => (
              <StaggerItem key={persona.role}>
                <article className="card-surface flex h-full flex-col rounded-3xl p-7">
                  <h3 className="text-[18px] font-semibold tracking-[-0.02em] text-ink">
                    {persona.role}
                  </h3>
                  <p className="mt-2 text-[13.5px] font-medium text-muted">{persona.job}</p>
                  <p className="mt-4 text-[14.5px] leading-6 text-ink-secondary">{persona.value}</p>
                </article>
              </StaggerItem>
            ))}
          </Stagger>
        </Container>
      </section>

      <ClosingBand
        title="The Layout Is The Promise. The API Is The Evidence."
        body="Open the app to explore persisted Solana observations. Every gap in coverage stays explicit instead of being filled with a zero."
        secondary={{ href: '/how-it-works', label: 'Read The Method' }}
      />
    </>
  );
}

function MethodologyCard() {
  return (
    <div className="rounded-3xl bg-surface p-7 sm:p-8">
      <p className="text-[12px] font-semibold tracking-[0.08em] text-accent uppercase">
        Default Gates
      </p>
      <dl className="mt-5 grid gap-4 sm:grid-cols-3">
        {[
          ['Reserve', '≥ $5,000'],
          ['24h Volume', '≥ $1,000'],
          ['24h Txns', '≥ 10'],
        ].map(([label, value]) => (
          <div key={label} className="rounded-2xl bg-surface-raised p-4 shadow-card">
            <dt className="text-[12px] text-muted">{label}</dt>
            <dd className="mt-1 font-mono text-[19px] font-semibold text-ink tabular-nums">
              {value}
            </dd>
          </div>
        ))}
      </dl>
      <pre className="mt-6 overflow-x-auto rounded-2xl bg-surface-raised px-4 py-4 font-mono text-[12px] leading-6 text-ink shadow-card">
        {`activity_rate_7d_plus =
  active pools aged >= 7 days
  / classifiable pools aged >= 7 days
  * 100`}
      </pre>
      <p className="mt-4 text-[12.5px] leading-5 text-muted">
        Documented defaults. The live methodology screen displays whatever thresholds the running
        API is serving.
      </p>
    </div>
  );
}
