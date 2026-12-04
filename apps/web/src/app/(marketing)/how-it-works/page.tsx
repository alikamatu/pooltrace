import Link from 'next/link';
import { Container } from '../../../components/marketing/container';
import { ClosingBand, PageIntro } from '../../../components/marketing/page-intro';
import { marketingMeta } from '../../../lib/marketing-meta';

export const metadata = marketingMeta(
  'How it works',
  'How PoolTrace uses the CoinGecko Onchain API to discover Solana pools, store liquidity events, and classify activity without treating missing data as zero.',
  '/how-it-works',
);

const ENDPOINTS = [
  ['Supported networks', 'GET /onchain/networks'],
  ['DEXs on Solana', 'GET /onchain/networks/solana/dexes'],
  ['Pool discovery and filtering', 'GET /onchain/pools/megafilter'],
  ['Pool details and composition', 'GET /onchain/networks/solana/pools/{pool_address}'],
  ['Liquidity add and remove events', 'GET /onchain/networks/solana/pools/{pool_address}/liquidity_events'],
  ['Pool OHLCV candles', 'GET /onchain/networks/solana/pools/{pool_address}/ohlcv/{timeframe}'],
] as const;

const TOC = [
  ['#sources', 'Sources'],
  ['#pipeline', 'What is stored'],
  ['#classification', 'Classification'],
  ['#formulas', 'Formulas'],
  ['#limits', 'Limits'],
  ['#cadence', 'Cadence'],
] as const;

export default function HowItWorksPage() {
  return (
    <>
      <PageIntro
        eyebrow="How it works"
        title="Observed facts, then a rate."
        lede="PoolTrace does not invent a reserve history. It stores what the CoinGecko Onchain API returned for Solana pools, then applies rules that leave unknown values unknown."
      />
      <Container className="grid gap-12 py-14 lg:grid-cols-[180px_minmax(0,1fr)] sm:py-16">
        <nav className="hidden lg:block" aria-label="On this page">
          <ul className="sticky top-24 space-y-2 text-[13px]">
            {TOC.map(([href, label]) => (
              <li key={href}>
                <a href={href} className="text-muted hover:text-ink">
                  {label}
                </a>
              </li>
            ))}
          </ul>
        </nav>
        <article className="max-w-[68ch]">
          <section id="sources" className="scroll-mt-24">
            <h2 className="text-[1.4rem] font-medium tracking-[-0.03em] text-ink">
              Where the data comes from
            </h2>
            <p className="mt-3 text-[15px] leading-7 text-ink-secondary">
              CoinGecko&apos;s Onchain API is the data engine. Requests leave from a server-side
              client. The key stays off the browser. Responses are validated before they are
              stored, and the raw payload is kept so a derived figure can be traced back to an
              observation.
            </p>
            <ul className="mt-6 divide-y divide-border border-y border-border">
              {ENDPOINTS.map(([purpose, path]) => (
                <li key={path} className="flex flex-col gap-1 py-3 sm:flex-row sm:items-baseline sm:justify-between sm:gap-6">
                  <span className="text-[14px] text-ink">{purpose}</span>
                  <code className="font-mono text-[12px] text-muted">{path}</code>
                </li>
              ))}
            </ul>
            <p className="mt-4 text-[14px] leading-6 text-ink-secondary">
              Solana enters as pool addresses, DEX identifiers, token mints, and transaction
              hashes. Those hashes link to a public explorer. The analytics themselves are driven
              by CoinGecko&apos;s Solana on-chain data, not by the explorer link.
            </p>
          </section>

          <section id="pipeline" className="mt-14 scroll-mt-24">
            <h2 className="text-[1.4rem] font-medium tracking-[-0.03em] text-ink">
              What gets stored
            </h2>
            <ol className="mt-4 space-y-4 text-[15px] leading-7 text-ink-secondary">
              <li>
                <span className="font-medium text-ink">DEX registry.</span> PumpSwap and Meteora
                DAMM v2 are resolved from the Solana DEX list at runtime.
              </li>
              <li>
                <span className="font-medium text-ink">Pools.</span> Megafilter pages are upserted
                without dropping low-reserve pools from the initial cohort.
              </li>
              <li>
                <span className="font-medium text-ink">Snapshots.</span> Reserve, volume, price,
                and transaction counts are appended with a UTC <code className="font-mono text-[13px]">observed_at</code>.
                They are not overwritten in place.
              </li>
              <li>
                <span className="font-medium text-ink">Liquidity events.</span> Adds and removals
                are cursor-paginated and deduplicated. USD volume on an event is a flow, not a
                change in TVL.
              </li>
              <li>
                <span className="font-medium text-ink">OHLCV.</span> Daily candles store price and
                trading volume. They are never used as a proxy for historical reserves.
              </li>
            </ol>
          </section>

          <section id="classification" className="mt-14 scroll-mt-24">
            <h2 className="text-[1.4rem] font-medium tracking-[-0.03em] text-ink">
              When a pool counts as active
            </h2>
            <p className="mt-3 text-[15px] leading-7 text-ink-secondary">
              All three inputs have to be present, and all three gates have to pass. If any input
              is missing, the pool is unclassifiable. It is excluded from the denominator. It is
              not called inactive, and the missing number is not replaced with zero.
            </p>
            <dl className="mt-5 grid gap-3 sm:grid-cols-3">
              {[
                ['Reserve', '≥ $5,000'],
                ['24h volume', '≥ $1,000'],
                ['24h transactions', '≥ 10'],
              ].map(([label, value]) => (
                <div key={label} className="rounded-lg border border-border px-3 py-3">
                  <dt className="text-[12px] text-muted">{label}</dt>
                  <dd className="mt-1 font-mono text-[16px] text-ink">{value}</dd>
                </div>
              ))}
            </dl>
            <p className="mt-4 text-[13px] leading-6 text-muted">
              These are the defaults shipped with PoolTrace. The in-app methodology page shows the
              thresholds the running API is serving.
            </p>
          </section>

          <section id="formulas" className="mt-14 scroll-mt-24">
            <h2 className="text-[1.4rem] font-medium tracking-[-0.03em] text-ink">Formulas</h2>
            <div className="mt-4 space-y-5">
              <Formula
                title="Age-based activity"
                code={`activity_rate_7d_plus = (active pools aged >= 7 days / classifiable pools aged >= 7 days) * 100
activity_rate_30d_plus = (active pools aged >= 30 days / classifiable pools aged >= 30 days) * 100`}
                note="Cross-sectional rates. Not a continuous survival probability."
              />
              <Formula
                title="Liquidity event flow"
                code={`gross_adds_usd = SUM(volume_in_usd WHERE kind = 'add')
gross_removals_usd = SUM(volume_in_usd WHERE kind = 'remove')
net_lp_event_flow_usd = gross_adds_usd - gross_removals_usd`}
                note="An event-time flow. Not current TVL, historical TVL, or an exact reserve delta."
              />
            </div>
            <p className="mt-4 text-[15px] leading-7 text-ink-secondary">
              Fixed windows after creation, the first 7 days and the first 30 days, are calculated
              only when the window has elapsed, event history covers the whole window, pagination
              finished, and events were deduplicated.
            </p>
          </section>

          <section id="limits" className="mt-14 scroll-mt-24">
            <h2 className="text-[1.4rem] font-medium tracking-[-0.03em] text-ink">
              What this will not claim
            </h2>
            <ul className="mt-4 space-y-3 text-[15px] leading-7 text-ink-secondary">
              <li>Liquidity events are not claimed for every Solana DEX. The first coverage is PumpSwap and Meteora DAMM v2.</li>
              <li>Event history is available from May 2026. Earlier pools are left out of launch-window flow math.</li>
              <li>Snapshots start when PoolTrace starts running. There is no retrofitted reserve curve.</li>
              <li>DEX comparisons use the same age windows, thresholds, currency, and coverage rules, and they show total, classifiable, and unclassifiable counts.</li>
            </ul>
          </section>

          <section id="cadence" className="mt-14 scroll-mt-24">
            <h2 className="text-[1.4rem] font-medium tracking-[-0.03em] text-ink">
              How often it refreshes
            </h2>
            <p className="mt-3 text-[15px] leading-7 text-ink-secondary">
              Scheduled jobs write into PostgreSQL. These are the default intervals in the project
              environment.
            </p>
            <ul className="mt-4 divide-y divide-border border-y border-border text-[14px]">
              {[
                ['Pool discovery', '15 minutes'],
                ['Snapshots', '120 minutes'],
                ['Liquidity events', '360 minutes'],
                ['Analytics summary', '120 minutes'],
              ].map(([job, interval]) => (
                <li key={job} className="flex items-center justify-between py-2.5">
                  <span className="text-ink">{job}</span>
                  <span className="font-mono text-[12px] text-muted">{interval}</span>
                </li>
              ))}
            </ul>
            <p className="mt-6 text-[15px] leading-7 text-ink-secondary">
              The live definitions, including the attribution string returned by the API, are on
              the{' '}
              <Link href="/app/methodology" className="text-ink underline decoration-border-strong underline-offset-4 hover:decoration-accent">
                methodology screen
              </Link>
              . Market data is powered by the{' '}
              <a
                href="https://www.coingecko.com/en/api"
                className="text-ink underline decoration-border-strong underline-offset-4 hover:decoration-accent"
              >
                CoinGecko API
              </a>
              .
            </p>
          </section>
        </article>
      </Container>
      <ClosingBand
        title="See the gates applied to a sample book."
        body="The preview classifies six fictional rows with these rules, so you can watch a miss, a pass, and a missing input without pretending the rows are on-chain."
        primary={{ href: '/preview', label: 'Open the preview' }}
        secondary={{ href: '/app/methodology', label: 'Live methodology' }}
      />
    </>
  );
}

function Formula({ title, code, note }: { title: string; code: string; note: string }) {
  return (
    <div>
      <h3 className="text-[15px] font-medium text-ink">{title}</h3>
      <pre className="mt-2 overflow-x-auto rounded-lg bg-surface px-3 py-3 font-mono text-[12px] leading-5 text-ink">
        {code}
      </pre>
      <p className="mt-2 text-[13px] leading-6 text-muted">{note}</p>
    </div>
  );
}
