import { MutationCache, QueryCache, QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { useEffect, useState, type ReactNode } from 'react'
import { ApiError } from '../api/client.ts'
import { sessionKey } from '../features/auth/session.ts'
import { mocksEnabled } from '../mocks/enabled.ts'
import { DB_KEY } from '../mocks/storage.ts'
import { CareSelectionProvider } from '../features/care/CareSelectionProvider.tsx'

/** How often a burst of 404s may reload the session. */
const SESSION_RECHECK_MS = 10_000

function createQueryClient() {
  let lastRecheck = -Infinity
  // A 404 can mean the user was removed from the circle. Reload the session so the circle
  // leaves the switcher, and setup takes over if it was their last one.
  const recheckSession = (error: unknown) => {
    if (!(error instanceof ApiError) || error.status !== 404) return
    if (Date.now() - lastRecheck < SESSION_RECHECK_MS) return
    lastRecheck = Date.now()
    void client.invalidateQueries({ queryKey: sessionKey })
  }
  const client = new QueryClient({
    queryCache: new QueryCache({ onError: recheckSession }),
    mutationCache: new MutationCache({ onError: recheckSession }),
    defaultOptions: { queries: { refetchOnWindowFocus: false } },
  })
  return client
}

export function Providers({ children }: { children: ReactNode }) {
  const [queryClient] = useState(createQueryClient)
  useEffect(() => {
    if (!mocksEnabled) return
    const refresh = () => {
      void queryClient.invalidateQueries()
    }
    const changed = (event: StorageEvent) => {
      if (event.key !== DB_KEY && event.key !== null) return
      // Read-only dose generation also persists data. Only user writes change this marker,
      // preventing two tabs' background reads from endlessly triggering each other.
      try {
        const previous = event.oldValue ? JSON.parse(event.oldValue).changeId : undefined
        const next = event.newValue ? JSON.parse(event.newValue).changeId : undefined
        if (event.key !== null && event.newValue !== null && previous === next) return
      } catch {
        /* Reload on externally cleared or malformed storage. */
      }
      refresh()
    }
    const visible = () => {
      if (document.visibilityState === 'visible') refresh()
    }
    window.addEventListener('storage', changed)
    window.addEventListener('focus', refresh)
    document.addEventListener('visibilitychange', visible)
    return () => {
      window.removeEventListener('storage', changed)
      window.removeEventListener('focus', refresh)
      document.removeEventListener('visibilitychange', visible)
    }
  }, [queryClient])
  return (
    <QueryClientProvider client={queryClient}>
      <CareSelectionProvider>{children}</CareSelectionProvider>
    </QueryClientProvider>
  )
}
