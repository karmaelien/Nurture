const { test } = require('node:test');
const assert = require('node:assert/strict');
test('budgets use inclusive periods and family totals; price comparisons require matching refill histories', async () => {
  const { financialSummary } = await import('../../src/shared/finance.mjs');
  const budgets = [
    {
      id: 'b',
      circleId: 'c',
      title: 'Monthly',
      category: null,
      startsOn: '2026-12-01',
      endsOn: '2026-12-31',
      limitCents: 100,
      version: 1,
    },
  ];
  const medications = [{ id: 'm', recipientId: 'r', name: 'Medicine' }];
  const expense = (id, amount, date, patch = {}) => ({
    id,
    amountCents: amount,
    incurredOn: date,
    recipientId: 'r',
    category: 'medication',
    currency: 'USD',
    medicationId: 'm',
    refillSize: '30 tablets',
    ...patch,
  });
  const expenses = [
    expense('1', 100, '2026-11-30'),
    expense('2', 200, '2026-12-01'),
    expense('3', 300, '2026-12-02'),
    expense('4', 50, '2026-12-02', {
      recipientId: 'other',
      medicationId: null,
    }),
  ];
  const result = financialSummary(
    budgets,
    expenses,
    medications,
    '2026-12-03',
    'r',
  );
  assert.equal(result.budgets[0].spentCents, 550);
  assert.equal(result.overruns[0].overCents, 450);
  assert.equal(result.increases.length, 1);
  assert.equal(result.increases[0].previousCostCents, 200);
  assert.equal(
    financialSummary(budgets, expenses, medications, '2027-01-01').overruns
      .length,
    0,
  );
  assert.equal(
    financialSummary(budgets, expenses, medications, '2026-12-03', 'other')
      .increases.length,
    0,
  );
  assert.equal(
    financialSummary(
      budgets,
      [
        expense('1', 100, '2026-12-01'),
        expense('2', 200, '2026-12-02', { refillSize: '60 tablets' }),
      ],
      medications,
      '2026-12-03',
    ).increases.length,
    0,
  );
  assert.equal(
    financialSummary(
      budgets,
      [...expenses, expense('5', 100, '2026-12-03')],
      medications,
      '2026-12-03',
    ).increases.length,
    0,
  );
  assert.equal(
    financialSummary(
      [{ ...budgets[0], limitCents: 550 }],
      expenses,
      medications,
      '2026-12-03',
    ).overruns.length,
    0,
  );
  assert.equal(
    financialSummary(
      [{ ...budgets[0], limitCents: 0 }],
      expenses,
      medications,
      '2026-12-03',
    ).overruns.length,
    1,
  );
});
