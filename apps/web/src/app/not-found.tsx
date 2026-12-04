import Link from 'next/link';
import { Mark } from '../components/marketing/mark';

export default function NotFound() {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-background px-6 text-center text-ink">
      <Mark className="size-12" />
      <h1 className="mt-5 text-[22px] font-medium tracking-[-0.03em]">Page not found</h1>
      <p className="mt-2 max-w-sm text-[14px] leading-6 text-muted">
        That route is not part of PoolTrace.
      </p>
      <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
        <Link
          href="/"
          className="inline-flex h-9 items-center rounded-md bg-accent px-3 text-[13px] font-medium text-on-accent hover:bg-accent-hover"
        >
          Back to PoolTrace
        </Link>
        <Link
          href="/app"
          className="inline-flex h-9 items-center rounded-md border border-border px-3 text-[13px] font-medium text-ink hover:bg-surface"
        >
          Open app
        </Link>
      </div>
    </div>
  );
}
