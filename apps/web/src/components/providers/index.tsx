"use client";

import { useState, type ReactNode } from "react";
import { MutationCache, QueryCache, QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ApiError } from "@/lib/api/errors";
import { reportError } from "@/lib/monitoring";
import { qk } from "@/lib/api/queries";
import { AuthProvider } from "./auth";
import { ToastProvider } from "./toast";

export function Providers({ children }: { children: ReactNode }) {
  const [client] = useState<QueryClient>(
    (): QueryClient =>
      new QueryClient({
        // Server failures and app bugs go to error tracking (a no-op without a Sentry DSN).
        queryCache: new QueryCache({ onError: (e, q) => reportError(e, { query: String(q.queryKey[0]) }) }),
        mutationCache: new MutationCache({
          onError: (e) => reportError(e, { kind: "mutation" }),
          // Any write may have used an AI or video allowance, so the "left today" counts refresh.
          onSettled: (): void => void client.invalidateQueries({ queryKey: qk.usage }),
        }),
        defaultOptions: {
          queries: {
            staleTime: 30_000,
            refetchOnWindowFocus: true,
            // Retry only what the API says is retryable (network, 5xx), at most twice. A 429 means a limit was hit:
            // retrying straight away would only spend more of it.
            retry: (count, e) => count < 2 && (!(e instanceof ApiError) || (e.retryable && e.status !== 429)),
          },
          mutations: { retry: false },
        },
      }),
  );
  return (
    <QueryClientProvider client={client}>
      <AuthProvider>
        <ToastProvider>{children}</ToastProvider>
      </AuthProvider>
    </QueryClientProvider>
  );
}
