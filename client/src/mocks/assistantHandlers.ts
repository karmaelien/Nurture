import { HttpResponse } from 'msw'
import type { AssistantAnswer, CareDocument, CircleDetail } from '../api/types.ts'
import { askAssistantSchema } from '../features/assistant/schemas.ts'
import { readDb } from './db.ts'
import { readableMockDocuments } from './documentHandlers.ts'
import { delayedHttp as http } from './http.ts'
import { bearerToken, error, unauthorized } from './responses.ts'

// A stand-in for the real assistant: it matches the question against document titles, with no model
// behind it and without reading the files, so the feature can be tried end to end.

const LIST_LIMIT = 5
// Short or common words that would match titles by accident.
const IGNORED = new Set(['what', 'which', 'does', 'have', 'with', 'from', 'this', 'that', 'about', 'the', 'and', 'for'])

const words = (text: string) =>
  (text.toLowerCase().match(/[a-z]+/g) ?? []).filter((word) => word.length > 2 && !IGNORED.has(word))
/** Treats "medications" as "medication" and "cover" as "coverage". */
const related = (a: string, b: string) => (a.length >= 4 && b.startsWith(a)) || (b.length >= 4 && a.startsWith(b))

function answerFrom(documents: CareDocument[], question: string, circle: CircleDetail, recipientId: string | null) {
  const asked = words(question)
  const matches = documents
    .map((document) => ({
      document,
      score: words(document.title).filter((word) => asked.some((other) => related(word, other))).length,
    }))
    .filter(({ score }) => score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, LIST_LIMIT)
    .map(({ document }) => document)
  const name = (id: string) => circle.recipients.find((person) => person.id === id)?.name ?? 'Someone'
  if (matches.length === 0) {
    const whose = recipientId ? ` for ${name(recipientId)}` : ''
    return { text: `I couldn’t find that in the documents you can open${whose}.`, sources: [] }
  }
  return {
    text: [
      'These documents look related:',
      // Say whose each one is, unless the question is already about one person.
      ...matches.map((document) => `• ${document.title}${recipientId ? '' : `, ${name(document.recipientId)}`}`),
      'This demo matches titles only, and doesn’t read the files.',
    ].join('\n'),
    sources: matches.map((document) => ({ kind: 'document' as const, id: document.id, label: document.title })),
  }
}

export const assistantHandlers = [
  http.post('/api/circles/:circleId/assistant/questions', async ({ request, params }) => {
    const db = readDb()
    const token = bearerToken(request)
    const userId = token ? db.sessions[token] : undefined
    if (!userId || !db.users.some((user) => user.id === userId)) return unauthorized()
    const circle = db.circles.find(
      (circle) => circle.id === params.circleId && circle.members.some((member) => member.user.id === userId),
    )
    const notFound = () => error(404, 'not_found', 'This care circle or person is unavailable.')
    if (!circle) return notFound()

    const parsed = askAssistantSchema.safeParse(await request.json().catch(() => null))
    if (!parsed.success) return error(400, 'validation_error', parsed.error.issues[0].message)
    const { question, recipientId } = parsed.data
    if (recipientId && !circle.recipients.some((person) => person.id === recipientId)) return notFound()

    // Like the real search, use only processed PDFs this member may open.
    const documents = readableMockDocuments(circle, userId).filter(
      (document) =>
        document.processingStatus === 'ready' && (recipientId === null || document.recipientId === recipientId),
    )
    const answer: AssistantAnswer = answerFrom(documents, question, circle, recipientId)
    return HttpResponse.json({ answer })
  }),
]
