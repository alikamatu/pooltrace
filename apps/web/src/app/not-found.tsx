import Link from 'next/link';

export default function NotFound() {
  return (
    <div className="mx-auto flex max-w-md flex-col items-center px-4 py-16 text-center">
      <img src="/logo/mark.svg" alt="" width={36} height={36} className="size-9" />
      <h1 className="mt-4 text-[20px] font-medium tracking-[-0.02em] text-ink">
        Page not found
      </h1>
      <p className="mt-1 text-[13px] leading-5 text-muted">
        That route is not part of PoolTrace.
      </p>
      <Link
        href="/"
        className="mt-4 inline-flex h-8 items-center rounded-md bg-accent px-3 text-[13px] font-medium text-on-accent hover:bg-accent-hover"
      >
        Back to overview
      </Link>
    </div>
  );
}
