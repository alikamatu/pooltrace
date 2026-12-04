export function errorMessage(error: unknown, fallback = 'Something went wrong.'): string {
  if (error instanceof Error) {
    if (error.message === 'Failed to fetch') {
      return 'The PoolTrace API is not reachable.';
    }
    return error.message;
  }
  return fallback;
}
