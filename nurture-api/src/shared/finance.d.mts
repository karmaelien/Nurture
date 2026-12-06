export type Budget = {
  id: string;
  circleId: string;
  title: string;
  category: string | null;
  startsOn: string;
  endsOn: string;
  limitCents: number;
  version: number;
};
export type BudgetSummary = Budget & {
  spentCents: number;
  overCents: number;
  active: boolean;
};
export type CostIncrease = {
  id: string;
  medicationId: string;
  medicationName: string;
  recipientId: string;
  refillSize: string;
  previousExpenseId: string;
  previousCostCents: number;
  currentCostCents: number;
  previousDate: string;
  currentDate: string;
};
export type FinancialSummary = {
  budgets: BudgetSummary[];
  overruns: BudgetSummary[];
  increases: CostIncrease[];
};
export function financialSummary(
  budgets: Budget[],
  expenses: {
    id: string;
    recipientId: string;
    category: string;
    amountCents: number;
    currency: string;
    incurredOn: string;
    medicationId?: string | null;
    refillSize?: string | null;
    recordedAt?: string;
  }[],
  medications: { id: string; name: string; recipientId: string }[],
  asOf: string,
  recipientId?: string,
): FinancialSummary;
