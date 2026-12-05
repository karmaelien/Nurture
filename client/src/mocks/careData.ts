import type { Appointment, CareTask, Expense, Medication, MedicationOccurrence } from '../api/types.ts'
import { dateInZone, everyDay } from '../features/medications/medication-schedule.ts'

// Created once with the mock database. Calendar arithmetic uses the browser's local time zone.
export function seedCareData(now = new Date()) {
  const at = (days: number, hour: number) => {
    const date = new Date(now)
    date.setDate(date.getDate() + days)
    date.setHours(hour, 0, 0, 0)
    return date.toISOString()
  }
  // The sample schedules use the same zone, so the seeded doses at(0, 8) and so on land on
  // scheduled times. A fixed zone would put them hours off for anyone else, showing extra doses.
  const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone
  const incurredOn = (daysAgo: number) => {
    const date = new Date(now)
    date.setDate(Math.max(1, date.getDate() - daysAgo))
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
  }
  const appointments: Appointment[] = [
    {
      id: 'a_checkup',
      recipientId: 'r_rose',
      title: 'Annual checkup',
      startsAt: at(1, 10),
      endsAt: at(1, 11),
      location: 'Family clinic',
      assignedCaregiverId: 'u_demo',
    },
    {
      id: 'a_therapy',
      recipientId: 'r_frank',
      title: 'Physical therapy',
      startsAt: at(2, 14),
      endsAt: at(2, 15),
      location: 'Community care center',
      assignedCaregiverId: 'u_daniel',
    },
    {
      id: 'a_followup',
      recipientId: 'r_rose',
      title: 'Follow-up appointment',
      startsAt: at(5, 11),
      endsAt: at(5, 12),
      location: null,
      assignedCaregiverId: null,
    },
  ]
  const medications: Medication[] = [
    {
      id: 'med_rose',
      version: 1,
      recipientId: 'r_rose',
      name: 'Sample medication A',
      dosage: '1 tablet',
      schedule: {
        times: ['08:00', '20:00'],
        timeZone,
        daysOfWeek: everyDay,
        startsOn: dateInZone(now, timeZone),
        end: { kind: 'never' },
      },
      assignedCaregiverId: 'u_demo',
    },
    {
      id: 'med_frank',
      version: 1,
      recipientId: 'r_frank',
      name: 'Sample medication B',
      dosage: '1 tablet',
      schedule: {
        times: ['12:00'],
        timeZone,
        daysOfWeek: everyDay,
        startsOn: dateInZone(now, timeZone),
        end: { kind: 'never' },
      },
      assignedCaregiverId: 'u_daniel',
    },
  ]
  const medicationOccurrences: MedicationOccurrence[] = [
    {
      id: 'dose_morning',
      version: 1,
      medicationId: 'med_rose',
      recipientId: 'r_rose',
      name: 'Sample medication A',
      dosage: '1 tablet',
      scheduledAt: at(0, 8),
      status: 'completed',
    },
    {
      id: 'dose_noon',
      version: 1,
      medicationId: 'med_frank',
      recipientId: 'r_frank',
      name: 'Sample medication B',
      dosage: '1 tablet',
      scheduledAt: at(0, 12),
      status: 'pending',
    },
    {
      id: 'dose_evening',
      version: 1,
      medicationId: 'med_rose',
      recipientId: 'r_rose',
      name: 'Sample medication A',
      dosage: '1 tablet',
      scheduledAt: at(0, 20),
      status: 'pending',
    },
  ]
  const tasks: CareTask[] = [
    {
      id: 't_overdue',
      version: 1,
      recipientId: 'r_rose',
      title: 'Pick up prescription',
      dueAt: at(-1, 16),
      assignedCaregiverId: 'u_demo',
      status: 'pending',
      completedAt: null,
    },
    {
      id: 't_today',
      version: 1,
      recipientId: 'r_frank',
      title: 'Grocery delivery',
      dueAt: at(0, 17),
      assignedCaregiverId: 'u_daniel',
      status: 'pending',
      completedAt: null,
    },
    {
      id: 't_upcoming',
      version: 1,
      recipientId: 'r_rose',
      title: 'Arrange transport',
      dueAt: at(2, 9),
      assignedCaregiverId: null,
      status: 'pending',
      completedAt: null,
    },
    {
      id: 't_completed',
      version: 1,
      recipientId: 'r_frank',
      title: 'Morning check-in',
      dueAt: at(0, 8),
      assignedCaregiverId: 'u_demo',
      status: 'completed',
      completedAt: at(0, 8),
    },
  ]
  const expenses: Expense[] = [
    {
      id: 'e_pharmacy',
      recipientId: 'r_rose',
      description: 'Pharmacy pickup',
      category: 'medication',
      amountCents: 2450,
      currency: 'USD',
      incurredOn: incurredOn(0),
    },
    {
      id: 'e_clinic',
      recipientId: 'r_frank',
      description: 'Clinic copay',
      category: 'appointment',
      amountCents: 3500,
      currency: 'USD',
      incurredOn: incurredOn(1),
    },
    {
      id: 'e_insurance',
      recipientId: 'r_rose',
      description: 'Insurance premium',
      category: 'insurance',
      amountCents: 12500,
      currency: 'USD',
      incurredOn: incurredOn(2),
    },
    {
      id: 'e_utilities',
      recipientId: 'r_frank',
      description: 'Electricity bill',
      category: 'utilities',
      amountCents: 6800,
      currency: 'USD',
      incurredOn: incurredOn(3),
    },
    {
      id: 'e_transport',
      recipientId: 'r_rose',
      description: 'Appointment transport',
      category: 'other',
      amountCents: 1800,
      currency: 'USD',
      incurredOn: incurredOn(4),
    },
  ]
  return { appointments, medications, medicationOccurrences, tasks, expenses }
}
