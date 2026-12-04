import Link from 'next/link';
import type { ReactNode } from 'react';
import { Container } from './container';
import { ClosingBand } from './page-intro';
import { Reveal } from './motion';
import { ScreenMock } from './screen-mock';

const FEATURES: { title: string; body: string; icon: ReactNode }[] = [
  {
    title: 'Pool discovery',
    body: 'Megafilter collection on Solana. Low-reserve pools stay in the cohort instead of being dropped before they can be studied.',
    icon: <IconRings />,
  },
  {
    title: 'Immutable snapshots',
    body: 'Reserve, volume, price, and transactions, each stamped with a UTC observed_at. A current reserve is never rewritten into the past.',
    icon: <IconBars />,
  },
  {
    title: 'Liquidity events',
    body: 'Adds and removals for PumpSwap and Meteora DAMM v2. Cursor-paginated, idempotently deduplicated, and kept separate from TVL.',
    icon: <IconFlow />,
  },
  {
    title: 'OHLCV history',
    body: 'Daily USD price and trading volume. Candles describe trades. They are not a stand-in for historical reserves.',
    icon: <IconLine />,
  },
  {
    title: 'Activity cohorts',
    body: 'Cross-sectional rates for pools at least 7 and 30 days old. The denominator is classifiable pools only.',
    icon: <IconCohort />,
  },
  {
    title: 'Visible methodology',
    body: 'Thresholds, formulas, sample sizes, and coverage gaps sit beside the figures. A missing input stays unknown.',
    icon: <IconDoc />,
  },
];

export function HomeSections() {
  return (
    <>
      <section className="border-b border-border">
        <Container className="py-16 sm:py-24">
          <Reveal>
            <p className="text-[12px] font-medium tracking-[0.08em] text-muted uppercase">
              The question
            </p>
            <h2 className="mt-3 max-w-[20ch] text-balance text-[1.8rem] font-medium leading-tight tracking-[-0.035em] text-ink sm:text-4xl">
              Which pools remain active as they age, and what separates them from pools that fade?
            </h2>
            <p className="mt-4 max-w-2xl text-[15px] leading-7 text-ink-secondary">
              A price does not answer that. PoolTrace turns on-chain market observations into
              comparable activity rates, with the denominator and the holes written down.
            </p>
          </Reveal>
          <div className="mt-10 grid gap-px overflow-hidden rounded-xl border border-border bg-border sm:grid-cols-2">
            <div className="bg-background p-6">
              <h3 className="text-[13px] font-medium text-ink">PoolTrace is</h3>
              <ul className="mt-3 space-y-2 text-[14px] leading-6 text-ink-secondary">
                <li>A research view of pool activity as pools age</li>
                <li>Comparable metrics with classifiable denominators</li>
                <li>Liquidity-event context where the endpoint supports it</li>
              </ul>
            </div>
            <div className="bg-surface p-6">
              <h3 className="text-[13px] font-medium text-ink">PoolTrace is not</h3>
              <ul className="mt-3 space-y-2 text-[14px] leading-6 text-ink-secondary">
                <li>A trading terminal or a swap interface</li>
                <li>A price-prediction or token-promotion site</li>
                <li>Investment, trading, or financial advice</li>
              </ul>
            </div>
          </div>
        </Container>
      </section>

      <section className="border-b border-border">
        <Container className="py-16 sm:py-24">
          <Reveal>
            <p className="text-[12px] font-medium tracking-[0.08em] text-muted uppercase">
              What it tracks
            </p>
            <h2 className="mt-3 max-w-xl text-[1.8rem] font-medium tracking-[-0.035em] text-ink sm:text-4xl">
              Observations first. Rates second.
            </h2>
          </Reveal>
          <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {FEATURES.map((feature, index) => (
              <Reveal key={feature.title} delay={index * 0.04}>
                <article className="lift h-full rounded-xl border border-border bg-background p-5 hover:border-border-strong">
                  <div className="text-ink">{feature.icon}</div>
                  <h3 className="mt-4 text-[15px] font-medium text-ink">{feature.title}</h3>
                  <p className="mt-2 text-[13px] leading-6 text-ink-secondary">{feature.body}</p>
                </article>
              </Reveal>
            ))}
          </div>
        </Container>
      </section>

      <section className="border-b border-border">
        <Container className="grid items-center gap-10 py-16 lg:grid-cols-[0.8fr_1.2fr] sm:py-24">
          <Reveal>
            <p className="text-[12px] font-medium tracking-[0.08em] text-muted uppercase">
              The research surface
            </p>
            <h2 className="mt-3 text-[1.8rem] font-medium tracking-[-0.035em] text-ink sm:text-4xl">
              The same screens as the app.
            </h2>
            <p className="mt-4 text-[15px] leading-7 text-ink-secondary">
              Overview, pool explorer, pool detail, analytics, and methodology. The frame uses a
              six-row sample book so the layout can be read before the API is connected. Live
              figures load inside the app.
            </p>
            <p className="mt-4">
              <Link
                href="/preview"
                className="text-[14px] font-medium text-ink underline decoration-border-strong underline-offset-4 hover:decoration-accent"
              >
                Explore the sample book
              </Link>
            </p>
          </Reveal>
          <Reveal delay={0.08}>
            <ScreenMock variant="overview" tilt />
          </Reveal>
        </Container>
      </section>

      <section className="border-b border-border">
        <Container className="py-16 sm:py-24">
          <Reveal>
            <p className="text-[12px] font-medium tracking-[0.08em] text-muted uppercase">
              How a reading is made
            </p>
            <h2 className="mt-3 max-w-xl text-[1.8rem] font-medium tracking-[-0.035em] text-ink sm:text-4xl">
              Discover, observe, then classify.
            </h2>
          </Reveal>
          <ol className="mt-10 grid gap-4 lg:grid-cols-3">
            <Step
              n="01"
              title="Discover"
              body="Resolve Solana and its DEXs from CoinGecko, then page through Megafilter. Pool addresses are the canonical ids."
            />
            <Step
              n="02"
              title="Observe"
              body="Store pool detail, immutable snapshots, liquidity events, and OHLCV candles. The browser never calls CoinGecko directly."
            />
            <Step
              n="03"
              title="Classify"
              body="A pool is active only when reserve, 24h volume, and 24h transactions all clear the gates. A missing field is unclassifiable."
            />
          </ol>
          <FlowDiagram />
        </Container>
      </section>

      <section className="border-b border-border bg-surface">
        <Container className="grid gap-8 py-16 sm:py-20 lg:grid-cols-3">
          <div>
            <p className="text-[12px] font-medium tracking-[0.08em] text-muted uppercase">Coverage</p>
            <h2 className="mt-3 text-[1.5rem] font-medium tracking-[-0.03em] text-ink">
              Two DEXs for events. One network.
            </h2>
          </div>
          <article className="rounded-xl border border-border bg-background p-5">
            <h3 className="text-[15px] font-medium text-ink">PumpSwap</h3>
            <p className="mt-2 text-[13px] leading-6 text-ink-secondary">
              Included in liquidity-event analysis. DEX ids are resolved from the Solana DEX list,
              not guessed.
            </p>
          </article>
          <article className="rounded-xl border border-border bg-background p-5">
            <h3 className="text-[15px] font-medium text-ink">Meteora DAMM v2</h3>
            <p className="mt-2 text-[13px] leading-6 text-ink-secondary">
              The other event-covered DEX. Other Solana DEXs may appear in discovery and are
              labeled as not event-equivalent.
            </p>
          </article>
          <p className="text-[13px] leading-6 text-muted lg:col-span-3">
            Liquidity event history is available from May 2026. Pools created earlier, or with
            incomplete pagination, are left out of first-7-day and first-30-day flow calculations.
            Snapshot history starts when PoolTrace begins observing.
          </p>
        </Container>
      </section>

      <section className="border-b border-border">
        <Container className="py-16 sm:py-24">
          <Reveal>
            <h2 className="max-w-xl text-[1.8rem] font-medium tracking-[-0.035em] text-ink sm:text-4xl">
              Rules the product will not break.
            </h2>
          </Reveal>
          <div className="mt-8 grid gap-6 sm:grid-cols-2">
            <Principle
              title="Unknown is not zero"
              body="Missing reserve, volume, or transactions stay null. Those pools drop out of the rate, they are not marked inactive."
            />
            <Principle
              title="Current reserve is not history"
              body="A snapshot taken today cannot be used to invent the reserve at launch or seven days ago."
            />
            <Principle
              title="Event flow is not TVL"
              body="The sum of add and remove USD values is a flow at event time, not a reserve balance."
            />
            <Principle
              title="Coverage stays visible"
              body="Comparisons show how many pools were tracked, classifiable, and left out."
            />
          </div>
        </Container>
      </section>

      <ClosingBand
        title="Open the research app."
        body="Overview, explorer, analytics, and the live methodology page. Figures stay blank until the ingestion worker has recorded observations."
        secondary={{ href: '/preview', label: 'Preview the layout' }}
      />
    </>
  );
}

function Step({ n, title, body }: { n: string; title: string; body: string }) {
  return (
    <li className="rounded-xl border border-border p-5">
      <p className="font-mono text-[12px] text-muted">{n}</p>
      <h3 className="mt-3 text-[16px] font-medium text-ink">{title}</h3>
      <p className="mt-2 text-[13px] leading-6 text-ink-secondary">{body}</p>
    </li>
  );
}

function Principle({ title, body }: { title: string; body: string }) {
  return (
    <article className="border-t border-border pt-4">
      <h3 className="text-[15px] font-medium text-ink">{title}</h3>
      <p className="mt-2 text-[14px] leading-6 text-ink-secondary">{body}</p>
    </article>
  );
}

function FlowDiagram() {
  const nodes = ['Solana pools', 'CoinGecko Onchain', 'PostgreSQL', 'Activity rates'];
  return (
    <div className="mt-8 overflow-x-auto" aria-hidden="true">
      <ol className="flex min-w-[640px] items-center gap-2">
        {nodes.map((node, index) => (
          <li key={node} className="flex flex-1 items-center gap-2">
            <span className="flex h-12 flex-1 items-center justify-center rounded-lg border border-border bg-surface px-3 text-[13px] font-medium text-ink">
              {node}
            </span>
            {index < nodes.length - 1 ? (
              <svg viewBox="0 0 24 12" className="h-3 w-6 shrink-0 text-faint">
                <path d="M0 6h20M16 2l4 4-4 4" fill="none" stroke="currentColor" strokeWidth="1.5" />
              </svg>
            ) : null}
          </li>
        ))}
      </ol>
    </div>
  );
}

function IconRings() {
  return (
    <svg viewBox="0 0 32 32" className="size-7" fill="none" aria-hidden="true">
      <circle cx="16" cy="16" r="11" stroke="currentColor" strokeWidth="1.5" />
      <circle cx="16" cy="16" r="6" stroke="currentColor" strokeWidth="1.5" />
      <circle cx="24" cy="8" r="2" className="fill-accent" />
    </svg>
  );
}

function IconBars() {
  return (
    <svg viewBox="0 0 32 32" className="size-7" fill="none" aria-hidden="true">
      <path d="M6 10h16l-2 3H4zM4 15h16l-2 3H2zM6 20h16l-2 3H4z" fill="currentColor" />
    </svg>
  );
}

function IconFlow() {
  return (
    <svg viewBox="0 0 32 32" className="size-7" fill="none" aria-hidden="true">
      <path d="M6 11h14M16 7l5 4-5 4M26 21H12M16 17l-5 4 5 4" stroke="currentColor" strokeWidth="1.5" />
    </svg>
  );
}

function IconLine() {
  return (
    <svg viewBox="0 0 32 32" className="size-7" fill="none" aria-hidden="true">
      <path d="M5 22l6-8 5 4 11-12" stroke="currentColor" strokeWidth="1.5" />
    </svg>
  );
}

function IconCohort() {
  return (
    <svg viewBox="0 0 32 32" className="size-7" fill="none" aria-hidden="true">
      <path d="M7 24V14M16 24V8M25 24v-6" stroke="currentColor" strokeWidth="1.5" />
    </svg>
  );
}

function IconDoc() {
  return (
    <svg viewBox="0 0 32 32" className="size-7" fill="none" aria-hidden="true">
      <rect x="7" y="5" width="18" height="22" rx="2" stroke="currentColor" strokeWidth="1.5" />
      <path d="M11 12h10M11 17h10M11 22h6" stroke="currentColor" strokeWidth="1.5" />
    </svg>
  );
}
