import { zodResolver } from '@hookform/resolvers/zod'
import { useEffect, useRef, useState } from 'react'
import { useForm } from 'react-hook-form'
import { circlesApi } from '../../api/circles.ts'
import { errorMessage } from '../../api/client.ts'
import type { CircleSummary } from '../../api/types.ts'
import { Alert } from '../../components/ui/Alert.tsx'
import { Button } from '../../components/ui/Button.tsx'
import { TextField } from '../../components/ui/Field.tsx'
import { FormDialog } from '../../components/ui/FormDialog.tsx'
import { inviteSchema } from './schemas.ts'

/**
 * Owners invite another caregiver by the email of their Nurture account. The answer is the same
 * whether or not that account exists, so this never reveals who uses Nurture.
 */
export function InviteCaregiverDialog({ circle, onClose }: { circle: CircleSummary; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [sent, setSent] = useState<{ email: string; message: string } | null>(null)
  const {
    register,
    handleSubmit,
    reset,
    setError,
    formState: { errors, isSubmitting },
  } = useForm({ resolver: zodResolver(inviteSchema), defaultValues: { email: '' } })

  const onSubmit = handleSubmit(async ({ email }) => {
    try {
      const { message } = await circlesApi.invite(circle.id, { email })
      setSent({ email, message })
    } catch (error) {
      setError('root', { message: errorMessage(error) })
    }
  })

  // Focus follows the view: the field on open and on "Invite someone else", Done once sent.
  // Not autoFocus: that runs before FormDialog records the button that opened it.
  const emailInput = useRef<HTMLInputElement | null>(null)
  const done = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    if (sent) done.current?.focus()
    else emailInput.current?.focus()
  }, [sent])
  const email = register('email')

  return (
    <FormDialog title="Invite a caregiver" dialogRef={dialog} busy={isSubmitting} onClose={onClose}>
      {sent ? (
        <div className="grid gap-5">
          <Alert tone="success">
            <span className="block font-semibold">Invitation sent</span>
            <span className="block break-all">To {sent.email}</span>
          </Alert>
          {/* The server's wording, as is: it never says whether the account exists. */}
          <p className="text-muted">{sent.message} Invitations expire after 7 days.</p>
          <div className="flex flex-wrap gap-2">
            <Button ref={done} onClick={() => dialog.current?.close()}>
              Done
            </Button>
            <Button
              variant="secondary"
              onClick={() => {
                reset()
                setSent(null)
              }}
            >
              Invite someone else
            </Button>
          </div>
        </div>
      ) : (
        <>
          <p className="text-muted">Once they accept, they’ll join {circle.name} as a caregiver.</p>
          <form noValidate onSubmit={onSubmit} className="mt-5 grid gap-4">
            {errors.root && <Alert tone="danger">{errors.root.message}</Alert>}
            <TextField
              label="Their email"
              type="email"
              autoComplete="off"
              hint="They need a Nurture account with this email. Invitations expire after 7 days."
              error={errors.email?.message}
              {...email}
              ref={(element) => {
                email.ref(element)
                emailInput.current = element
              }}
            />
            <div className="mt-1 flex gap-2">
              <Button type="submit" loading={isSubmitting}>
                Send invitation
              </Button>
              <Button variant="secondary" disabled={isSubmitting} onClick={() => dialog.current?.close()}>
                Cancel
              </Button>
            </div>
          </form>
        </>
      )}
    </FormDialog>
  )
}
