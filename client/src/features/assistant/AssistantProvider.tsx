import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { useParams } from 'react-router'
import { assistantApi } from '../../api/assistant.ts'
import { errorMessage } from '../../api/client.ts'
import type { CircleSummary } from '../../api/types.ts'
import { useRequiredSession } from '../auth/session.ts'
import { useCareSelection } from '../care/selection.ts'
import { useCircleSelection } from '../circles/selection.ts'
import { AssistantContext, historyBefore, type ChatMessage } from './chat.ts'

// Stands in on pages without a circle, so the person filter hook can still run; it has no one in it.
const NO_CIRCLE: CircleSummary = { id: '', name: '', role: 'member', recipients: [] }

let lastId = 0
const nextId = () => `m${++lastId}`

/**
 * Holds the conversation for each circle while the app is open. Nothing is stored on the device:
 * reloading the page or logging out (which reloads) starts over.
 */
export function AssistantProvider({ children }: { children: ReactNode }) {
  const { circles } = useRequiredSession()
  const selection = useCircleSelection(circles)
  // Pages under /app/circles/:circleId are about that circle, as in AppHeader.
  const { circleId } = useParams()
  const circle = circles.find((item) => item.id === circleId) ?? selection.circle
  const { recipientId, setRecipientId } = useCareSelection(circle ?? NO_CIRCLE)

  const [open, setOpenState] = useState(false)
  const [draft, setDraft] = useState('')
  const [conversations, setConversations] = useState<Record<string, ChatMessage[]>>({})
  // One question at a time per circle.
  const [pendingCircles, setPendingCircles] = useState<ReadonlySet<string>>(new Set())
  const requests = useRef(new Map<string, AbortController>())

  const update = (id: string, change: (messages: ChatMessage[]) => ChatMessage[]) =>
    setConversations((previous) => ({ ...previous, [id]: change(previous[id] ?? []) }))

  const send = (target: CircleSummary, question: string, about: string | null, earlier: ChatMessage[]) => {
    if (requests.current.has(target.id)) return
    const message: ChatMessage = { id: nextId(), role: 'user', text: question, recipientId: about }
    update(target.id, (messages) => [...messages, message])
    const controller = new AbortController()
    requests.current.set(target.id, controller)
    setPendingCircles((previous) => new Set(previous).add(target.id))
    assistantApi
      .ask(
        target.id,
        { question, recipientId: about, history: historyBefore(earlier) },
        {
          signal: controller.signal,
        },
      )
      .then((answer) => {
        if (requests.current.get(target.id) !== controller) return
        update(target.id, (messages) => [
          ...messages,
          { id: nextId(), role: 'assistant', text: answer.text, sources: answer.sources },
        ])
      })
      .catch((error: unknown) => {
        if (requests.current.get(target.id) !== controller) return
        const reason = controller.signal.aborted ? 'Stopped when the panel closed.' : errorMessage(error)
        update(target.id, (messages) =>
          messages.map((item) => (item.id === message.id ? { ...message, error: reason } : item)),
        )
      })
      .finally(() => {
        if (requests.current.get(target.id) !== controller) return
        requests.current.delete(target.id)
        setPendingCircles((previous) => {
          const next = new Set(previous)
          next.delete(target.id)
          return next
        })
      })
  }

  const messages = (circle && conversations[circle.id]) || []

  const ask = (question: string) => {
    const trimmed = question.trim()
    if (circle && trimmed) send(circle, trimmed, recipientId || null, messages)
  }

  const newChat = () => {
    if (!circle) return
    requests.current.get(circle.id)?.abort()
    requests.current.delete(circle.id)
    setPendingCircles((previous) => {
      const next = new Set(previous)
      next.delete(circle.id)
      return next
    })
    update(circle.id, () => [])
    setDraft('')
  }

  // A failed question moves to the end, so its answer follows it.
  const retry = (messageId: string) => {
    const failed = messages.find((item) => item.id === messageId)
    if (!circle || failed?.role !== 'user' || requests.current.has(circle.id)) return
    const rest = messages.filter((item) => item.id !== messageId)
    update(circle.id, () => rest)
    send(circle, failed.text, failed.recipientId, rest)
  }

  // Closing the panel stops the questions in progress.
  const setOpen = useCallback((next: boolean) => {
    if (!next) requests.current.forEach((controller) => controller.abort())
    setOpenState(next)
  }, [])

  useEffect(() => {
    const inFlight = requests.current
    return () => inFlight.forEach((controller) => controller.abort())
  }, [])

  // On phones the panel covers the page; stop the page behind it from scrolling.
  useEffect(() => {
    document.body.classList.toggle('max-sm:overflow-hidden', open)
    return () => document.body.classList.remove('max-sm:overflow-hidden')
  }, [open])

  return (
    <AssistantContext.Provider
      value={{
        open,
        setOpen,
        circle,
        recipientId: recipientId || null,
        setRecipientId,
        messages,
        draft,
        setDraft,
        pending: circle !== undefined && pendingCircles.has(circle.id),
        ask,
        newChat,
        retry,
      }}
    >
      {children}
    </AssistantContext.Provider>
  )
}
