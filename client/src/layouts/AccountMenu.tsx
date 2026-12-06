import { clsx } from 'clsx'
import { ChevronDown, LogOut, SunMoon, UserRound } from 'lucide-react'
import { Link, useMatch } from 'react-router'
import { ThemeSwitch } from '../components/ui/ThemeSwitch.tsx'
import { usePopover } from '../components/ui/usePopover.ts'
import { useLogout, useRequiredSession } from '../features/auth/session.ts'
import { shortName } from '../features/profiles/names.ts'
import { profilePaths } from '../features/profiles/paths.ts'
import { PersonAvatar } from '../features/profiles/PersonAvatar.tsx'

const itemClass = 'flex w-full items-center gap-3 rounded-control px-3 py-2.5 text-left font-semibold hover:bg-wash'

/** Your avatar in the header: your profile, the theme, and logging out. */
export function AccountMenu() {
  const { user } = useRequiredSession()
  const logout = useLogout()
  const onProfile = useMatch(profilePaths.me) !== null
  const { open, close, wrapperProps, triggerProps, panelProps } = usePopover()
  return (
    <div className="relative" {...wrapperProps}>
      <button
        {...triggerProps}
        // Includes the visible first name, so voice control users can say what they see.
        aria-label={`${shortName(user.name)}, account`}
        className={clsx(
          'inline-flex h-11 items-center gap-2 rounded-control border px-1.5 font-semibold sm:pr-2.5',
          open || onProfile ? 'border-primary bg-wash text-primary' : 'border-line-strong bg-surface hover:bg-wash',
        )}
      >
        <PersonAvatar name={user.name} size="sm" kind="caregiver" />
        <span className="max-sm:hidden">{shortName(user.name)}</span>
        <ChevronDown
          className={clsx('size-4 flex-none transition-transform max-sm:hidden', open && 'rotate-180')}
          aria-hidden
        />
      </button>
      {open && (
        <div
          {...panelProps}
          className="absolute top-full right-0 z-20 mt-2 w-72 max-w-[calc(100vw-2.5rem)] rounded-panel border border-line bg-surface p-2 text-ink shadow-lg"
        >
          <div className="border-b border-line px-3 pt-1 pb-3">
            <p className="truncate font-semibold">{user.name}</p>
            <p className="truncate text-small text-muted">{user.email}</p>
          </div>
          <div className="grid gap-0.5 py-2">
            <Link
              to={profilePaths.me}
              aria-current={onProfile ? 'page' : undefined}
              onClick={close}
              className={itemClass}
            >
              <UserRound className="size-5 text-muted" aria-hidden />
              My profile
            </Link>
            <div className="flex items-center gap-3 py-1.5 pr-1.5 pl-3">
              <SunMoon className="size-5 text-muted" aria-hidden />
              <span aria-hidden className="flex-1 font-semibold">
                Theme
              </span>
              <ThemeSwitch />
            </div>
          </div>
          <div className="border-t border-line pt-2">
            <button
              type="button"
              disabled={logout.isPending}
              onClick={() => logout.mutate()}
              className={clsx(itemClass, 'disabled:cursor-wait disabled:opacity-60')}
            >
              <LogOut className="size-5 text-muted" aria-hidden />
              {logout.isPending ? 'Logging out…' : 'Log out'}
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
