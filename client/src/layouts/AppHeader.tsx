import { CalendarDays, Files, LayoutDashboard, ListChecks, Pill, Users, Wallet } from 'lucide-react'
import { useEffect, useRef } from 'react'
import { Link, NavLink, useLocation, useMatch, useParams } from 'react-router'
import { Logo } from '../components/ui/Logo.tsx'
import { useRequiredSession } from '../features/auth/session.ts'
import { CircleSwitcher } from '../features/circles/CircleSwitcher.tsx'
import { circleLink, useCircleSelection } from '../features/circles/selection.ts'
import { profilePaths } from '../features/profiles/paths.ts'
import { AccountMenu } from './AccountMenu.tsx'

const navClass = 'inline-flex flex-none items-center gap-2 whitespace-nowrap rounded-control px-3 py-2'
const activeNavClass = ({ isActive }: { isActive: boolean }) =>
  `${navClass} ${isActive ? 'bg-wash font-semibold text-primary' : 'hover:bg-wash'}`

export function AppHeader() {
  const { circles } = useRequiredSession()
  const selection = useCircleSelection(circles)
  // Pages under /app/circles/:circleId are about that circle, so the nav follows it.
  const { circleId } = useParams()
  const circle = circles.find((item) => item.id === circleId) ?? selection.circle
  // Family stays highlighted on every person and caregiver page in the circle.
  const inFamily = useMatch('/app/circles/:circleId/*') !== null
  const nav = useRef<HTMLElement>(null)
  const { pathname } = useLocation()
  useEffect(() => {
    // On phones the tabs scroll sideways; bring the current one into view.
    const list = nav.current
    const current = list?.querySelector<HTMLElement>('[aria-current="page"]')
    if (list && current) list.scrollLeft = current.offsetLeft - (list.clientWidth - current.offsetWidth) / 2
  }, [pathname])
  const overview = circleLink('/app', circle?.id)
  return (
    <header className="border-b border-line bg-surface">
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-5 pt-4 pb-2 sm:px-8 sm:pt-5">
        {/* Left: the app and the circle every page is about. Right: you. */}
        <div className="flex min-w-0 items-center gap-3 sm:gap-4">
          <Link to={overview} aria-label="Nurture home" className="flex-none rounded-control">
            <Logo compact />
          </Link>
          <CircleSwitcher circles={circles} circle={circle} />
        </div>
        <AccountMenu />
      </div>
      {/* A second row, so new sections never push the account controls onto another line.
            Centered once it fits (lg and up); narrower screens scroll it sideways from the first tab. */}
      <nav
        ref={nav}
        aria-label="Main navigation"
        className="relative mx-auto flex max-w-6xl items-center gap-2 overflow-x-auto px-5 pb-3 [scrollbar-width:none] sm:px-8 lg:flex-wrap lg:justify-center lg:overflow-visible"
      >
        <NavLink to={overview} end className={activeNavClass}>
          <LayoutDashboard className="size-5" aria-hidden />
          Overview
        </NavLink>
        {circle && (
          <>
            <NavLink to={circleLink('/app/tasks', circle.id)} className={activeNavClass}>
              <ListChecks className="size-5" aria-hidden />
              Tasks
            </NavLink>
            <NavLink to={circleLink('/app/appointments', circle.id)} className={activeNavClass}>
              <CalendarDays className="size-5" aria-hidden />
              Appointments
            </NavLink>
            <NavLink to={circleLink('/app/medications', circle.id)} className={activeNavClass}>
              <Pill className="size-5" aria-hidden />
              Medications
            </NavLink>
            <NavLink to={circleLink('/app/expenses', circle.id)} className={activeNavClass}>
              <Wallet className="size-5" aria-hidden />
              Expenses
            </NavLink>
          </>
        )}
        <NavLink to={circleLink('/app/documents', circle?.id)} className={activeNavClass}>
          <Files className="size-5" aria-hidden />
          Documents
        </NavLink>
        {circle && (
          <Link
            to={profilePaths.family(circle.id)}
            aria-current={inFamily ? 'page' : undefined}
            className={activeNavClass({ isActive: inFamily })}
          >
            <Users className="size-5" aria-hidden />
            Family
          </Link>
        )}
      </nav>
    </header>
  )
}
