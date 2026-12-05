import { zodResolver } from '@hookform/resolvers/zod'
import { useEffect, useState } from 'react'
import { useForm } from 'react-hook-form'
import { Link, useSearchParams } from 'react-router'
import { authApi } from '../../api/auth.ts'
import { ApiError, errorMessage } from '../../api/client.ts'
import { Alert } from '../../components/ui/Alert.tsx'
import { Button } from '../../components/ui/Button.tsx'
import { PasswordField } from '../../components/ui/Field.tsx'
import { MIN_PASSWORD_LENGTH, resetPasswordSchema } from './schemas.ts'
import { signOut } from './session.ts'

// The token leaves the address bar as soon as the page opens, so it doesn't linger in history.
// sessionStorage keeps it for refreshes in this tab until the reset succeeds or the server rejects it.
export const RESET_TOKEN_KEY = 'nurture.passwordResetToken'

function rememberToken(token: string | null) {
  try {
    if (token) sessionStorage.setItem(RESET_TOKEN_KEY, token)
    else sessionStorage.removeItem(RESET_TOKEN_KEY)
  } catch {
    // Without storage the link still works; it just won't survive a refresh.
  }
}

function rememberedToken() {
  try {
    return sessionStorage.getItem(RESET_TOKEN_KEY)
  } catch {
    return null
  }
}

export function ResetPasswordPage() {
  const [searchParams, setSearchParams] = useSearchParams()
  const [token] = useState(() => {
    const fromUrl = searchParams.get('token')
    if (fromUrl) rememberToken(fromUrl)
    return fromUrl ?? rememberedToken()
  })
  const [linkInvalid, setLinkInvalid] = useState(false)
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
    } catch (error) {
      if (error instanceof ApiError && error.code === 'invalid_token') {
        rememberToken(null)
        setLinkInvalid(true)
      } else {
        setError('root', { message: errorMessage(error) })
      }
      return
    }
    rememberToken(null)
    // The server already revoked every session, so this only cleans up this device, the same way logout does.
    await signOut('/login?reset=done', { revokeOnServer: false })
  })

  return (
    <>
      {/* Keeps the token out of the Referer header if anything on this page loads from elsewhere. */}
      <meta name="referrer" content="no-referrer" />
      <h1 className="font-display text-h1 font-bold">Choose a new password</h1>

      {!token || linkInvalid ? (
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
