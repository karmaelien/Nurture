import { ArrowLeft } from 'lucide-react'
import { Link, Navigate, useLocation, useNavigate, useParams, useSearchParams } from 'react-router'
import { Alert } from '../../components/ui/Alert.tsx'
import { buttonClasses } from '../../components/ui/buttonClasses.ts'
import { FocusLayout } from '../../layouts/FocusLayout.tsx'
import { useRequiredSession } from '../auth/session.ts'
import { profilePaths } from '../profiles/paths.ts'
import { AddMorePeople } from './AddMorePeople.tsx'
import { CreateCircleForm } from './CreateCircleForm.tsx'
import { newCirclePaths } from './paths.ts'
import { circleLink } from './selection.ts'

/** What the Overview shows after "Go to …", so the user knows the whole app switched circles. */
export type CircleCreatedState = { createdCircle: string }

/**
 * Starts another care circle after setup, from the header's circle switcher.
 * Setup creates a user's first circle; this page creates every later one.
 */
export function NewCirclePage() {
  const { circles } = useRequiredSession()
  const [params] = useSearchParams()
  const location = useLocation()
  const navigate = useNavigate()
  const current = circles.find((item) => item.id === params.get('circleId'))
  // Back and Cancel return to the page the user came from, still in the circle they were in.
  const from = (location.state as { from?: unknown } | null)?.from
  const back = typeof from === 'string' && from.startsWith('/app') ? from : circleLink('/app', current?.id)
  return (
    <FocusLayout>
      <Link to={back} className="link inline-flex items-center gap-1.5 text-small">
        <ArrowLeft className="size-4" aria-hidden />
        {current ? `Back to ${current.name}` : 'Back'}
      </Link>
      <h1 className="mt-6 font-display text-h1 font-bold">Start a new care circle</h1>
      <p className="mt-2 text-muted">For a different family or group of helpers.</p>
      {current && (
        // A circle's records, filters and Ask Nurture don't reach other circles, so check first.
        <div className="mt-6">
          <Alert>
            Caring for someone else with the same family?{' '}
            <Link to={profilePaths.addPerson(current.id)} className="link font-semibold">
              Add them to {current.name}
            </Link>{' '}
            instead, so everyone sees their care in one place.
          </Alert>
        </div>
      )}
      <div className="mt-8">
        <CreateCircleForm
          // Replace this page in history, so Back from the next step doesn't offer a second circle.
          onCreated={(circle) => navigate(newCirclePaths.people(circle.id), { replace: true })}
          secondaryAction={
            <Link to={back} className={buttonClasses({ variant: 'secondary', size: 'lg' })}>
              Cancel
            </Link>
          }
        />
      </div>
    </FocusLayout>
  )
}

/** The new circle's "Anyone else?" step, ending in that circle's Overview. */
export function NewCirclePeoplePage() {
  const { circleId } = useParams()
  const { circles } = useRequiredSession()
  const circle = circles.find((item) => item.id === circleId)
  if (!circle) return <Navigate to="/app" replace />
  return (
    <FocusLayout>
      <AddMorePeople
        circle={circle}
        finish={
          <Link
            to={circleLink('/app', circle.id)}
            state={{ createdCircle: circle.name } satisfies CircleCreatedState}
            className={buttonClasses({ size: 'lg', block: true })}
          >
            Go to {circle.name}
          </Link>
        }
      />
    </FocusLayout>
  )
}
