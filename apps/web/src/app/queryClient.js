import { QueryClient } from '@tanstack/react-query';

/**
 * Shared QueryClient instance.
 * Kept in its own module so `providers.jsx` exports only components
 * (required by react-refresh lint rule).
 */
export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 60_000,
      gcTime: 5 * 60_000,
      retry: 1,
      refetchOnWindowFocus: false,
    },
    mutations: { retry: 0 },
  },
});
