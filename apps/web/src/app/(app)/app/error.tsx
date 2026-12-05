'use client';

import Link from 'next/link';
import { ErrorNotice } from '../../../components/ui/data-state';

/** Keeps the sidebar and header when one screen fails to render. */
export default function ScreenError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <div className="mx-auto max-w-lg py-16">
      <ErrorNotice title="This screen failed to render" detail={error.message} onRetry={reset} />
      <Link href="/app" className="mt-4 inline-block text-[13px] font-medium text-ink hover:underline">
        Back to the overview
      </Link>
    </div>
  );
}
