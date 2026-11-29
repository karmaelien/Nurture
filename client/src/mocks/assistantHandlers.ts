import { HttpResponse } from 'msw'
import type { AssistantAnswer, AssistantSource, CircleDetail } from '../api/types.ts'
import { askAssistantSchema } from '../features/assistant/schemas.ts'
import { reconcileMedicationDoses } from '../features/medications/medication-occurrences.ts'
import { materializeTaskSeries } from '../features/tasks/task-recurrence.ts'
import { readDb, writeDb, type Db } from './db.ts'
import { readableMockDocuments } from './documentHandlers.ts'
import { delayedHttp as http } from './http.ts'
import { bearerToken, error, unauthorized } from './responses.ts'

// A stand-in for the real assistant: keyword matching over the demo data, with no model behind it.
// It answers the kinds of questions the panel suggests, so the feature can be tried end to end.

const DAY = 24 * 60 * 60 * 1000
const LIST_LIMIT = 5

type Scope = {
  db: Db
  circle: CircleDetail
  userId: string
  recipientId: string | null
  now: Date
}

const dateTime = (iso: string) =>
  new Date(iso).toLocaleString('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  })
const time = (iso: string) => new Date(iso).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })
const calendarDate = (date: string) => {
  const [year, month, day] = date.split('-').map(Number)
  return new Date(year, month - 1, day).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
}
const money = (cents: number) => (cents / 100).toLocaleString('en-US', { style: 'currency', currency: 'USD' })
const localDate = (date: Date) =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
const startOfDay = (date: Date) => new Date(date.getFullYear(), date.getMonth(), date.getDate())

function answer(lines: string[], sources: AssistantSource[]): AssistantAnswer {
  // One source per record, even when a record appears on several lines.
  const unique = sources.filter(
    (source, index) => sources.findIndex((other) => other.kind === source.kind && other.id === source.id) === index,
  )
  return { text: lines.join('\n'), sources: unique }
}

function people(scope: Scope) {
  const name = (id: string) => scope.circle.recipients.find((person) => person.id === id)?.name ?? 'Someone'
  const included = (record: { recipientId: string }) =>
    scope.circle.recipients.some((person) => person.id === record.recipientId) &&
    (!scope.recipientId || scope.recipientId === record.recipientId)
  // "for Rose Alvarez" when the question is about one person, so the reply says whose records it used.
  const whose = scope.recipientId ? ` for ${name(scope.recipientId)}` : ''
  // ", Rose Alvarez" after each line, unless the reply is already about one person.
  const of = (id: string) => (scope.recipientId ? '' : `, ${name(id)}`)
  return { included, whose, of }
}

function upcomingAppointments(scope: Scope, until?: Date) {
  const { included } = people(scope)
  return scope.db.care.appointments
    .filter(
      (visit) =>
        included(visit) &&
        Date.parse(visit.startsAt) >= scope.now.getTime() &&
        (!until || Date.parse(visit.startsAt) < until.getTime()),
    )
    .sort((a, b) => a.startsAt.localeCompare(b.startsAt))
}

function openTasks(scope: Scope) {
  const { included } = people(scope)
  // Repeating tasks are generated on demand, as GET .../tasks does.
  materializeTaskSeries(scope.db, scope.circle.id)
  if (scope.db.taskSeries?.some((series) => series.circleId === scope.circle.id)) writeDb(scope.db, false)
  const due = (task: { dueAt: string | null }) => (task.dueAt === null ? Infinity : Date.parse(task.dueAt))
  return scope.db.care.tasks
    .filter((task) => included(task) && task.status === 'pending')
    .sort((a, b) => due(a) - due(b) || a.title.localeCompare(b.title))
}

const appointmentSource = (visit: { id: string; title: string; startsAt: string }): AssistantSource => ({
  kind: 'appointment',
  id: visit.id,
  label: `${visit.title} · ${calendarDate(localDate(new Date(visit.startsAt)))}`,
})
const taskSource = (task: { id: string; title: string }): AssistantSource => ({
  kind: 'task',
  id: task.id,
  label: task.title,
})

function appointments(scope: Scope): AssistantAnswer {
  const { whose, of } = people(scope)
  const visits = upcomingAppointments(scope).slice(0, LIST_LIMIT)
  if (visits.length === 0) return answer([`There are no upcoming appointments${whose}.`], [])
  return answer(
    [
      `Upcoming appointments${whose}:`,
      ...visits.map(
        (visit) =>
          `• ${dateTime(visit.startsAt)}: ${visit.title}${of(visit.recipientId)}${visit.location ? `, at ${visit.location}` : ''}`,
      ),
    ],
    visits.map(appointmentSource),
  )
}

function medications(scope: Scope): AssistantAnswer {
  const { included, whose, of } = people(scope)
  const from = startOfDay(scope.now)
  const to = new Date(from.getTime() + DAY)
  const definitions = scope.db.care.medications.filter((medication) =>
    scope.circle.recipients.some((person) => person.id === medication.recipientId),
  )
  // Doses are generated on demand, as GET .../medication-occurrences does.
  scope.db.care.medicationOccurrences = reconcileMedicationDoses(
    scope.db.care.medicationOccurrences,
    definitions,
    from.toISOString(),
    to.toISOString(),
    scope.db.medicationRevisions,
  )
  writeDb(scope.db, false)
  const doses = scope.db.care.medicationOccurrences
    .filter(
      (dose) =>
        included(dose) && Date.parse(dose.scheduledAt) >= from.getTime() && Date.parse(dose.scheduledAt) < to.getTime(),
    )
    .sort((a, b) => a.scheduledAt.localeCompare(b.scheduledAt))
  if (doses.length === 0) return answer([`No medication doses are scheduled today${whose}.`], [])
  const status = (dose: (typeof doses)[number]) =>
    dose.status === 'completed'
      ? 'taken'
      : Date.parse(dose.scheduledAt) < scope.now.getTime()
        ? 'not marked taken yet'
        : 'coming up'
  return answer(
    [
      `Medication doses today${whose}:`,
      ...doses.map(
        (dose) => `• ${time(dose.scheduledAt)}: ${dose.name}, ${dose.dosage}${of(dose.recipientId)} (${status(dose)})`,
      ),
    ],
    doses.map((dose) => ({ kind: 'medication', id: dose.medicationId, label: dose.name })),
  )
}

function tasks(scope: Scope, overdueOnly: boolean): AssistantAnswer {
  const { whose, of } = people(scope)
  const now = scope.now.getTime()
  const overdue = (task: { dueAt: string | null }) => task.dueAt !== null && Date.parse(task.dueAt) < now
  const list = openTasks(scope)
    .filter((task) => !overdueOnly || overdue(task))
    .slice(0, LIST_LIMIT)
  if (list.length === 0) return answer([`There are no ${overdueOnly ? 'overdue' : 'open'} tasks${whose}.`], [])
  const due = (task: (typeof list)[number]) =>
    task.dueAt === null ? 'no due date' : `${overdue(task) ? 'was due' : 'due'} ${dateTime(task.dueAt)}`
  return answer(
    [
      `${overdueOnly ? 'Overdue' : 'Open'} tasks${whose}:`,
      ...list.map((task) => `• ${task.title}${of(task.recipientId)} (${due(task)})`),
    ],
    list.map(taskSource),
  )
}

function expenses(scope: Scope): AssistantAnswer {
  const { included, whose } = people(scope)
  const month = localDate(scope.now).slice(0, 7)
  const monthName = scope.now.toLocaleDateString('en-US', { month: 'long' })
  const list = scope.db.care.expenses.filter((expense) => included(expense) && expense.incurredOn.startsWith(month))
  if (list.length === 0) return answer([`No expenses are recorded for ${monthName}${whose}.`], [])
  const total = list.reduce((sum, expense) => sum + expense.amountCents, 0)
  const largest = [...list].sort((a, b) => b.amountCents - a.amountCents).slice(0, 3)
  return answer(
    [
      `${money(total)} spent in ${monthName}${whose}, across ${list.length} ${list.length === 1 ? 'expense' : 'expenses'}.`,
      list.length > 1 ? 'The largest:' : 'It was:',
      ...largest.map(
        (expense) => `• ${expense.description}: ${money(expense.amountCents)} on ${calendarDate(expense.incurredOn)}`,
      ),
    ],
    largest.map((expense) => ({ kind: 'expense', id: expense.id, label: expense.description })),
  )
}

function documents(scope: Scope): AssistantAnswer {
  const { included, whose, of } = people(scope)
  const list = readableMockDocuments(scope.circle, scope.userId)
    .filter(included)
    .sort((a, b) => b.uploadedAt.localeCompare(a.uploadedAt))
    .slice(0, LIST_LIMIT)
  if (list.length === 0) return answer([`There are no documents you can open${whose}.`], [])
  return answer(
    [
      `Documents${whose}, newest first:`,
      ...list.map((document) => `• ${document.title}${of(document.recipientId)}`),
      'I can list documents, but I can’t read what’s inside them yet.',
    ],
    list.map((document) => ({ kind: 'document', id: document.id, label: document.title })),
  )
}

function week(scope: Scope): AssistantAnswer {
  const { whose, of } = people(scope)
  const now = scope.now.getTime()
  const until = new Date(startOfDay(scope.now).getTime() + 7 * DAY)
  const visits = upcomingAppointments(scope, until)
  const due = openTasks(scope).filter((task) => task.dueAt !== null && Date.parse(task.dueAt) < until.getTime())
  if (visits.length === 0 && due.length === 0) {
    return answer([`Nothing is scheduled for the next 7 days${whose}.`], [])
  }
  // Overdue tasks first, since they need attention now, then everything else in time order.
  const items = [
    ...visits.map((visit) => ({
      at: visit.startsAt,
      text: `${visit.title}${of(visit.recipientId)}`,
      source: appointmentSource(visit),
    })),
    ...due.map((task) => ({ at: task.dueAt!, text: `${task.title}${of(task.recipientId)}`, source: taskSource(task) })),
  ]
  const overdue = items.filter((item) => Date.parse(item.at) < now)
  const upcoming = items.filter((item) => Date.parse(item.at) >= now).sort((a, b) => a.at.localeCompare(b.at))
  return answer(
    [
      `Coming up in the next 7 days${whose}:`,
      ...overdue.map((item) => `• Overdue: ${item.text} (was due ${dateTime(item.at)})`),
      ...upcoming.map((item) => `• ${dateTime(item.at)}: ${item.text}`),
    ],
    [...overdue, ...upcoming].map((item) => item.source),
  )
}

const topics: [RegExp, (scope: Scope, question: string) => AssistantAnswer][] = [
  [/\b(appointments?|visits?|doctors?|checkups?|therapy|clinic)\b/, appointments],
  [/\b(medications?|medicines?|meds|pills?|doses?|tablets?)\b/, medications],
  [
    /\b(tasks?|to-?dos?|overdue|chores?|errands?)\b/,
    (scope, question) => tasks(scope, /\b(overdue|late)\b/.test(question)),
  ],
  [/\b(expenses?|spent|spend|spending|costs?|paid|bills?|money)\b/, expenses],
  [/\b(documents?|files?|papers?|reports?|summary|summaries|insurance)\b/, documents],
  [/\b(this week|coming up|upcoming|next few days|schedule|agenda)\b/, week],
]

const fallback = answer(
  [
    'I couldn’t find that in this circle’s records.',
    'I can answer questions about appointments, medications, tasks, expenses and documents.',
  ],
  [],
)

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

    const scope: Scope = { db, circle, userId, recipientId, now: new Date() }
    const lower = question.toLowerCase()
    const topic = topics.find(([pattern]) => pattern.test(lower))
    return HttpResponse.json({ answer: topic ? topic[1](scope, lower) : fallback })
  }),
]
