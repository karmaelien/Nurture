import { Link, Navigate, useParams } from 'react-router'
import { buttonClasses } from '../../components/ui/buttonClasses.ts'
import { useRequiredSession } from '../auth/session.ts'
import { AddMorePeople } from '../circles/AddMorePeople.tsx'

/** Setup step 3: add anyone else the circle cares for, then finish. */
export function PeopleStep() {
  const { circleId } = useParams()
  const { circles } = useRequiredSession()
  const circle = circles.find((item) => item.id === circleId)
  if (!circle) return <Navigate to="/app" replace />
  return (
    <AddMorePeople
      circle={circle}
      finish={
        <Link to="/app" className={buttonClasses({ size: 'lg', block: true })}>
          Go to your dashboard
        </Link>
      }
    />
  )
}
