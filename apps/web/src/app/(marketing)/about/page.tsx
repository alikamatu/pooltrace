import { Container } from '../../../components/marketing/container';
import { Mark } from '../../../components/marketing/mark';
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
        title="Built to answer one question."
        lede="Which Solana liquidity pools remain active as they age, and what observable patterns distinguish active pools from pools that lose activity?"
      />
      <Container className="grid gap-12 py-14 sm:py-16 lg:grid-cols-[200px_minmax(0,1fr)]">
        <div className="text-ink">
          <Mark className="size-28 sm:size-36" title="PoolTrace mark" />
          <p className="mt-4 max-w-[20ch] text-[13px] leading-5 text-muted">
            An open ring, three liquidity layers, and one signal in the gap.
          </p>
        </div>
        <div className="max-w-[68ch] space-y-4 text-[15px] leading-7 text-ink-secondary">
          <p>
            PoolTrace is a research and analytics app for long-tail Solana DEX pools. It discovers
            pools, keeps immutable snapshots of their market state, records liquidity adds and
            removals where the endpoint supports them, stores OHLCV candles, and computes activity
            rates that can be reproduced from those observations.
          </p>
          <p>
            The mark is the product in miniature. The ring is the observation. The bars are the
            liquidity layers inside a pool. The violet dot is the thing being watched: whether the
            pool is still active after launch.
          </p>
          <p>
            It is not a trading terminal, a token launchpad, a price model, or a source of
            investment advice. Wallet connection and swap execution are out of scope.
          </p>
        </div>
      </Container>

      <section className="border-t border-border">
        <Container className="py-14 sm:py-16">
          <h2 className="text-[1.5rem] font-medium tracking-[-0.03em] text-ink">Hackathon</h2>
          <p className="mt-3 max-w-2xl text-[15px] leading-7 text-ink-secondary">
            Built for the CoinGecko / Superteam Earn Long Tail hackathon, Analytics, Data & Media
            track, 1–15 December 2026. CoinGecko Onchain data is the core of the product. Solana
            is the network those pools, mints, and transaction hashes live on.
          </p>
          <dl className="mt-8 grid gap-4 sm:grid-cols-3">
            {[
              ['Track', 'Analytics, Data & Media'],
              ['Network', 'Solana'],
              ['Data', 'CoinGecko Onchain API'],
            ].map(([label, value]) => (
              <div key={label} className="rounded-xl border border-border p-4">
                <dt className="text-[12px] text-muted">{label}</dt>
                <dd className="mt-1 text-[15px] font-medium text-ink">{value}</dd>
              </div>
            ))}
          </dl>
        </Container>
      </section>

      <section className="border-t border-border">
        <Container className="py-14 sm:py-16">
          <h2 className="text-[1.5rem] font-medium tracking-[-0.03em] text-ink">Stack</h2>
          <ul className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {[
              ['Web', 'Next.js, React, Tailwind, TanStack Query and Table, Recharts'],
              ['API', 'NestJS, scheduled ingestion, Zod on every CoinGecko payload'],
              ['Data', 'PostgreSQL 16 and Prisma, unconstrained NUMERIC amounts'],
              ['Contracts', 'Shared TypeScript schemas between the web app and the API'],
              ['Source', 'CoinGecko Onchain API, server-side only'],
              ['Tests', 'Vitest unit tests and PostgreSQL integration tests'],
            ].map(([title, body]) => (
              <li key={title} className="rounded-xl border border-border p-4">
                <p className="text-[14px] font-medium text-ink">{title}</p>
                <p className="mt-1 text-[13px] leading-6 text-ink-secondary">{body}</p>
              </li>
            ))}
          </ul>
        </Container>
      </section>

      <section className="border-t border-border">
        <Container className="py-14 sm:py-16">
          <h2 className="text-[1.5rem] font-medium tracking-[-0.03em] text-ink">Attribution</h2>
          <p className="mt-3 max-w-2xl text-[15px] leading-7 text-ink-secondary">
            Market, pool, OHLCV, and on-chain liquidity event data is powered by the{' '}
            <a
              href="https://www.coingecko.com/en/api"
              className="text-ink underline decoration-border-strong underline-offset-4 hover:decoration-accent"
            >
              CoinGecko API
            </a>
            . The slanted bars in the mark are a geometric motif drawn for PoolTrace. They are not
            the Solana logo. Source is on{' '}
            <a
              href="https://github.com/alikamatu/pooltrace"
              className="text-ink underline decoration-border-strong underline-offset-4 hover:decoration-accent"
            >
              GitHub
            </a>
            .
          </p>
        </Container>
      </section>
      <ClosingBand
        title="Read the method, then open the app."
        body="Thresholds, formulas, and coverage limits are public. The app shows the same rules next to whatever the worker has observed."
        secondary={{ href: '/how-it-works', label: 'How it works' }}
      />
    </>
  );
}
