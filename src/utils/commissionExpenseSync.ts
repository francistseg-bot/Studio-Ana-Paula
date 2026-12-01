import {
  Expense,
  ExpenseCategory,
  Instructor,
  MonthlyCommissionClosing,
} from '../types/studio';
import { InstructorCommissionCalculation } from './commissionCalculator';
import { getMonthCalendarBounds } from './financialPeriod';

export const COMMISSION_EXPENSE_CATEGORY_DEFAULT: ExpenseCategory = {
  id: 'cat-comissoes',
  name: 'Comissões de Professores',
};

export function getCommissionExpenseId(
  instructorId: string,
  month: number,
  year: number
): string {
  const safeMonth = String(Math.min(12, Math.max(1, Math.floor(month)))).padStart(2, '0');
  return `exp-comm-${Math.floor(year)}-${safeMonth}-${instructorId}`;
}

export function isCommissionClosingExpense(expense?: Expense | null): boolean {
  if (!expense) return false;
  return expense.sourceType === 'commission_closing' || expense.id.startsWith('exp-comm-');
}

export function resolveCommissionExpenseCategory(
  categories: ExpenseCategory[]
): { category: ExpenseCategory; needsPersist: boolean } {
  const byId = categories.find((c) => c.id === COMMISSION_EXPENSE_CATEGORY_DEFAULT.id);
  if (byId) return { category: byId, needsPersist: false };

  const byComissName = categories.find((c) =>
    c.name.toLowerCase().includes('comiss')
  );
  if (byComissName) return { category: byComissName, needsPersist: false };

  return {
    category: COMMISSION_EXPENSE_CATEGORY_DEFAULT,
    needsPersist: true,
  };
}

/**
 * Gera ou atualiza a despesa correspondente em 4.1 Contas a Pagar dentro do mesmo mês/ano de competência
 * em que a comissão do professor foi fechada.
 */
export function buildExpenseFromCommissionClosing(
  closing: MonthlyCommissionClosing,
  categories: ExpenseCategory[],
  existingExpense?: Expense
): Expense | null {
  const amount = Math.round((closing.totalFinalCommission || 0) * 100) / 100;
  if (amount <= 0) {
    return null;
  }

  const periodBounds = getMonthCalendarBounds(closing.month, closing.year);
  const { category } = resolveCommissionExpenseCategory(categories);
  const expenseId = getCommissionExpenseId(closing.instructorId, closing.month, closing.year);
  const periodKey = periodBounds.periodKey;

  const existingPaidRecord = existingExpense?.monthlyPayments?.[periodKey];
  const isPaid = Boolean(existingPaidRecord?.isPaid ?? existingExpense?.isPaid);
  const paymentDate = isPaid
    ? existingPaidRecord?.paymentDate || existingExpense?.paymentDate
    : undefined;

  const nextExpense: Expense = {
    id: expenseId,
    description: `Comissão ${closing.instructorName} (${periodBounds.monthName}/${closing.year})`,
    categoryId: category.id,
    categoryName: category.name,
    amount,
    dueDate: periodBounds.endDateIso,
    isPaid,
    ...(paymentDate ? { paymentDate } : {}),
    type: 'eventual',
    isRecurring: false,
    ...(existingExpense?.monthlyPayments
      ? { monthlyPayments: existingExpense.monthlyPayments }
      : {}),
    sourceType: 'commission_closing',
    commissionClosingId: closing.id,
    commissionPeriodKey: periodKey,
    commissionInstructorId: closing.instructorId,
  };

  return nextExpense;
}

export function buildMonthlyCommissionClosingRecord(params: {
  instructor: Instructor;
  month: number;
  year: number;
  calc: InstructorCommissionCalculation;
  closedAtIso?: string;
}): MonthlyCommissionClosing {
  const { instructor, month, year, calc, closedAtIso = new Date().toISOString() } = params;
  const periodBounds = getMonthCalendarBounds(month, year);

  return {
    id: `comm-${instructor.id}-${month}-${year}-${Date.now()}`,
    instructorId: instructor.id,
    instructorName: instructor.name,
    instructorCouncil: instructor.councilNumber,
    month,
    year,
    closedAt: closedAtIso,
    status: 'fechado',
    commissionPercentage: calc.commissionPercentage,
    totalMonthlyCommission: calc.totalMonthlyCommission,
    totalSingleClassesCommission: calc.totalSingleClassesCommission,
    totalReplacementCommission: calc.totalReplacementCommission,
    totalFinalCommission: calc.totalFinalCommission,
    attendedStudents: calc.attendedStudents,
    notes: `Fechamento de comissões de ${periodBounds.monthName}/${year} (${periodBounds.rangeLabel}).`,
  };
}
