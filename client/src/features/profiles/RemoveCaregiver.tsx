import { useQueryClient } from '@tanstack/react-query'
import { useRef, useState } from 'react'
import { useNavigate } from 'react-router'
import { circlesApi } from '../../api/circles.ts'
import { ApiError, errorMessage } from '../../api/client.ts'
import type { CircleDetail, Member } from '../../api/types.ts'
import { Alert } from '../../components/ui/Alert.tsx'
import { Button } from '../../components/ui/Button.tsx'
import { FormDialog } from '../../components/ui/FormDialog.tsx'
import { useRequiredSession } from '../auth/session.ts'
import { shortName } from './names.ts'
import { profilePaths } from './paths.ts'
import { ProfileSection } from './ProfilePageParts.tsx'

/** What the Family page says after a removal. */
export type CaregiverRemovedState = { removedCaregiver: string }

/**
 * Lets the owner remove another caregiver, after a confirmation that says what changes.
 * Only for owners, and never on the owner's own profile; the API enforces both too.
 */
export function RemoveCaregiver({ circle, member }: { circle: CircleDetail; member: Member }) {
  const [confirming, setConfirming] = useState(false)
  if (circle.role !== 'owner' || member.role === 'owner') return null
  const first = shortName(member.user.name)
  return (
    <ProfileSection title={`Remove from ${circle.name}`}>
      <p className="text-muted">
        {first} will lose access to {circle.name}. Nothing {first} added is deleted.
      </p>
      <Button variant="danger" className="mt-4" onClick={() => setConfirming(true)}>
        Remove {first}
      </Button>
      {confirming && <ConfirmRemoval circle={circle} member={member} onClose={() => setConfirming(false)} />}
    </ProfileSection>
  )
}

function ConfirmRemoval({ circle, member, onClose }: { circle: CircleDetail; member: Member; onClose: () => void }) {
  const { user } = useRequiredSession()
  const cache = useQueryClient()
  const navigate = useNavigate()
  const dialog = useRef<HTMLDialogElement>(null)
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)
  const first = shortName(member.user.name)

  async function remove() {
    setBusy(true)
    setProblem(null)
    try {
      await circlesApi.removeMember(circle.id, member.user.id)
    } catch (error) {
      setBusy(false)
      setProblem(
        error instanceof ApiError && error.status === 404
          ? `${first} is no longer in ${circle.name}. Someone may have removed them already.`
          : errorMessage(error),
      )
      return
    }
    // Their assignments, document sharing and membership all changed.
    await Promise.all(
      ['circle', 'care', 'documents'].map((kind) => cache.invalidateQueries({ queryKey: [kind, user.id, circle.id] })),
    )
    // Replace their profile in history: Back shouldn't return to a page for someone who's gone.
    navigate(profilePaths.family(circle.id), {
      replace: true,
      state: {
        removedCaregiver: `${member.user.name} was removed from ${circle.name}.`,
      } satisfies CaregiverRemovedState,
    })
  }

  return (
    <FormDialog title={`Remove ${first} from ${circle.name}?`} dialogRef={dialog} busy={busy} onClose={onClose}>
      <ul className="grid list-disc gap-1.5 pl-5">
        <li>
          {first} loses access to {circle.name} right away.
        </li>
        <li>Tasks, appointments and medications assigned to {first} become unassigned.</li>
        <li>Documents shared only with {first} are no longer shared with them.</li>
        <li>Nothing {first} added is deleted.</li>
        <li>You can invite {first} again later.</li>
      </ul>
      {problem && (
        <div className="mt-4">
          <Alert tone="danger">{problem}</Alert>
        </div>
      )}
      <div className="mt-5 flex flex-wrap gap-2">
        <Button variant="danger" loading={busy} onClick={() => void remove()}>
          Remove {first}
        </Button>
        <Button variant="secondary" disabled={busy} onClick={() => dialog.current?.close()}>
          Cancel
        </Button>
      </div>
    </FormDialog>
  )
}
