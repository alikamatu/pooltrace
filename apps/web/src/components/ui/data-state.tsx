import { AlertTriangle } from 'lucide-react';
import type { ReactNode } from 'react';

export function Skeleton({ className = '' }: { className?: string }) {
  return (
    <div
      className={`animate-pulse rounded-md bg-surface ${className}`}
      aria-hidden="true"
    />
  );
}

export function KpiSkeleton({ count = 5 }: { count?: number }) {
  return (
    <div
      role="status"
      aria-live="polite"
      className={`grid gap-3 ${count <= 2 ? 'grid-cols-1 sm:grid-cols-2' : 'grid-cols-1 sm:grid-cols-2 xl:grid-cols-5'}`}
    >
      <span className="sr-only">Loading figures</span>
      {Array.from({ length: count }, (_, index) => (
        <div
          key={index}
          className="rounded-2xl bg-surface-raised px-5 py-4 shadow-card"
        >
          <Skeleton className="h-3 w-20" />
          <Skeleton className="mt-3 h-7 w-24" />
          <Skeleton className="mt-3 h-3 w-32" />
        </div>
      ))}
    </div>
  );
}

export function ChartSkeleton() {
  return (
    <div role="status" aria-live="polite" className="px-2 py-2">
      <span className="sr-only">Loading chart</span>
      <Skeleton className="h-[200px] w-full rounded-lg" />
    </div>
  );
}

export function TableSkeleton({ rows = 8 }: { rows?: number }) {
  return (
    <div role="status" aria-live="polite" className="px-4 py-3">
      <span className="sr-only">Loading table</span>
      <div className="space-y-2">
        {Array.from({ length: rows }, (_, index) => (
          <Skeleton key={index} className="h-8 w-full" />
        ))}
      </div>
    </div>
  );
}

export function DocSkeleton() {
  return (
    <div role="status" aria-live="polite" className="max-w-[720px] space-y-4">
      <span className="sr-only">Loading methodology</span>
      <Skeleton className="h-6 w-48" />
      <Skeleton className="h-4 w-full" />
      <Skeleton className="h-4 w-5/6" />
      <Skeleton className="mt-6 h-24 w-full" />
      <Skeleton className="h-24 w-full" />
    </div>
  );
}

export function EmptyState({
  title,
  description,
  compact = false,
}: {
  title: string;
  description: string;
  compact?: boolean;
}) {
  return (
    <div
      className={`flex flex-col items-center text-center ${compact ? 'px-4 py-8' : 'px-6 py-14'}`}
    >
      <img
        src="/logo/mark.svg"
        alt=""
        width={32}
        height={32}
        className="size-8"
      />
      <p className="mt-3 text-[13px] font-medium text-ink">{title}</p>
      <p className="mt-1 max-w-sm text-[12px] leading-5 text-muted">{description}</p>
    </div>
  );
}

export function ErrorNotice({
  title = 'Unable to load data',
  detail,
  onRetry,
}: {
  title?: string;
  detail?: string;
  onRetry?: () => void;
}) {
  return (
    <div
      role="alert"
      className="flex flex-wrap items-start justify-between gap-3 rounded-2xl border-l-2 border-l-danger bg-surface-raised px-4 py-3 shadow-card"
    >
      <div className="min-w-0">
        <p className="text-[13px] font-medium text-ink">{title}</p>
        {detail ? (
          <p className="mt-0.5 text-[12px] leading-5 text-muted">{detail}</p>
        ) : null}
      </div>
      {onRetry ? (
        <button
          type="button"
          onClick={onRetry}
          className="h-7 shrink-0 rounded-md border border-border bg-surface-raised px-2.5 text-[12px] font-medium text-ink hover:bg-background"
        >
          Retry
        </button>
      ) : null}
    </div>
  );
}

export function StaleNotice({
  title,
  detail,
  action,
}: {
  title: string;
  detail?: string;
  action?: ReactNode;
}) {
  return (
    <div
      role="status"
      className="flex flex-wrap items-start justify-between gap-3 rounded-2xl border-l-2 border-l-warning bg-surface-raised px-4 py-3 shadow-card"
    >
      <div className="flex min-w-0 items-start gap-2">
        <AlertTriangle className="mt-0.5 size-4 shrink-0 text-warning" aria-hidden="true" />
        <div className="min-w-0">
          <p className="text-[13px] font-medium text-ink">{title}</p>
          {detail ? (
            <p className="mt-0.5 text-[12px] leading-5 text-muted">{detail}</p>
          ) : null}
        </div>
      </div>
      {action ? <div className="shrink-0">{action}</div> : null}
    </div>
  );
}

export function Panel({
  title,
  description,
  action,
  children,
  bleed = false,
}: {
  title: string;
  description?: string;
  action?: ReactNode;
  children: ReactNode;
  bleed?: boolean;
}) {
  return (
    <section className="rounded-2xl bg-surface-raised shadow-card">
      <div className="flex flex-wrap items-start justify-between gap-3 px-5 py-4">
        <div className="min-w-0">
          <h2 className="text-[15px] font-semibold tracking-[-0.015em] text-ink">{title}</h2>
          {description ? (
            <p className="mt-0.5 max-w-2xl text-[13px] leading-5 text-muted">
              {description}
            </p>
          ) : null}
        </div>
        {action ? <div className="shrink-0">{action}</div> : null}
      </div>
      <div className={bleed ? 'border-t border-border/60' : 'px-5 pb-5'}>{children}</div>
    </section>
  );
}
