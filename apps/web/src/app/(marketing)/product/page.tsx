import Link from 'next/link';
import { Container } from '../../../components/marketing/container';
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
    title: 'The market, as currently observed',
    body: 'Tracked pools, how many can be classified, 7-day and 30-day activity rates, the sum of observed reserves, and net LP event flow. Freshness sits next to the numbers. Empty fields stay an em dash until a sync has landed.',
    points: [
      'Activity rates are cross-sectional, not survival curves.',
      'Observed reserves are the latest snapshots, not market-wide TVL.',
      'Net flow appears only after liquidity events have been stored.',
    ],
    href: '/app',
    cta: 'Open overview',
    variant: 'overview',
  },
  {
    eyebrow: 'Pools',
    title: 'A screener with the holes left in',
    body: 'Server-side search, DEX, status, age, reserve, and volume filters. Sortable columns. Unknown reserves render as an em dash rather than a zero that would climb a sort.',
    points: [
      'Status is active, inactive, or unclassifiable.',
      'PumpSwap and Meteora DAMM v2 are the event-covered DEXs.',
      'Other discovered DEXs stay labeled as a different coverage set.',
    ],
    href: '/app/pools',
    cta: 'Open pool explorer',
    variant: 'pools',
  },
  {
    eyebrow: 'Detail',
    title: 'One pool, with a way to check it',
    body: 'Identity, token mints, current metrics, an OHLCV chart, snapshot history, and liquidity events. Transaction hashes link out to a public Solana explorer.',
    points: [
      'OHLCV is price and trading volume only.',
      'LP events are the add and remove record, not a reserve reconstruction.',
      'The pool address is the Solana pool address CoinGecko returned.',
    ],
    href: '/app/pools',
    cta: 'Browse pools',
    variant: 'detail',
  },
  {
    eyebrow: 'Analytics',
    title: 'Cohorts you can audit',
    body: 'Age-based activity, creation cohorts, LP event flows, and a DEX comparison that uses the same windows, thresholds, and currency. Every comparison shows the sample size and how many pools could not be classified.',
    points: [
      '7d+ and 30d+ rates share one definition of active.',
      'First-week and first-month flows require a complete event window.',
      'A DEX without event coverage is not graphed as if it had it.',
    ],
    href: '/app/analytics',
    cta: 'Open analytics',
    variant: 'analytics',
  },
  {
    eyebrow: 'Methodology',
    title: 'The definitions travel with the figures',
    body: 'The in-app methodology page reads thresholds, formulas, supported DEXs, refresh cadence, and the CoinGecko attribution from the API that is actually running.',
    points: [
      'Defaults are reserve ≥ $5,000, 24h volume ≥ $1,000, and 24h transactions ≥ 10.',
      'The API can serve different thresholds. The page shows those.',
      'Coverage notes stay on the page, not in a footnote you have to hunt for.',
    ],
    href: '/app/methodology',
    cta: 'Open methodology',
    variant: 'overview',
  },
] as const;

export default function ProductPage() {
  return (
    <>
      <PageIntro
        eyebrow="Product"
        title="Five screens for one research question."
        lede="PoolTrace is a reading room for Solana liquidity, not a terminal. Each screen shows an observation or a rate derived from observations, and says when the input was missing."
      />
      {SCREENS.map((screen, index) => (
        <section key={screen.eyebrow} className="border-b border-border">
          <Container
            className={`grid items-center gap-10 py-16 sm:py-20 lg:grid-cols-2 ${
              index % 2 === 1 ? 'lg:[&>*:first-child]:order-2' : ''
            }`}
          >
            <div>
              <p className="text-[12px] font-medium tracking-[0.08em] text-muted uppercase">
                {screen.eyebrow}
              </p>
              <h2 className="mt-3 text-[1.7rem] font-medium tracking-[-0.03em] text-ink sm:text-[2rem]">
                {screen.title}
              </h2>
              <p className="mt-3 text-[15px] leading-7 text-ink-secondary">{screen.body}</p>
              <ul className="mt-4 space-y-2 text-[14px] leading-6 text-ink-secondary">
                {screen.points.map((point) => (
                  <li key={point} className="flex gap-2">
                    <span className="mt-2 size-1.5 shrink-0 rounded-full bg-accent" aria-hidden="true" />
                    <span>{point}</span>
                  </li>
                ))}
              </ul>
              <p className="mt-5">
                <Link
                  href={screen.href}
                  className="text-[14px] font-medium text-ink underline decoration-border-strong underline-offset-4 hover:decoration-accent"
                >
                  {screen.cta}
                </Link>
              </p>
            </div>
            {screen.eyebrow === 'Methodology' ? (
              <MethodologyCard />
            ) : (
              <ScreenMock variant={screen.variant} />
            )}
          </Container>
        </section>
      ))}
      <section className="border-b border-border">
        <Container className="py-16 sm:py-20">
          <h2 className="text-[1.7rem] font-medium tracking-[-0.03em] text-ink">Who it is for</h2>
          <div className="mt-6 overflow-x-auto">
            <table className="w-full min-w-[640px] text-left text-[14px]">
              <thead>
                <tr className="border-b border-border text-[11px] font-medium tracking-[0.04em] text-muted uppercase">
                  <th className="h-10 pr-4 font-medium">Reader</th>
                  <th className="pr-4 font-medium">Job</th>
                  <th className="font-medium">What PoolTrace adds</th>
                </tr>
              </thead>
              <tbody>
                {[
                  ['Crypto researcher', 'Study pool activity and launch cohorts', 'Comparable cohort metrics with the sample written down'],
                  ['DEX trader', 'Inspect activity and liquidity quickly', 'Current state, OHLCV, and LP events in one pool view'],
                  ['Market analyst', 'Compare DEXs with one set of rules', 'Shared filters, charts, and an auditable methodology'],
                  ['Ecosystem participant', 'See how pools are created and how they behave', 'Discoverable Solana pools, tokens, and LP events'],
                ].map((row) => (
                  <tr key={row[0]} className="border-b border-border">
                    <td className="py-3 pr-4 font-medium text-ink">{row[0]}</td>
                    <td className="py-3 pr-4 text-ink-secondary">{row[1]}</td>
                    <td className="py-3 text-ink-secondary">{row[2]}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Container>
      </section>
      <ClosingBand
        title="The layout is the promise. The API is the evidence."
        body="Open the app when ingestion is running. Until then, the screens explain what is missing instead of filling the gap with a zero."
        secondary={{ href: '/how-it-works', label: 'Read the method' }}
      />
    </>
  );
}

function MethodologyCard() {
  return (
    <div className="rounded-xl border border-border bg-surface p-6">
      <p className="text-[12px] font-medium tracking-[0.06em] text-muted uppercase">Default gates</p>
      <dl className="mt-4 grid gap-4 sm:grid-cols-3">
        {[
          ['Reserve', '≥ $5,000'],
          ['24h volume', '≥ $1,000'],
          ['24h transactions', '≥ 10'],
        ].map(([label, value]) => (
          <div key={label}>
            <dt className="text-[12px] text-muted">{label}</dt>
            <dd className="mt-1 font-mono text-[18px] text-ink tabular-nums">{value}</dd>
          </div>
        ))}
      </dl>
      <pre className="mt-6 overflow-x-auto rounded-lg bg-background px-3 py-3 font-mono text-[12px] leading-5 text-ink">
        {`activity_rate_7d_plus =
  active pools aged >= 7 days
  / classifiable pools aged >= 7 days
  * 100`}
      </pre>
      <p className="mt-3 text-[12px] leading-5 text-muted">
        Documented defaults. The live methodology page shows whatever the running API is serving.
      </p>
    </div>
  );
}
