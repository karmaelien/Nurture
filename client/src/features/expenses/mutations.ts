import { useMutation, useQueryClient } from '@tanstack/react-query'
import { careApi } from '../../api/care.ts'
import type { CreateExpenseRequest, UpdateExpenseRequest } from '../../api/types.ts'
import { useRequiredSession } from '../auth/session.ts'
import { ApiError } from '../../api/client.ts'

function useExpenseRefresh(circleId: string) {
  const { user } = useRequiredSession()
  const client = useQueryClient()
  // Includes every date, category, and recipient filter used by the dashboard and expense page.
  return () =>
    Promise.all([
      client.invalidateQueries({ queryKey: ['care', user.id, circleId, 'expenses'] }),
      client.invalidateQueries({ queryKey: ['care', user.id, circleId, 'finances'] }),
    ])
}

export function useCreateExpense(circleId: string) {
  const refresh = useExpenseRefresh(circleId)
  return useMutation({
    mutationFn: (body: CreateExpenseRequest) => careApi.createExpense(circleId, body),
    onSuccess: refresh,
  })
}

export function useUpdateExpense(circleId: string) {
  const refresh = useExpenseRefresh(circleId)
  return useMutation({
    mutationFn: ({ expenseId, body }: { expenseId: string; body: UpdateExpenseRequest }) =>
      careApi.updateExpense(circleId, expenseId, body),
    onSuccess: refresh,
    onError: (error) => {
      if (error instanceof ApiError && [401, 403, 404, 409].includes(error.status)) return refresh()
    },
  })
}

export function useDeleteExpense(circleId: string) {
  const refresh = useExpenseRefresh(circleId)
  return useMutation({
    mutationFn: ({ expenseId, version }: { expenseId: string; version: number }) =>
      careApi.deleteExpense(circleId, expenseId, version),
    onSuccess: refresh,
    onError: (error) => {
      if (error instanceof ApiError && [401, 403, 404, 409].includes(error.status)) return refresh()
    },
  })
}
