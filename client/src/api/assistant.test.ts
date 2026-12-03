import { delay, http, HttpResponse } from 'msw'
import { afterEach, describe, expect, it } from 'vitest'
import { server } from '../test/setup.ts'
import { assistantApi } from './assistant.ts'
import { ApiError } from './client.ts'
import { clearToken, setToken } from './token.ts'
import type { AskAssistantRequest } from './types.ts'

const url = '/api/circles/c_demo/assistant/questions'
const body: AskAssistantRequest = {
  question: 'When is the next appointment?',
  recipientId: 'r_rose',
  history: [
    { role: 'user', text: 'Hi' },
    { role: 'assistant', text: 'Hello! What would you like to know?' },
  ],
}
const answer = {
  text: 'Tomorrow at 10:00 AM.',
  sources: [{ kind: 'appointment', id: 'a_checkup', label: 'Annual checkup' }],
}

afterEach(() => clearToken())

describe('assistantApi.ask', () => {
  it('posts the question with the session token and returns the answer', async () => {
    setToken('token-123')
    let received: { body: unknown; authorization: string | null } | undefined
    server.use(
      http.post(url, async ({ request }) => {
        received = { body: await request.json(), authorization: request.headers.get('Authorization') }
        return HttpResponse.json({ answer })
      }),
    )
    await expect(assistantApi.ask('c_demo', body)).resolves.toEqual(answer)
    expect(received).toEqual({ body, authorization: 'Bearer token-123' })
  })

  it('passes the server’s error code and message through', async () => {
    server.use(
      http.post(url, () =>
        HttpResponse.json(
          { error: { code: 'assistant_unavailable', message: 'The assistant isn’t available right now.' } },
          { status: 503 },
        ),
      ),
    )
    const error = await assistantApi.ask('c_demo', body).catch((e: unknown) => e)
    expect(error).toBeInstanceOf(ApiError)
    expect(error).toMatchObject({
      status: 503,
      code: 'assistant_unavailable',
      message: 'The assistant isn’t available right now.',
    })
  })

  it('rejects with the abort, not a network error, when the caller cancels', async () => {
    server.use(
      http.post(url, async () => {
        await delay('infinite')
        return HttpResponse.json({ answer })
      }),
    )
    const controller = new AbortController()
    const pending = assistantApi.ask('c_demo', body, { signal: controller.signal }).catch((e: unknown) => e)
    controller.abort()
    const error = await pending
    expect(error).not.toBeInstanceOf(ApiError)
    expect(error).toMatchObject({ name: 'AbortError' })
  })

  it('gives up with a timeout error when no answer comes', async () => {
    server.use(
      http.post(url, async () => {
        await delay('infinite')
        return HttpResponse.json({ answer })
      }),
    )
    const error = await assistantApi.ask('c_demo', body, { timeoutMs: 20 }).catch((e: unknown) => e)
    expect(error).toBeInstanceOf(ApiError)
    expect(error).toMatchObject({
      status: 0,
      code: 'timeout',
      message: 'The assistant took too long to answer. Try again.',
    })
  })

  it('still reports a lost connection as a network error', async () => {
    server.use(http.post(url, () => HttpResponse.error()))
    const error = await assistantApi.ask('c_demo', body).catch((e: unknown) => e)
    expect(error).toBeInstanceOf(ApiError)
    expect(error).toMatchObject({ status: 0, code: 'network_error' })
  })
})
