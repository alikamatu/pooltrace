import { QueryClient } from '@tanstack/react-query';
import { ApiContractError, ApiStatusError } from './api-client';

export function createQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: 30_000,
        // A 4xx or a contract mismatch will fail the same way again.
        retry: (failures, error) =>
          failures < 1 &&
          !(error instanceof ApiContractError) &&
          !(error instanceof ApiStatusError && error.status < 500),
        refetchOnWindowFocus: false,
      },
    },
  });
}
