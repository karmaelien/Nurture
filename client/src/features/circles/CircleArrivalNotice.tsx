import { X } from 'lucide-react'
import { useLocation, useNavigate } from 'react-router'
import { Alert } from '../../components/ui/Alert.tsx'

/** Location state for arriving in a circle the user just started or joined. */
export type CircleArrivalState = { arrivedIn: string }

/**
 * After starting or joining a circle, every page now shows that circle. Say so once, and point at
 * the switcher, so the user isn't surprised that their other family's records seem to be gone.
 */
export function CircleArrivalNotice() {
  const location = useLocation()
  const navigate = useNavigate()
  const name = (location.state as Partial<CircleArrivalState> | null)?.arrivedIn
  if (typeof name !== 'string') return null
  return (
    <div className="mx-auto max-w-6xl px-5 pt-5 sm:px-8">
      <Alert tone="success">
        <div className="flex items-start gap-3">
          <p className="min-w-0 flex-1">
            <span className="font-semibold">You’re now in {name}.</span> Switch care circles any time from the menu at
            the top.
          </p>
          <button
            type="button"
            aria-label="Dismiss"
            // Clearing the state also keeps the message from coming back on reload.
            onClick={() => navigate(location, { replace: true, state: null })}
            className="-my-1 -mr-1.5 grid size-7 flex-none place-items-center rounded-control text-muted hover:bg-ink/5 hover:text-ink"
          >
            <X className="size-4" aria-hidden />
          </button>
        </div>
      </Alert>
    </div>
  )
}
