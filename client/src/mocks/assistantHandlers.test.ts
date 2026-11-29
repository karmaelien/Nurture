import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { assistantApi } from '../api/assistant.ts'
import { authApi } from '../api/auth.ts'
import { ApiError } from '../api/client.ts'
import { clearToken, setToken } from '../api/token.ts'
import { DEMO_ACCOUNT } from './db.ts'

// The demo data is seeded relative to "now", so a fixed clock makes every answer predictable.
beforeEach(() => vi.setSystemTime(new Date(2026, 11, 2, 12)))
afterEach(() => {
  vi.useRealTimers()
  clearToken()
})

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
    await expectApiError(ask('What is due today?'), 401, 'unauthorized')
    await logIn()
    await expectApiError(ask('What is due today?', null, 'c_nobody'), 404, 'not_found')
    await expectApiError(ask('What is due today?', 'r_nobody'), 404, 'not_found')
  })

  it('validates the question with the shared schema', async () => {
    await logIn()
    const error = await ask('   ').catch((e: unknown) => e)
    expect(error).toMatchObject({ status: 400, code: 'validation_error', message: 'Type a question first.' })
  })

  it('lists upcoming appointments with links to each', async () => {
    await logIn()
    expect(await ask('When is the next appointment?')).toEqual({
      text: [
        'Upcoming appointments:',
        '• Thu, Dec 3, 10:00 AM: Annual checkup, Rose Alvarez, at Family clinic',
        '• Fri, Dec 4, 2:00 PM: Physical therapy, Frank Alvarez, at Community care center',
        '• Mon, Dec 7, 11:00 AM: Follow-up appointment, Rose Alvarez',
      ].join('\n'),
      sources: [
        { kind: 'appointment', id: 'a_checkup', label: 'Annual checkup · Dec 3' },
        { kind: 'appointment', id: 'a_therapy', label: 'Physical therapy · Dec 4' },
        { kind: 'appointment', id: 'a_followup', label: 'Follow-up appointment · Dec 7' },
      ],
    })
  })

  it('answers about one person when asked to, without repeating their name', async () => {
    await logIn()
    expect(await ask('Any doctor visits coming?', 'r_frank')).toEqual({
      text: 'Upcoming appointments for Frank Alvarez:\n• Fri, Dec 4, 2:00 PM: Physical therapy, at Community care center',
      sources: [{ kind: 'appointment', id: 'a_therapy', label: 'Physical therapy · Dec 4' }],
    })
  })

  it('lists today’s medication doses, one source per medication', async () => {
    await logIn()
    const all = await ask('Which medications are due today?')
    expect(all.text).toMatch(/^Medication doses today:\n/)
    expect(all.text).toMatch(/• .+: Sample medication A, 1 tablet, Rose Alvarez \(taken\)/)
    expect(all.text).toMatch(/• .+: Sample medication B, 1 tablet, Frank Alvarez/)
    // In time order, so which comes first depends on the machine's time zone.
    expect([...all.sources].sort((a, b) => a.id.localeCompare(b.id))).toEqual([
      { kind: 'medication', id: 'med_frank', label: 'Sample medication B' },
      { kind: 'medication', id: 'med_rose', label: 'Sample medication A' },
    ])
    const frank = await ask('Which meds does he take today?', 'r_frank')
    expect(frank.text).toMatch(/^Medication doses today for Frank Alvarez:\n• .+: Sample medication B, 1 tablet \(/)
    expect(frank.sources).toEqual([{ kind: 'medication', id: 'med_frank', label: 'Sample medication B' }])
  })

  it('lists overdue tasks, or all open ones', async () => {
    await logIn()
    expect(await ask('What tasks are overdue?')).toEqual({
      text: 'Overdue tasks:\n• Pick up prescription, Rose Alvarez (was due Tue, Dec 1, 4:00 PM)',
      sources: [{ kind: 'task', id: 't_overdue', label: 'Pick up prescription' }],
    })
    expect(await ask('What tasks are left?', 'r_rose')).toEqual({
      text: [
        'Open tasks for Rose Alvarez:',
        '• Pick up prescription (was due Tue, Dec 1, 4:00 PM)',
        '• Arrange transport (due Fri, Dec 4, 9:00 AM)',
      ].join('\n'),
      sources: [
        { kind: 'task', id: 't_overdue', label: 'Pick up prescription' },
        { kind: 'task', id: 't_upcoming', label: 'Arrange transport' },
      ],
    })
  })

  it('totals this month’s expenses and names the largest', async () => {
    await logIn()
    expect(await ask('How much did we spend?')).toEqual({
      text: [
        '$270.50 spent in December, across 5 expenses.',
        'The largest:',
        '• Insurance premium: $125.00 on Dec 1',
        '• Electricity bill: $68.00 on Dec 1',
        '• Clinic copay: $35.00 on Dec 1',
      ].join('\n'),
      sources: [
        { kind: 'expense', id: 'e_insurance', label: 'Insurance premium' },
        { kind: 'expense', id: 'e_utilities', label: 'Electricity bill' },
        { kind: 'expense', id: 'e_clinic', label: 'Clinic copay' },
      ],
    })
  })

  it('lists only the documents the asking member may open', async () => {
    await logIn()
    expect((await ask('Show me the documents')).sources.map((source) => source.label)).toEqual([
      'November visit summary',
      'Insurance coverage',
      'Physical therapy invoice',
      'Medication instructions',
    ])
    // Daniel is a member; the invoice is shared with selected people, and he isn't one of them.
    await logIn({ email: 'daniel@example.test', password: 'mock-only-password' })
    const daniel = await ask('Show me the documents')
    expect(daniel.text).toBe(
      [
        'Documents, newest first:',
        '• November visit summary, Rose Alvarez',
        '• Insurance coverage, Rose Alvarez',
        '• Medication instructions, Frank Alvarez',
        'I can list documents, but I can’t read what’s inside them yet.',
      ].join('\n'),
    )
    expect(daniel.sources.map((source) => source.id)).toEqual(['doc_demo_0', 'doc_demo_1', 'doc_demo_3'])
  })

  it('summarizes the week with overdue items first', async () => {
    await logIn()
    const week = await ask('What’s coming up this week?')
    expect(week.text).toBe(
      [
        'Coming up in the next 7 days:',
        '• Overdue: Pick up prescription, Rose Alvarez (was due Tue, Dec 1, 4:00 PM)',
        '• Wed, Dec 2, 5:00 PM: Grocery delivery, Frank Alvarez',
        '• Thu, Dec 3, 10:00 AM: Annual checkup, Rose Alvarez',
        '• Fri, Dec 4, 9:00 AM: Arrange transport, Rose Alvarez',
        '• Fri, Dec 4, 2:00 PM: Physical therapy, Frank Alvarez',
        '• Mon, Dec 7, 11:00 AM: Follow-up appointment, Rose Alvarez',
      ].join('\n'),
    )
    expect(week.sources.map((source) => source.id)).toEqual([
      't_overdue',
      't_today',
      'a_checkup',
      't_upcoming',
      'a_therapy',
      'a_followup',
    ])
  })

  it('says when it can’t answer, with no sources', async () => {
    await logIn()
    expect(await ask('What is the weather like?')).toEqual({
      text: [
        'I couldn’t find that in this circle’s records.',
        'I can answer questions about appointments, medications, tasks, expenses and documents.',
      ].join('\n'),
      sources: [],
    })
  })
})
