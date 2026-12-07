import { useState } from 'react'
import { Link } from 'react-router'
import type { Invite } from '../../api/types.ts'
import { Alert } from '../../components/ui/Alert.tsx'
import type { CircleArrivalState } from '../circles/CircleArrivalNotice.tsx'
import { circleLink } from '../circles/selection.ts'
import { ProfileSection } from '../profiles/ProfilePageParts.tsx'
import { InviteList } from './InviteList.tsx'
import { usePendingInvites } from './queries.ts'

/** My profile's Invitations section, shown only while there is something to answer or report. */
export function ProfileInvitations() {
  const invites = usePendingInvites()
  const [joined, setJoined] = useState<Invite | null>(null)
  const [declined, setDeclined] = useState('')
  const pending = invites.data ?? []
  return (
    <>
      {/* Outside the section, which disappears once the last invite is declined. */}
      <p role="status" className="sr-only">
        {declined}
      </p>
      {(pending.length > 0 || joined) && (
        <ProfileSection title="Invitations" id="invitations">
          <div className="grid gap-3">
            {joined && (
              <Alert tone="success">
                You joined {joined.circleName}.{' '}
                <Link
                  to={circleLink('/app', joined.circleId)}
                  state={{ arrivedIn: joined.circleName } satisfies CircleArrivalState}
                  className="link font-semibold"
                >
                  Go to {joined.circleName}
                </Link>
              </Alert>
            )}
            <InviteList
              invites={pending}
              onJoined={setJoined}
              onDeclined={(invite) => setDeclined(`Declined the invitation to ${invite.circleName}.`)}
            />
          </div>
        </ProfileSection>
      )}
    </>
  )
}
