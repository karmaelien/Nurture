import { useQuery, useQueryClient } from '@tanstack/react-query'
import { financesApi } from '../../api/finances.ts'
import { useRequiredSession } from '../auth/session.ts'
import { useMinute } from '../profiles/time.ts'
export function localDate(date: Date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
}
export function useFinances(circleId: string, recipientId = '') {
  const { user } = useRequiredSession(),
    today = localDate(useMinute())
  return useQuery({
    queryKey: ['care', user.id, circleId, 'finances', { recipientId, today }],
    queryFn: () => financesApi.summary(circleId, today, recipientId),
    retry: false,
    refetchOnWindowFocus: true,
  })
}
export function useRefreshFinances(circleId: string) {
  const cache = useQueryClient(),
    { user } = useRequiredSession()
  return () => cache.invalidateQueries({ queryKey: ['care', user.id, circleId, 'finances'] })
}
