import { createContext, useContext } from 'react'
import type { AssistantSource, AssistantTurn, CircleSummary } from '../../api/types.ts'
import { MAX_HISTORY_TURNS, MAX_TURN_LENGTH } from './schemas.ts'

export type ChatMessage =
  | {
      id: string
      role: 'user'
      text: string
      /** The person it was asked about, or null for everyone. Switching people later doesn't change it. */
      recipientId: string | null
      /** Why the question got no answer, shown with a way to send it again. */
      error?: string
    }
  | { id: string; role: 'assistant'; text: string; sources: AssistantSource[] }

export type AssistantChat = {
  open: boolean
  setOpen: (open: boolean) => void
  /** The circle questions are about; undefined on pages without one. */
  circle: CircleSummary | undefined
  /** The person the "Care profile" filter is set to, or null for everyone. */
  recipientId: string | null
  setRecipientId: (id: string) => void
  messages: ChatMessage[]
  /** The question being typed, kept while the panel is closed. */
  draft: string
  setDraft: (draft: string) => void
  /** True while this circle's conversation waits for an answer. */
  pending: boolean
  newChat: () => void
  ask: (question: string) => void
  /** Sends a question that failed again, about the person it was first asked about. */
  retry: (messageId: string) => void
}

export const ASSISTANT_PANEL_ID = 'assistant-panel'

export const AssistantContext = createContext<AssistantChat | null>(null)

export function useAssistant() {
  const chat = useContext(AssistantContext)
  if (!chat) throw new Error('useAssistant requires AssistantProvider')
  return chat
}

/**
 * The turns the server needs for a follow-up question: the most recent answered ones, oldest first.
 * Questions that got no answer are left out, since the server never saw them.
 */
export function historyBefore(messages: ChatMessage[]): AssistantTurn[] {
  const answered = messages.filter((message) => message.role === 'assistant' || !message.error)
  return answered.slice(-MAX_HISTORY_TURNS).map((message) => ({
    role: message.role,
    text: message.text.slice(0, MAX_TURN_LENGTH),
  }))
}
