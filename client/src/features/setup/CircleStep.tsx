import { Link, Navigate, useNavigate } from 'react-router'
import { buttonClasses } from '../../components/ui/buttonClasses.ts'
import { useRequiredSession } from '../auth/session.ts'
import { CreateCircleForm } from '../circles/CreateCircleForm.tsx'

const peopleStepPath = (circleId: string) => `/setup/circles/${encodeURIComponent(circleId)}/people`

/**
 * Setup step 2: the first person being cared for, and the circle that will hold their care.
 * Setup creates exactly one circle: a user's first. Once one exists (for example after pressing
 * Back from step 3) this step moves on to step 3 instead of offering to create another. Later
 * circles are started from the header's circle switcher ("New care circle").
 */
export function CircleStep() {
  const { circles } = useRequiredSession()
  return circles.length > 0 ? <Navigate to={peopleStepPath(circles[0].id)} replace /> : <CircleForm />
}

function CircleForm() {
  const navigate = useNavigate()
  return (
    <>
      <h1 className="font-display text-h1 font-bold">Who are you caring for?</h1>
      <p className="mt-2 text-muted">Start with one person. You can add more next.</p>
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
    </>
  )
}
