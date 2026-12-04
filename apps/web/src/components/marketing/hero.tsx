import Link from 'next/link';
import { Container } from './container';
import { HeroVisual } from './hero-visual';
import { PrimaryLink, SecondaryLink } from './links';

export function Hero() {
  return (
    <section className="relative overflow-hidden border-b border-border">
      <div
        className="bg-grid pointer-events-none absolute inset-0 opacity-80 [mask-image:radial-gradient(ellipse_at_center,black_18%,transparent_72%)]"
        aria-hidden="true"
      />
      <div
        className="bg-noise pointer-events-none absolute inset-0 opacity-[0.045] mix-blend-multiply dark:opacity-[0.07] dark:mix-blend-soft-light"
        aria-hidden="true"
      />
      <Container className="relative grid items-center gap-8 py-14 sm:py-20 lg:grid-cols-[minmax(0,1fr)_minmax(280px,520px)] lg:gap-6 lg:py-24">
        <div>
          <p className="text-[12px] font-medium tracking-[0.08em] text-muted uppercase">
            Solana liquidity intelligence
          </p>
          <h1 className="mt-4 max-w-[14ch] text-balance text-[2.6rem] font-medium leading-[0.98] tracking-[-0.045em] text-ink sm:text-6xl lg:text-[4.35rem]">
            Which Solana pools survive after launch?
          </h1>
          <p className="mt-5 max-w-md text-[16px] leading-7 text-ink-secondary">
            PoolTrace records liquidity adds and removals and measures whether long-tail pools
            stay active as they age. Event coverage starts with PumpSwap and Meteora DAMM v2,
            read from the CoinGecko Onchain API.
          </p>
          <div className="mt-7 flex flex-wrap gap-3">
            <PrimaryLink href="/app">Open app</PrimaryLink>
            <SecondaryLink href="/how-it-works">How it works</SecondaryLink>
          </div>
          <p className="mt-4 text-[13px] text-muted">
            Research analytics. Not a trading terminal and not investment advice.
          </p>
          <p className="mt-6 flex flex-wrap gap-x-3 gap-y-1 text-[12px] text-muted">
            <Link
              href="https://www.coingecko.com/en/api"
              className="text-ink-secondary underline decoration-border-strong underline-offset-4 hover:decoration-ink"
            >
              CoinGecko Onchain API
            </Link>
            <span aria-hidden="true">·</span>
            <span>PumpSwap</span>
            <span aria-hidden="true">·</span>
            <span>Meteora DAMM v2</span>
            <span aria-hidden="true">·</span>
            <span>Solana</span>
          </p>
        </div>
        <HeroVisual />
      </Container>
    </section>
  );
}
