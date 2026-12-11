import { CommissionCalculationBasis, Enrollment, PaymentMethod, Student } from '../types/studio';
import {
  BillingEvaluation,
  EffectiveBillingStatus,
  getEffectiveBillingStatus,
  getEffectiveBillingStatusForPeriod,
  hasScheduledOrActivePause,
  isEnrollmentActiveInPeriod,
  isEnrollmentPausedOnDate,
  resolveEnrollmentCommissionBaseForPeriod,
} from './billingStatus';
import { toLocalIsoDate } from './agendaProjection';
import {
  getEnrollmentDiscountedFee,
  getEnrollmentOriginalFee,
  getEnrollmentPaidAmount,
  getEnrollmentRecurringDiscountAmount,
  roundCurrency,
} from './enrollmentPricing';

/**
 * Normaliza e retorna todas as matrículas/modalidades associadas ao aluno,
 * mantendo total compatibilidade com cadastros legados que possuíam apenas `student.enrollment`.
 */
export function getStudentEnrollments(student?: Student | null): Enrollment[] {
  if (!student) return [];

  const sourceList: Enrollment[] =
    Array.isArray(student.enrollments) && student.enrollments.length > 0
      ? student.enrollments
      : student.enrollment
      ? [student.enrollment]
      : [];

  const seenIds = new Set<string>();
  return sourceList.map((enr, index) => {
    const baseId = enr.id?.trim() || `${student.id}__enr_${index}`;
    let uniqueId = baseId;
    let suffix = 1;
    while (seenIds.has(uniqueId)) {
      uniqueId = `${baseId}_${suffix++}`;
    }
    seenIds.add(uniqueId);

    return {
      ...enr,
      id: uniqueId,
    };
  });
}

/**
 * Atualiza o objeto Student mantendo `enrollments` e `enrollment` (matrícula principal) sincronizados,
 * evitando chaves `undefined` incompatíveis com o Firestore.
 */
export function withSyncedEnrollments(student: Student, rawEnrollments: Enrollment[]): Student {
  const seenIds = new Set<string>();
  const normalized: Enrollment[] = rawEnrollments.map((enr, index) => {
    const baseId = enr.id?.trim() || `${student.id}__enr_${index}`;
    let uniqueId = baseId;
    let suffix = 1;
    while (seenIds.has(uniqueId)) {
      uniqueId = `${baseId}_${suffix++}`;
    }
    seenIds.add(uniqueId);
    const cleaned: Enrollment = {
      ...enr,
      id: uniqueId,
    };
    if (!cleaned.pauseStartDate) {
      delete cleaned.pauseStartDate;
      delete cleaned.pauseEndDate;
      delete cleaned.pauseReason;
    } else {
      if (!cleaned.pauseEndDate) delete cleaned.pauseEndDate;
      if (!cleaned.pauseReason?.trim()) delete cleaned.pauseReason;
      else cleaned.pauseReason = cleaned.pauseReason.trim();
    }
    if (!cleaned.commissionBasis) {
      delete cleaned.commissionBasis;
    }
    if (cleaned.monthlyPayments) {
      const sanitizedPayments: typeof cleaned.monthlyPayments = {};
      Object.entries(cleaned.monthlyPayments).forEach(([k, rec]) => {
        if (!rec) return;
        const cleanRec = { ...rec };
        if (cleanRec.originalFee === undefined) delete cleanRec.originalFee;
        if (cleanRec.discountedFee === undefined) delete cleanRec.discountedFee;
        if (cleanRec.effectivePaidAmount === undefined) delete cleanRec.effectivePaidAmount;
        if (cleanRec.discountAmount === undefined) delete cleanRec.discountAmount;
        if (!cleanRec.paymentDate) delete cleanRec.paymentDate;
        if (!cleanRec.paymentMethod) delete cleanRec.paymentMethod;
        if (!cleanRec.commissionBasis) delete cleanRec.commissionBasis;
        sanitizedPayments[k] = cleanRec;
      });
      cleaned.monthlyPayments = sanitizedPayments;
    }
    if (!cleaned.isTrialClass) {
      delete cleaned.isTrialClass;
      delete cleaned.trialDate;
      delete cleaned.trialTime;
      delete cleaned.trialInstructorId;
      delete cleaned.trialInstructorName;
    } else {
      cleaned.monthlyFee = 0;
      cleaned.hasRecurringDiscount = false;
      cleaned.recurringDiscountPercent = 0;
      delete cleaned.recurringDiscountReason;
      delete cleaned.planPeriod;
      if (!cleaned.trialDate) delete cleaned.trialDate;
      if (!cleaned.trialTime) delete cleaned.trialTime;
      if (!cleaned.trialInstructorId) delete cleaned.trialInstructorId;
      if (!cleaned.trialInstructorName) delete cleaned.trialInstructorName;
    }
    return cleaned;
  });

  const next: Student = { ...student };
  if (normalized.length > 0) {
    next.enrollments = normalized;
    next.enrollment = normalized[0];
  } else {
    delete next.enrollments;
    delete next.enrollment;
  }
  return next;
}

export function getActiveStudentEnrollmentsInPeriod(
  student: Student,
  month: number,
  year: number
): Enrollment[] {
  return getStudentEnrollments(student).filter((enr) =>
    isEnrollmentActiveInPeriod(enr, month, year, student.createdAt)
  );
}

export interface EnrollmentPeriodEvaluation {
  enrollment: Enrollment;
  enrollmentId: string;
  billing: BillingEvaluation;
  originalFee: number;
  discountedFee: number;
  recurringDiscountAmount: number;
  commissionBaseFee: number;
  commissionBasis: CommissionCalculationBasis;
  effectivePaidAmount: number;
}

export interface StudentPeriodFinancialSummary {
  student: Student;
  activeEnrollments: Enrollment[];
  evaluations: EnrollmentPeriodEvaluation[];
  activeCount: number;
  paidCount: number;
  overdueCount: number;
  aVencerCount: number;
  isPartiallyPaid: boolean;
  status: EffectiveBillingStatus;
  originalTotal: number;
  discountedTotal: number;
  recurringDiscountTotal: number;
  commissionBaseTotal: number;
  paidTotal: number;
  pendingTotal: number;
  aVencerTotal: number;
  vencidoTotal: number;
  totalDiscountGranted: number;
  earliestDueDateIso: string;
  maxDaysOverdue: number;
  minDaysUntilDue: number;
  latestPaymentDate?: string;
  paymentMethods: PaymentMethod[];
}

/**
 * Consolida os valores financeiros e status de todas as matrículas ativas do aluno na competência (Mês/Ano).
 */
export function getStudentPeriodFinancialSummary(
  student: Student,
  month: number,
  year: number,
  referenceDate: Date = new Date()
): StudentPeriodFinancialSummary {
  const activeEnrollments = getActiveStudentEnrollmentsInPeriod(student, month, year);
  const evaluations: EnrollmentPeriodEvaluation[] = activeEnrollments.map((enr, index) => {
    const enrollmentId = enr.id || `${student.id}__enr_${index}`;
    const billing = getEffectiveBillingStatusForPeriod(
      enr,
      month,
      year,
      student.createdAt,
      referenceDate
    );
    const originalFee = getEnrollmentOriginalFee(enr);
    const discountedFee = getEnrollmentDiscountedFee(enr);
    const recurringDiscountAmount = getEnrollmentRecurringDiscountAmount(enr);
    const commissionBaseInfo = resolveEnrollmentCommissionBaseForPeriod(
      enr,
      month,
      year,
      student.createdAt,
      referenceDate
    );
    const commissionBaseFee = commissionBaseInfo.baseFee;
    const effectivePaidAmount =
      billing.status === 'pago'
        ? billing.effectivePaidAmount ?? getEnrollmentPaidAmount(enr)
        : 0;

    return {
      enrollment: enr,
      enrollmentId,
      billing,
      originalFee,
      discountedFee,
      recurringDiscountAmount,
      commissionBaseFee,
      commissionBasis: commissionBaseInfo.basis,
      effectivePaidAmount,
    };
  });

  const activeCount = evaluations.length;
  const paidEvals = evaluations.filter((e) => e.billing.status === 'pago');
  const overdueEvals = evaluations.filter((e) => e.billing.status === 'vencido');
  const aVencerEvals = evaluations.filter((e) => e.billing.status === 'a_vencer');

  const paidCount = paidEvals.length;
  const overdueCount = overdueEvals.length;
  const aVencerCount = aVencerEvals.length;
  const isPartiallyPaid = paidCount > 0 && paidCount < activeCount;

  const status: EffectiveBillingStatus =
    activeCount > 0 && paidCount === activeCount
      ? 'pago'
      : overdueCount > 0
      ? 'vencido'
      : 'a_vencer';

  const originalTotal = roundCurrency(
    evaluations.reduce((acc, e) => acc + e.originalFee, 0)
  );
  const discountedTotal = roundCurrency(
    evaluations.reduce((acc, e) => acc + e.discountedFee, 0)
  );
  const recurringDiscountTotal = roundCurrency(
    evaluations.reduce((acc, e) => acc + e.recurringDiscountAmount, 0)
  );
  const commissionBaseTotal = roundCurrency(
    evaluations.reduce((acc, e) => acc + e.commissionBaseFee, 0)
  );
  const paidTotal = roundCurrency(
    paidEvals.reduce((acc, e) => acc + e.effectivePaidAmount, 0)
  );
  const aVencerTotal = roundCurrency(
    aVencerEvals.reduce((acc, e) => acc + e.discountedFee, 0)
  );
  const vencidoTotal = roundCurrency(
    overdueEvals.reduce((acc, e) => acc + e.discountedFee, 0)
  );
  const pendingTotal = roundCurrency(aVencerTotal + vencidoTotal);

  const totalDiscountGranted = roundCurrency(
    paidEvals.reduce(
      (acc, e) =>
        acc + (e.billing.discountAmount ?? Math.max(0, e.originalFee - e.effectivePaidAmount)),
      0
    )
  );

  const unpaidEvals = [...overdueEvals, ...aVencerEvals];
  const dueSource = unpaidEvals.length > 0 ? unpaidEvals : evaluations;
  const earliestDueDateIso =
    dueSource
      .map((e) => e.billing.dueDateIso)
      .sort()[0] || '';

  const maxDaysOverdue = overdueEvals.reduce(
    (max, e) => Math.max(max, e.billing.daysOverdue),
    0
  );
  const minDaysUntilDue =
    aVencerEvals.length > 0
      ? aVencerEvals.reduce((min, e) => Math.min(min, e.billing.daysUntilDue), Infinity)
      : 0;

  const latestPaymentDate = paidEvals
    .map((e) => e.billing.paymentDate)
    .filter((d): d is string => Boolean(d))
    .sort()
    .pop();

  const paymentMethods = Array.from(
    new Set(
      paidEvals
        .map((e) => e.billing.paymentMethod)
        .filter((m): m is PaymentMethod => Boolean(m))
    )
  );

  return {
    student,
    activeEnrollments,
    evaluations,
    activeCount,
    paidCount,
    overdueCount,
    aVencerCount,
    isPartiallyPaid,
    status,
    originalTotal,
    discountedTotal,
    recurringDiscountTotal,
    commissionBaseTotal,
    paidTotal,
    pendingTotal,
    aVencerTotal,
    vencidoTotal,
    totalDiscountGranted,
    earliestDueDateIso,
    maxDaysOverdue,
    minDaysUntilDue,
    latestPaymentDate,
    paymentMethods,
  };
}

export interface StudentEffectiveCycleSummary {
  enrollments: Enrollment[];
  evaluations: Array<{
    enrollment: Enrollment;
    enrollmentId: string;
    billing: BillingEvaluation;
    originalFee: number;
    discountedFee: number;
    isPaused: boolean;
    hasScheduledPause: boolean;
    isTrial: boolean;
  }>;
  status: EffectiveBillingStatus;
  isPartiallyPaid: boolean;
  paidCount: number;
  overdueCount: number;
  pausedCount: number;
  scheduledPauseCount: number;
  trialCount: number;
  unpausedCount: number;
  billableCount: number;
  allPaused: boolean;
  allTrial: boolean;
  totalCount: number;
  originalTotal: number;
  discountedTotal: number;
  dueDateIso: string;
}

/**
 * Avalia o status financeiro consolidado do aluno no ciclo vigente (ou futuro de início),
 * desconsiderando matrículas atualmente pausadas e aulas experimentais sem custos das cobranças/atrasos.
 */
export function getStudentEffectiveBillingStatus(
  student: Student,
  referenceDate: Date = new Date()
): StudentEffectiveCycleSummary {
  const todayIso = toLocalIsoDate(referenceDate);
  const enrollments = getStudentEnrollments(student);
  const evaluations = enrollments.map((enr, index) => ({
    enrollment: enr,
    enrollmentId: enr.id || `${student.id}__enr_${index}`,
    billing: getEffectiveBillingStatus(enr, student.createdAt, referenceDate),
    originalFee: getEnrollmentOriginalFee(enr),
    discountedFee: getEnrollmentDiscountedFee(enr),
    isPaused: isEnrollmentPausedOnDate(enr, todayIso),
    hasScheduledPause: hasScheduledOrActivePause(enr, todayIso),
    isTrial: Boolean(enr.isTrialClass),
  }));

  const totalCount = evaluations.length;
  const pausedCount = evaluations.filter((e) => e.isPaused).length;
  const scheduledPauseCount = evaluations.filter((e) => e.hasScheduledPause).length;
  const trialCount = evaluations.filter((e) => e.isTrial).length;
  const unpausedEvaluations = evaluations.filter((e) => !e.isPaused);
  const unpausedCount = unpausedEvaluations.length;
  const billableEvaluations = evaluations.filter((e) => !e.isPaused && !e.isTrial);
  const billableCount = billableEvaluations.length;
  const allPaused = totalCount > 0 && pausedCount === totalCount;
  const allTrial = totalCount > 0 && unpausedCount > 0 && billableCount === 0 && trialCount > 0;

  const billingScope = billableCount > 0 ? billableEvaluations : [];
  const paidCount = billingScope.filter((e) => e.billing.status === 'pago').length;
  const overdueCount = billingScope.filter((e) => e.billing.status === 'vencido').length;
  const isPartiallyPaid = paidCount > 0 && paidCount < billingScope.length;

  const status: EffectiveBillingStatus =
    billingScope.length > 0 && paidCount === billingScope.length
      ? 'pago'
      : overdueCount > 0
      ? 'vencido'
      : billingScope.length === 0 && allTrial
      ? 'pago'
      : 'a_vencer';

  const totalBasis = billableCount > 0 ? billableEvaluations : unpausedCount > 0 ? unpausedEvaluations : evaluations;
  const originalTotal = roundCurrency(
    totalBasis.reduce((acc, e) => acc + e.originalFee, 0)
  );
  const discountedTotal = roundCurrency(
    totalBasis.reduce((acc, e) => acc + e.discountedFee, 0)
  );

  const unpaid = billingScope.filter((e) => e.billing.status !== 'pago');
  const dueDateIso =
    (unpaid.length > 0 ? unpaid : totalBasis)
      .map((e) => e.billing.dueDateIso)
      .sort()[0] || '';

  return {
    enrollments,
    evaluations,
    status,
    isPartiallyPaid,
    paidCount,
    overdueCount,
    pausedCount,
    scheduledPauseCount,
    trialCount,
    unpausedCount,
    billableCount,
    allPaused,
    allTrial,
    totalCount,
    originalTotal,
    discountedTotal,
    dueDateIso,
  };
}

/**
 * Retorna a data de início mais antiga dentre todas as matrículas do aluno (para cálculo real de Tempo no Studio).
 */
export function getEarliestEnrollmentStartDate(student?: Student | null): string | undefined {
  if (!student) return undefined;
  const enrollments = getStudentEnrollments(student);
  const dates = enrollments
    .map((e) => e.startDate)
    .filter((d): d is string => Boolean(d && /^\d{4}-\d{2}-\d{2}/.test(d)))
    .sort();
  return dates[0] || student.enrollment?.startDate || student.createdAt;
}

/**
 * Soma total das mensalidades do aluno (com desconto recorrente por padrão).
 */
export function getStudentCombinedMonthlyFee(
  student?: Student | null,
  useDiscounted: boolean = true
): number {
  const enrollments = getStudentEnrollments(student);
  return roundCurrency(
    enrollments.reduce(
      (acc, enr) =>
        acc + (useDiscounted ? getEnrollmentDiscountedFee(enr) : getEnrollmentOriginalFee(enr)),
      0
    )
  );
}

/**
 * Retorna um resumo legível com todas as modalidades do aluno separadas por " + ".
 */
export function formatStudentModalitiesSummary(student?: Student | null): string {
  const enrollments = getStudentEnrollments(student);
  if (enrollments.length === 0) return 'Sem matrícula';
  return enrollments.map((e) => e.modalityName).join(' + ');
}

/**
 * Distribui um valor total pago proporcionalmente entre múltiplas matrículas ativas,
 * garantindo soma exata até o último centavo.
 */
export function distributePaidAmountAcrossEnrollments(
  items: Array<{ id: string; expectedFee: number }>,
  totalPaidAmount: number
): Record<string, number> {
  const result: Record<string, number> = {};
  if (items.length === 0) return result;

  const targetTotal = roundCurrency(Math.max(0, totalPaidAmount));
  if (items.length === 1) {
    result[items[0].id] = targetTotal;
    return result;
  }

  const sumExpected = items.reduce((acc, item) => acc + Math.max(0, item.expectedFee), 0);
  let allocated = 0;

  items.forEach((item, idx) => {
    if (idx === items.length - 1) {
      result[item.id] = roundCurrency(Math.max(0, targetTotal - allocated));
    } else {
      const ratio =
        sumExpected > 0
          ? Math.max(0, item.expectedFee) / sumExpected
          : 1 / items.length;
      const portion = roundCurrency(targetTotal * ratio);
      result[item.id] = portion;
      allocated = roundCurrency(allocated + portion);
    }
  });

  return result;
}
