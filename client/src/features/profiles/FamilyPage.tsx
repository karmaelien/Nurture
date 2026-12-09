import { Link, useLocation, useParams } from 'react-router'
import { ChevronRight, MailPlus, UserPlus } from 'lucide-react'
import { useState } from 'react'
import { errorMessage } from '../../api/client.ts'
import { PageHeader } from '../../components/ui/PageHeader.tsx'
import { FeatureToolbar } from '../../components/ui/FeatureToolbar.tsx'
import type { Member } from '../../api/types.ts'
import { Alert } from '../../components/ui/Alert.tsx'
import { Button } from '../../components/ui/Button.tsx'
import { buttonClasses } from '../../components/ui/buttonClasses.ts'
import { useRequiredSession } from '../auth/session.ts'
import { InviteCaregiverDialog } from '../invites/InviteCaregiverDialog.tsx'
import { linkCardClasses } from './cardClasses.ts'
import { profilePaths } from './paths.ts'
import { PersonAvatar } from './PersonAvatar.tsx'
import { LoadingPanel, NotFoundPanel, PageMain } from './ProfilePageParts.tsx'
import { useCircleDetail } from './queries.ts'
import { RecipientCard } from './RecipientCard.tsx'
import type { CaregiverRemovedState } from './RemoveCaregiver.tsx'
import { clockTime, useMinute, zoneName } from './time.ts'

/** Everyone in a care circle: the people it cares for and the caregivers in it. */
export function FamilyPage() {
  const { circleId = '' } = useParams()
  const { user, circles } = useRequiredSession()
  const circle = circles.find((item) => item.id === circleId)
  const detail = useCircleDetail(circleId, { enabled: !!circle })
  const removed = (useLocation().state as Partial<CaregiverRemovedState> | null)?.removedCaregiver
  const [inviting, setInviting] = useState(false)

  if (!circle) {
    return (
      <PageMain narrow>
        <NotFoundPanel title="We couldn’t find that care circle" backTo="/app" backLabel="Back to overview" />
      </PageMain>
    )
  }

  // You first, then everyone else by name.
  const members = [...(detail.data?.members ?? [])].sort(
    (a, b) => Number(b.user.id === user.id) - Number(a.user.id === user.id) || a.user.name.localeCompare(b.user.name),
  )

  return (
    <PageMain>
      <PageHeader title={circle.name} description="Everyone in this care circle." />
      {typeof removed === 'string' && (
        <div className="mb-5">
          <Alert tone="success">{removed}</Alert>
        </div>
      )}
      <div className="grid items-start gap-5 lg:grid-cols-2">
      <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-2">
        <section className="rounded-panel border border-line bg-surface p-5 sm:p-6">
          <FeatureToolbar
            actions={
              <Link
                to={profilePaths.addPerson(circle.id)}
                state={{ from: profilePaths.family(circle.id) }}
                className={buttonClasses({ variant: 'primary' })}
              >
                <UserPlus className="size-4" aria-hidden />
                Add a person
              </Link>
            }
          >
            <h2 className="flex h-11 items-center font-display text-h3 font-semibold">People you care for</h2>
          </FeatureToolbar>
          <ul aria-label="People you care for" className="grid max-h-[38rem] grid-cols-1 gap-3 overflow-y-auto pr-2">
            {circle.recipients.map((recipient) => (
              <li key={recipient.id}>
                <RecipientCard recipient={recipient} to={profilePaths.person(circle.id, recipient.id)} />
              </li>
            ))}
          </ul>
        </section>
        <section className="rounded-panel border border-line bg-surface p-5 sm:p-6">
          <FeatureToolbar
            actions={
              // Only owners can invite (the API returns 403 for members).
              circle.role === 'owner' && (
                <Button variant="outline" onClick={() => setInviting(true)}>
                  <MailPlus className="size-4" aria-hidden />
                  Invite a caregiver
                </Button>
              )
            }
          >
            <h2 className="flex h-11 items-center font-display text-h3 font-semibold">Caregivers</h2>
          </FeatureToolbar>
          {detail.isPending ? (
            <LoadingPanel label="Loading caregivers" />
          ) : detail.isError ? (
            <Alert tone="danger">{errorMessage(detail.error)}</Alert>
          ) : (
            <ul aria-label="Caregivers" className="grid max-h-[38rem] grid-cols-1 gap-3 overflow-y-auto pr-2">
              {members.map((member) => (
                <li key={member.user.id}>
                  <CaregiverCard
                    member={member}
                    isYou={member.user.id === user.id}
                    to={
                      member.user.id === user.id ? profilePaths.me : profilePaths.caregiver(circle.id, member.user.id)
                    }
                  />
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
      {inviting && <InviteCaregiverDialog circle={circle} onClose={() => setInviting(false)} />}
    </PageMain>
  )
}

function CaregiverCard({ member, isYou, to }: { member: Member; isYou: boolean; to: string }) {
  const now = useMinute()
  const { name, timeZone } = member.user
  return (
    <Link to={to} className={linkCardClasses}>
      <PersonAvatar name={name} kind="caregiver" />
      <div className="min-w-0">
        <p className="flex flex-wrap items-center gap-x-2 gap-y-1 font-semibold">
          <span className="truncate">{name}</span>
          {isYou && <Badge>You</Badge>}
          {member.role === 'owner' && <Badge>Owner</Badge>}
        </p>
        <p className="text-small text-muted">
          {timeZone ? `${zoneName(timeZone, now)} · ${clockTime(now, timeZone)} now` : 'No time zone set'}
        </p>
      </div>
      <ChevronRight className="ml-auto size-5 flex-none text-muted" aria-hidden />
    </Link>
  )
}

function Badge({ children }: { children: string }) {
  return (
    <span className="rounded-full bg-sage px-2 py-0.5 text-[12px] leading-4 font-semibold text-primary">
      {children}
    </span>
  )
}
