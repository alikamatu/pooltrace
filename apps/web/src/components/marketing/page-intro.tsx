import type { ReactNode } from 'react';
import { Container } from './container';
import { PrimaryLink, SecondaryLink } from './links';
import { Reveal } from './motion';

export function PageIntro({
  eyebrow,
  title,
  lede,
}: {
  eyebrow: string;
  title: string;
  lede: string;
}) {
  return (
    <header className="relative overflow-hidden">
      <div
        className="pointer-events-none absolute -top-24 left-1/2 h-[340px] w-[720px] -translate-x-1/2 rounded-full bg-accent/[0.06] blur-3xl dark:bg-accent/[0.12]"
        aria-hidden="true"
      />
      <Container className="relative py-20 sm:py-28 lg:py-32">
        <Reveal y={18}>
          <span className="inline-flex items-center rounded-full bg-surface px-3.5 py-1 text-[12px] font-semibold tracking-[0.06em] text-accent uppercase">
            {eyebrow}
          </span>
          <h1 className="mt-6 max-w-[16ch] text-balance text-[2.75rem] font-semibold leading-[1.0] tracking-[-0.04em] text-ink sm:text-[4rem] lg:text-[4.75rem]">
            {title}
          </h1>
          <p className="mt-6 max-w-2xl text-[17px] leading-8 text-ink-secondary sm:text-[19px]">
            {lede}
          </p>
        </Reveal>
      </Container>
    </header>
  );
}

export function ClosingBand({
  title,
  body,
  primary = { href: '/app', label: 'Open App' },
  secondary = { href: '/how-it-works', label: 'How It Works' },
}: {
  title: string;
  body: string;
  primary?: { href: string; label: string };
  secondary?: { href: string; label: string } | null;
}) {
  return (
    <section className="py-12 sm:py-20">
      <Container>
        <Reveal>
          <div className="relative overflow-hidden rounded-[2rem] bg-surface px-6 py-14 sm:px-14 sm:py-20">
            <div
              className="pointer-events-none absolute -top-24 -right-24 size-80 rounded-full bg-accent/10 blur-3xl dark:bg-accent/20"
              aria-hidden="true"
            />
            <div className="relative max-w-2xl">
              <h2 className="text-balance text-[2.25rem] font-semibold leading-[1.04] tracking-[-0.04em] text-ink sm:text-[3.25rem]">
                {title}
              </h2>
              <p className="mt-4 max-w-xl text-[16px] leading-7 text-ink-secondary sm:text-[17px]">
                {body}
              </p>
              <div className="mt-8 flex flex-wrap gap-3">
                <PrimaryLink href={primary.href}>{primary.label}</PrimaryLink>
                {secondary ? (
                  <SecondaryLink href={secondary.href}>{secondary.label}</SecondaryLink>
                ) : null}
              </div>
            </div>
          </div>
        </Reveal>
      </Container>
    </section>
  );
}

export function Prose({ children }: { children: ReactNode }) {
  return (
    <div className="max-w-[68ch] space-y-5 text-[16px] leading-8 text-ink-secondary">{children}</div>
  );
}
