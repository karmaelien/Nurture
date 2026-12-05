import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { describe, expect, it } from 'vitest'
import { authApi } from '../../api/auth.ts'
import { circlesApi } from '../../api/circles.ts'
import { setToken } from '../../api/token.ts'
import type { AskAssistantRequest, AssistantAnswer } from '../../api/types.ts'
import { DEMO_ACCOUNT } from '../../mocks/db.ts'
import { renderApp } from '../../test/renderApp.tsx'
import { server } from '../../test/setup.ts'

const url = '/api/circles/:circleId/assistant/questions'

async function logIn() {
  setToken((await authApi.login(DEMO_ACCOUNT)).token)
}

/** Replaces the mock assistant, recording what each question sent. */
function answerWith(...answers: (AssistantAnswer | Response)[]) {
  const requests: AskAssistantRequest[] = []
  server.use(
    http.post(url, async ({ request }) => {
      requests.push((await request.json()) as AskAssistantRequest)
      const next = answers[Math.min(requests.length, answers.length) - 1]
      return next instanceof Response ? next : HttpResponse.json({ answer: next })
    }),
  )
  return requests
}

async function openPanel(user: ReturnType<typeof userEvent.setup>) {
  await user.click(await screen.findByRole('button', { name: 'Ask Nurture' }))
  return screen.getByRole('complementary', { name: 'Ask Nurture' })
}
const conversation = () => screen.getByRole('log', { name: 'Conversation' })

describe('Ask Nurture', () => {
  it('opens from the button with suggestions, and answers one with links to its sources', async () => {
    await logIn()
    const user = userEvent.setup()
    const router = renderApp('/app')

    const launcher = await screen.findByRole('button', { name: 'Ask Nurture' })
    expect(launcher).toHaveAttribute('aria-expanded', 'false')
    const panel = await openPanel(user)
    expect(within(panel).getByText('Alvarez family')).toBeInTheDocument()
    expect(within(panel).getByRole('textbox', { name: 'Ask a question' })).toHaveFocus()
    expect(within(panel).getByRole('heading', { name: 'What would you like to know?' })).toBeInTheDocument()

    // The real mock answers from the demo documents.
    await user.click(within(panel).getByRole('button', { name: 'What does the insurance cover?' }))
    const log = conversation()
    expect(within(log).getByText('What does the insurance cover?')).toBeInTheDocument()
    expect(await within(log).findByText('These documents look related:')).toBeInTheDocument()
    expect(within(log).getByText('• Insurance coverage, Rose Alvarez')).toBeInTheDocument()
    const source = within(log).getByRole('link', { name: 'Insurance coverage' })
    expect(source).toHaveAttribute('href', '/app/documents?circleId=c_demo')

    // On wide screens the panel sits beside the page, so it stays open while the page changes.
    await user.click(source)
    // The documents page loads on demand, so the move finishes a moment later.
    await waitFor(() => expect(router.state.location.pathname).toBe('/app/documents'))
    expect(await screen.findByRole('heading', { name: 'Care documents', level: 1 })).toBeInTheDocument()
    expect(screen.getByRole('complementary', { name: 'Ask Nurture' })).toBeInTheDocument()
    expect(within(conversation()).getByText('These documents look related:')).toBeInTheDocument()
  })

  it('sends typed questions on Enter, with earlier turns for follow-ups', async () => {
    await logIn()
    const requests = answerWith(
      { text: 'Rose has a checkup tomorrow at 10:00 AM.', sources: [] },
      { text: 'Physical therapy for Frank on Friday.', sources: [] },
    )
    const user = userEvent.setup()
    renderApp('/app')
    const panel = await openPanel(user)
    const input = within(panel).getByRole('textbox', { name: 'Ask a question' })

    // Shift+Enter adds a line instead of sending.
    await user.type(input, 'Next appointment?{Shift>}{Enter}{/Shift}For Rose')
    expect(input).toHaveValue('Next appointment?\nFor Rose')
    await user.keyboard('{Enter}')
    expect(input).toHaveValue('')
    expect(await within(conversation()).findByText('Rose has a checkup tomorrow at 10:00 AM.')).toBeInTheDocument()

    await user.type(input, '  And after that?  {Enter}')
    expect(await within(conversation()).findByText('Physical therapy for Frank on Friday.')).toBeInTheDocument()
    expect(requests).toEqual([
      { question: 'Next appointment?\nFor Rose', recipientId: null, history: [] },
      {
        question: 'And after that?',
        recipientId: null,
        history: [
          { role: 'user', text: 'Next appointment?\nFor Rose' },
          { role: 'assistant', text: 'Rose has a checkup tomorrow at 10:00 AM.' },
        ],
      },
    ])
  })

  it('selects a person inside the chatbot and keeps the page filter in sync', async () => {
    await logIn()
    const requests = answerWith({ text: 'Her plan covers two visits.', sources: [] })
    const user = userEvent.setup()
    renderApp('/app')
    const panel = await openPanel(user)
    const selector = within(panel).getByRole('combobox', { name: 'Ask about' })
    expect(selector).toHaveValue('')
    await user.selectOptions(selector, 'r_rose')
    expect(screen.getByLabelText('Care profile')).toHaveValue('r_rose')

    expect(within(panel).getByText('Alvarez family · About Rose Alvarez')).toBeInTheDocument()
    expect(within(panel).getByText(/from Rose Alvarez’s PDF documents/)).toBeInTheDocument()
    await user.click(within(panel).getByRole('button', { name: 'What does the insurance cover?' }))
    await within(conversation()).findByText('Her plan covers two visits.')
    expect(requests[0].recipientId).toBe('r_rose')
    await user.selectOptions(selector, '')
    expect(screen.getByLabelText('Care profile')).toHaveValue('')
    await user.type(within(panel).getByRole('textbox', { name: 'Ask a question' }), 'What do the notes say?{Enter}')
    await waitFor(() => expect(requests).toHaveLength(2))
    expect(requests[1].recipientId).toBeNull()
  })

  it('shows answers as plain text, and links each kind of source it knows', async () => {
    await logIn()
    answerWith({
      text: 'Use <b>care</b> & **check** the notes.\n• A list item',
      sources: [
        { kind: 'recipient', id: 'r_rose', label: 'Rose Alvarez' },
        { kind: 'document', id: 'doc_demo_0', label: 'November visit summary' },
        { kind: 'pharmacy' as 'task', id: 'p1', label: 'Corner pharmacy' },
      ],
    })
    const user = userEvent.setup()
    renderApp('/app')
    const panel = await openPanel(user)
    await user.type(within(panel).getByRole('textbox', { name: 'Ask a question' }), 'Anything?{Enter}')

    const log = conversation()
    expect(await within(log).findByText('Use <b>care</b> & **check** the notes.')).toBeInTheDocument()
    expect(log.querySelector('b')).toBeNull()
    expect(within(log).getByText('• A list item')).toBeInTheDocument()
    expect(within(log).getByRole('link', { name: 'Rose Alvarez' })).toHaveAttribute(
      'href',
      '/app/circles/c_demo/people/r_rose',
    )
    expect(within(log).getByRole('link', { name: 'November visit summary' })).toHaveAttribute(
      'href',
      '/app/documents?circleId=c_demo',
    )
    // A kind this client doesn't know yet is still listed, without a link.
    expect(within(log).getByText('Corner pharmacy')).toBeInTheDocument()
    expect(within(log).queryByRole('link', { name: 'Corner pharmacy' })).not.toBeInTheDocument()
  })

  it('shows what went wrong and sends the question again on Try again', async () => {
    await logIn()
    const requests = answerWith(
      { text: 'First answer.', sources: [] },
      HttpResponse.json(
        { error: { code: 'assistant_unavailable', message: 'The assistant isn’t available right now.' } },
        { status: 503 },
      ),
      { text: 'Two tasks are overdue.', sources: [] },
    )
    const user = userEvent.setup()
    renderApp('/app')
    const panel = await openPanel(user)
    const input = within(panel).getByRole('textbox', { name: 'Ask a question' })
    await user.type(input, 'Hello?{Enter}')
    await within(conversation()).findByText('First answer.')

    await user.type(input, 'What tasks are overdue?{Enter}')
    const alert = await within(conversation()).findByRole('alert')
    expect(alert).toHaveTextContent('The assistant isn’t available right now.')

    await user.click(within(alert).getByRole('button', { name: 'Try again' }))
    expect(await within(conversation()).findByText('Two tasks are overdue.')).toBeInTheDocument()
    expect(within(conversation()).queryByRole('alert')).not.toBeInTheDocument()
    // The question appears once, and the retry sends the same history as the first try.
    expect(within(conversation()).getAllByText('What tasks are overdue?')).toHaveLength(1)
    expect(requests[2]).toEqual(requests[1])
    expect(requests[2].history).toEqual([
      { role: 'user', text: 'Hello?' },
      { role: 'assistant', text: 'First answer.' },
    ])
  })

  it('retries about the person first asked about, after switching to someone else', async () => {
    await logIn()
    const unavailable = () =>
      HttpResponse.json({ error: { code: 'assistant_unavailable', message: 'Not available.' } }, { status: 503 })
    const requests = answerWith(
      unavailable(),
      { text: '500 mg twice a day.', sources: [] },
      unavailable(),
      { text: 'Both take it.', sources: [] },
      { text: '1000 mg at bedtime.', sources: [] },
    )
    const user = userEvent.setup()
    renderApp('/app')
    const filter = await screen.findByLabelText('Care profile')
    await user.selectOptions(filter, 'r_rose')
    const panel = await openPanel(user)
    const input = within(panel).getByRole('textbox', { name: 'Ask a question' })
    await user.type(input, 'What is the dose?{Enter}')
    const log = conversation()
    expect(await within(log).findByRole('button', { name: 'Try again' })).toBeInTheDocument()
    expect(within(log).getByText('About Rose Alvarez')).toBeInTheDocument()

    await user.selectOptions(filter, 'r_frank')
    await user.click(within(log).getByRole('button', { name: 'Try again for Rose Alvarez' }))
    expect(await within(log).findByText('500 mg twice a day.')).toBeInTheDocument()
    expect(within(log).getByText('About Rose Alvarez')).toBeInTheDocument()

    // A question about everyone stays about everyone.
    await user.selectOptions(filter, '')
    await user.type(input, 'Who takes it?{Enter}')
    await within(log).findByRole('button', { name: 'Try again' })
    await user.selectOptions(filter, 'r_frank')
    await user.click(within(log).getByRole('button', { name: 'Try again for everyone' }))
    expect(await within(log).findByText('Both take it.')).toBeInTheDocument()
    expect(within(log).getByText('About everyone')).toBeInTheDocument()

    // New questions are about the person selected now.
    await user.type(input, 'And the dose?{Enter}')
    expect(await within(log).findByText('1000 mg at bedtime.')).toBeInTheDocument()
    expect(within(log).getByText('About Frank Alvarez')).toBeInTheDocument()
    expect(requests.map((request) => request.recipientId)).toEqual(['r_rose', 'r_rose', null, null, 'r_frank'])
  })

  it('keeps focus in the panel after a suggestion or Try again, so Escape still closes it', async () => {
    await logIn()
    answerWith(
      HttpResponse.json({ error: { code: 'assistant_unavailable', message: 'Not available.' } }, { status: 503 }),
      {
        text: 'An answer.',
        sources: [],
      },
    )
    const user = userEvent.setup()
    renderApp('/app')
    const panel = await openPanel(user)
    const input = within(panel).getByRole('textbox', { name: 'Ask a question' })
    await user.click(within(panel).getByRole('button', { name: 'What does the insurance cover?' }))
    expect(input).toHaveFocus()
    await user.click(await within(panel).findByRole('button', { name: 'Try again' }))
    expect(await within(panel).findByText('An answer.')).toBeInTheDocument()
    expect(input).toHaveFocus()
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('complementary', { name: 'Ask Nurture' })).not.toBeInTheDocument()
  })

  it('waits for one answer at a time, and closing stops it', async () => {
    await logIn()
    let release = () => {}
    server.use(
      http.post(url, async () => {
        await new Promise<void>((resolve) => (release = resolve))
        return HttpResponse.json({ answer: { text: 'Too late.', sources: [] } })
      }),
    )
    const user = userEvent.setup()
    renderApp('/app')
    let panel = await openPanel(user)
    const input = within(panel).getByRole('textbox', { name: 'Ask a question' })
    await user.type(input, 'Anything due?{Enter}')

    expect(await within(panel).findByRole('status')).toHaveTextContent('Looking that up')
    await user.type(input, 'Next one')
    expect(within(panel).getByRole('button', { name: 'Send' })).toBeDisabled()
    await user.keyboard('{Enter}')
    expect(within(conversation()).queryByText('Next one')).not.toBeInTheDocument()

    // Escape closes the panel, stops the question, and returns focus to the button.
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('complementary', { name: 'Ask Nurture' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Ask Nurture' })).toHaveFocus()
    release()

    panel = await openPanel(user)
    expect(await within(conversation()).findByRole('alert')).toHaveTextContent('Stopped when the panel closed.')
    expect(within(conversation()).queryByText('Too late.')).not.toBeInTheDocument()
    // The unsent question is still there.
    expect(within(panel).getByRole('textbox', { name: 'Ask a question' })).toHaveValue('Next one')
  })

  it('keeps a separate conversation for each circle', async () => {
    await logIn()
    const { circle } = await circlesApi.create({
      name: 'Nguyen family',
      recipient: { name: 'Linh Nguyen', preferredName: null, dateOfBirth: null, notes: null, relationship: null },
    })
    const requests = answerWith({ text: 'An answer for the Alvarez family.', sources: [] })
    const user = userEvent.setup()
    const router = renderApp('/app?circleId=c_demo')
    const panel = await openPanel(user)
    await user.type(within(panel).getByRole('textbox', { name: 'Ask a question' }), 'Anything?{Enter}')
    await within(conversation()).findByText('An answer for the Alvarez family.')

    await router.navigate(`/app?circleId=${circle.id}`)
    await waitFor(() =>
      expect(screen.getByRole('complementary', { name: 'Ask Nurture' })).toHaveTextContent('Nguyen family'),
    )
    expect(screen.getByRole('heading', { name: 'What would you like to know?' })).toBeInTheDocument()

    await router.navigate('/app?circleId=c_demo')
    expect(await within(conversation()).findByText('An answer for the Alvarez family.')).toBeInTheDocument()
    expect(requests).toHaveLength(1)
  })

  it('appears only on app pages', async () => {
    renderApp('/login')
    expect(await screen.findByRole('heading', { name: 'Log in to Nurture' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Ask Nurture' })).not.toBeInTheDocument()
  })
})

it('New chat clears conversation and draft, keeps the subject, and sends empty history', async () => {
  await logIn()
  const requests = answerWith({ text: 'An answer.', sources: [] })
  const user = userEvent.setup()
  renderApp('/app')
  const panel = await openPanel(user)
  await user.selectOptions(within(panel).getByLabelText('Ask about'), 'r_rose')
  const input = within(panel).getByRole('textbox', { name: 'Ask a question' })
  await user.type(input, 'First question{Enter}')
  await within(conversation()).findByText('An answer.')
  await user.type(input, 'Unsent draft')
  await user.click(within(panel).getByRole('button', { name: 'New chat' }))
  expect(input).toHaveValue('')
  expect(within(conversation()).queryByText('An answer.')).not.toBeInTheDocument()
  expect(within(panel).getByLabelText('Ask about')).toHaveValue('r_rose')
  await user.type(input, 'Fresh question{Enter}')
  await waitFor(() => expect(requests).toHaveLength(2))
  expect(requests[1]).toEqual({ question: 'Fresh question', recipientId: 'r_rose', history: [] })
})

it('New chat cancels a pending answer and allows a fresh question immediately', async () => {
  await logIn()
  let release!: () => void
  const gate = new Promise<void>((resolve) => {
    release = resolve
  })
  const requests: AskAssistantRequest[] = []
  server.use(
    http.post(url, async ({ request }) => {
      requests.push((await request.json()) as AskAssistantRequest)
      if (requests.length === 1) {
        await gate
        return HttpResponse.json({ answer: { text: 'Old answer', sources: [] } })
      }
      return HttpResponse.json({ answer: { text: 'Fresh answer', sources: [] } })
    }),
  )
  const user = userEvent.setup()
  renderApp('/app')
  const panel = await openPanel(user)
  const input = within(panel).getByRole('textbox', { name: 'Ask a question' })
  try {
    await user.type(input, 'Old question{Enter}')
    await waitFor(() => expect(requests).toHaveLength(1))
    await user.click(within(panel).getByRole('button', { name: 'New chat' }))
    await user.type(input, 'Fresh question{Enter}')
    await within(conversation()).findByText('Fresh answer')
    expect(requests[1].history).toEqual([])
    expect(within(conversation()).queryByText('Old question')).not.toBeInTheDocument()
  } finally {
    release()
  }
  expect(within(conversation()).queryByText('Old answer')).not.toBeInTheDocument()
})
