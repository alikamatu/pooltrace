import type { ReactNode } from 'react';

export function PageHeader({
  title,
  description,
  meta,
}: {
  title: string;
  description?: string;
  meta?: ReactNode;
}) {
  return (
    <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
      <div className="min-w-0">
        <h1 className="text-[20px] font-medium tracking-[-0.02em] text-ink">
          {title}
        </h1>
        {description ? (
          <p className="mt-1 max-w-2xl text-[13px] leading-5 text-muted">
            {description}
          </p>
        ) : null}
      </div>
      {meta ? (
        <div className="shrink-0 text-[12px] leading-5 text-muted sm:text-right">
          {meta}
        </div>
      ) : null}
    </div>
  );
}
