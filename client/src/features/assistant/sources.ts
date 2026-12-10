import type { AssistantSource } from '../../api/types.ts'
import { circleLink } from '../circles/selection.ts'
import { profilePaths } from '../profiles/paths.ts'

const pages: Record<Exclude<AssistantSource['kind'], 'recipient'>, string> = {
  appointment: '/app/appointments',
  task: '/app/tasks',
  medication: '/app/medications',
  expense: '/app/expenses',
  document: '/app/documents',
}

/** Where a source links to, or null for a kind this client doesn't know, which is shown as plain text. */
export function sourceHref(circleId: string, source: AssistantSource): string | null {
  if (source.kind === 'recipient') return profilePaths.person(circleId, source.id)
  return Object.hasOwn(pages, source.kind) ? circleLink(pages[source.kind], circleId) : null
}
