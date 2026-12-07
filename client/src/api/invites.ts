import { request } from './client.ts'
import type { Invite } from './types.ts'

const invitePath = (circleId: string) => `/api/invites/${encodeURIComponent(circleId)}`

/** The signed-in user's own invites. Sending one is `circlesApi.invite`. */
export const invitesApi = {
  list: () => request<{ invites: Invite[] }>('/api/invites'),
  accept: (circleId: string) => request<void>(`${invitePath(circleId)}/accept`, { method: 'POST' }),
  decline: (circleId: string) => request<void>(`${invitePath(circleId)}/decline`, { method: 'POST' }),
}
