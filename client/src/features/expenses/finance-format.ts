export function formatFinanceDate(date: string) {
  return new Date(`${date}T12:00:00`).toLocaleDateString(undefined, { dateStyle: 'medium' })
}
