import type { ReactNode } from 'react';

/**
 * What a chart proves, what it does not, and how much to trust it. Sits under
 * a chart so a reader meets the caveat before drawing a conclusion.
 */
export function ChartNote({
  shows,
  doesNotShow,
  confidence,
}: {
  shows: ReactNode;
  doesNotShow: ReactNode;
  confidence?: ReactNode;
}) {
  return (
    <dl className="mt-4 grid gap-x-6 gap-y-2 border-t border-border pt-3 text-[12px] leading-5 sm:grid-cols-3">
      <NoteItem term="What it shows">{shows}</NoteItem>
      <NoteItem term="What it doesn't">{doesNotShow}</NoteItem>
      {confidence ? <NoteItem term="Confidence">{confidence}</NoteItem> : null}
    </dl>
  );
}

function NoteItem({ term, children }: { term: string; children: ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-[11px] font-medium uppercase tracking-[0.06em] text-muted">{term}</dt>
      <dd className="mt-0.5 text-ink-secondary">{children}</dd>
    </div>
  );
}
