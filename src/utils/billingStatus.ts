import {
  CommissionCalculationBasis,
  Enrollment,
  Expense,
  MonthlyEnrollmentPaymentRecord,
  PaymentMethod,
} from '../types/studio';
import { toLocalIsoDate } from './agendaProjection';
import {
  getEnrollmentDiscountedFee,
  getEnrollmentOriginalFee,
  roundCurrency,
} from './enrollmentPricing';
import { getMonthCalendarBounds, getPeriodKey } from './financialPeriod';

export type EffectiveBillingStatus = 'pago' | 'a_vencer' | 'vencido';

export interface BillingEvaluation {
  status: EffectiveBillingStatus;
  dueDateIso: string;
  isDueToday: boolean;
  daysUntilDue: number;
  daysOverdue: number;
  periodKey: string;
  effectivePaidAmount?: number;
  discountAmount?: number;
  paymentDate?: string;
  paymentMethod?: PaymentMethod;
  commissionBasis?: CommissionCalculationBasis;
}

export interface ExpensePeriodEvaluation {
  periodKey: string;
  dueDateIso: string;
  isPaid: boolean;
  isOverdue: boolean;
  paymentDate?: string;
}

function diffDaysIso(fromIso: string, toIso: string): number {
  const [fy, fm, fd] = fromIso.split('-').map(Number);
  const [ty, tm, td] = toIso.split('-').map(Number);
  if (!fy || !fm || !fd || !ty || !tm || !td) return 0;
  const fromMs = Date.UTC(fy, fm - 1, fd);
  const toMs = Date.UTC(ty, tm - 1, td);
  return Math.round((toMs - fromMs) / 86400000);
}

/**
 * Calcula a data de vencimento (YYYY-MM-DD) para uma competência específica (Mês/Ano)
 * respeitando o último dia oficial do mês no calendário brasileiro (28, 29, 30 ou 31).
 */
export function getPeriodDueDateIso(dueDay: number, month: number, year: number): string {
  const bounds = getMonthCalendarBounds(month, year);
  const safeDueDay = Math.min(Math.max(1, Math.floor(dueDay || 10)), bounds.lastDay);
  return `${bounds.year}-${String(bounds.month).padStart(2, '0')}-${String(safeDueDay).padStart(2, '0')}`;
}

/**
 * Calcula a data de vencimento (YYYY-MM-DD) para o ciclo atual (ou mês de início futuro)
 * respeitando o último dia do mês caso dueDay seja 29, 30 ou 31.
 */
export function getCycleDueDateIso(
  dueDay: number,
  startDate?: string,
  referenceDate: Date = new Date()
): string {
  const todayIso = toLocalIsoDate(referenceDate);
  const todayYm = todayIso.slice(0, 7);

  let targetYear = referenceDate.getFullYear();
  let targetMonth = referenceDate.getMonth() + 1; // 1..12

  if (startDate && /^\d{4}-\d{2}-\d{2}$/.test(startDate)) {
    const startYm = startDate.slice(0, 7);
    if (startYm > todayYm) {
      const [sy, sm] = startDate.split('-').map(Number);
      if (sy && sm) {
        targetYear = sy;
        targetMonth = sm;
      }
    }
  }

  return getPeriodDueDateIso(dueDay, targetMonth, targetYear);
}

function isValidIsoDate(value?: string | null): value is string {
  return Boolean(value && /^\d{4}-\d{2}-\d{2}$/.test(value));
}

export function formatIsoDateBr(isoDate?: string): string {
  if (!isValidIsoDate(isoDate)) return isoDate || '';
  const [y, m, d] = isoDate.split('-');
  return `${d}/${m}/${y}`;
}

/**
 * Indica se a matrícula está dentro de um período de pausa definido na data informada (YYYY-MM-DD).
 */
export function isEnrollmentPausedOnDate(
  enrollment?: Enrollment | null,
  dateIso?: string
): boolean {
  if (!enrollment || !isValidIsoDate(enrollment.pauseStartDate)) return false;
  const targetIso = isValidIsoDate(dateIso) ? dateIso : toLocalIsoDate(new Date());
  if (targetIso < enrollment.pauseStartDate) return false;
  if (isValidIsoDate(enrollment.pauseEndDate)) {
    return targetIso <= enrollment.pauseEndDate;
  }
  return true;
}

/**
 * Indica se a matrícula possui pausa ativa hoje ou agendada para o futuro.
 */
export function hasScheduledOrActivePause(
  enrollment?: Enrollment | null,
  referenceIso?: string
): boolean {
  if (!enrollment || !isValidIsoDate(enrollment.pauseStartDate)) return false;
  const targetIso = isValidIsoDate(referenceIso) ? referenceIso : toLocalIsoDate(new Date());
  if (isValidIsoDate(enrollment.pauseEndDate)) {
    return enrollment.pauseEndDate >= targetIso;
  }
  return true;
}

/**
 * Indica se o período de pausa da matrícula sobrepõe a competência (Mês/Ano) informada.
 */
export function isEnrollmentPausedInPeriod(
  enrollment: Enrollment | undefined | null,
  month: number,
  year: number
): boolean {
  if (!enrollment || !isValidIsoDate(enrollment.pauseStartDate)) return false;
  const bounds = getMonthCalendarBounds(month, year);
  const startsBeforeOrInMonth = enrollment.pauseStartDate <= bounds.endDateIso;
  const endsInOrAfterMonth =
    !isValidIsoDate(enrollment.pauseEndDate) ||
    enrollment.pauseEndDate >= bounds.startDateIso;
  return startsBeforeOrInMonth && endsInOrAfterMonth;
}

/**
 * Indica se a matrícula já está ativa dentro da competência (Mês/Ano) selecionada.
 * Matrículas em pausa no período não aparecem nas cobranças/relatórios, salvo competências já quitadas.
 */
export function isEnrollmentActiveInPeriod(
  enrollment: Enrollment,
  month: number,
  year: number,
  studentCreatedAt?: string
): boolean {
  if (enrollment.isTrialClass) {
    return false;
  }
  const periodKey = getPeriodKey(month, year);
  const existingRecord = enrollment.monthlyPayments?.[periodKey];
  if (existingRecord?.status === 'em_dia') {
    return true;
  }
  if (isEnrollmentPausedInPeriod(enrollment, month, year)) {
    return false;
  }
  if (existingRecord) {
    return true;
  }
  const startRef = enrollment.startDate || studentCreatedAt || '';
  if (/^\d{4}-\d{2}/.test(startRef)) {
    const startYm = startRef.slice(0, 7);
    return periodKey >= startYm;
  }
  return true;
}

/**
 * Recupera o registro de pagamento específico para a competência (YYYY-MM).
 * Na virada de mês, caso não exista registro explícito para a nova competência,
 * retorna undefined (zerando automaticamente os dados de baixa do mês anterior).
 */
export function getMonthlyPaymentRecordForPeriod(
  enrollment: Enrollment,
  month: number,
  year: number,
  referenceDate: Date = new Date()
): MonthlyEnrollmentPaymentRecord | undefined {
  const periodKey = getPeriodKey(month, year);
  const todayYm = toLocalIsoDate(referenceDate).slice(0, 7);

  if (
    enrollment.monthlyPayments &&
    Object.prototype.hasOwnProperty.call(enrollment.monthlyPayments, periodKey)
  ) {
    return enrollment.monthlyPayments[periodKey];
  }

  // Compatibilidade com cadastros anteriores à separação mensal:
  // só aproveita o status 'em_dia' no mês em que foi efetivamente pago (paymentDate).
  if (enrollment.paymentStatus === 'em_dia') {
    if (enrollment.paymentDate && /^\d{4}-\d{2}/.test(enrollment.paymentDate)) {
      if (enrollment.paymentDate.slice(0, 7) === periodKey) {
        return {
          periodKey,
          status: 'em_dia',
          originalFee: getEnrollmentOriginalFee(enrollment),
          discountedFee: getEnrollmentDiscountedFee(enrollment),
          effectivePaidAmount: enrollment.effectivePaidAmount,
          discountAmount: enrollment.discountAmount,
          paymentDate: enrollment.paymentDate,
          paymentMethod: enrollment.paymentMethod,
          ...(enrollment.commissionBasis ? { commissionBasis: enrollment.commissionBasis } : {}),
        };
      }
    } else {
      const startYm = (enrollment.startDate || '').slice(0, 7);
      const hasAnyHistory = Boolean(
        enrollment.monthlyPayments && Object.keys(enrollment.monthlyPayments).length > 0
      );
      if (!hasAnyHistory && periodKey === todayYm && (!startYm || startYm === periodKey)) {
        return {
          periodKey,
          status: 'em_dia',
          originalFee: getEnrollmentOriginalFee(enrollment),
          discountedFee: getEnrollmentDiscountedFee(enrollment),
          effectivePaidAmount: enrollment.effectivePaidAmount,
          discountAmount: enrollment.discountAmount,
          paymentMethod: enrollment.paymentMethod,
          ...(enrollment.commissionBasis ? { commissionBasis: enrollment.commissionBasis } : {}),
        };
      }
    }
  }

  return undefined;
}

/**
 * Avalia o status financeiro da mensalidade em uma competência específica (Mês / Ano).
 * Cada período (01 a 28/29/30/31) inicia zerado com base no dia de vencimento do aluno:
 * - 'pago': possui baixa confirmada nesta competência (YYYY-MM)
 * - 'a_vencer': sem baixa neste mês e Hoje <= data de vencimento do período (Em Dia / A Vencer)
 * - 'vencido': sem baixa neste mês e Hoje > data de vencimento do período (Em Atraso)
 */
export function getEffectiveBillingStatusForPeriod(
  enrollment: Enrollment,
  month: number,
  year: number,
  studentCreatedAt?: string,
  referenceDate: Date = new Date()
): BillingEvaluation {
  const todayIso = toLocalIsoDate(referenceDate);
  const periodKey = getPeriodKey(month, year);

  if (enrollment.isTrialClass) {
    return {
      status: 'pago',
      dueDateIso: enrollment.trialDate || todayIso,
      isDueToday: false,
      daysUntilDue: 0,
      daysOverdue: 0,
      periodKey,
      effectivePaidAmount: 0,
      discountAmount: 0,
    };
  }

  const dueDateIso = getPeriodDueDateIso(enrollment.dueDay, month, year);
  const record = getMonthlyPaymentRecordForPeriod(enrollment, month, year, referenceDate);

  if (record && record.status === 'em_dia') {
    const originalFee = getEnrollmentOriginalFee(enrollment);
    const discountedFee = getEnrollmentDiscountedFee(enrollment);
    const effectivePaidAmount =
      record.effectivePaidAmount !== undefined && record.effectivePaidAmount !== null
        ? roundCurrency(Math.max(0, record.effectivePaidAmount))
        : discountedFee;
    const discountAmount =
      record.discountAmount !== undefined && record.discountAmount !== null
        ? roundCurrency(Math.max(0, record.discountAmount))
        : roundCurrency(Math.max(0, originalFee - effectivePaidAmount));

    return {
      status: 'pago',
      dueDateIso,
      isDueToday: todayIso === dueDateIso,
      daysUntilDue: Math.max(0, diffDaysIso(todayIso, dueDateIso)),
      daysOverdue: 0,
      periodKey,
      effectivePaidAmount,
      discountAmount,
      paymentDate: record.paymentDate,
      paymentMethod: record.paymentMethod,
      commissionBasis: record.commissionBasis,
    };
  }

  // Não pago neste período: zera informações de baixa anterior e avalia pelo vencimento do período
  if (todayIso > dueDateIso) {
    return {
      status: 'vencido',
      dueDateIso,
      isDueToday: false,
      daysUntilDue: 0,
      daysOverdue: Math.max(1, diffDaysIso(dueDateIso, todayIso)),
      periodKey,
    };
  }

  return {
    status: 'a_vencer',
    dueDateIso,
    isDueToday: todayIso === dueDateIso,
    daysUntilDue: Math.max(0, diffDaysIso(todayIso, dueDateIso)),
    daysOverdue: 0,
    periodKey,
  };
}

export interface EnrollmentCommissionBaseInfo {
  baseFee: number;
  basis: CommissionCalculationBasis;
  originalFee: number;
  effectivePaidAmount?: number;
  isPaid: boolean;
}

/**
 * Resolve a base de cálculo (R$) da comissão do professor para uma matrícula na competência (Mês/Ano):
 * - Padrão ('matricula'): valor integral original da matrícula.
 * - Opcional ('valor_pago'): valor efetivamente pago registrado na baixa daquele mês (ex: meses proporcionais como Dezembro).
 */
export function resolveEnrollmentCommissionBaseForPeriod(
  enrollment: Enrollment,
  month: number,
  year: number,
  studentCreatedAt?: string,
  referenceDate: Date = new Date()
): EnrollmentCommissionBaseInfo {
  const originalFee = getEnrollmentOriginalFee(enrollment);
  if (enrollment.isTrialClass) {
    return {
      baseFee: 0,
      basis: 'matricula',
      originalFee: 0,
      isPaid: true,
    };
  }

  const billing = getEffectiveBillingStatusForPeriod(
    enrollment,
    month,
    year,
    studentCreatedAt,
    referenceDate
  );

  if (
    billing.status === 'pago' &&
    billing.commissionBasis === 'valor_pago' &&
    typeof billing.effectivePaidAmount === 'number'
  ) {
    const paidBase = roundCurrency(Math.max(0, billing.effectivePaidAmount));
    return {
      baseFee: paidBase,
      basis: 'valor_pago',
      originalFee,
      effectivePaidAmount: paidBase,
      isPaid: true,
    };
  }

  return {
    baseFee: originalFee,
    basis: 'matricula',
    originalFee,
    effectivePaidAmount: billing.status === 'pago' ? billing.effectivePaidAmount : undefined,
    isPaid: billing.status === 'pago',
  };
}

/**
 * Avalia o status financeiro real da mensalidade no ciclo vigente (ou futuro de início):
 * - 'pago': já quitado no ciclo atual
 * - 'a_vencer': ainda não pago, porém a data de vencimento é >= Hoje (não está vencido!)
 * - 'vencido': ainda não pago e já passou da data de vencimento (Hoje > data de vencimento)
 */
export function getEffectiveBillingStatus(
  enrollment: Enrollment,
  studentCreatedAt?: string,
  referenceDate: Date = new Date()
): BillingEvaluation {
  const todayIso = toLocalIsoDate(referenceDate);
  const todayYm = todayIso.slice(0, 7);
  const startRef = enrollment.startDate || studentCreatedAt;

  let targetYear = referenceDate.getFullYear();
  let targetMonth = referenceDate.getMonth() + 1;

  if (startRef && /^\d{4}-\d{2}-\d{2}$/.test(startRef)) {
    const startYm = startRef.slice(0, 7);
    if (startYm > todayYm) {
      const [sy, sm] = startRef.split('-').map(Number);
      if (sy && sm) {
        targetYear = sy;
        targetMonth = sm;
      }
    }
  }

  return getEffectiveBillingStatusForPeriod(
    enrollment,
    targetMonth,
    targetYear,
    studentCreatedAt,
    referenceDate
  );
}

/**
 * Determina se uma despesa pertence ao período (01 a 28/29/30/31) do calendário brasileiro.
 */
export function isExpenseInPeriod(expense: Expense, month: number, year: number): boolean {
  const periodKey = getPeriodKey(month, year);
  if (expense.monthlyPayments && expense.monthlyPayments[periodKey]) {
    return true;
  }
  const expYm = (expense.dueDate || '').slice(0, 7);
  if (expense.isRecurring && expense.type === 'fixa') {
    return !expYm || expYm <= periodKey;
  }
  return expYm === periodKey;
}

/**
 * Retorna a data de vencimento da despesa na competência selecionada (Mês / Ano).
 */
export function getExpenseDueDateForPeriod(expense: Expense, month: number, year: number): string {
  if (
    expense.isRecurring &&
    expense.type === 'fixa' &&
    expense.dueDate &&
    /^\d{4}-\d{2}-\d{2}$/.test(expense.dueDate)
  ) {
    const day = parseInt(expense.dueDate.slice(8, 10), 10) || 10;
    return getPeriodDueDateIso(day, month, year);
  }
  return expense.dueDate;
}

/**
 * Avalia o status de pagamento de uma conta a pagar em um período (Mês / Ano),
 * zerando despesas fixas recorrentes na virada de cada mês até receberem baixa no novo mês.
 */
export function getEffectiveExpenseStatusForPeriod(
  expense: Expense,
  month: number,
  year: number,
  referenceDate: Date = new Date()
): ExpensePeriodEvaluation {
  const periodKey = getPeriodKey(month, year);
  const todayIso = toLocalIsoDate(referenceDate);
  const dueDateIso = getExpenseDueDateForPeriod(expense, month, year);

  if (
    expense.monthlyPayments &&
    Object.prototype.hasOwnProperty.call(expense.monthlyPayments, periodKey)
  ) {
    const record = expense.monthlyPayments[periodKey];
    return {
      periodKey,
      dueDateIso,
      isPaid: Boolean(record.isPaid),
      isOverdue: !record.isPaid && todayIso > dueDateIso,
      paymentDate: record.isPaid ? record.paymentDate : undefined,
    };
  }

  if (!expense.isRecurring || expense.type !== 'fixa') {
    return {
      periodKey,
      dueDateIso,
      isPaid: Boolean(expense.isPaid),
      isOverdue: !expense.isPaid && todayIso > dueDateIso,
      paymentDate: expense.isPaid ? expense.paymentDate : undefined,
    };
  }

  // Recorrente fixa legada: só considera paga no mês correspondente à sua paymentDate (ou mês inicial se sem paymentDate)
  const paidSameMonth = Boolean(
    expense.isPaid &&
      ((expense.paymentDate && expense.paymentDate.slice(0, 7) === periodKey) ||
        (!expense.paymentDate && (expense.dueDate || '').slice(0, 7) === periodKey))
  );

  return {
    periodKey,
    dueDateIso,
    isPaid: paidSameMonth,
    isOverdue: !paidSameMonth && todayIso > dueDateIso,
    paymentDate: paidSameMonth ? expense.paymentDate : undefined,
  };
}
