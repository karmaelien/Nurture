import { clsx } from 'clsx'
import { MessageCircle } from 'lucide-react'
import { useEffect, useRef } from 'react'
import { buttonClasses } from '../../components/ui/buttonClasses.ts'
import { ASSISTANT_PANEL_ID, useAssistant } from './chat.ts'

/** The bottom-right button that opens the chat panel. On phones it shrinks to an icon. */
export function AssistantLauncher() {
  const { open, setOpen, circle } = useAssistant()
  const button = useRef<HTMLButtonElement>(null)
  const wasOpen = useRef(open)
  // Closing the panel returns focus here, where it was before opening.
  useEffect(() => {
    if (wasOpen.current && !open) button.current?.focus()
    wasOpen.current = open
  }, [open])
  if (!circle) return null
  return (
    <button
      ref={button}
      type="button"
      hidden={open}
      aria-expanded={open}
      aria-controls={ASSISTANT_PANEL_ID}
      onClick={() => setOpen(true)}
      className={clsx(
        buttonClasses({ size: 'lg' }),
        'fixed right-4 bottom-4 z-30 rounded-full shadow-lg sm:right-6 sm:bottom-6',
        'max-sm:size-12 max-sm:px-0',
      )}
    >
      <MessageCircle className="size-5" aria-hidden />
      <span className="max-sm:sr-only">Ask Nurture</span>
    </button>
  )
}
