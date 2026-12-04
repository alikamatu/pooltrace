'use client';

import { ErrorNotice } from '../components/ui/data-state';

export default function AppError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <ErrorNotice
      title="This screen failed to render"
      detail={error.message}
      onRetry={reset}
    />
  );
}
