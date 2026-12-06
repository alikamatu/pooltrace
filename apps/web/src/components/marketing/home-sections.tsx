import { ArrowUpRight } from 'lucide-react';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { Container } from './container';
import {
  CohortDecayDiagram,
  LiquidityFlowDiagram,
  PipelineArchitectureDiagram,
} from './diagrams';
import { Reveal, Stagger, StaggerItem } from './motion';
import { ClosingBand } from './page-intro';
import { ScreenMock } from './screen-mock';

const FEATURES: { title: string; body: string; icon: ReactNode; tint: string }[] = [
  {
    title: 'Pool Discovery',
    body: 'Megafilter collection across Solana. Low-reserve pools stay in the cohort instead of being dropped before they can be studied.',
    icon: <IconRings />,
    tint: 'bg-accent-soft text-accent',
  },
  {
    title: 'Immutable Snapshots',
    body: 'Reserve, volume, price, and transactions, each stamped with a UTC observed_at. A current reserve is never rewritten into the past.',
    icon: <IconBars />,
    tint: 'bg-surface-raised text-ink',
  },
  {
    title: 'Liquidity Events',
    body: 'Adds and removals for PumpSwap and Meteora DAMM v2. Cursor-paginated, idempotently deduplicated, and kept separate from TVL.',
    icon: <IconFlow />,
    tint: 'bg-success-soft text-success',
  },
  {
    title: 'OHLCV History',
    body: 'Daily USD price and trading volume. Candles describe trades. They are not a stand-in for historical reserves.',
    icon: <IconLine />,
    tint: 'bg-surface-raised text-ink',
  },
  {
    title: 'Activity Cohorts',
    body: 'Cross-sectional rates for pools at least 7 and 30 days old. Every percentage is paired with its classifiable denominator.',
    icon: <IconCohort />,
    tint: 'bg-accent-soft text-accent',
  },
  {
    title: 'Visible Methodology',
    body: 'Thresholds, formulas, sample sizes, and coverage gaps sit beside the figures. A missing input stays unknown.',
    icon: <IconDoc />,
    tint: 'bg-surface-raised text-ink',
  },
];

export function HomeSections() {
  return (
    <>
      {/* 01 · The Research Question + Real Cohort SVG Diagram */}
      <section className="py-20 sm:py-32">
        <Container>
          <div className="grid items-center gap-12 lg:grid-cols-[0.95fr_1.05fr]">
            <Reveal>
              <p className="text-[12px] font-semibold tracking-[0.08em] text-accent uppercase">
                The Question
              </p>
              <h2 className="mt-4 max-w-[16ch] text-balance text-[2.25rem] font-semibold leading-[1.03] tracking-[-0.04em] text-ink sm:text-[3.25rem] lg:text-[3.6rem]">
                Which Pools Stay Active As They Age?
              </h2>
              <p className="mt-5 max-w-xl text-[16px] leading-8 text-ink-secondary sm:text-[17px]">
                A token price alone cannot answer that. PoolTrace turns raw on-chain market
                observations into comparable activity rates — always showing the sample size, the
                confidence interval, and every gap in coverage.
              </p>
              <div className="mt-8 grid gap-4 sm:grid-cols-2">
                <div className="rounded-3xl bg-surface p-6">
                  <p className="text-[12px] font-semibold tracking-[0.06em] text-success uppercase">
                    PoolTrace Is
                  </p>
                  <ul className="mt-3 space-y-2 text-[14px] leading-6 text-ink-secondary">
                    <li>A research view of pool activity over age</li>
                    <li>Comparable metrics with explicit denominators</li>
                    <li>Auditable LP-event context where supported</li>
                  </ul>
                </div>
                <div className="rounded-3xl bg-surface p-6">
                  <p className="text-[12px] font-semibold tracking-[0.06em] text-muted uppercase">
                    PoolTrace Is Not
                  </p>
                  <ul className="mt-3 space-y-2 text-[14px] leading-6 text-ink-secondary">
                    <li>A trading terminal or swap interface</li>
                    <li>A price-prediction or token-promotion site</li>
                    <li>Investment, trading, or financial advice</li>
                  </ul>
                </div>
              </div>
            </Reveal>
            <Reveal delay={0.1}>
              <CohortDecayDiagram />
            </Reveal>
          </div>
        </Container>
      </section>

      {/* 02 · Borderless Feature Grid */}
      <section className="py-20 sm:py-32">
        <Container>
          <Reveal>
            <p className="text-[12px] font-semibold tracking-[0.08em] text-accent uppercase">
              What It Tracks
            </p>
            <h2 className="mt-4 max-w-[16ch] text-balance text-[2.25rem] font-semibold leading-[1.03] tracking-[-0.04em] text-ink sm:text-[3.25rem] lg:text-[3.6rem]">
              Observations First. Rates Second.
            </h2>
          </Reveal>
          <Stagger className="mt-12 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {FEATURES.map((feature) => (
              <StaggerItem key={feature.title}>
                <article className="card-surface flex h-full flex-col rounded-3xl p-7">
                  <div
                    className={`flex size-12 items-center justify-center rounded-2xl ${feature.tint}`}
                  >
                    {feature.icon}
                  </div>
                  <h3 className="mt-6 text-[19px] font-semibold tracking-[-0.02em] text-ink">
                    {feature.title}
                  </h3>
                  <p className="mt-2.5 text-[14.5px] leading-7 text-ink-secondary">
                    {feature.body}
                  </p>
                </article>
              </StaggerItem>
            ))}
          </Stagger>
        </Container>
      </section>

      {/* 03 · Research Surface Preview */}
      <section className="py-20 sm:py-32">
        <Container className="grid items-center gap-12 lg:grid-cols-[0.82fr_1.18fr]">
          <Reveal>
            <p className="text-[12px] font-semibold tracking-[0.08em] text-accent uppercase">
              The Research Surface
            </p>
            <h2 className="mt-4 text-balance text-[2.25rem] font-semibold leading-[1.03] tracking-[-0.04em] text-ink sm:text-[3.25rem]">
              The Same Screens As The Live App.
            </h2>
            <p className="mt-5 text-[16px] leading-8 text-ink-secondary">
              Overview, Pool Explorer, Pool Detail, Analytics, and Methodology. The frame renders a
              six-row sample book so you can inspect the interface immediately. Live Solana figures
              load inside the app.
            </p>
            <div className="mt-7">
              <Link
                href="/preview"
                className="group inline-flex items-center gap-1.5 rounded-full bg-surface px-5 py-2.5 text-[14px] font-medium text-ink transition-all duration-200 hover:-translate-y-0.5 hover:bg-surface-tint"
              >
                <span>Explore Sample Book</span>
                <ArrowUpRight
                  className="size-4 text-accent transition-transform duration-200 group-hover:translate-x-0.5 group-hover:-translate-y-0.5"
                  aria-hidden="true"
                />
              </Link>
            </div>
          </Reveal>
          <Reveal delay={0.08}>
            <ScreenMock variant="overview" tilt />
          </Reveal>
        </Container>
      </section>

      {/* 04 · Pipeline Steps + Real Animated Architecture SVG */}
      <section className="py-20 sm:py-32">
        <Container>
          <Reveal>
            <p className="text-[12px] font-semibold tracking-[0.08em] text-accent uppercase">
              How A Reading Is Made
            </p>
            <h2 className="mt-4 max-w-[16ch] text-balance text-[2.25rem] font-semibold leading-[1.03] tracking-[-0.04em] text-ink sm:text-[3.25rem] lg:text-[3.6rem]">
              Discover, Observe, Then Classify.
            </h2>
          </Reveal>

          <Reveal delay={0.06} className="mt-12">
            <PipelineArchitectureDiagram />
          </Reveal>

          <Stagger className="mt-6 grid gap-5 lg:grid-cols-3">
            <StaggerItem>
              <Step
                n="01"
                title="Discover"
                body="Resolve Solana and its DEXs from CoinGecko, then page through Megafilter. Pool addresses serve as canonical identifiers."
              />
            </StaggerItem>
            <StaggerItem>
              <Step
                n="02"
                title="Observe"
                body="Store pool detail, immutable UTC snapshots, liquidity events, and OHLCV candles. The browser never calls CoinGecko directly."
              />
            </StaggerItem>
            <StaggerItem>
              <Step
                n="03"
                title="Classify"
                body="A pool counts as active only when reserve, 24h volume, and 24h transactions all clear the gates. Missing inputs remain unclassifiable."
              />
            </StaggerItem>
          </Stagger>
        </Container>
      </section>

      {/* 05 · DEX Coverage + Real Liquidity Flow SVG Diagram */}
      <section className="py-20 sm:py-32">
        <Container>
          <div className="grid items-center gap-12 lg:grid-cols-[0.95fr_1.05fr]">
            <Reveal>
              <p className="text-[12px] font-semibold tracking-[0.08em] text-accent uppercase">
                DEX Coverage
              </p>
              <h2 className="mt-4 max-w-[14ch] text-balance text-[2.25rem] font-semibold leading-[1.03] tracking-[-0.04em] text-ink sm:text-[3.25rem]">
                Two DEXs For Events. One Network.
              </h2>
              <div className="mt-8 grid gap-4 sm:grid-cols-2">
                <article className="card-surface rounded-3xl p-6">
                  <span className="inline-flex size-2.5 rounded-full bg-series-1" aria-hidden="true" />
                  <h3 className="mt-4 text-[17px] font-semibold text-ink">PumpSwap</h3>
                  <p className="mt-2 text-[14px] leading-6 text-ink-secondary">
                    Included in liquidity-event analysis. DEX identifiers are resolved dynamically
                    from the Solana DEX registry.
                  </p>
                </article>
                <article className="card-surface rounded-3xl p-6">
                  <span className="inline-flex size-2.5 rounded-full bg-series-2" aria-hidden="true" />
                  <h3 className="mt-4 text-[17px] font-semibold text-ink">Meteora DAMM v2</h3>
                  <p className="mt-2 text-[14px] leading-6 text-ink-secondary">
                    The second event-covered DEX. Other Solana DEXs stay clearly labeled as a
                    separate coverage tier.
                  </p>
                </article>
              </div>
              <p className="mt-6 text-[13.5px] leading-6 text-muted">
                Liquidity event history starts from May 2026. Pools created earlier, or with
                incomplete pagination, are excluded from launch-window flow totals.
              </p>
            </Reveal>
            <Reveal delay={0.1}>
              <LiquidityFlowDiagram />
            </Reveal>
          </div>
        </Container>
      </section>

      {/* 06 · Research Principles */}
      <section className="py-20 sm:py-32">
        <Container>
          <Reveal>
            <p className="text-[12px] font-semibold tracking-[0.08em] text-accent uppercase">
              Research Guardrails
            </p>
            <h2 className="mt-4 max-w-[16ch] text-balance text-[2.25rem] font-semibold leading-[1.03] tracking-[-0.04em] text-ink sm:text-[3.25rem] lg:text-[3.6rem]">
              Rules The Product Will Not Break.
            </h2>
          </Reveal>
          <Stagger className="mt-12 grid gap-5 sm:grid-cols-2">
            <StaggerItem>
              <Principle
                index="01"
                title="Unknown Is Not Zero"
                body="Missing reserve, volume, or transactions stay null. Those pools drop out of the rate denominator rather than being marked inactive."
              />
            </StaggerItem>
            <StaggerItem>
              <Principle
                index="02"
                title="Current Reserve Is Not History"
                body="A snapshot observed today is never backfilled to invent a pool's reserve at launch or seven days ago."
              />
            </StaggerItem>
            <StaggerItem>
              <Principle
                index="03"
                title="Event Flow Is Not TVL"
                body="The sum of liquidity add and remove USD values measures event-time flow, not current pool balance or network TVL."
              />
            </StaggerItem>
            <StaggerItem>
              <Principle
                index="04"
                title="Coverage Stays Visible"
                body="Every comparison shows tracked pools, classifiable denominators, unclassifiable counts, and data freshness statuses."
              />
            </StaggerItem>
          </Stagger>
        </Container>
      </section>

      <ClosingBand
        title="Open The Research App."
        body="Overview, Pool Explorer, Pool Detail, Analytics, and Live Methodology — powered by persisted Solana observations."
        secondary={{ href: '/preview', label: 'Preview The Layout' }}
      />
    </>
  );
}

function Step({ n, title, body }: { n: string; title: string; body: string }) {
  return (
    <div className="card-surface h-full rounded-3xl p-7">
      <p className="font-mono text-[12px] font-semibold text-accent">{n}</p>
      <h3 className="mt-3 text-[20px] font-semibold tracking-[-0.02em] text-ink">{title}</h3>
      <p className="mt-2.5 text-[14.5px] leading-7 text-ink-secondary">{body}</p>
    </div>
  );
}

function Principle({ index, title, body }: { index: string; title: string; body: string }) {
  return (
    <article className="card-surface h-full rounded-3xl p-7 sm:p-8">
      <p className="font-mono text-[12px] font-semibold text-muted">{index}</p>
      <h3 className="mt-3 text-[19px] font-semibold tracking-[-0.02em] text-ink">{title}</h3>
      <p className="mt-2.5 text-[15px] leading-7 text-ink-secondary">{body}</p>
    </article>
  );
}

function IconRings() {
  return (
    <svg viewBox="0 0 32 32" className="size-6" fill="none" aria-hidden="true">
      <circle cx="16" cy="16" r="11" stroke="currentColor" strokeWidth="1.75" />
      <circle cx="16" cy="16" r="6" stroke="currentColor" strokeWidth="1.75" />
      <circle cx="24" cy="8" r="2.25" className="fill-accent" />
    </svg>
  );
}

function IconBars() {
  return (
    <svg viewBox="0 0 32 32" className="size-6" fill="none" aria-hidden="true">
      <path d="M6 10h16l-2 3H4zM4 15h16l-2 3H2zM6 20h16l-2 3H4z" fill="currentColor" />
    </svg>
  );
}

function IconFlow() {
  return (
    <svg viewBox="0 0 32 32" className="size-6" fill="none" aria-hidden="true">
      <path
        d="M6 11h14M16 7l5 4-5 4M26 21H12M16 17l-5 4 5 4"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function IconLine() {
  return (
    <svg viewBox="0 0 32 32" className="size-6" fill="none" aria-hidden="true">
      <path
        d="M5 22l6-8 5 4 11-12"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function IconCohort() {
  return (
    <svg viewBox="0 0 32 32" className="size-6" fill="none" aria-hidden="true">
      <path
        d="M7 24V14M16 24V8M25 24v-6"
        stroke="currentColor"
        strokeWidth="2.25"
        strokeLinecap="round"
      />
    </svg>
  );
}

function IconDoc() {
  return (
    <svg viewBox="0 0 32 32" className="size-6" fill="none" aria-hidden="true">
      <rect x="7" y="5" width="18" height="22" rx="3" stroke="currentColor" strokeWidth="1.75" />
      <path
        d="M11 12h10M11 17h10M11 22h6"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinecap="round"
      />
    </svg>
  );
}
