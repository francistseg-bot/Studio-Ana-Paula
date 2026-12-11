import {
  AgendaClassSession,
  AttendedStudentCommissionItem,
  ClassStudentSlot,
  CommissionCalculationBasis,
  CommissionOverridesMap,
  Instructor,
  Modality,
  MonthlyCommissionClosing,
  Student,
} from '../types/studio';
import { getInstructorShareForEnrollment } from './enrollmentSchedule';
import {
  isEnrollmentActiveInPeriod,
  resolveEnrollmentCommissionBaseForPeriod,
} from './billingStatus';
import { getMonthCalendarBounds } from './financialPeriod';
import { getStudentEnrollments } from './studentEnrollments';

export interface CalculatedCommissionRow {
  itemKey: string;
  studentId: string;
  studentName: string;
  type: 'mensalidade' | 'aula_avulsa' | 'reposicao' | 'reposicao_desconto';
  modalityName: string;
  monthlyFeeReference?: number;
  commissionBasis?: CommissionCalculationBasis;
  primaryInstructorName?: string;
  defaultAmount: number;
  commissionAmount: number;
  isOverridden: boolean;
  isManualAddition: boolean;
  details: string;
  notes?: string;
  date?: string;
}

export interface InstructorCommissionCalculation {
  isClosed: boolean;
  closingId: string;
  closedAt: string;
  closingRecord?: MonthlyCommissionClosing;
  commissionPercentage: number;
  rows: CalculatedCommissionRow[];
  attendedStudents: AttendedStudentCommissionItem[];
  revenueGenerated: number;
  defaultTotal: number;
  totalMonthlyCommission: number;
  totalSingleClassesCommission: number;
  totalReplacementCommission: number;
  totalFinalCommission: number;
  hasManualOverrides: boolean;
  suggestedSharedStudents: Student[];
}

export function getCommissionPeriodKey(year: number, month: number, instructorId: string): string {
  return `${year}-${month}__${instructorId}`;
}

/**
 * Retorna apenas os fechamentos de comissão de meses anteriores ao mês corrente
 * que estejam devidamente fechados para o professor informado.
 */
export function getClosedPreviousCommissionsForInstructor(params: {
  commissionClosings: MonthlyCommissionClosing[];
  instructorId: string;
  referenceDate?: Date;
}): MonthlyCommissionClosing[] {
  const { commissionClosings, instructorId, referenceDate = new Date() } = params;
  const currentYear = referenceDate.getFullYear();
  const currentMonth = referenceDate.getMonth() + 1;

  return commissionClosings
    .filter((closing) => {
      if (closing.instructorId !== instructorId) return false;
      const isStrictlyPreviousMonth =
        closing.year < currentYear ||
        (closing.year === currentYear && closing.month < currentMonth);
      if (!isStrictlyPreviousMonth) return false;
      return closing.status === 'fechado' || closing.status === 'pago';
    })
    .sort((a, b) => {
      if (b.year !== a.year) return b.year - a.year;
      return b.month - a.month;
    });
}

export function compareCommissionItemsAlphabetically(
  a: { studentName: string; modalityName?: string; date?: string },
  b: { studentName: string; modalityName?: string; date?: string }
): number {
  const byName = (a.studentName || '').localeCompare(b.studentName || '', 'pt-BR', {
    sensitivity: 'base',
  });
  if (byName !== 0) return byName;

  const byMod = (a.modalityName || '').localeCompare(b.modalityName || '', 'pt-BR', {
    sensitivity: 'base',
  });
  if (byMod !== 0) return byMod;

  return (a.date || '').localeCompare(b.date || '');
}

export function isSessionInPeriod(dateStr: string | undefined, month: number, year: number): boolean {
  if (!dateStr) return true;
  const bounds = getMonthCalendarBounds(month, year);
  if (/^\d{4}-\d{2}-\d{2}/.test(dateStr)) {
    const isoDay = dateStr.slice(0, 10);
    return isoDay >= bounds.startDateIso && isoDay <= bounds.endDateIso;
  }
  const d = new Date(dateStr);
  return d.getMonth() + 1 === month && d.getFullYear() === year;
}

export function calculateInstructorCommission(params: {
  instructor: Instructor;
  month: number;
  year: number;
  students: Student[];
  agendaSessions: AgendaClassSession[];
  modalities: Modality[];
  commissionClosings: MonthlyCommissionClosing[];
  commissionOverrides?: CommissionOverridesMap;
}): InstructorCommissionCalculation {
  const {
    instructor,
    month,
    year,
    students,
    agendaSessions,
    modalities,
    commissionClosings,
    commissionOverrides = {},
  } = params;

  const existingClosing = commissionClosings.find(
    c => c.instructorId === instructor.id && c.month === month && c.year === year
  );

  const assignedEntries = students
    .filter(s => s.status === 'ativo')
    .flatMap(s => {
      const enrollments = getStudentEnrollments(s);
      return enrollments
        .filter(enr => isEnrollmentActiveInPeriod(enr, month, year, s.createdAt))
        .map((enr, index) => ({
          student: s,
          enrollment: enr,
          enrollmentId: enr.id || `${s.id}__enr_${index}`,
          totalEnrollmentsCount: enrollments.length,
          shareInfo: getInstructorShareForEnrollment(enr, instructor),
        }));
    })
    .filter(entry => entry.shareInfo.share > 0);

  const revenueGenerated = Math.round(
    assignedEntries.reduce(
      (acc, entry) =>
        acc +
        resolveEnrollmentCommissionBaseForPeriod(
          entry.enrollment,
          month,
          year,
          entry.student.createdAt
        ).baseFee *
          entry.shareInfo.share,
      0
    ) * 100
  ) / 100;

  if (existingClosing) {
    const sortedAttendedStudents = [...existingClosing.attendedStudents].sort(
      compareCommissionItemsAlphabetically
    );
    const rows: CalculatedCommissionRow[] = sortedAttendedStudents.map((item, idx) => ({
      itemKey: `closed__${idx}__${item.studentId}`,
      studentId: item.studentId,
      studentName: item.studentName,
      type: item.type,
      modalityName: item.modalityName,
      defaultAmount: item.commissionAmount,
      commissionAmount: item.commissionAmount,
      isOverridden: item.details.toLowerCase().includes('manual'),
      isManualAddition: item.details.toLowerCase().includes('compartilhado'),
      details: item.details,
      date: item.date,
    }));

    return {
      isClosed: true,
      closingId: existingClosing.id,
      closedAt: existingClosing.closedAt,
      closingRecord: existingClosing,
      commissionPercentage: existingClosing.commissionPercentage,
      rows,
      attendedStudents: sortedAttendedStudents,
      revenueGenerated,
      defaultTotal: existingClosing.totalFinalCommission,
      totalMonthlyCommission: existingClosing.totalMonthlyCommission,
      totalSingleClassesCommission: existingClosing.totalSingleClassesCommission,
      totalReplacementCommission: existingClosing.totalReplacementCommission,
      totalFinalCommission: existingClosing.totalFinalCommission,
      hasManualOverrides: false,
      suggestedSharedStudents: [],
    };
  }

  const commPct = instructor.commissionPercentage ?? 40;
  const periodKey = getCommissionPeriodKey(year, month, instructor.id);
  const overridesForInstructor = commissionOverrides[periodKey] || {};

  const rows: CalculatedCommissionRow[] = [];
  let sumMonthly = 0;
  let sumReplacement = 0;
  let sumSingle = 0;
  let defaultTotal = 0;
  let hasManualOverrides = false;

  // 1. Matrículas Ativas Vinculadas a este Professor (múltiplas modalidades somadas + rateio por professor)
  assignedEntries.forEach(({ student: st, enrollment, enrollmentId, totalEnrollmentsCount, shareInfo }) => {
    const commBaseInfo = resolveEnrollmentCommissionBaseForPeriod(
      enrollment,
      month,
      year,
      st.createdAt
    );
    const fee = commBaseInfo.baseFee;
    const proportionalFee = Math.round(fee * shareInfo.share * 100) / 100;
    const defaultAmount = Math.round(((proportionalFee * commPct) / 100) * 100) / 100;

    const multiItemKey = `mensalidade__${st.id}__${enrollmentId}`;
    const legacyItemKey = `mensalidade__${st.id}`;
    const hasMultiOverride = Boolean(overridesForInstructor[multiItemKey]);
    const hasLegacyOverride =
      totalEnrollmentsCount === 1 && Boolean(overridesForInstructor[legacyItemKey]);

    const itemKey = hasMultiOverride
      ? multiItemKey
      : hasLegacyOverride
      ? legacyItemKey
      : multiItemKey;

    const override = overridesForInstructor[itemKey];
    const hasCustom = override && typeof override.customAmount === 'number';
    const finalAmount = hasCustom ? override.customAmount : defaultAmount;
    const isOverridden = hasCustom && (Math.abs(finalAmount - defaultAmount) > 0.009 || !!override?.notes?.trim());

    if (isOverridden) {
      hasManualOverrides = true;
    }

    defaultTotal += defaultAmount;
    sumMonthly += finalAmount;

    const isShared = shareInfo.share < 0.999;
    const slotsDesc = shareInfo.slots.map(sl => `${sl.day.slice(0, 3)} ${sl.time}`).join(', ');
    const baseDetails =
      commBaseInfo.basis === 'valor_pago'
        ? isShared
          ? `Rateio ${shareInfo.slotCount}/${shareInfo.totalSlots} aulas${slotsDesc ? ` (${slotsDesc})` : ''} · Comissão sobre valor pago (${commPct}%)`
          : `Comissão sobre valor pago (${commPct}%)`
        : isShared
          ? `Rateio ${shareInfo.slotCount}/${shareInfo.totalSlots} aulas${slotsDesc ? ` (${slotsDesc})` : ''} · Comissão ${commPct}%`
          : `Comissão Contratual (${commPct}%)`;
    const details = isOverridden
      ? `${override?.notes?.trim() ? override.notes.trim() : baseDetails} · Ajuste manual`
      : baseDetails;

    rows.push({
      itemKey,
      studentId: st.id,
      studentName: st.name,
      type: 'mensalidade',
      modalityName: enrollment.modalityName || 'Pilates Regular',
      monthlyFeeReference: proportionalFee,
      commissionBasis: commBaseInfo.basis,
      defaultAmount,
      commissionAmount: finalAmount,
      isOverridden,
      isManualAddition: false,
      details,
      notes: override?.notes,
    });
  });

  // 2. Rateio de Aulas de Reposição entre Professores (Mesma regra para crédito do substituto e desconto na origem)
  const reposicaoMod =
    modalities.find(m => m.billingType === 'reposicao' && m.active) ||
    modalities.find(m => m.billingType === 'reposicao');
  const configuredReplacementFee =
    typeof reposicaoMod?.additionalTeacherFee === 'number' && reposicaoMod.additionalTeacherFee >= 0
      ? reposicaoMod.additionalTeacherFee
      : 15.0;

  const isEligibleCrossInstructorReplacement = (
    sess: AgendaClassSession,
    slot: ClassStudentSlot
  ): boolean =>
    Boolean(
      slot.isReplacement &&
        slot.attendanceStatus !== 'remarcado' &&
        slot.originalInstructorId &&
        slot.originalInstructorId !== sess.instructorId
    );

  const resolveSlotReplacementFee = (slot: ClassStudentSlot): number => {
    if (typeof slot.additionalCommissionPaid === 'number' && slot.additionalCommissionPaid > 0) {
      return slot.additionalCommissionPaid;
    }
    return configuredReplacementFee;
  };

  // 2A. Aulas de Reposição Atendidas pelo Professor Substituto (+ R$ 15,00 ou valor configurado)
  agendaSessions.forEach(sess => {
    if (sess.instructorId !== instructor.id || !isSessionInPeriod(sess.date, month, year)) return;

    sess.students.forEach(slot => {
      if (isEligibleCrossInstructorReplacement(sess, slot)) {
        const defaultAmount = Math.round(resolveSlotReplacementFee(slot) * 100) / 100;
        const itemKey = `reposicao__${sess.id}__${slot.id}`;
        const override = overridesForInstructor[itemKey];
        const hasCustom = override && typeof override.customAmount === 'number';
        const finalAmount = hasCustom ? override.customAmount : defaultAmount;
        const isOverridden = hasCustom && (Math.abs(finalAmount - defaultAmount) > 0.009 || !!override?.notes?.trim());

        if (isOverridden) {
          hasManualOverrides = true;
        }

        defaultTotal += defaultAmount;
        sumReplacement += finalAmount;

        const baseDetails = `Reposição realizada (${slot.originalInstructorName ? `matrícula de ${slot.originalInstructorName}` : 'outro professor'})`;
        const details = isOverridden
          ? `${override?.notes?.trim() ? override.notes.trim() : baseDetails} · Ajuste manual`
          : baseDetails;

        rows.push({
          itemKey,
          studentId: slot.studentId,
          studentName: slot.studentName,
          type: 'reposicao',
          modalityName: slot.modalityName ? `Reposição · ${slot.modalityName}` : 'Aula de Reposição',
          primaryInstructorName: slot.originalInstructorName,
          defaultAmount,
          commissionAmount: finalAmount,
          isOverridden,
          isManualAddition: false,
          details,
          notes: override?.notes,
          date: sess.date ? `${sess.date.split('-').reverse().join('/')} às ${sess.time}` : undefined,
        });
      }
    });
  });

  // 2B. Desconto na Comissão do Professor Original quando o aluno realiza reposição com outro professor (- R$ 15,00 / rateio)
  agendaSessions.forEach(sess => {
    if (!isSessionInPeriod(sess.date, month, year)) return;

    sess.students.forEach(slot => {
      if (isEligibleCrossInstructorReplacement(sess, slot) && slot.originalInstructorId === instructor.id) {
        const feeMagnitude = Math.round(resolveSlotReplacementFee(slot) * 100) / 100;
        const defaultAmount = -feeMagnitude;
        const itemKey = `reposicao_desconto__${sess.id}__${slot.id}`;
        const override = overridesForInstructor[itemKey];
        const hasCustom = override && typeof override.customAmount === 'number';
        const finalAmount = hasCustom ? override.customAmount : defaultAmount;
        const isOverridden = hasCustom && (Math.abs(finalAmount - defaultAmount) > 0.009 || !!override?.notes?.trim());

        if (isOverridden) {
          hasManualOverrides = true;
        }

        defaultTotal += defaultAmount;
        sumReplacement += finalAmount;

        const baseDetails = `Desconto por reposição executada por ${sess.instructorName || 'outro professor'}${slot.modalityName ? ` (${slot.modalityName})` : ''}`;
        const details = isOverridden
          ? `${override?.notes?.trim() ? override.notes.trim() : baseDetails} · Ajuste manual`
          : baseDetails;

        rows.push({
          itemKey,
          studentId: slot.studentId,
          studentName: slot.studentName,
          type: 'reposicao_desconto',
          modalityName: slot.modalityName ? `Desconto Reposição · ${slot.modalityName}` : 'Desconto Reposição',
          primaryInstructorName: sess.instructorName,
          defaultAmount,
          commissionAmount: finalAmount,
          isOverridden,
          isManualAddition: false,
          details,
          notes: override?.notes,
          date: sess.date ? `${sess.date.split('-').reverse().join('/')} às ${sess.time}` : undefined,
        });
      }
    });
  });

  // 3. Aulas Avulsas / Sessões Avulsas atendidas
  const avulsaMod = modalities.find(m => m.billingType === 'aula_avulsa');
  const baseAvulsaPrice = avulsaMod?.price || 130.0;

  agendaSessions.forEach(sess => {
    if (sess.instructorId !== instructor.id || !isSessionInPeriod(sess.date, month, year)) return;

    sess.students.forEach(slot => {
      if (slot.notes?.toLowerCase().includes('avulsa') || slot.notes?.toLowerCase().includes('sessão')) {
        const defaultAmount = Math.round(((baseAvulsaPrice * commPct) / 100) * 100) / 100;
        const itemKey = `avulsa__${sess.id}__${slot.id}`;
        const override = overridesForInstructor[itemKey];
        const hasCustom = override && typeof override.customAmount === 'number';
        const finalAmount = hasCustom ? override.customAmount : defaultAmount;
        const isOverridden = hasCustom && (Math.abs(finalAmount - defaultAmount) > 0.009 || !!override?.notes?.trim());

        if (isOverridden) {
          hasManualOverrides = true;
        }

        defaultTotal += defaultAmount;
        sumSingle += finalAmount;

        const baseDetails = `Atendimento avulso (${commPct}%)`;
        const details = isOverridden
          ? `${override?.notes?.trim() ? override.notes.trim() : baseDetails} · Ajuste manual`
          : baseDetails;

        rows.push({
          itemKey,
          studentId: slot.studentId,
          studentName: slot.studentName,
          type: 'aula_avulsa',
          modalityName: 'Sessão Avulsa',
          defaultAmount,
          commissionAmount: finalAmount,
          isOverridden,
          isManualAddition: false,
          details,
          notes: override?.notes,
          date: sess.date ? `${sess.date.split('-').reverse().join('/')} às ${sess.time}` : undefined,
        });
      }
    });
  });

  // 4. Alunos adicionados manualmente neste mês (ex: aluno atendido por 2 professores)
  Object.values(overridesForInstructor).forEach(override => {
    if (!override.isManualAddition) return;
    const studentObj = students.find(s => s.id === override.studentId);
    const studentEnrollments = studentObj ? getStudentEnrollments(studentObj) : [];
    const alreadyPrimary =
      studentEnrollments.length <= 1 &&
      rows.some(
        r => r.type === 'mensalidade' && r.studentId === override.studentId && !r.isManualAddition
      );
    if (alreadyPrimary) return;

    const fee = studentEnrollments.length > 0
      ? studentEnrollments.reduce(
          (acc, e) =>
            acc +
            resolveEnrollmentCommissionBaseForPeriod(e, month, year, studentObj?.createdAt).baseFee,
          0
        )
      : undefined;
    const primaryInst = studentEnrollments.length > 0
      ? Array.from(new Set(studentEnrollments.map(e => e.instructorName).filter(Boolean))).join(' / ')
      : undefined;
    const combinedModalityName = studentEnrollments.length > 0
      ? studentEnrollments.map(e => e.modalityName).join(' + ')
      : 'Atendimento Compartilhado';
    const finalAmount = override.customAmount || 0;

    hasManualOverrides = true;
    sumMonthly += finalAmount;

    const noteText = override.notes?.trim()
      ? override.notes.trim()
      : primaryInst
        ? `Atendimento compartilhado (matrícula em ${primaryInst})`
        : 'Atendimento compartilhado neste período';

    rows.push({
      itemKey: override.itemKey,
      studentId: override.studentId,
      studentName: studentObj?.name || override.studentName,
      type: 'mensalidade',
      modalityName: combinedModalityName,
      monthlyFeeReference: fee,
      primaryInstructorName: primaryInst,
      defaultAmount: 0,
      commissionAmount: finalAmount,
      isOverridden: true,
      isManualAddition: true,
      details: `${noteText} · Ajuste manual`,
      notes: override.notes,
    });
  });

  // Sugestões de alunos de outros professores que tiveram aula na agenda com este instrutor no período
  const includedStudentIds = new Set(rows.filter(r => r.type === 'mensalidade').map(r => r.studentId));
  const agendaStudentIds = new Set<string>();
  agendaSessions.forEach(sess => {
    if (sess.instructorId === instructor.id && isSessionInPeriod(sess.date, month, year)) {
      sess.students.forEach(slot => {
        if (!slot.isReplacement) {
          agendaStudentIds.add(slot.studentId);
        }
      });
    }
  });

  const suggestedSharedStudents = students
    .filter(
      s =>
        s.status === 'ativo' &&
        agendaStudentIds.has(s.id) &&
        getStudentEnrollments(s).every(enr => getInstructorShareForEnrollment(enr, instructor).share === 0) &&
        !includedStudentIds.has(s.id)
    )
    .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR', { sensitivity: 'base' }));

  rows.sort(compareCommissionItemsAlphabetically);

  const attendedStudents: AttendedStudentCommissionItem[] = rows.map(row => {
    const item: AttendedStudentCommissionItem = {
      studentId: row.studentId,
      studentName: row.studentName,
      type: row.type,
      modalityName: row.modalityName,
      commissionAmount: row.commissionAmount,
      details: row.details,
    };
    if (row.date) {
      item.date = row.date;
    }
    return item;
  });

  const totalFinalCommission = Math.max(
    0,
    Math.round((sumMonthly + sumReplacement + sumSingle) * 100) / 100
  );

  return {
    isClosed: false,
    closingId: '',
    closedAt: '',
    commissionPercentage: commPct,
    rows,
    attendedStudents,
    revenueGenerated,
    defaultTotal: Math.max(0, Math.round(defaultTotal * 100) / 100),
    totalMonthlyCommission: Math.round(sumMonthly * 100) / 100,
    totalSingleClassesCommission: Math.round(sumSingle * 100) / 100,
    totalReplacementCommission: Math.round(sumReplacement * 100) / 100,
    totalFinalCommission,
    hasManualOverrides,
    suggestedSharedStudents,
  };
}
