import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { expect, it } from 'vitest'
import { FormDialog } from './FormDialog.tsx'

function Opener() {
  const [open, setOpen] = useState(false)
  return (
    <>
      <button type="button" onClick={() => setOpen(true)}>
        Add expense
      </button>
      {open && (
        <FormDialog title="Add expense" onClose={() => setOpen(false)}>
          <input aria-label="Description" autoFocus />
        </FormDialog>
      )}
    </>
  )
}

it('returns focus to the opener on close, even when a field inside took focus first', async () => {
  const user = userEvent.setup()
  render(<Opener />)
  await user.click(screen.getByRole('button', { name: 'Add expense' }))
  expect(screen.getByLabelText('Description')).toHaveFocus()
  await user.click(screen.getByRole('button', { name: 'Close' }))
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Add expense' })).toHaveFocus()
})
