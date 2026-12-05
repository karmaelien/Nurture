import { zodResolver } from '@hookform/resolvers/zod'
import { useQueryClient } from '@tanstack/react-query'
import { useEffect, useState } from 'react'
import { useForm } from 'react-hook-form'
import { Link, useSearchParams } from 'react-router'
import { authApi } from '../../api/auth.ts'
import { ApiError, errorMessage } from '../../api/client.ts'
import { clearToken } from '../../api/token.ts'
import type { Session } from '../../api/types.ts'
import { Alert } from '../../components/ui/Alert.tsx'
import { Button } from '../../components/ui/Button.tsx'
import { PasswordField } from '../../components/ui/Field.tsx'
import { MIN_PASSWORD_LENGTH, resetPasswordSchema } from './schemas.ts'
import { sessionKey } from './session.ts'

export function ResetPasswordPage() {
  const queryClient = useQueryClient()
  const [searchParams, setSearchParams] = useSearchParams()
  // Read the token once, then take it out of the address bar so it doesn't linger in history.
  const [token] = useState(() => searchParams.get('token'))
  const [linkInvalid, setLinkInvalid] = useState(false)
  const [done, setDone] = useState(false)
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm({ resolver: zodResolver(resetPasswordSchema), defaultValues: { password: '' } })

  useEffect(() => {
    if (searchParams.has('token')) setSearchParams({}, { replace: true })
  }, [searchParams, setSearchParams])

  const onSubmit = handleSubmit(async ({ password }) => {
    if (!token) return
    try {
      await authApi.resetPassword({ token, newPassword: password })
      // The reset signs out every device, including this one.
      clearToken()
      queryClient.setQueryData<Session | null>(sessionKey, null)
      setDone(true)
    } catch (error) {
      if (error instanceof ApiError && error.code === 'invalid_token') setLinkInvalid(true)
      else setError('root', { message: errorMessage(error) })
    }
  })

  return (
    <>
      {/* Keeps the token out of the Referer header if anything on this page loads from elsewhere. */}
      <meta name="referrer" content="no-referrer" />
      <h1 className="font-display text-h1 font-bold">Choose a new password</h1>

      {done ? (
        <div className="mt-8 grid gap-6">
          <Alert tone="success">Your password has been changed, and you've been logged out on every device.</Alert>
          <Link to="/login" className="link text-center">
            Log in with your new password
          </Link>
        </div>
      ) : !token || linkInvalid ? (
        <div className="mt-8 grid gap-6">
          <Alert tone="danger">This reset link is invalid or has expired. Links work once and last 1 hour.</Alert>
          <Link to="/forgot-password" className="link text-center">
            Send a new link
          </Link>
        </div>
      ) : (
        <form noValidate onSubmit={onSubmit} className="mt-8 grid gap-5">
          {errors.root && <Alert tone="danger">{errors.root.message}</Alert>}
          <PasswordField
            label="New password"
            autoComplete="new-password"
            error={errors.password?.message}
            hint={`At least ${MIN_PASSWORD_LENGTH} characters.`}
            {...register('password')}
          />
          <Button type="submit" size="lg" loading={isSubmitting} className="mt-1">
            Change password
          </Button>
        </form>
      )}
    </>
  )
}
