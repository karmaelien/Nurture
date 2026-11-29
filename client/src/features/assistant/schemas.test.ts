import { describe, expect, it } from 'vitest'
import { askAssistantSchema, MAX_HISTORY_TURNS, MAX_QUESTION_LENGTH, MAX_TURN_LENGTH } from './schemas.ts'

const valid = { question: '  What is due today?  ', recipientId: null, history: [] }
const message = (input: unknown) => askAssistantSchema.safeParse(input).error?.issues[0].message

describe('askAssistantSchema', () => {
  it('trims the question', () => {
    expect(askAssistantSchema.parse(valid)).toEqual({ ...valid, question: 'What is due today?' })
  })

  it('rejects an empty or blank question', () => {
    expect(message({ ...valid, question: '   ' })).toBe('Type a question first.')
  })

  it('limits the question length', () => {
    expect(askAssistantSchema.safeParse({ ...valid, question: 'a'.repeat(MAX_QUESTION_LENGTH) }).success).toBe(true)
    expect(message({ ...valid, question: 'a'.repeat(MAX_QUESTION_LENGTH + 1) })).toBe(
      'Keep questions to 500 characters or fewer.',
    )
  })

  it('accepts a recipient ID or null, but not an empty string', () => {
    expect(askAssistantSchema.safeParse({ ...valid, recipientId: 'r_rose' }).success).toBe(true)
    expect(askAssistantSchema.safeParse({ ...valid, recipientId: '' }).success).toBe(false)
    expect(askAssistantSchema.safeParse({ ...valid, recipientId: undefined }).success).toBe(false)
  })

  it('limits the history to recent, well-formed turns', () => {
    const turn = { role: 'user', text: 'Hi' }
    expect(askAssistantSchema.safeParse({ ...valid, history: Array(MAX_HISTORY_TURNS).fill(turn) }).success).toBe(true)
    expect(askAssistantSchema.safeParse({ ...valid, history: Array(MAX_HISTORY_TURNS + 1).fill(turn) }).success).toBe(
      false,
    )
    expect(askAssistantSchema.safeParse({ ...valid, history: [{ role: 'system', text: 'Hi' }] }).success).toBe(false)
    expect(askAssistantSchema.safeParse({ ...valid, history: [{ role: 'user', text: '' }] }).success).toBe(false)
    expect(
      askAssistantSchema.safeParse({
        ...valid,
        history: [{ role: 'assistant', text: 'a'.repeat(MAX_TURN_LENGTH + 1) }],
      }).success,
    ).toBe(false)
  })
})
