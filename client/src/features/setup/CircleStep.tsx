import { useState } from 'react'
import { Link, Navigate, useNavigate } from 'react-router'
import { buttonClasses } from '../../components/ui/buttonClasses.ts'
import { useRequiredSession } from '../auth/session.ts'
import type { CircleArrivalState } from '../circles/CircleArrivalNotice.tsx'
import { CreateCircleForm } from '../circles/CreateCircleForm.tsx'
import { circleLink } from '../circles/selection.ts'
import { InviteList } from '../invites/InviteList.tsx'
import { usePendingInvites } from '../invites/queries.ts'
import { LoadingPanel } from '../profiles/ProfilePageParts.tsx'

const peopleStepPath = (circleId: string) => `/setup/circles/${encodeURIComponent(circleId)}/people`

/**
 * Setup step 2: the first person being cared for, and the circle that will hold their care.
 * Setup creates exactly one circle: a user's first. Once one exists (for example after pressing
 * Back from step 3) this step moves on to step 3 instead of offering to create another. Later
 * circles are started from the header's circle switcher ("New care circle").
 *
 * Someone with pending invites can join one of those circles here instead.
 */
export function CircleStep() {
  const { circles } = useRequiredSession()
  // Checked once, on arrival: joining an invite here adds a circle, and that must not bounce to step 3.
  const [existing] = useState(circles[0])
  return existing ? <Navigate to={peopleStepPath(existing.id)} replace /> : <CircleOrInvites />
}

function CircleOrInvites() {
  const navigate = useNavigate()
  const invites = usePendingInvites()
  const [declined, setDeclined] = useState('')
  if (invites.isPending) return <LoadingPanel label="Checking for invitations" />
  // Invites are a shortcut, so if they can't load, setup carries on without them.
  const pending = invites.data ?? []
  // Stays put when declining the last invite switches this step back to its usual layout.
  const status = (
    <p role="status" className="sr-only">
      {declined}
    </p>
  )
  const form = (
    <div className="mt-8">
      <CreateCircleForm
        // Replace step 2 in history so Back from step 3 skips it rather than bouncing off the redirect.
        onCreated={(circle) => navigate(peopleStepPath(circle.id), { replace: true })}
        secondaryAction={
          <Link to="/setup" className={buttonClasses({ variant: 'secondary', size: 'lg' })}>
            Back
          </Link>
        }
      />
    </div>
  )
  if (!pending.length)
    return (
      <>
        <h1 className="font-display text-h1 font-bold">Who are you caring for?</h1>
        <p className="mt-2 text-muted">Start with one person. You can add more next.</p>
        {form}
        {status}
      </>
    )
  return (
    <>
      <h1 className="font-display text-h1 font-bold">You’ve been invited</h1>
      <p className="mt-2 text-muted">Join a care circle someone set up, or start your own below.</p>
      <div className="mt-8">
        <InviteList
          invites={pending}
          // Joining finishes setup: the circle already has people, so there's no step 3.
          onJoined={(invite) =>
            navigate(circleLink('/app', invite.circleId), {
              replace: true,
              state: { arrivedIn: invite.circleName } satisfies CircleArrivalState,
            })
          }
          onDeclined={(invite) => setDeclined(`Declined the invitation to ${invite.circleName}.`)}
        />
      </div>
      <h2 className="mt-12 font-display text-h2 font-bold">Or start your own care circle</h2>
      <p className="mt-2 text-muted">Start with one person. You can add more next.</p>
      {form}
      {status}
    </>
  )
}
