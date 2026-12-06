import { Container } from '../../../components/marketing/container';
import { CohortDecayDiagram } from '../../../components/marketing/diagrams';
import { Mark } from '../../../components/marketing/mark';
import { Reveal, Stagger, StaggerItem } from '../../../components/marketing/motion';
import { ClosingBand, PageIntro } from '../../../components/marketing/page-intro';
import { marketingMeta } from '../../../lib/marketing-meta';

export const metadata = marketingMeta(
  'About',
  'PoolTrace is a Solana liquidity research app built for the CoinGecko Long Tail hackathon, Analytics track. It measures whether pools stay active as they age.',
  '/about',
);

export default function AboutPage() {
  return (
    <>
      <PageIntro
        eyebrow="About"
        title="Built To Answer One Question."
        lede="Which Solana liquidity pools remain active as they age, and what observable patterns distinguish active pools from pools that fade?"
      />

      <section className="py-12 sm:py-20">
        <Container className="grid items-start gap-12 lg:grid-cols-[240px_minmax(0,1fr)]">
          <Reveal>
            <div className="rounded-3xl bg-surface p-7 text-ink">
              <Mark className="size-24 sm:size-28" title="PoolTrace mark" />
              <p className="mt-5 text-[13.5px] leading-6 text-muted">
                An open ring, three liquidity layers, and one violet signal in the gap.
              </p>
            </div>
          </Reveal>
          <Reveal delay={0.08}>
            <div className="max-w-[66ch] space-y-5 text-[16px] leading-8 text-ink-secondary sm:text-[17px]">
              <p>
                PoolTrace is a research and analytics platform for long-tail Solana DEX pools. It
                discovers pools, keeps immutable snapshots of their market state, records liquidity
                adds and removals where supported, stores OHLCV candles, and computes activity rates
                that can be audited back to those observations.
              </p>
              <p>
                The mark is the product in miniature. The ring is the observation. The bars are the
                liquidity layers inside a pool. The violet dot is the signal being watched: whether
                the pool stays active after launch.
              </p>
              <p>
                It is not a trading terminal, a token launchpad, a price model, or a source of
                investment advice. Wallet connection and swap execution remain out of scope.
              </p>
            </div>
          </Reveal>
        </Container>
      </section>

      <section className="py-20 sm:py-28">
        <Container>
          <div className="grid items-center gap-12 lg:grid-cols-[0.95fr_1.05fr]">
            <Reveal>
              <p className="text-[12px] font-semibold tracking-[0.08em] text-accent uppercase">
                Hackathon Track
              </p>
              <h2 className="mt-4 text-balance text-[2.25rem] font-semibold leading-[1.03] tracking-[-0.04em] text-ink sm:text-[3rem]">
                CoinGecko Long Tail Hackathon.
              </h2>
              <p className="mt-4 text-[16px] leading-8 text-ink-secondary">
                Built for the CoinGecko / Superteam Earn Long Tail hackathon, Analytics, Data &amp;
                Media track, 1–15 December 2026. CoinGecko Onchain data powers the ingestion engine;
                Solana is the network those pools, mints, and transaction hashes live on.
              </p>
              <dl className="mt-8 grid gap-4 sm:grid-cols-3">
                {[
                  ['Track', 'Analytics, Data & Media'],
                  ['Network', 'Solana'],
                  ['Data Engine', 'CoinGecko Onchain API'],
                ].map(([label, value]) => (
                  <div key={label} className="card-surface rounded-2xl p-5">
                    <dt className="text-[12px] font-medium text-muted">{label}</dt>
                    <dd className="mt-1.5 text-[15px] font-semibold text-ink">{value}</dd>
                  </div>
                ))}
              </dl>
            </Reveal>
            <Reveal delay={0.1}>
              <CohortDecayDiagram />
            </Reveal>
          </div>
        </Container>
      </section>

      <section className="py-20 sm:py-28">
        <Container>
          <Reveal>
            <p className="text-[12px] font-semibold tracking-[0.08em] text-accent uppercase">
              Architecture
            </p>
            <h2 className="mt-4 text-balance text-[2.25rem] font-semibold leading-[1.03] tracking-[-0.04em] text-ink sm:text-[3rem]">
              The Engineering Stack.
            </h2>
          </Reveal>
          <Stagger className="mt-10 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {[
              ['Web Interface', 'Next.js 15, React 19, Tailwind CSS, TanStack Query & Table, Recharts, Framer Motion'],
              ['Backend API', 'NestJS, scheduled ingestion pipelines, Zod validation on every CoinGecko payload'],
              ['Database', 'PostgreSQL 16 and Prisma with unconstrained NUMERIC precision for on-chain amounts'],
              ['Shared Contracts', 'End-to-end TypeScript & Zod schemas shared between web and API workspaces'],
              ['Data Source', 'CoinGecko Onchain API accessed strictly server-side with retry & backoff'],
              ['Verification', 'Vitest unit tests and live PostgreSQL + HTTP integration test suites'],
            ].map(([title, body]) => (
              <StaggerItem key={title}>
                <div className="card-surface h-full rounded-3xl p-7">
                  <p className="text-[17px] font-semibold tracking-[-0.02em] text-ink">{title}</p>
                  <p className="mt-2 text-[14.5px] leading-7 text-ink-secondary">{body}</p>
                </div>
              </StaggerItem>
            ))}
          </Stagger>
        </Container>
      </section>

      <section className="py-12 sm:py-20">
        <Container>
          <Reveal>
            <div className="rounded-3xl bg-surface p-8 sm:p-12">
              <p className="text-[12px] font-semibold tracking-[0.08em] text-accent uppercase">
                Attribution
              </p>
              <h2 className="mt-3 text-[1.9rem] font-semibold tracking-[-0.035em] text-ink sm:text-[2.4rem]">
                Powered By CoinGecko Onchain Data.
              </h2>
              <p className="mt-4 max-w-3xl text-[16px] leading-8 text-ink-secondary">
                Market, pool, OHLCV, and on-chain liquidity event data is powered by the{' '}
                <a
                  href="https://www.coingecko.com/en/api"
                  target="_blank"
                  rel="noreferrer"
                  className="font-medium text-ink underline-offset-4 hover:text-accent hover:underline"
                >
                  CoinGecko API
                </a>
                . The slanted bars in the mark are a geometric motif drawn for PoolTrace and are not
                the Solana logo. Full source code lives on{' '}
                <a
                  href="https://github.com/alikamatu/pooltrace"
                  target="_blank"
                  rel="noreferrer"
                  className="font-medium text-ink underline-offset-4 hover:text-accent hover:underline"
                >
                  GitHub
                </a>
                .
              </p>
            </div>
          </Reveal>
        </Container>
      </section>

      <ClosingBand
        title="Read The Method, Then Open The App."
        body="Thresholds, formulas, and coverage limits are public. The app pairs those exact rules with live persisted observations."
        secondary={{ href: '/how-it-works', label: 'How It Works' }}
      />
    </>
  );
}
