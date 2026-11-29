import { clsx } from 'clsx'

/** The border, padding, and focus ring shared by every text input, select, and text area. */
export const controlClasses = (invalid: boolean) =>
  clsx(
    'w-full rounded-control border bg-surface px-3.5 text-body text-ink outline-none transition-[border-color,box-shadow]',
    'placeholder:text-muted/70 focus:border-primary focus:ring-3 focus:ring-primary/25',
    invalid ? 'border-danger' : 'border-field',
  )
