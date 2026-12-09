// Shared request/response shapes for the API endpoints. Keep in sync with docs/api-contract.md.

export type User = {
  id: string
  name: string
  email: string
  phone: string | null // as entered, so the family can reach them
  timeZone: string | null // IANA name, such as "America/New_York"; null until the user sets it
}

export type Role = 'owner' | 'member'

// How the signed-in user relates to a recipient ("Rose is my grandparent").
export type Relationship = 'parent' | 'grandparent' | 'spouse' | 'sibling' | 'child' | 'friend' | 'other'

export type Recipient = {
  id: string
  name: string
  preferredName: string | null // what the family calls them, such as "Grandma Rose"
  dateOfBirth: string | null // YYYY-MM-DD calendar date
  notes: string | null // short free text for the family, not a medical record
  // The signed-in user's own label for this recipient, if they set one.
  relationship: Relationship | null
  // Goes up by one each time the details change; edits send it back (see UpdateRecipientRequest).
  version: number
}

// What the signed-in user sees for each of their circles.
export type CircleSummary = {
  id: string
  name: string
  role: Role // the signed-in user's role in this circle
  recipients: Recipient[]
}

export type Member = {
  user: User
  role: Role
  joinedAt: string
  // This member's labels for the circle's recipients, keyed by recipient id. Missing means no label.
  relationships: Record<string, Relationship>
}

export type CircleDetail = CircleSummary & { members: Member[] }

export type Session = { user: User; circles: CircleSummary[] }

export type AppointmentCompletionStatus = 'scheduled' | 'completed'

export type AppointmentInput = {
  recipientId: string
  title: string
  startsAt: string
  endsAt: string
  location: string | null
  assignedCaregiverId: string | null
}

export type Appointment = {
  id: string
  recipientId: string
  title: string
  startsAt: string // UTC timestamp
  endsAt?: string // UTC timestamp, when supplied
  status?: AppointmentCompletionStatus // older records default to scheduled
  location: string | null
  assignedCaregiverId: string | null // null means unassigned
}

export type MedicationSchedule = {
  times: string[] // HH:mm in timeZone on each selected weekday
  timeZone: string
  daysOfWeek: number[] // Sunday = 0 through Saturday = 6
  startsOn: string // inclusive YYYY-MM-DD in timeZone
  overdueAfterMinutes?: number // omitted in older definitions; defaults to 30
  reminderBeforeMinutes?: number | null // null/omitted disables reminders
  end: { kind: 'never' } | { kind: 'afterDays'; days: number } | { kind: 'onDate'; date: string }
}

// A medication's recurring schedule is separate from the status of each individual dose.
export type Medication = {
  id: string
  version: number
  effectiveFrom?: string | null // internal mock boundary; excluded from API responses and input
  stoppedAt?: string | null // stopping preserves history and ends future scheduling
  recipientId: string
  name: string
  dosage: string
  schedule: MedicationSchedule
  assignedCaregiverId: string | null
}

export type MedicationInput = Omit<Medication, 'id' | 'version' | 'stoppedAt' | 'effectiveFrom'>
export type MedicationUpdate = MedicationInput & { version: number }

export type MedicationOccurrence = {
  id: string // unique to this occurrence
  version: number // conditional status writes reject stale copies
  definitionVersion?: number // mock reconciliation coverage; the server keeps this internally
  medicationId: string
  medicationStoppedAt?: string | null // response metadata; suppress reminders without changing history
  recipientId: string
  name: string
  dosage: string // display text supplied by the care-management feature
  scheduledAt: string // UTC timestamp
  status: 'pending' | 'completed'
  takenAt?: string | null // actual recording timestamp; never inferred from scheduledAt
  overdueAfterMinutes?: number
  reminderBeforeMinutes?: number | null
}

export type CareTask = {
  id: string
  version: number // stale status writes are rejected
  recipientId: string
  title: string
  dueAt: string | null // UTC timestamp, or no due date
  assignedCaregiverId: string | null
  status: 'pending' | 'completed'
  completedAt: string | null // non-null exactly when status is completed
  seriesId?: string
  seriesVersion?: number
  seriesStoppedAt?: string | null
  seriesTitle?: string
  seriesDescription?: string
}

export type TaskRepeat = {
  unit: 'days' | 'weeks'
  interval: number
  daysOfWeek: number[]
  end: { kind: 'never' } | { kind: 'onDate'; date: string } | { kind: 'afterOccurrences'; count: number }
}
export type TaskRecurrence = TaskRepeat & { timeZone: string }
export type TaskSeriesSummary = {
  id: string
  version: number
  title: string
  recipientId: string
  description: string
  stoppedAt: string | null
}

export type TaskInput = Pick<CareTask, 'recipientId' | 'title' | 'dueAt' | 'assignedCaregiverId'>

export type ExpenseCategory = 'medication' | 'appointment' | 'insurance' | 'utilities' | 'other'

export type Expense = {
  version?: number // legacy demo records are upgraded to version 1
  medicationId?: string | null
  refillSize?: string | null
  recordedAt?: string
  id: string
  recipientId: string
  description: string
  category: ExpenseCategory
  amountCents: number // positive integer; sum integer cents, not floating-point dollars
  currency: 'USD' // initial mock supports USD only
  incurredOn: string // YYYY-MM-DD calendar date, not a UTC timestamp
}

export type AuthResponse = Session & { token: string }

export type RegisterRequest = { name: string; email: string; password: string }
export type LoginRequest = { email: string; password: string }
export type ForgotPasswordRequest = { email: string }
export type ResetPasswordRequest = { token: string; newPassword: string }
export type MessageResponse = { message: string }

/** A pending invite, as the invitee sees it. Nothing inside the circle is shown until they accept. */
export type Invite = {
  circleId: string
  circleName: string
  invitedBy: string | null // the inviting owner's name; null if that account was deleted
}
export type InviteRequest = { email: string }

export type UpdateProfileRequest = { name?: string; phone?: string | null; timeZone?: string | null }

export type RecipientInput = {
  name: string
  preferredName: string | null
  dateOfBirth: string | null
  notes: string | null
  relationship: Relationship | null
}

// PATCH /api/circles/:circleId/recipients/:recipientId: any subset of the details, never the relationship.
// `version` is the Recipient.version the edit is based on; a stale one gets 409 edit_conflict.
export type UpdateRecipientRequest = Partial<Omit<RecipientInput, 'relationship'>> & { version: number }

// The 409 edit_conflict body: the error plus the details as they're saved now.
export type RecipientConflictBody = ApiErrorBody & { recipient: Recipient }

export type CreateCircleRequest = { name: string; recipient: RecipientInput }

export type ApiErrorBody = {
  error: { code: string; message: string }
}

export type AppointmentFilters = { from: string; to: string; recipientId?: string }
export type MedicationOccurrenceFilters = AppointmentFilters & { status?: MedicationOccurrence['status'] }
export type TaskFilters = {
  includeUndated?: boolean
  dueFrom?: string
  dueBefore?: string
  completedFrom?: string
  completedBefore?: string
  status?: CareTask['status']
  recipientId?: string
}
export type ExpenseFilters = { fromDate: string; toDate: string; recipientId?: string; category?: ExpenseCategory }

export type CreateExpenseRequest = Omit<Expense, 'id' | 'recordedAt' | 'version'>
export type UpdateExpenseRequest = Partial<CreateExpenseRequest> & { version: number }

export type DocumentCategory = 'medical' | 'insurance' | 'financial' | 'personal' | 'other'
export type DocumentSharing = { mode: 'circle'; memberIds: [] } | { mode: 'selected'; memberIds: string[] }
export type DocumentProcessingStatus = 'pending' | 'processing' | 'ready' | 'failed' | 'not_applicable'
export type DocumentProcessingError =
  | 'invalid_pdf'
  | 'no_extractable_text'
  | 'document_too_large'
  | 'embedding_not_configured'
  | 'embedding_unavailable'
  | 'processing_timeout'
  | 'processing_interrupted'
  | 'processing_failed'
export type CareDocument = {
  processingStatus: DocumentProcessingStatus
  processingError: DocumentProcessingError | null
  version: number // required on edits; increments after every successful update
  id: string
  recipientId: string
  title: string
  category: DocumentCategory
  fileName: string
  mimeType: 'application/pdf' | 'image/jpeg' | 'image/png'
  sizeBytes: number
  uploadedBy: string | null
  uploadedAt: string
  sharing: DocumentSharing
  canManage: boolean
}
export type CreateDocumentRequest = Pick<CareDocument, 'recipientId' | 'title' | 'category' | 'sharing'>
export type UpdateDocumentRequest = { version: number } & Partial<CreateDocumentRequest>

export type AssistanceReason = 'price_increase' | 'not_covered'
export type AssistanceResource = {
  id: string
  title: string
  description: string
  url: string
  reasons: AssistanceReason[]
}
export type AssistanceInput = {
  requestId: string // reused on retry so a lost response cannot create a second report
  medicationId: string
  reason: AssistanceReason
  previousCostCents: number | null
  currentCostCents: number | null
  notes: string
}
export type AssistanceReport = Omit<AssistanceInput, 'requestId' | 'medicationId'> & {
  id: string
  circleId: string
  medicationId: string | null
  medicationName: string // snapshot; later medication changes do not rewrite reported circumstances
  recipientId: string
  createdAt: string
  reportedBy: string | null
  dismissedAt: string | null
  version: number
}
export type AssistanceFilters = { recipientId?: string; status: 'active' | 'dismissed' | 'all'; cursor?: string }
export type AssistanceResponse = {
  reports: AssistanceReport[]
  totalCount: number
  nextCursor: string | null
  resources: AssistanceResource[]
}

export type AssistantTurn = { role: 'user' | 'assistant'; text: string }
export type AskAssistantRequest = {
  question: string
  /** Limit the answer to one person in the circle; null for everyone. */
  recipientId: string | null
  /** Up to the last 10 turns, oldest first. The server keeps no conversation. */
  history: AssistantTurn[]
}
export type AssistantSourceKind = 'appointment' | 'task' | 'medication' | 'expense' | 'document' | 'recipient'
export type AssistantSource = { kind: AssistantSourceKind; id: string; label: string }
export type AssistantAnswer = {
  /** Plain text that may contain line breaks. Never render it as HTML or markdown. */
  text: string
  sources: AssistantSource[]
}
