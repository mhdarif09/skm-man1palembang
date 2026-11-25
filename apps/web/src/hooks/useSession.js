import { useQuery } from '@tanstack/react-query';
import { probe } from '../services/api';

/**
 * Session state for route guards.
 * `probe` never throws → unauthenticated is a normal outcome, not an error.
 */
export function useSession() {
  const { data, isLoading, refetch } = useQuery({
    queryKey: ['session'],
    queryFn: () => probe('/auth/me'),
    staleTime: 60_000,
    retry: false,
  });

  const authenticated = Boolean(data?.ok);

  return {
    status: isLoading ? 'loading' : authenticated ? 'authenticated' : 'unauthenticated',
    user: authenticated ? (data.data?.user ?? data.data?.data?.user ?? null) : null,
    refetch,
  };
}
