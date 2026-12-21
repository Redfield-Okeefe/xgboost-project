import { QueryClient, useQuery } from '@tanstack/react-query';
import { api } from './api';

export const EMPTY_LIST = Object.freeze([]);
export const keys = {
  products: ['products'],
  analytics: ['analytics'],
  summary: ['analytics', 'summary'],
  top: ['analytics', 'top'],
  trend: days => ['analytics', 'trend', days],
  demo: ['demo'],
  sales: ['sales'],
  recent: ['sales', 'recent', 12],
  reports: (filter, page, size) => ['sales', 'report', filter, page, size],
  forecasts: ['forecast'],
  forecast: id => ['forecast', id],
  health: ['health']
};

export function createWorkspaceQueryClient() {
  return new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: 30_000,
        gcTime: 5 * 60_000,
        retry: false,
        refetchOnWindowFocus: true,
        refetchOnReconnect: true
      },
      mutations: { retry: false }
    }
  });
}

export function useApiQuery(queryKey, path, params, options = {}) {
  return useQuery({
    queryKey,
    queryFn: async ({signal}) => (await api.get(path, {params, signal})).data,
    ...options
  });
}

export const useProducts = () => useApiQuery(keys.products, '/products');
export function invalidateGroups(client, ...queryKeys) {
  return Promise.all(queryKeys.map(queryKey => client.invalidateQueries({queryKey})));
}
