import { clsx } from 'clsx'
import { X } from 'lucide-react'
import { useEffect, useId, useRef, type FormEvent, type KeyboardEvent, type ReactNode } from 'react'
import { Link } from 'react-router'
import { SelectField } from '../../components/ui/Field.tsx'
import { Alert } from '../../components/ui/Alert.tsx'
import { Button } from '../../components/ui/Button.tsx'
import type { CircleSummary } from '../../api/types.ts'
import { controlClasses } from '../../components/ui/controlClasses.ts'
import { AssistantLauncher } from './AssistantLauncher.tsx'
import { ASSISTANT_PANEL_ID, useAssistant, type ChatMessage } from './chat.ts'
import { MAX_QUESTION_LENGTH } from './schemas.ts'
import { sourceHref } from './sources.ts'

const SUGGESTIONS = [
  'What do the visit notes say?',
  'What does the insurance cover?',
  'What are the medication instructions?',
]
// Show the character count once a question gets close to the limit.
const COUNT_FROM = MAX_QUESTION_LENGTH - 100

const onPhone = () => window.matchMedia?.('(max-width: 639px)').matches ?? false

/**
 * The page plus the chat. On wide screens the open panel takes a column on the right and the page
 * moves over, so both stay usable. Below that it sits over the page, full screen on phones.
 */
export function AssistantLayout({ children }: { children: ReactNode }) {
  const { open, circle } = useAssistant()
  return (
    // The bottom padding lets the end of the page scroll clear of the assistant button.
    <div className={clsx('min-h-dvh', circle && 'pb-20 sm:pb-24', open && 'lg:pr-[25rem]')}>
      {children}
      <AssistantLauncher />
      {open && <AssistantPanel />}
    </div>
  )
}

function AssistantPanel() {
  const {
    setOpen,
    circle,
    recipientId,
    setRecipientId,
    messages,
    pending,
    ask,
    newChat,
    retry,
    draft: question,
    setDraft,
  } = useAssistant()
  const id = useId()
  const panel = useRef<HTMLElement>(null)
  const input = useRef<HTMLTextAreaElement>(null)
  const log = useRef<HTMLDivElement>(null)

  // Move focus into the panel. On phones, focusing the text box would open the keyboard over the
  // suggestions, so the panel itself takes focus there.
  const focusPanel = () => (onPhone() ? panel.current : input.current)?.focus()
  useEffect(focusPanel, [])
  // Bring the latest question to the top, so a long answer below it is read from its start.
  useEffect(() => {
    const questions = log.current?.querySelectorAll<HTMLElement>('[data-question]')
    const latest = questions?.[questions.length - 1]
    if (log.current && latest) log.current.scrollTop = latest.offsetTop - 16
  }, [messages.length, pending])

  if (!circle) return null
  const person = circle.recipients.find((recipient) => recipient.id === recipientId)

  const submit = (event?: FormEvent) => {
    event?.preventDefault()
    if (pending || !question.trim()) return
    ask(question)
    setDraft('')
  }
  const sendOnEnter = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) submit(event)
  }
  const closeOnEscape = (event: KeyboardEvent) => {
    if (event.key === 'Escape' && !event.nativeEvent.isComposing) setOpen(false)
  }

  return (
    <aside
      ref={panel}
      tabIndex={-1}
      id={ASSISTANT_PANEL_ID}
      aria-labelledby={`${id}-title`}
      onKeyDown={closeOnEscape}
      className={clsx(
        'fixed inset-0 z-40 flex flex-col bg-surface text-ink outline-none',
        'sm:left-auto sm:w-[25rem] sm:border-l sm:border-line sm:shadow-xl lg:shadow-none',
      )}
    >
      <div className="flex items-start gap-3 border-b border-line py-3 pr-3 pl-5">
        <div className="min-w-0 flex-1 pt-0.5">
          <h2 id={`${id}-title`} className="font-display text-h3 font-semibold">
            Ask Nurture
          </h2>
          <p className="truncate text-small text-muted">
            {circle.name}
            {person && ` · About ${person.name}`}
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            newChat()
            focusPanel()
          }}
          className="shrink-0 rounded-control px-2 py-2 text-small font-semibold text-primary hover:bg-wash"
        >
          New chat
        </button>
        <button
          type="button"
          aria-label="Close"
          onClick={() => setOpen(false)}
          className="grid size-10 flex-none place-items-center rounded-[8px] text-muted hover:bg-wash hover:text-ink"
        >
          <X className="size-5" aria-hidden />
        </button>
      </div>

      <div className="border-b border-line px-5 py-3">
        <SelectField
          label="Ask about"
          value={recipientId ?? ''}
          onChange={(event) => setRecipientId(event.target.value)}
          disabled={pending}
        >
          <option value="">Everyone</option>
          {circle.recipients.map((recipient) => (
            <option key={recipient.id} value={recipient.id}>
              {recipient.name}
            </option>
          ))}
        </SelectField>
      </div>

      <div ref={log} role="log" aria-label="Conversation" className="relative flex-1 overflow-y-auto px-5 py-4">
        {messages.length === 0 ? (
          <div className="flex min-h-full flex-col justify-end">
            <h3 className="font-semibold">What would you like to know?</h3>
            <p className="mt-1 text-small text-muted">
              I can answer simple questions from {person ? `${person.name}’s` : 'this circle’s'} PDF documents.
            </p>
            <ul className="mt-4 grid gap-2">
              {SUGGESTIONS.map((suggestion) => (
                <li key={suggestion}>
                  <button
                    type="button"
                    disabled={pending}
                    onClick={() => {
                      // This button goes away, and would take focus out of the panel with it.
                      focusPanel()
                      ask(suggestion)
                    }}
                    className="w-full rounded-control border border-line-strong bg-surface px-3.5 py-2.5 text-left text-small hover:bg-wash disabled:opacity-60"
                  >
                    {suggestion}
                  </button>
                </li>
              ))}
            </ul>
          </div>
        ) : (
          <ol className="flex flex-col gap-3">
            {messages.map((message) => (
              <Message
                key={message.id}
                message={message}
                circle={circle}
                recipientId={recipientId}
                onRetry={(messageId) => {
                  focusPanel()
                  retry(messageId)
                }}
                onLeave={setOpen}
              />
            ))}
          </ol>
        )}
        {pending && (
          <div role="status" className="mt-3 inline-flex gap-1 rounded-panel rounded-bl-md bg-wash px-3.5 py-3">
            <span className="sr-only">Looking that up</span>
            {[0, 150, 300].map((delay) => (
              <span
                key={delay}
                aria-hidden
                className="size-1.5 rounded-full bg-muted motion-safe:animate-bounce"
                style={{ animationDelay: `${delay}ms` }}
              />
            ))}
          </div>
        )}
      </div>

      <form onSubmit={submit} className="border-t border-line px-5 pt-3 pb-4">
        <label htmlFor={`${id}-question`} className="sr-only">
          Ask a question
        </label>
        <div className="flex items-end gap-2">
          <textarea
            ref={input}
            id={`${id}-question`}
            rows={1}
            maxLength={MAX_QUESTION_LENGTH}
            value={question}
            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={sendOnEnter}
            aria-describedby={`${id}-note`}
            placeholder="Ask a question…"
            className={clsx(controlClasses(false), 'max-h-32 min-h-11 resize-none py-2.5 [field-sizing:content]')}
          />
          <Button type="submit" disabled={pending || !question.trim()}>
            Send
          </Button>
        </div>
        <p id={`${id}-note`} className="mt-2 flex justify-between gap-3 text-[12px] leading-snug text-muted">
          <span>Answers can be wrong and aren’t medical advice.</span>
          {question.length >= COUNT_FROM && (
            <span className="flex-none tabular-nums">
              {question.length} / {MAX_QUESTION_LENGTH}
            </span>
          )}
        </p>
      </form>
    </aside>
  )
}

function Message({
  message,
  circle,
  recipientId,
  onRetry,
  onLeave,
}: {
  message: ChatMessage
  circle: CircleSummary
  recipientId: string | null
  onRetry: (messageId: string) => void
  onLeave: (open: boolean) => void
}) {
  if (message.role === 'user') {
    const about =
      message.recipientId === null
        ? 'everyone'
        : (circle.recipients.find((person) => person.id === message.recipientId)?.name ?? 'someone no longer listed')
    return (
      <>
        <li data-question className="flex max-w-[85%] flex-col items-end gap-1 self-end">
          <p className="max-w-full text-right text-small break-words text-muted">About {about}</p>
          <div className="max-w-full rounded-panel rounded-br-md bg-primary px-3.5 py-2 break-words whitespace-pre-line text-primary-foreground">
            <span className="sr-only">You: </span>
            {message.text}
          </div>
        </li>
        {message.error && (
          <li>
            <Alert tone="danger">
              <p>{message.error}</p>
              <button
                type="button"
                onClick={() => onRetry(message.id)}
                className="mt-1 text-left font-semibold break-words text-link underline underline-offset-2"
              >
                {/* Say who it asks about when that isn't who is selected now. */}
                {message.recipientId === recipientId ? 'Try again' : `Try again for ${about}`}
              </button>
            </Alert>
          </li>
        )}
      </>
    )
  }
  return (
    <li className="max-w-[92%] self-start">
      <div className="rounded-panel rounded-bl-md bg-wash px-3.5 py-2.5 break-words">
        <span className="sr-only">Nurture: </span>
        <AnswerText text={message.text} />
      </div>
      {message.sources.length > 0 && (
        <div className="mt-1.5 px-1 text-small text-muted">
          <p>Based on</p>
          <ul className="mt-0.5 grid gap-0.5">
            {message.sources.map((source) => {
              const href = sourceHref(circle.id, source)
              return (
                <li key={`${source.kind}:${source.id}`} className="break-words">
                  {href ? (
                    <Link
                      to={href}
                      // On phones the panel covers the page the link opens.
                      onClick={() => onPhone() && onLeave(false)}
                      className="font-semibold text-link underline underline-offset-2"
                    >
                      {source.label}
                    </Link>
                  ) : (
                    source.label
                  )}
                </li>
              )
            })}
          </ul>
        </div>
      )}
    </li>
  )
}

/**
 * Plain text, one block per line so wrapped list items hang under their text rather than the bullet.
 * Nothing in the answer is treated as HTML or markdown.
 */
function AnswerText({ text }: { text: string }) {
  return text.split('\n').map((line, index) =>
    line.trim() === '' ? (
      <span key={index} className="block h-3" aria-hidden />
    ) : (
      <span key={index} className={clsx('block', /^\s*[•\-*] /.test(line) && 'pl-3.5 -indent-3.5')}>
        {line}
      </span>
    ),
  )
}
