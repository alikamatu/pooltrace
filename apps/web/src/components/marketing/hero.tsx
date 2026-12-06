import Link from 'next/link';
import { Container } from './container';
import { HeroVisual } from './hero-visual';
import { PrimaryLink, SecondaryLink } from './links';
import { Reveal } from './motion';

export function Hero() {
  return (
    <section className="relative overflow-hidden">
      <div
        className="pointer-events-none absolute -top-32 left-1/3 h-[520px] w-[720px] -translate-x-1/2 rounded-full bg-accent/[0.06] blur-3xl dark:bg-accent/[0.13]"
        aria-hidden="true"
      />
      <div
        className="bg-grid pointer-events-none absolute inset-0 opacity-45 [mask-image:radial-gradient(ellipse_at_center,black_12%,transparent_72%)]"
        aria-hidden="true"
      />
      <Container className="relative grid items-center gap-12 py-16 sm:py-24 lg:grid-cols-[minmax(0,1.15fr)_minmax(300px,480px)] lg:gap-8 lg:py-28">
        <div>
          <Reveal y={14}>
            <span className="inline-flex items-center gap-2 rounded-full bg-surface px-3.5 py-1.5 text-[12px] font-semibold tracking-[0.06em] text-ink-secondary uppercase">
              <span className="size-2 rounded-full bg-accent" aria-hidden="true" />
              Solana Liquidity Intelligence
            </span>
          </Reveal>
          <Reveal delay={0.06} y={20}>
            <h1 className="mt-6 max-w-[13ch] text-balance text-[3.1rem] font-semibold leading-[0.96] tracking-[-0.045em] text-ink sm:text-[4.5rem] lg:text-[5.25rem]">
              Which Solana Pools Survive After Launch?
            </h1>
          </Reveal>
          <Reveal delay={0.12} y={18}>
            <p className="mt-6 max-w-lg text-[17px] leading-8 text-ink-secondary sm:text-[18px]">
              PoolTrace records liquidity adds and removals and measures whether long-tail pools
              stay active as they age. Event coverage starts with PumpSwap and Meteora DAMM v2,
              powered by the CoinGecko Onchain API.
            </p>
          </Reveal>
          <Reveal delay={0.18} y={14}>
            <div className="mt-8 flex flex-wrap items-center gap-3">
              <PrimaryLink href="/app">Open App</PrimaryLink>
              <SecondaryLink href="/how-it-works">How It Works</SecondaryLink>
            </div>
            <p className="mt-5 text-[13px] text-muted">
              Research analytics. Not a trading terminal and not investment advice.
            </p>
            <div className="mt-7 flex flex-wrap items-center gap-2 text-[12px] text-muted">
              <Link
                href="https://www.coingecko.com/en/api"
                target="_blank"
                rel="noreferrer"
                className="rounded-full bg-surface px-3 py-1 font-medium text-ink-secondary transition-colors hover:bg-surface-tint hover:text-ink"
              >
                CoinGecko Onchain API
              </Link>
              <span className="rounded-full bg-surface px-3 py-1">PumpSwap</span>
              <span className="rounded-full bg-surface px-3 py-1">Meteora DAMM v2</span>
              <span className="rounded-full bg-surface px-3 py-1">Solana</span>
            </div>
          </Reveal>
        </div>
        <Reveal delay={0.14} y={24}>
          <HeroVisual />
        </Reveal>
      </Container>
    </section>
  );
}
