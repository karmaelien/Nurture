import { Plus } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import type { CircleSummary } from '../../api/types.ts'
import { AddRecipientForm } from '../profiles/AddRecipientForm.tsx'
import { RecipientCard } from '../profiles/RecipientCard.tsx'

/**
 * "Anyone else in this circle?": add more people right after a circle is created, then finish.
 * Used by setup step 3 and by "New care circle".
 */
export function AddMorePeople({ circle, finish }: { circle: CircleSummary; finish: ReactNode }) {
  const [adding, setAdding] = useState(false)
  const [lastAdded, setLastAdded] = useState<string | null>(null)

  return (
    <>
      <h1 className="font-display text-h1 font-bold">Anyone else in {circle.name}?</h1>
      <p className="mt-2 text-muted">Add anyone else your family cares for, like a second grandparent.</p>

      <ul className="mt-8 grid grid-cols-1 gap-3" aria-label="People you care for">
        {circle.recipients.map((recipient) => (
          <li key={recipient.id}>
            <RecipientCard recipient={recipient} />
          </li>
        ))}
      </ul>
      <p role="status" className="sr-only">
        {lastAdded && `Added ${lastAdded}.`}
      </p>

      {adding ? (
        <section aria-labelledby="add-person-title" className="mt-6 rounded-panel border border-line bg-surface p-5">
          <h2 id="add-person-title" className="mb-5 font-display text-h3 font-semibold">
            Add another person
          </h2>
          <AddRecipientForm
            circleId={circle.id}
            onAdded={(recipient) => {
              setLastAdded(recipient.preferredName ?? recipient.name)
              setAdding(false)
            }}
            onCancel={() => setAdding(false)}
          />
        </section>
      ) : (
        <button
          type="button"
          onClick={() => setAdding(true)}
          className="mt-4 flex h-14 w-full items-center justify-center gap-2 rounded-panel border-2 border-dashed border-line-strong font-semibold text-primary transition-colors hover:bg-wash"
        >
          <Plus className="size-5" aria-hidden />
          Add another person
        </button>
      )}

      {/* Hidden while the form is open, so "Add person" is the only primary action. */}
      {!adding && <div className="mt-8">{finish}</div>}
    </>
  )
}
