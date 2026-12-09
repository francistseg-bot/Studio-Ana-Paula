import { Enrollment } from '../types/studio';

export function roundCurrency(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export function getEnrollmentOriginalFee(enrollment?: Enrollment | null): number {
  if (!enrollment || enrollment.isTrialClass) return 0;
  return roundCurrency(Math.max(0, enrollment.monthlyFee || 0));
}

export function getEnrollmentRecurringDiscountPercent(enrollment?: Enrollment | null): number {
  if (!enrollment || !enrollment.hasRecurringDiscount) return 0;
  const pct = Number(enrollment.recurringDiscountPercent ?? 0);
  if (Number.isNaN(pct) || pct <= 0) return 0;
  return Math.min(100, Math.max(0, pct));
}

export function hasEnrollmentRecurringDiscount(enrollment?: Enrollment | null): boolean {
  return getEnrollmentRecurringDiscountPercent(enrollment) > 0;
}

export function getEnrollmentRecurringDiscountAmount(enrollment?: Enrollment | null): number {
  const originalFee = getEnrollmentOriginalFee(enrollment);
  const pct = getEnrollmentRecurringDiscountPercent(enrollment);
  if (originalFee <= 0 || pct <= 0) return 0;
  return roundCurrency((originalFee * pct) / 100);
}

/**
 * Valor da mensalidade após aplicar o desconto recorrente da matrícula.
 * Usado em todos os meses seguintes no Contas a Receber e na cobrança do aluno.
 */
export function getEnrollmentDiscountedFee(enrollment?: Enrollment | null): number {
  const originalFee = getEnrollmentOriginalFee(enrollment);
  const discount = getEnrollmentRecurringDiscountAmount(enrollment);
  return roundCurrency(Math.max(0, originalFee - discount));
}

/**
 * Base de cálculo da comissão dos professores:
 * SEMPRE o valor integral original da modalidade, desconsiderando qualquer desconto.
 */
export function getEnrollmentCommissionBaseFee(enrollment?: Enrollment | null): number {
  return getEnrollmentOriginalFee(enrollment);
}

/**
 * Valor efetivamente recebido quando a mensalidade está quitada.
 */
export function getEnrollmentPaidAmount(enrollment?: Enrollment | null): number {
  if (!enrollment || enrollment.isTrialClass) return 0;
  if (enrollment.effectivePaidAmount !== undefined && enrollment.effectivePaidAmount !== null) {
    return roundCurrency(Math.max(0, enrollment.effectivePaidAmount));
  }
  return getEnrollmentDiscountedFee(enrollment);
}

/**
 * Calcula o valor com desconto a partir do valor integral e percentual informado.
 */
export function computeDiscountedValue(originalFee: number, percent: number): {
  originalFee: number;
  discountPercent: number;
  discountAmount: number;
  discountedFee: number;
} {
  const safeOriginal = roundCurrency(Math.max(0, originalFee || 0));
  const safePct = Number.isNaN(percent) ? 0 : Math.min(100, Math.max(0, percent));
  const discountAmount = roundCurrency((safeOriginal * safePct) / 100);
  const discountedFee = roundCurrency(Math.max(0, safeOriginal - discountAmount));
  return {
    originalFee: safeOriginal,
    discountPercent: safePct,
    discountAmount,
    discountedFee,
  };
}
