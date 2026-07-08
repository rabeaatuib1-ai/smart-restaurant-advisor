import { MutationCache, QueryCache, QueryClient } from "@tanstack/react-query";
import { createRouter } from "@tanstack/react-router";
import { routeTree } from "./routeTree.gen";
import { handleGlobalAuthError } from "./lib/auth-session";

export const getRouter = () => {
  // Server-side cache layer: keep dashboard data hot for 60s before background
  // refetch, and retain in memory for 10m so persona-switching is instant.
  // Heavy aggregations are recomputed only when underlying data actually changes
  // (mutations invalidate the relevant queryKeys).
  let queryClientRef: QueryClient | undefined;
  const queryClient = new QueryClient({
    queryCache: new QueryCache({
      onError: (error) => {
        void handleGlobalAuthError(error, { queryClient: queryClientRef });
      },
    }),
    mutationCache: new MutationCache({
      onError: (error) => {
        void handleGlobalAuthError(error, { queryClient: queryClientRef });
      },
    }),
    defaultOptions: {
      queries: {
        staleTime: 60_000,
        gcTime: 10 * 60_000,
        refetchOnWindowFocus: false,
        retry: 1,
      },
      mutations: { retry: 0 },
    },
  });
  queryClientRef = queryClient;

  const router = createRouter({
    routeTree,
    context: { queryClient },
    scrollRestoration: true,
    defaultPreloadStaleTime: 0,
  });

  return router;
};
