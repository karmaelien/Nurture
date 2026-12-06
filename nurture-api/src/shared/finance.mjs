// One calculation for the real API and demo storage. Never compare descriptions:
// price history requires the same person, medication, currency, and refill size.
function financialSummary(
  budgets,
  expenses,
  medications,
  asOf,
  recipientId = '',
) {
  const records = expenses.filter(
    (expense) => expense.incurredOn <= asOf && expense.currency === 'USD',
  );
  const summaries = budgets.map((budget) => {
    const spentCents = records
      .filter(
        (expense) =>
          expense.incurredOn >= budget.startsOn &&
          expense.incurredOn <= budget.endsOn &&
          (!budget.category || expense.category === budget.category),
      )
      .reduce((sum, expense) => sum + expense.amountCents, 0);
    if (!Number.isSafeInteger(spentCents))
      throw new Error('The spending total exceeds supported precision.');
    return {
      ...budget,
      spentCents,
      overCents: Math.max(0, spentCents - budget.limitCents),
      active: budget.startsOn <= asOf && budget.endsOn >= asOf,
    };
  });
  const groups = new Map();
  for (const expense of records) {
    const medication = medications.find(
      (item) =>
        item.id === expense.medicationId &&
        item.recipientId === expense.recipientId,
    );
    if (
      expense.category !== 'medication' ||
      !medication ||
      !expense.refillSize?.trim() ||
      (recipientId && expense.recipientId !== recipientId)
    )
      continue;
    const key = JSON.stringify([
      expense.recipientId,
      medication.id,
      expense.refillSize.trim().toLowerCase(),
    ]);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(expense);
  }
  const increases = [];
  const insertionOrder = new Map(
    records.map((expense, index) => [expense.id, index]),
  );
  for (const history of groups.values()) {
    history.sort(
      (a, b) =>
        b.incurredOn.localeCompare(a.incurredOn) ||
        (b.recordedAt ?? '').localeCompare(a.recordedAt ?? '') ||
        (/^\d+$/.test(a.id) && /^\d+$/.test(b.id)
          ? String(b.id).localeCompare(String(a.id), 'en', { numeric: true })
          : insertionOrder.get(b.id) - insertionOrder.get(a.id)),
    );
    const [current, previous] = history;
    if (!previous || current.amountCents <= previous.amountCents) continue;
    increases.push({
      id: current.id,
      medicationId: current.medicationId,
      medicationName: medications.find(
        (item) => item.id === current.medicationId,
      ).name,
      recipientId: current.recipientId,
      refillSize: current.refillSize,
      previousExpenseId: previous.id,
      previousCostCents: previous.amountCents,
      currentCostCents: current.amountCents,
      previousDate: previous.incurredOn,
      currentDate: current.incurredOn,
    });
  }
  increases.sort(
    (a, b) =>
      b.currentDate.localeCompare(a.currentDate) || a.id.localeCompare(b.id),
  );
  return {
    budgets: summaries,
    overruns: summaries.filter(
      (budget) => budget.active && budget.overCents > 0,
    ),
    increases,
  };
}
export { financialSummary };
