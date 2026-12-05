import { afterEach, describe, expect, it } from 'vitest'
import { assistantApi } from '../api/assistant.ts'
import { authApi } from '../api/auth.ts'
import { ApiError } from '../api/client.ts'
import { clearToken, setToken } from '../api/token.ts'
import { DEMO_ACCOUNT } from './db.ts'

afterEach(() => clearToken())

async function logIn(account = DEMO_ACCOUNT) {
  setToken((await authApi.login(account)).token)
}
const ask = (question: string, recipientId: string | null = null, circleId = 'c_demo') =>
  assistantApi.ask(circleId, { question, recipientId, history: [] })
async function expectApiError(promise: Promise<unknown>, status: number, code: string) {
  const error = await promise.catch((e: unknown) => e)
  expect(error).toBeInstanceOf(ApiError)
  expect(error).toMatchObject({ status, code })
}

describe('mock assistant', () => {
  it('requires a session, a circle the user is in, and a person in that circle', async () => {
    await expectApiError(ask('What does insurance cover?'), 401, 'unauthorized')
    await logIn()
    await expectApiError(ask('What does insurance cover?', null, 'c_nobody'), 404, 'not_found')
    await expectApiError(ask('What does insurance cover?', 'r_nobody'), 404, 'not_found')
  })

  it('validates the question with the shared schema', async () => {
    await logIn()
    const error = await ask('   ').catch((e: unknown) => e)
    expect(error).toMatchObject({ status: 400, code: 'validation_error', message: 'Type a question first.' })
  })

  it('finds related documents, with links to each', async () => {
    await logIn()
    expect(await ask('What are the medications instructions?')).toEqual({
      text: [
        'These documents look related:',
        '• Medication instructions, Frank Alvarez',
        'This demo matches titles only, and doesn’t read the files.',
      ].join('\n'),
      sources: [{ kind: 'document', id: 'doc_demo_3', label: 'Medication instructions' }],
    })
  })

  it('answers each suggestion the panel offers', async () => {
    await logIn()
    const labels = async (question: string) => (await ask(question)).sources.map((source) => source.label)
    expect(await labels('What do the visit notes say?')).toEqual(['November visit summary'])
    expect(await labels('What does the insurance cover?')).toEqual(['Insurance coverage'])
    expect(await labels('What are the medication instructions?')).toEqual(['Medication instructions'])
  })

  it('answers about one person when asked to, without repeating their name', async () => {
    await logIn()
    expect((await ask('Is there an insurance document?', 'r_rose')).text).toBe(
      [
        'These documents look related:',
        '• Insurance coverage',
        'This demo matches titles only, and doesn’t read the files.',
      ].join('\n'),
    )
    // Frank's documents never answer a question about Rose.
    expect(await ask('What are the medication instructions?', 'r_rose')).toEqual({
      text: 'I couldn’t find that in the documents you can open for Rose Alvarez.',
      sources: [],
    })
  })

  it('uses only the documents the asking member may open', async () => {
    await logIn()
    expect((await ask('Where is the therapy invoice?')).sources.map((source) => source.id)).toEqual(['doc_demo_2'])
    // Daniel is a member; the invoice is shared with selected people, and he isn't one of them.
    await logIn({ email: 'daniel@example.test', password: 'mock-only-password' })
    expect((await ask('Where is the therapy invoice?')).sources).toEqual([])
  })

  it('says when it can’t answer, with no sources', async () => {
    await logIn()
    for (const question of ['What tasks are overdue?', 'What is the weather like?']) {
      expect(await ask(question)).toEqual({
        text: 'I couldn’t find that in the documents you can open.',
        sources: [],
      })
    }
  })
})
