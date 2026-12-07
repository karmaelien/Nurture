import { render, screen, within } from '@testing-library/react'
import type { UserEvent } from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { Providers } from '../app/Providers.tsx'
import { routes } from '../app/routes.tsx'

/** Renders the whole app at a path, backed by the MSW mock handlers. */
export function renderApp(path: string) {
  const router = createMemoryRouter(routes, { initialEntries: [path] })
  render(
    <Providers>
      <RouterProvider router={router} />
    </Providers>,
  )
  return router
}

/** Switches circles with the header's circle switcher, the way a user does. */
export async function switchCircle(user: UserEvent, name: string) {
  await user.click(screen.getByRole('button', { name: /^Care circle:/ }))
  await user.click(
    within(screen.getByRole('list', { name: 'Your care circles' })).getByRole('link', { name: new RegExp(name) }),
  )
}
