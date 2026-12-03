import { ApiError, request } from './client.ts'
import type { AskAssistantRequest, AssistantAnswer } from './types.ts'

/** How long to wait for an answer before giving up, as docs/api-contract.md says. */
export const ASSISTANT_TIMEOUT_MS = 30_000

type AskOptions = {
  /** Aborting (for example, closing the panel) rejects with the signal's reason. */
  signal?: AbortSignal
  timeoutMs?: number
}

export const assistantApi = {
  ask: async (
    circleId: string,
    body: AskAssistantRequest,
    { signal, timeoutMs = ASSISTANT_TIMEOUT_MS }: AskOptions = {},
  ): Promise<AssistantAnswer> => {
    const timeout = AbortSignal.timeout(timeoutMs)
    try {
      const { answer } = await request<{ answer: AssistantAnswer }>(
        `/api/circles/${encodeURIComponent(circleId)}/assistant/questions`,
        { method: 'POST', body, signal: signal ? AbortSignal.any([signal, timeout]) : timeout },
      )
      return answer
    } catch (error) {
      if (timeout.aborted && !signal?.aborted) {
        throw new ApiError(0, 'timeout', 'The assistant took too long to answer. Try again.')
      }
      throw error
    }
  },
}
