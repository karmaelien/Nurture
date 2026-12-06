import { circleLink } from './selection.ts'

/** Where starting another care circle lives. */
export const newCirclePaths = {
  /** `fromCircleId` is the circle the user was in, so the page can point back to it. */
  start: (fromCircleId?: string) => circleLink('/app/circles/new', fromCircleId),
  people: (circleId: string) => `/app/circles/${encodeURIComponent(circleId)}/add-people`,
}
