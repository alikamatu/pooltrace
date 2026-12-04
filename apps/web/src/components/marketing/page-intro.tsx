import type { ReactNode } from 'react';
import { Container } from './container';
import { PrimaryLink, SecondaryLink } from './links';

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
    <header className="border-b border-border">
      <Container className="py-16 sm:py-24">
        <p className="text-[12px] font-medium tracking-[0.08em] text-muted uppercase">{eyebrow}</p>
        <h1 className="mt-3 max-w-[16ch] text-balance text-[2.4rem] font-medium leading-[1.02] tracking-[-0.04em] text-ink sm:text-5xl">
          {title}
        </h1>
        <p className="mt-4 max-w-xl text-[16px] leading-7 text-ink-secondary">{lede}</p>
      </Container>
    </header>
  );
}

export function ClosingBand({
  title,
  body,
  primary = { href: '/app', label: 'Open app' },
  secondary = { href: '/how-it-works', label: 'How it works' },
}: {
  title: string;
  body: string;
  primary?: { href: string; label: string };
  secondary?: { href: string; label: string } | null;
}) {
  return (
    <section className="border-t border-border">
      <Container className="py-16 sm:py-24">
        <h2 className="max-w-xl text-balance text-[2rem] font-medium tracking-[-0.035em] text-ink sm:text-[2.6rem]">
          {title}
        </h2>
        <p className="mt-3 max-w-lg text-[15px] leading-7 text-ink-secondary">{body}</p>
        <div className="mt-6 flex flex-wrap gap-3">
          <PrimaryLink href={primary.href}>{primary.label}</PrimaryLink>
          {secondary ? <SecondaryLink href={secondary.href}>{secondary.label}</SecondaryLink> : null}
        </div>
      </Container>
    </section>
  );
}

export function Prose({ children }: { children: ReactNode }) {
  return <div className="max-w-[68ch] space-y-4 text-[15px] leading-7 text-ink-secondary">{children}</div>;
}
