'use client';

import Link from 'next/link';
import { ErrorNotice } from '../components/ui/data-state';

export default function AppError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <div className="mx-auto flex min-h-screen max-w-lg flex-col justify-center bg-background px-6 py-16">
      <ErrorNotice
        title="This screen failed to render"
        detail={error.message}
        onRetry={reset}
      />
      <Link href="/" className="mt-4 text-[13px] font-medium text-ink hover:underline">
        Back to PoolTrace
      </Link>
    </div>
  );
}
