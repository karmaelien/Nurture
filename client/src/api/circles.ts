import { request } from './client.ts'
import type {
  CircleDetail,
  CircleSummary,
  CreateCircleRequest,
  InviteRequest,
  MessageResponse,
  Recipient,
  RecipientInput,
  Relationship,
  UpdateRecipientRequest,
} from './types.ts'

const circlePath = (circleId: string) => `/api/circles/${encodeURIComponent(circleId)}`
const recipientPath = (circleId: string, recipientId: string) =>
  `${circlePath(circleId)}/recipients/${encodeURIComponent(recipientId)}`

export const circlesApi = {
  detail: (circleId: string) => request<{ circle: CircleDetail }>(circlePath(circleId)),
  create: (body: CreateCircleRequest) => request<{ circle: CircleSummary }>('/api/circles', { method: 'POST', body }),
  addRecipient: (circleId: string, body: RecipientInput) =>
    request<{ recipient: Recipient }>(`${circlePath(circleId)}/recipients`, { method: 'POST', body }),
  updateRecipient: (circleId: string, recipientId: string, body: UpdateRecipientRequest) =>
    request<{ recipient: Recipient }>(recipientPath(circleId, recipientId), { method: 'PATCH', body }),
  setRelationship: (circleId: string, recipientId: string, relationship: Relationship | null) =>
    request<{ recipient: Recipient }>(`${recipientPath(circleId, recipientId)}/relationship`, {
      method: 'PUT',
      body: { relationship },
    }),
  /** Owner only. Removes another caregiver; see the contract for what changes with them. */
  removeMember: (circleId: string, userId: string) =>
    request<void>(`${circlePath(circleId)}/members/${encodeURIComponent(userId)}`, { method: 'DELETE' }),
  /** Owner only. The same message whether or not the email has an account. */
  invite: (circleId: string, body: InviteRequest) =>
    request<MessageResponse>(`${circlePath(circleId)}/invites`, { method: 'POST', body }),
}
