import { zodResolver } from '@hookform/resolvers/zod'
import { useEffect, useState, type ReactNode } from 'react'
import { FormProvider, useForm, useFormContext, useWatch } from 'react-hook-form'
import { errorMessage } from '../../api/client.ts'
import type { CircleSummary } from '../../api/types.ts'
import { Alert } from '../../components/ui/Alert.tsx'
import { Button } from '../../components/ui/Button.tsx'
import { TextField } from '../../components/ui/Field.tsx'
import { useCreateCircle } from '../profiles/mutations.ts'
import { RecipientFields } from '../profiles/RecipientFields.tsx'
import { createCircleSchema, emptyRecipient, suggestCircleName, type CreateCircleValues } from '../profiles/schemas.ts'

/**
 * The first person being cared for, and the name of the circle that will hold their care.
 * Used by setup (a user's first circle) and by "New care circle" (any later one).
 */
export function CreateCircleForm({
  onCreated,
  secondaryAction,
}: {
  onCreated: (circle: CircleSummary) => void
  secondaryAction: ReactNode
}) {
  const createCircle = useCreateCircle()
  const form = useForm({
    resolver: zodResolver(createCircleSchema),
    defaultValues: { name: '', recipient: emptyRecipient },
  })
  const {
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = form

  const onSubmit = handleSubmit(async (values) => {
    try {
      const { circle } = await createCircle.mutateAsync(values)
      onCreated(circle)
    } catch (error) {
      setError('root', { message: errorMessage(error) })
    }
  })

  return (
    <FormProvider {...form}>
      <form noValidate onSubmit={onSubmit} className="grid gap-5">
        {errors.root && <Alert tone="danger">{errors.root.message}</Alert>}
        <RecipientFields />
        <hr className="border-line" />
        <CircleNameField />
        <div className="mt-1 flex gap-3">
          {secondaryAction}
          <Button type="submit" size="lg" loading={isSubmitting} className="flex-1">
            Create care circle
          </Button>
        </div>
      </form>
    </FormProvider>
  )
}

/**
 * Suggests a circle name from the person's name until the user types their own.
 * A child of the form, so it registers after RecipientFields and errors focus in visual order.
 */
function CircleNameField() {
  const {
    register,
    setValue,
    control,
    formState: { errors, isSubmitted },
  } = useFormContext<CreateCircleValues>()
  const [nameEdited, setNameEdited] = useState(false)
  const recipientName = useWatch({ control, name: 'recipient.name' })
  useEffect(() => {
    // After a failed submit, revalidate so a stale "Name your care circle." error clears.
    if (!nameEdited) setValue('name', suggestCircleName(recipientName), { shouldValidate: isSubmitted })
  }, [isSubmitted, nameEdited, recipientName, setValue])

  return (
    <TextField
      label="Name your care circle"
      autoComplete="off"
      hint="Everyone you invite later will share this space."
      error={errors.name?.message}
      {...register('name', { onChange: () => setNameEdited(true) })}
    />
  )
}
