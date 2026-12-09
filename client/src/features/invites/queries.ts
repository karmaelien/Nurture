import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { invitesApi } from '../../api/invites.ts'
import { sessionKey, useRequiredSession } from '../auth/session.ts'

const invitesKey = (userId: string) => ['invites', userId] as const

/**
 * The signed-in user's pending invites. Fetched sparingly: the API allows about 20 invite
 * requests per 15 minutes per address, shared with accepting and declining.
 */
export function usePendingInvites() {
  const { user } = useRequiredSession()
  return useQuery({
    queryKey: invitesKey(user.id),
    queryFn: async () => (await invitesApi.list()).invites,
    staleTime: 5 * 60_000,
    refetchOnWindowFocus: true,
    retry: false,
  })
}

/** Answers an invite. Joining reloads the session first, so the new circle is there when this resolves. */
function useAnswerInvite(answer: 'accept' | 'decline') {
  const { user } = useRequiredSession()
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (circleId: string) => invitesApi[answer](circleId),
    // A 404 means the invite expired or was already answered, so refresh the list either way.
    onSettled: async (_data, error) => {
      if (answer === 'accept' && !error) await queryClient.refetchQueries({ queryKey: sessionKey })
      await queryClient.invalidateQueries({ queryKey: invitesKey(user.id) })
    },
  })
}

export const useAcceptInvite = () => useAnswerInvite('accept')
export const useDeclineInvite = () => useAnswerInvite('decline')
