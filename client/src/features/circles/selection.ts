import { useSearchParams } from 'react-router'
import type { CircleSummary } from '../../api/types.ts'
import { profilePaths } from '../profiles/paths.ts'

export const circleLink = (path: string, circleId?: string) =>
  circleId ? `${path}?circleId=${encodeURIComponent(circleId)}` : path

export function useCircleSelection(circles: CircleSummary[]) {
  const [params] = useSearchParams()
  const requested = params.get('circleId')
  const circle = requested === null ? circles[0] : circles.find((item) => item.id === requested)
  return { circle }
}

/**
 * Where a circle's link goes from the current page. Pages under /app/circles/:circleId belong to
 * one circle, so they go to the other circle's Family page; every other page stays put.
 */
export function switchCircleHref({ pathname, search }: { pathname: string; search: string }, circleId: string) {
  if (pathname.startsWith('/app/circles/')) return profilePaths.family(circleId)
  const params = new URLSearchParams(search)
  params.set('circleId', circleId)
  return `${pathname}?${params}`
}
