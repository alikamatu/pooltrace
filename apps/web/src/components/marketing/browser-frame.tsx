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
    <div className="overflow-hidden rounded-xl border border-border bg-surface-raised shadow-[0_24px_70px_-36px_rgba(10,10,11,0.35)] dark:shadow-[0_24px_70px_-36px_rgba(0,0,0,0.65)]">
      <div className="flex h-10 items-center gap-3 border-b border-border px-3">
        <span className="flex gap-1.5" aria-hidden="true">
          <span className="size-2 rounded-full bg-border-strong" />
          <span className="size-2 rounded-full bg-border-strong" />
          <span className="size-2 rounded-full bg-border-strong" />
        </span>
        <p className="min-w-0 flex-1 truncate text-[12px] text-muted">{label}</p>
        <span className="shrink-0 rounded-md border border-border px-1.5 py-0.5 text-[10px] font-medium tracking-[0.04em] text-muted uppercase">
          Sample book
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
