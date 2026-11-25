import { QueryClientProvider } from '@tanstack/react-query';
import { queryClient } from './queryClient';

/** App-wide TanStack Query provider. */
export function AppProviders({ children }) {
  return <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>;
}
