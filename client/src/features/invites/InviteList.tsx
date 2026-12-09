import { useState } from 'react'
import { ApiError, errorMessage } from '../../api/client.ts'
import type { Invite } from '../../api/types.ts'
import { Alert } from '../../components/ui/Alert.tsx'
import { Button } from '../../components/ui/Button.tsx'
import { useAcceptInvite, useDeclineInvite } from './queries.ts'

/** A 404 means the invite expired or was already answered, possibly in another tab. */
function answerError(error: unknown, invite: Invite) {
  return error instanceof ApiError && error.status === 404
    ? `The invitation to ${invite.circleName} has expired or was already answered.`
    : errorMessage(error)
}

/**
 * Pending invites with Join and Decline. Shows only the circle's name and who invited you,
 * never anything from inside the circle. `onJoined` runs once the new circle is in the session.
 */
export function InviteList({
  invites,
  onJoined,
  onDeclined,
}: {
  invites: Invite[]
  onJoined: (invite: Invite) => void
  /** Say so in a status message that outlives this list: declining the last invite can hide it. */
  onDeclined: (invite: Invite) => void
}) {
  // Kept here, not on the row: a failed answer refreshes the list, which can remove the row.
  const [problem, setProblem] = useState<string | null>(null)
  // Stays mounted while empty, so an error about the last invite is still shown.
  if (!problem && !invites.length) return null
  return (
    <div className="grid gap-3">
      {problem && <Alert tone="danger">{problem}</Alert>}
      {invites.length > 0 && (
        <ul aria-label="Invitations" className="grid gap-3">
          {invites.map((invite) => (
            <li key={invite.circleId}>
              <InviteRow
                invite={invite}
                onAnswering={() => setProblem(null)}
                onJoined={onJoined}
                onDeclined={() => onDeclined(invite)}
                onError={(error) => setProblem(answerError(error, invite))}
              />
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

function InviteRow({
  invite,
  onAnswering,
  onJoined,
  onDeclined,
  onError,
}: {
  invite: Invite
  onAnswering: () => void
  onJoined: (invite: Invite) => void
  onDeclined: () => void
  onError: (error: unknown) => void
}) {
  const accept = useAcceptInvite()
  const decline = useDeclineInvite()
  const busy = accept.isPending || decline.isPending
  // Awaited rather than mutate(…, callbacks): refreshing the list can remove this row before
  // per-call callbacks run, and React Query skips them once the row is gone.
  async function answer(send: (circleId: string) => Promise<void>, done: () => void) {
    onAnswering()
    try {
      await send(invite.circleId)
    } catch (error) {
      onError(error)
      return
    }
    done()
  }
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-panel border border-line bg-surface p-4">
      <p className="min-w-0 flex-1 basis-56 break-words">
        {invite.invitedBy ? (
          <>
            <span className="font-semibold">{invite.invitedBy}</span> invited you to{' '}
          </>
        ) : (
          'You’re invited to '
        )}
        <span className="font-semibold">{invite.circleName}</span>.
      </p>
      <div className="flex flex-none gap-2">
        <Button
          variant="secondary"
          size="sm"
          aria-label={`Decline ${invite.circleName}`}
          disabled={busy}
          loading={decline.isPending}
          onClick={() => answer(decline.mutateAsync, onDeclined)}
        >
          Decline
        </Button>
        <Button
          size="sm"
          aria-label={`Join ${invite.circleName}`}
          disabled={busy}
          loading={accept.isPending}
          onClick={() => answer(accept.mutateAsync, () => onJoined(invite))}
        >
          Join
        </Button>
      </div>
    </div>
  )
}
