import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { authApi } from '../../api/auth.ts'
import { ApiError } from '../../api/client.ts'
import { clearToken, getToken, setToken } from '../../api/token.ts'
import type { AuthResponse, Session } from '../../api/types.ts'
import { disableMedicationNotifications } from '../medications/medication-notifications.ts'

export const sessionKey = ['session'] as const

async function loadSession(): Promise<Session | null> {
  if (!getToken()) return null
  try {
    return await authApi.me()
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) {
      clearToken()
      return null
    }
    throw error
  }
}

/**
 * Rechecked when you return to the tab, at most every 5 minutes, so circles you were added to or
 * removed from show up without a reload. A 404 from any request also rechecks it (see Providers).
 */
export function useSession() {
  return useQuery({
    queryKey: sessionKey,
    queryFn: loadSession,
    staleTime: 5 * 60_000,
    refetchOnWindowFocus: true,
    retry: false,
  })
}

/** For components rendered behind RequireSession, where the session is guaranteed. */
export function useRequiredSession(): Session {
  const { data } = useSession()
  if (!data) throw new Error('useRequiredSession must be used inside RequireSession')
  return data
}

function useStartSession() {
  const queryClient = useQueryClient()
  return ({ token, ...session }: AuthResponse) => {
    setToken(token)
    queryClient.setQueryData<Session | null>(sessionKey, session)
  }
}

export function useLogin() {
  const startSession = useStartSession()
  return useMutation({ mutationFn: authApi.login, onSuccess: startSession })
}

export function useRegister() {
  const startSession = useStartSession()
  return useMutation({ mutationFn: authApi.register, onSuccess: startSession })
}

/** Full page loads go through here, so tests can observe them. */
export const pageNavigation = { replace: (path: string) => window.location.replace(path) }

/**
 * Ends the session on this device and loads `destination` fresh. Never throws, so it signs out locally
 * even when the server is unreachable. Pass `revokeOnServer: false` when the server already revoked the
 * session, as after a password reset.
 */
export async function signOut(destination = '/login', { revokeOnServer = true } = {}) {
  // Push reminders are delivered to family members, not sessions, so this device has to unsubscribe itself.
  await disableMedicationNotifications().catch(() => undefined)
  if (revokeOnServer) await authApi.logout().catch(() => undefined)
  clearToken()
  // A full page load guarantees no cached care data survives in memory,
  // which matters on computers that family members share.
  pageNavigation.replace(destination)
}

export function useLogout() {
  return useMutation({ mutationFn: () => signOut() })
}
