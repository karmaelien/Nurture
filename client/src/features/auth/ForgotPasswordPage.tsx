import { zodResolver } from '@hookform/resolvers/zod'
import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { Link } from 'react-router'
import { authApi } from '../../api/auth.ts'
import { errorMessage } from '../../api/client.ts'
import { Alert } from '../../components/ui/Alert.tsx'
import { Button } from '../../components/ui/Button.tsx'
import { TextField } from '../../components/ui/Field.tsx'
import { forgotPasswordSchema } from './schemas.ts'

export function ForgotPasswordPage() {
  const [sentTo, setSentTo] = useState<string | null>(null)
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm({ resolver: zodResolver(forgotPasswordSchema), defaultValues: { email: '' } })

  const onSubmit = handleSubmit(async (values) => {
    try {
      await authApi.forgotPassword(values)
      setSentTo(values.email)
    } catch (error) {
      setError('root', { message: errorMessage(error) })
    }
  })

  return (
    <>
      <h1 className="font-display text-h1 font-bold">Reset your password</h1>
      <p className="mt-2 text-muted">Enter your email and we'll send you a link to choose a new password.</p>

      {sentTo ? (
        <div className="mt-8">
          <Alert tone="success">
            If {sentTo} has a Nurture account, a reset link is on its way. It expires in 1 hour, so check your spam
            folder if you don't see it.
          </Alert>
        </div>
      ) : (
        <form noValidate onSubmit={onSubmit} className="mt-8 grid gap-5">
          {errors.root && <Alert tone="danger">{errors.root.message}</Alert>}
          <TextField
            label="Email"
            type="email"
            autoComplete="email"
            error={errors.email?.message}
            {...register('email')}
          />
          <Button type="submit" size="lg" loading={isSubmitting} className="mt-1">
            Send reset link
          </Button>
        </form>
      )}

      <p className="mt-6 text-center text-muted">
        Remembered it?{' '}
        <Link to="/login" className="link">
          Log in
        </Link>
      </p>
    </>
  )
}
