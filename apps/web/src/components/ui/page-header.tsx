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
        <h1 className="text-[28px] font-semibold leading-[1.1] tracking-[-0.03em] text-ink sm:text-[34px]">
          {title}
        </h1>
        {description ? (
          <p className="mt-1.5 max-w-2xl text-[14px] leading-6 text-muted">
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
