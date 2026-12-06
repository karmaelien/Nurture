import { clsx } from 'clsx'
import { Check, ChevronDown, Plus } from 'lucide-react'
import { Link, useLocation } from 'react-router'
import type { CircleSummary } from '../../api/types.ts'
import { usePopover } from '../../components/ui/usePopover.ts'
import { newCirclePaths } from './paths.ts'
import { switchCircleHref } from './selection.ts'

/** The header control that shows which circle every page is about, and switches it. */
export function CircleSwitcher({ circles, circle }: { circles: CircleSummary[]; circle?: CircleSummary }) {
  const { open, close, wrapperProps, triggerProps, panelProps } = usePopover()
  const location = useLocation()
  const label = circle?.name ?? 'Choose a care circle'
  return (
    <div className="relative min-w-0" {...wrapperProps}>
      <button
        {...triggerProps}
        // Includes the visible name, so voice control users can say what they see.
        aria-label={`Care circle: ${label}`}
        className={clsx(
          'flex h-11 max-w-full min-w-0 items-center gap-1.5 rounded-control border px-3 font-semibold',
          open ? 'border-primary bg-wash text-primary' : 'border-line-strong bg-surface hover:bg-wash',
        )}
      >
        <span className="truncate">{label}</span>
        <ChevronDown className={clsx('size-4 flex-none transition-transform', open && 'rotate-180')} aria-hidden />
      </button>
      {open && (
        <div
          {...panelProps}
          className="absolute top-full left-0 z-20 mt-2 w-72 max-w-[calc(100vw-2.5rem)] rounded-panel border border-line bg-surface p-2 text-ink shadow-lg"
        >
          <p id={`${panelProps.id}-title`} className="px-3 pt-1 pb-2 text-small text-muted">
            Your care circles
          </p>
          <ul aria-labelledby={`${panelProps.id}-title`} className="grid gap-0.5">
            {circles.map((item) => {
              const current = item.id === circle?.id
              return (
                <li key={item.id}>
                  <Link
                    to={switchCircleHref(location, item.id)}
                    aria-current={current ? 'true' : undefined}
                    onClick={close}
                    className={clsx(
                      'flex items-center gap-3 rounded-control px-3 py-2',
                      current ? 'bg-wash' : 'hover:bg-wash',
                    )}
                  >
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-semibold">{item.name}</span>
                      <span className="block truncate text-small text-muted">
                        {item.recipients.map((person) => person.name).join(', ') || 'No one added yet'}
                      </span>
                    </span>
                    {current && <Check className="size-5 flex-none text-primary" aria-hidden />}
                  </Link>
                </li>
              )
            })}
          </ul>
          <div className="mt-2 border-t border-line pt-2">
            <Link
              to={newCirclePaths.start(circle?.id)}
              state={{ from: `${location.pathname}${location.search}` }}
              onClick={close}
              className="flex items-center gap-3 rounded-control px-3 py-2.5 font-semibold text-primary hover:bg-wash"
            >
              <Plus className="size-5 flex-none" aria-hidden />
              New care circle
            </Link>
          </div>
        </div>
      )}
    </div>
  )
}
