import type { ReactNode } from 'react';
import { Tilt } from './motion';

export function BrowserFrame({
  label,
  children,
  tilt = false,
}: {
  label: string;
  children: ReactNode;
  tilt?: boolean;
}) {
  const frame = (
    <div className="overflow-hidden rounded-3xl bg-surface-raised shadow-float">
      <div className="flex h-11 items-center gap-3 bg-surface/80 px-4">
        <span className="flex gap-1.5" aria-hidden="true">
          <span className="size-2.5 rounded-full bg-border-strong" />
          <span className="size-2.5 rounded-full bg-border-strong" />
          <span className="size-2.5 rounded-full bg-border-strong" />
        </span>
        <p className="min-w-0 flex-1 truncate font-mono text-[12px] text-muted">{label}</p>
        <span className="shrink-0 rounded-full bg-surface-raised px-2.5 py-0.5 text-[10px] font-semibold tracking-[0.06em] text-muted uppercase">
          Sample Book
        </span>
      </div>
      {children}
    </div>
  );

  if (!tilt) {
    return frame;
  }

  return <Tilt>{frame}</Tilt>;
}
