import React, { useState } from 'react';
import { 
  CheckCircle2, 
  AlertCircle, 
  Clock, 
  DollarSign, 
  Calendar, 
  ArrowRight, 
  Edit3, 
  Trash2, 
  Check, 
  Sparkles,
  Phone,
  Search,
  Filter,
  QrCode,
  Banknote,
  CreditCard
} from 'lucide-react';
import { CommissionCalculationBasis, Student, Instructor, PaymentMethod } from '../../types/studio';
import { toLocalIsoDate } from '../../utils/agendaProjection';
import {
  getEffectiveBillingStatusForPeriod,
  isEnrollmentActiveInPeriod,
} from '../../utils/billingStatus';
import {
  getMonthCalendarBounds,
  getSelectableYears,
  MONTHS_PT_BR,
} from '../../utils/financialPeriod';
import {
  formatEnrollmentInstructorsSummary,
  formatEnrollmentScheduleSummary,
  getEnrollmentInstructorShares,
} from '../../utils/enrollmentSchedule';
import {
  computeDiscountedValue,
  getEnrollmentCommissionBaseFee,
  getEnrollmentDiscountedFee,
  getEnrollmentOriginalFee,
  getEnrollmentPaidAmount,
  getEnrollmentRecurringDiscountAmount,
  getEnrollmentRecurringDiscountPercent,
  hasEnrollmentRecurringDiscount,
  roundCurrency,
} from '../../utils/enrollmentPricing';
import {
  distributePaidAmountAcrossEnrollments,
  getStudentEnrollments,
  getStudentPeriodFinancialSummary,
  StudentPeriodFinancialSummary,
} from '../../utils/studentEnrollments';
import { getPlanColorTheme, getPlanPeriodLabel } from '../../utils/modalityPlans';

const PAYMENT_METHODS: { value: PaymentMethod; label: string; icon: React.ReactNode }[] = [
  { value: 'Pix', label: 'Pix', icon: <QrCode className="w-3.5 h-3.5" /> },
  { value: 'Dinheiro', label: 'Dinheiro', icon: <Banknote className="w-3.5 h-3.5" /> },
  { value: 'Débito', label: 'Débito', icon: <CreditCard className="w-3.5 h-3.5" /> },
  { value: 'Crédito', label: 'Crédito', icon: <CreditCard className="w-3.5 h-3.5" /> },
];

interface ContasAReceberViewProps {
  students: Student[];
  instructors: Instructor[];
  onTogglePaid: (
    studentId: string,
    paidAmount?: number,
    paymentDate?: string,
    paymentMethod?: PaymentMethod,
    targetPeriod?: { month: number; year: number },
    targetEnrollmentId?: string,
    commissionBasis?: CommissionCalculationBasis
  ) => void;
  onUpdateFee?: (
    studentId: string,
    newFee: number,
    dueDay: number,
    discountConfig?: {
      hasRecurringDiscount: boolean;
      recurringDiscountPercent: number;
      recurringDiscountReason?: string;
    },
    targetEnrollmentId?: string
  ) => void;
  onDeleteEnrollment?: (studentId: string, targetEnrollmentId?: string) => void;
}

export const ContasAReceberView: React.FC<ContasAReceberViewProps> = ({
  students,
  instructors,
  onTogglePaid,
  onUpdateFee,
  onDeleteEnrollment,
}) => {
  const currentDate = new Date();
  const currentMonth = currentDate.getMonth() + 1;
  const currentYear = currentDate.getFullYear();
  const todayIso = toLocalIsoDate(currentDate);
  const todayYm = todayIso.slice(0, 7);

  const [selectedMonth, setSelectedMonth] = useState<number>(currentMonth);
  const [selectedYear, setSelectedYear] = useState<number>(currentYear);
  const [filterStatus, setFilterStatus] = useState<'todos' | 'em_dia' | 'a_vencer' | 'atrasado'>('todos');
  const [searchTerm, setSearchTerm] = useState('');

  const periodBounds = getMonthCalendarBounds(selectedMonth, selectedYear);
  const selectableYears = getSelectableYears(currentDate);
  const isCurrentPeriod = selectedMonth === currentMonth && selectedYear === currentYear;

  // Modal para Baixa com Desconto e Data Efetiva
  const [baixaModalStudent, setBaixaModalStudent] = useState<Student | null>(null);
  const [baixaTargetId, setBaixaTargetId] = useState<'ALL' | string>('ALL');
  const [effectivePaidAmount, setEffectivePaidAmount] = useState<string>('');
  const [discountAmountInput, setDiscountAmountInput] = useState<string>('0.00');
  const [effectivePaymentDate, setEffectivePaymentDate] = useState<string>(todayIso);
  const [selectedPaymentMethod, setSelectedPaymentMethod] = useState<PaymentMethod>('Pix');
  const [commissionBasis, setCommissionBasis] = useState<CommissionCalculationBasis>('matricula');

  // Modal para Edição da Mensalidade e Desconto Recorrente
  const [editModalStudent, setEditModalStudent] = useState<Student | null>(null);
  const [editTargetEnrollmentId, setEditTargetEnrollmentId] = useState<string>('');
  const [editFee, setEditFee] = useState<string>('');
  const [editDueDay, setEditDueDay] = useState<string>('10');
  const [editHasDiscount, setEditHasDiscount] = useState<boolean>(false);
  const [editDiscountPercent, setEditDiscountPercent] = useState<string>('5');
  const [editDiscountReason, setEditDiscountReason] = useState<string>('Indicação / Matrícula em Família');

  const activeStudentSummaries: StudentPeriodFinancialSummary[] = students
    .filter((s) => s.status === 'ativo')
    .map((s) => getStudentPeriodFinancialSummary(s, selectedMonth, selectedYear, currentDate))
    .filter((summary) => summary.activeCount > 0);

  const totalActiveEnrollmentsCount = activeStudentSummaries.reduce(
    (acc, sum) => acc + sum.activeCount,
    0
  );

  const filteredSummaries = activeStudentSummaries.filter((summary) => {
    const { student, activeEnrollments, status } = summary;
    const matchesSearch =
      student.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
      student.cpf.includes(searchTerm) ||
      activeEnrollments.some((enr) =>
        enr.modalityName.toLowerCase().includes(searchTerm.toLowerCase())
      );

    if (!matchesSearch) return false;

    if (filterStatus === 'em_dia') {
      return status === 'pago';
    }
    if (filterStatus === 'a_vencer') {
      return status === 'a_vencer';
    }
    if (filterStatus === 'atrasado') {
      return status === 'vencido';
    }
    return true;
  });

  // Cálculos Gerais de Recebimento consolidados na competência selecionada (Mês/Ano)
  const totalPrevistoOriginal = roundCurrency(
    activeStudentSummaries.reduce((acc, s) => acc + s.originalTotal, 0)
  );
  const totalPrevisto = roundCurrency(
    activeStudentSummaries.reduce((acc, s) => acc + s.discountedTotal, 0)
  );
  const totalQuitadoEmDia = roundCurrency(
    activeStudentSummaries.reduce((acc, s) => acc + s.paidTotal, 0)
  );
  const totalDescontosConcedidos = roundCurrency(
    activeStudentSummaries.reduce(
      (acc, s) => acc + Math.max(0, roundCurrency(s.originalTotal - (s.paidTotal + s.pendingTotal))),
      0
    )
  );
  const totalAVencer = roundCurrency(
    activeStudentSummaries.reduce((acc, s) => acc + s.aVencerTotal, 0)
  );
  const totalEmAtraso = roundCurrency(
    activeStudentSummaries.reduce((acc, s) => acc + s.vencidoTotal, 0)
  );

  const getBaixaBaseValues = (student: Student, targetId: 'ALL' | string) => {
    const summary = getStudentPeriodFinancialSummary(student, selectedMonth, selectedYear, currentDate);
    if (targetId !== 'ALL') {
      const targetEval = summary.evaluations.find((ev) => ev.enrollmentId === targetId);
      if (targetEval) {
        return {
          summary,
          targetEval,
          originalFee: targetEval.originalFee,
          discountedFee: targetEval.discountedFee,
          isPaid: targetEval.billing.status === 'pago',
          currentPaid:
            targetEval.billing.status === 'pago' && targetEval.billing.effectivePaidAmount !== undefined
              ? targetEval.billing.effectivePaidAmount
              : targetEval.discountedFee,
          paymentDate:
            targetEval.billing.paymentDate ||
            (periodBounds.periodKey === todayYm
              ? todayIso
              : targetEval.billing.dueDateIso || periodBounds.endDateIso),
          paymentMethod: targetEval.billing.paymentMethod || ('Pix' as PaymentMethod),
          commissionBasis:
            targetEval.billing.status === 'pago' &&
            targetEval.billing.commissionBasis === 'valor_pago'
              ? ('valor_pago' as CommissionCalculationBasis)
              : ('matricula' as CommissionCalculationBasis),
        };
      }
    }

    const isPaid = summary.status === 'pago';
    const currentPaid = isPaid ? summary.paidTotal : summary.discountedTotal;
    const allUsingPaidBasis =
      isPaid &&
      summary.evaluations.length > 0 &&
      summary.evaluations.every((ev) => ev.billing.commissionBasis === 'valor_pago');
    return {
      summary,
      targetEval: undefined,
      originalFee: summary.originalTotal,
      discountedFee: summary.discountedTotal,
      isPaid,
      currentPaid,
      paymentDate:
        summary.latestPaymentDate ||
        (periodBounds.periodKey === todayYm
          ? todayIso
          : summary.earliestDueDateIso || periodBounds.endDateIso),
      paymentMethod: summary.paymentMethods[0] || ('Pix' as PaymentMethod),
      commissionBasis: allUsingPaidBasis
        ? ('valor_pago' as CommissionCalculationBasis)
        : ('matricula' as CommissionCalculationBasis),
    };
  };

  const applyBaixaTarget = (student: Student, targetId: 'ALL' | string) => {
    setBaixaTargetId(targetId);
    const info = getBaixaBaseValues(student, targetId);
    setEffectivePaidAmount(info.currentPaid.toFixed(2));
    const punctualDiscount = Math.max(0, roundCurrency(info.discountedFee - info.currentPaid));
    setDiscountAmountInput(punctualDiscount > 0 ? punctualDiscount.toFixed(2) : '0.00');
    setEffectivePaymentDate(info.paymentDate);
    setSelectedPaymentMethod(info.paymentMethod);
    // Mantém padronizado com base no valor integral da matrícula em toda nova baixa
    setCommissionBasis(info.isPaid ? info.commissionBasis : 'matricula');
  };

  const handleOpenBaixa = (student: Student, initialTargetId: 'ALL' | string = 'ALL') => {
    setBaixaModalStudent(student);
    applyBaixaTarget(student, initialTargetId);
  };

  const handlePaidAmountChange = (val: string) => {
    setEffectivePaidAmount(val);
    if (!baixaModalStudent) return;
    const { discountedFee } = getBaixaBaseValues(baixaModalStudent, baixaTargetId);
    const parsedPaid = parseFloat(val);
    if (!isNaN(parsedPaid)) {
      const diff = Math.max(0, roundCurrency(discountedFee - parsedPaid));
      setDiscountAmountInput(diff.toFixed(2));
    }
  };

  const handleDiscountAmountChange = (val: string) => {
    setDiscountAmountInput(val);
    if (!baixaModalStudent) return;
    const { discountedFee } = getBaixaBaseValues(baixaModalStudent, baixaTargetId);
    const parsedDiscount = parseFloat(val);
    if (!isNaN(parsedDiscount)) {
      const newPaid = Math.max(0, roundCurrency(discountedFee - parsedDiscount));
      setEffectivePaidAmount(newPaid.toFixed(2));
    }
  };

  const handleApplyQuickDiscount = (discVal: number) => {
    if (!baixaModalStudent) return;
    const { discountedFee } = getBaixaBaseValues(baixaModalStudent, baixaTargetId);
    const newPaid = Math.max(0, roundCurrency(discountedFee - discVal));
    setEffectivePaidAmount(newPaid.toFixed(2));
    setDiscountAmountInput(discVal.toFixed(2));
  };

  const handleConfirmBaixa = () => {
    if (baixaModalStudent) {
      const { discountedFee } = getBaixaBaseValues(baixaModalStudent, baixaTargetId);
      const parsed = parseFloat(effectivePaidAmount);
      const finalPaid = !isNaN(parsed) && parsed >= 0 ? roundCurrency(parsed) : discountedFee;
      onTogglePaid(
        baixaModalStudent.id,
        finalPaid,
        effectivePaymentDate,
        selectedPaymentMethod,
        { month: selectedMonth, year: selectedYear },
        baixaTargetId === 'ALL' ? undefined : baixaTargetId,
        commissionBasis
      );
      setBaixaModalStudent(null);
    }
  };

  const handleEstornarBaixa = () => {
    if (baixaModalStudent) {
      const targetLabel =
        baixaTargetId === 'ALL'
          ? 'todas as matrículas ativas'
          : getStudentEnrollments(baixaModalStudent).find((e) => e.id === baixaTargetId)?.modalityName || 'a matrícula selecionada';
      if (
        confirm(
          `Deseja estornar a baixa de ${baixaModalStudent.name} (${targetLabel}) referente a ${periodBounds.monthName}/${selectedYear}?`
        )
      ) {
        onTogglePaid(
          baixaModalStudent.id,
          undefined,
          undefined,
          undefined,
          { month: selectedMonth, year: selectedYear },
          baixaTargetId === 'ALL' ? undefined : baixaTargetId
        );
        setBaixaModalStudent(null);
      }
    }
  };

  const loadEditFieldsForEnrollment = (student: Student, targetId: string) => {
    const enrollments = getStudentEnrollments(student);
    const targetEnr = enrollments.find((e) => e.id === targetId) || enrollments[0];
    setEditTargetEnrollmentId(targetEnr?.id || '');
    setEditFee(getEnrollmentOriginalFee(targetEnr).toString());
    setEditDueDay((targetEnr?.dueDay || 10).toString());
    const hasDisc = hasEnrollmentRecurringDiscount(targetEnr);
    setEditHasDiscount(hasDisc);
    setEditDiscountPercent(
      hasDisc ? String(getEnrollmentRecurringDiscountPercent(targetEnr)) : '5'
    );
    setEditDiscountReason(
      targetEnr?.recurringDiscountReason || 'Indicação / Matrícula em Família'
    );
  };

  const handleOpenEdit = (student: Student, enrollmentId?: string) => {
    const enrollments = getStudentEnrollments(student);
    const targetId = enrollmentId || enrollments[0]?.id || '';
    setEditModalStudent(student);
    loadEditFieldsForEnrollment(student, targetId);
  };

  const handleSaveEdit = () => {
    if (editModalStudent && onUpdateFee) {
      const enrollments = getStudentEnrollments(editModalStudent);
      const targetEnr = enrollments.find((e) => e.id === editTargetEnrollmentId) || enrollments[0];
      const fee = parseFloat(editFee) || getEnrollmentOriginalFee(targetEnr);
      const parsedDay = parseInt(editDueDay, 10);
      const safeDay = !isNaN(parsedDay) ? Math.min(31, Math.max(1, parsedDay)) : (targetEnr?.dueDay || 10);
      const parsedPct = editHasDiscount
        ? Math.min(100, Math.max(0, parseFloat(editDiscountPercent.replace(',', '.')) || 0))
        : 0;
      const hasValidDisc = editHasDiscount && parsedPct > 0;
      onUpdateFee(
        editModalStudent.id,
        fee,
        safeDay,
        {
          hasRecurringDiscount: hasValidDisc,
          recurringDiscountPercent: hasValidDisc ? parsedPct : 0,
          recurringDiscountReason: hasValidDisc && editDiscountReason.trim() ? editDiscountReason.trim() : undefined,
        },
        targetEnr?.id
      );
      setEditModalStudent(null);
    }
  };

  return (
    <div className="space-y-6">
      
      {/* Top Banner */}
      <div className="bg-white rounded-2xl border border-zinc-200 p-6 shadow-2xs flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-xs font-semibold text-teal-700 uppercase tracking-wider mb-1">
            <span className="w-2 h-2 rounded-full bg-teal-500" />
            <span>Módulo Financeiro 4.2</span>
          </div>
          <h2 className="text-xl sm:text-2xl font-bold text-zinc-900">
            Contas a Receber (Mensalidades dos Alunos)
          </h2>
          <p className="text-xs text-zinc-500 mt-0.5">
            Competência <strong className="text-zinc-800">{periodBounds.monthName}/{selectedYear}</strong> ({periodBounds.rangeLabel} · {periodBounds.lastDay} dias) — contagem reiniciada automaticamente a cada virada de mês conforme o vencimento de cada aluno.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="px-3.5 py-2 rounded-xl bg-zinc-50 border border-zinc-200 text-zinc-900">
            <span className="text-[10px] font-semibold uppercase tracking-wider block text-zinc-500">
              {totalPrevistoOriginal > totalPrevisto ? 'Previsto (A Receber)' : 'Previsto Integral'}
            </span>
            <span className="text-sm font-extrabold font-mono text-zinc-900">R$ {totalPrevisto.toFixed(2)}</span>
            {totalPrevistoOriginal > totalPrevisto && (
              <span className="text-[10px] text-zinc-400 font-mono block">
                Orig.: R$ {totalPrevistoOriginal.toFixed(2)}
              </span>
            )}
          </div>
          <div className="px-3.5 py-2 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900">
            <span className="text-[10px] font-semibold uppercase tracking-wider block text-emerald-700">Recebido Efetivo (Pagos)</span>
            <span className="text-sm font-extrabold font-mono text-emerald-800">R$ {totalQuitadoEmDia.toFixed(2)}</span>
          </div>
          {totalDescontosConcedidos > 0 && (
            <div className="px-3.5 py-2 rounded-xl bg-amber-50 border border-amber-200 text-amber-900">
              <span className="text-[10px] font-semibold uppercase tracking-wider block text-amber-700">Descontos Concedidos</span>
              <span className="text-sm font-extrabold font-mono text-amber-800">- R$ {totalDescontosConcedidos.toFixed(2)}</span>
            </div>
          )}
          <div className="px-3.5 py-2 rounded-xl bg-amber-50/70 border border-amber-200 text-amber-950">
            <span className="text-[10px] font-semibold uppercase tracking-wider block text-amber-700">A Vencer (No Prazo)</span>
            <span className="text-sm font-extrabold font-mono text-amber-800">R$ {totalAVencer.toFixed(2)}</span>
          </div>
          <div className="px-3.5 py-2 rounded-xl bg-rose-50 border border-rose-200 text-rose-900">
            <span className="text-[10px] font-semibold uppercase tracking-wider block text-rose-700">Vencidos / Em Atraso</span>
            <span className="text-sm font-extrabold font-mono text-rose-700">R$ {totalEmAtraso.toFixed(2)}</span>
          </div>
        </div>
      </div>

      {/* Main Table Card */}
      <div className="bg-white rounded-2xl border border-zinc-200 shadow-2xs overflow-hidden">

        {/* Barra de Filtro por Período (Mês / Ano) — Calendário Oficial Brasileiro */}
        <div className="px-4 sm:px-5 py-3 border-b border-zinc-200 bg-teal-50/40 flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5 text-xs">
            <span className="font-bold text-zinc-700 flex items-center gap-1.5">
              <Calendar className="w-4 h-4 text-teal-700" />
              <span>Período de Competência:</span>
            </span>
            <div className="flex items-center gap-1 bg-white border border-zinc-200 rounded-xl p-1 shadow-2xs">
              <select
                aria-label="Selecionar Mês de Competência"
                value={selectedMonth}
                onChange={(e) => setSelectedMonth(parseInt(e.target.value, 10))}
                className="bg-transparent font-semibold text-zinc-800 px-2 py-1 focus:outline-none cursor-pointer"
              >
                {MONTHS_PT_BR.map(m => (
                  <option key={m.num} value={m.num}>{m.name}</option>
                ))}
              </select>
              <select
                aria-label="Selecionar Ano de Competência"
                value={selectedYear}
                onChange={(e) => setSelectedYear(parseInt(e.target.value, 10))}
                className="bg-transparent font-semibold text-zinc-800 px-2 py-1 focus:outline-none border-l border-zinc-200 cursor-pointer"
              >
                {selectableYears.map(yr => (
                  <option key={yr} value={yr}>{yr}</option>
                ))}
              </select>
            </div>
            {!isCurrentPeriod && (
              <button
                type="button"
                onClick={() => {
                  setSelectedMonth(currentMonth);
                  setSelectedYear(currentYear);
                }}
                className="px-2.5 py-1.5 rounded-lg bg-teal-600 hover:bg-teal-500 text-white text-[11px] font-semibold transition-colors"
              >
                Mês Atual
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2 text-[11px]">
            <span className="px-2.5 py-1 rounded-lg bg-white border border-teal-200 text-teal-900 font-mono font-semibold">
              Período: {periodBounds.rangeLabel} · {periodBounds.lastDay} dias
            </span>
          </div>
        </div>
        
        {/* Barra de Busca e Filtros de Farol */}
        <div className="p-4 sm:p-5 border-b border-zinc-100 flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-zinc-50/50">
          
          <div className="relative flex-1 max-w-md">
            <Search className="w-4 h-4 text-zinc-400 absolute left-3 top-2.5" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Buscar por aluno, CPF ou modalidade..."
              className="w-full pl-9 pr-3 py-2 bg-white border border-zinc-200 rounded-xl text-xs focus:ring-1 focus:ring-teal-500 focus:outline-none"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="text-zinc-500 font-medium">Farol de Status:</span>
            <button
              onClick={() => setFilterStatus('todos')}
              className={`px-3 py-1.5 rounded-lg font-medium transition-colors ${
                filterStatus === 'todos'
                  ? 'bg-zinc-900 text-white'
                  : 'bg-white border border-zinc-200 text-zinc-600 hover:bg-zinc-100'
              }`}
            >
              Todos ({activeStudentSummaries.length} · {totalActiveEnrollmentsCount} matr.)
            </button>
            <button
              onClick={() => setFilterStatus('em_dia')}
              className={`px-3 py-1.5 rounded-lg font-medium flex items-center gap-1.5 transition-colors ${
                filterStatus === 'em_dia'
                  ? 'bg-emerald-600 text-white font-semibold'
                  : 'bg-white border border-emerald-200 text-emerald-700 hover:bg-emerald-50'
              }`}
            >
              <span className="w-2 h-2 rounded-full bg-emerald-500" />
              <span>Pagos (Em Dia)</span>
            </button>
            <button
              onClick={() => setFilterStatus('a_vencer')}
              className={`px-3 py-1.5 rounded-lg font-medium flex items-center gap-1.5 transition-colors ${
                filterStatus === 'a_vencer'
                  ? 'bg-amber-600 text-white font-semibold'
                  : 'bg-white border border-amber-200 text-amber-800 hover:bg-amber-50'
              }`}
            >
              <span className="w-2 h-2 rounded-full bg-amber-400" />
              <span>A Vencer</span>
            </button>
            <button
              onClick={() => setFilterStatus('atrasado')}
              className={`px-3 py-1.5 rounded-lg font-medium flex items-center gap-1.5 transition-colors ${
                filterStatus === 'atrasado'
                  ? 'bg-rose-600 text-white font-semibold'
                  : 'bg-white border border-rose-200 text-rose-700 hover:bg-rose-50'
              }`}
            >
              <span className="w-2 h-2 rounded-full bg-rose-500" />
              <span>Vencidos / Em Atraso</span>
            </button>
          </div>

        </div>

        {/* Tabela de Mensalidades */}
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="bg-zinc-100/70 border-b border-zinc-200 text-zinc-700 font-semibold">
                <th className="p-3.5">Farol</th>
                <th className="p-3.5">Aluno</th>
                <th className="p-3.5">Modalidade & Frequência</th>
                <th className="p-3.5">Professor Responsável</th>
                <th className="p-3.5">Dia Vencimento</th>
                <th className="p-3.5">Valor Mensal</th>
                <th className="p-3.5">Status Atual</th>
                <th className="p-3.5 text-right">Ações</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100 text-zinc-800">
              {filteredSummaries.length === 0 ? (
                <tr>
                  <td colSpan={8} className="p-8 text-center text-zinc-400 italic">
                    Nenhum aluno localizado com os filtros selecionados.
                  </td>
                </tr>
              ) : (
                filteredSummaries.map((summary) => {
                  const {
                    student,
                    evaluations,
                    activeCount,
                    paidCount,
                    isPartiallyPaid,
                    status,
                    originalTotal,
                    discountedTotal,
                    paidTotal,
                    pendingTotal,
                    earliestDueDateIso,
                    maxDaysOverdue,
                    minDaysUntilDue,
                    latestPaymentDate,
                    paymentMethods,
                  } = summary;

                  const isPaid = status === 'pago';
                  const isUpcoming = status === 'a_vencer';
                  const isOverdue = status === 'vencido';
                  const formattedDueDate = earliestDueDateIso
                    ? earliestDueDateIso.split('-').reverse().join('/')
                    : '-';
                  const uniqueDueDays = Array.from(
                    new Set(evaluations.map((ev) => ev.enrollment.dueDay))
                  );
                  const displayedPaidOrExpected = isPaid ? paidTotal : discountedTotal;
                  const totalDiscountFromOriginal = roundCurrency(
                    Math.max(0, originalTotal - (isPaid ? paidTotal : discountedTotal))
                  );

                  return (
                    <tr key={student.id} className="hover:bg-zinc-50/70 transition-colors">
                      
                      {/* Farol Visual Solicitado (Verde = Pago / Âmbar = A Vencer / Vermelho = Vencido) */}
                      <td className="p-3.5 align-top">
                        <div className="flex items-center gap-2 pt-1">
                          <span
                            className={`w-3.5 h-3.5 rounded-full shrink-0 shadow-xs ring-2 ${
                              isOverdue
                                ? 'bg-rose-500 ring-rose-200 animate-pulse'
                                : isUpcoming
                                ? 'bg-amber-400 ring-amber-200'
                                : 'bg-emerald-500 ring-emerald-200'
                            }`}
                            title={
                              isOverdue
                                ? 'Mensalidade Vencida / Em Atraso (Vermelho)'
                                : isUpcoming
                                ? 'Mensalidade A Vencer / No Prazo (Âmbar)'
                                : 'Mensalidade Paga / Em Dia (Verde)'
                            }
                          />
                        </div>
                      </td>

                      {/* Aluno */}
                      <td className="p-3.5 align-top">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="font-bold text-zinc-900 text-sm">
                            {student.name}
                          </span>
                          {activeCount > 1 && (
                            <span className="px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-800 border border-indigo-200 text-[10px] font-bold">
                              {activeCount} matrículas
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-zinc-500 flex items-center gap-2 mt-0.5">
                          <span>CPF: {student.cpf}</span>
                          <span>·</span>
                          <span>Tel: {student.phone}</span>
                        </div>
                      </td>

                      {/* Modalidades em Separado */}
                      <td className="p-3.5 text-zinc-700 align-top">
                        <div className="space-y-1.5">
                          {evaluations.map((ev) => {
                            const evPaid = ev.billing.status === 'pago';
                            const evOverdue = ev.billing.status === 'vencido';
                            return (
                              <div
                                key={ev.enrollmentId}
                                className={
                                  activeCount > 1
                                    ? 'p-1.5 rounded-lg bg-zinc-50 border border-zinc-200/80'
                                    : ''
                                }
                              >
                                <div className="flex items-center justify-between gap-2">
                                  <div className="flex items-center gap-1.5 flex-wrap">
                                    <span className="font-semibold text-zinc-800">
                                      {ev.enrollment.modalityName}
                                    </span>
                                    {ev.enrollment.planPeriod && ev.enrollment.planPeriod !== 'mensal' && (
                                      <span
                                        className={`px-1.5 py-0.2 rounded border text-[9.5px] font-bold ${
                                          getPlanColorTheme(ev.enrollment.planPeriod).badgeClass
                                        }`}
                                      >
                                        {getPlanPeriodLabel(ev.enrollment.planPeriod)}
                                      </span>
                                    )}
                                  </div>
                                  {activeCount > 1 && (
                                    <span
                                      className={`font-mono font-bold text-[11px] shrink-0 ${
                                        evPaid
                                          ? 'text-emerald-700'
                                          : evOverdue
                                          ? 'text-rose-700'
                                          : 'text-zinc-800'
                                      }`}
                                    >
                                      R$ {(evPaid ? ev.effectivePaidAmount : ev.discountedFee).toFixed(2)}
                                    </span>
                                  )}
                                </div>
                                <span className="text-[10px] text-zinc-500 block">
                                  {formatEnrollmentScheduleSummary(ev.enrollment)}
                                  {activeCount > 1 && (
                                    <span className="ml-1.5 font-semibold">
                                      · {evPaid ? 'Pago' : evOverdue ? 'Vencido' : `Venc. dia ${ev.enrollment.dueDay}`}
                                    </span>
                                  )}
                                </span>
                              </div>
                            );
                          })}
                        </div>
                      </td>

                      {/* Professores */}
                      <td className="p-3.5 text-zinc-700 font-medium align-top">
                        <div className="space-y-1.5">
                          {evaluations.map((ev) => (
                            <div key={ev.enrollmentId}>
                              <div>{formatEnrollmentInstructorsSummary(ev.enrollment)}</div>
                              {getEnrollmentInstructorShares(ev.enrollment).length > 1 && (
                                <span className="text-[10px] text-teal-700 font-semibold block">
                                  Comissão rateada
                                </span>
                              )}
                            </div>
                          ))}
                        </div>
                      </td>

                      {/* Dia do Vencimento */}
                      <td className="p-3.5 font-mono align-top">
                        <span className="bg-zinc-100 px-2 py-1 rounded text-zinc-800 font-bold">
                          {uniqueDueDays.length === 1
                            ? `Todo dia ${uniqueDueDays[0]}`
                            : `Dias ${uniqueDueDays.join(', ')}`}
                        </span>
                        <span className="block text-[10px] text-zinc-500 mt-1">
                          Venc.: {formattedDueDate}
                        </span>
                      </td>

                      {/* Valor Total Consolidado (soma de todas as modalidades do aluno) */}
                      <td className="p-3.5 font-mono align-top">
                        {isPaid ? (
                          <div>
                            <div className="font-extrabold text-sm text-emerald-800 flex items-center gap-1.5">
                              <span>R$ {paidTotal.toFixed(2)}</span>
                              <span className="text-[10px] font-sans font-semibold text-emerald-700 bg-emerald-50 px-1.5 py-0.5 rounded border border-emerald-200/60">
                                Pago
                              </span>
                            </div>
                            {totalDiscountFromOriginal > 0 && (
                              <div className="flex flex-wrap items-center gap-1.5 mt-0.5 font-sans">
                                <span className="line-through text-[11px] text-zinc-400 font-mono">
                                  Orig. R$ {originalTotal.toFixed(2)}
                                </span>
                                <span className="px-1.5 py-0.2 rounded bg-amber-50 text-amber-800 font-semibold text-[10px] border border-amber-200/70">
                                  -R$ {totalDiscountFromOriginal.toFixed(2)} desc.
                                </span>
                              </div>
                            )}
                            {latestPaymentDate && (
                              <div className="text-[10px] text-zinc-400 font-sans mt-0.5">
                                Baixa: {latestPaymentDate.split('-').reverse().join('/')}
                              </div>
                            )}
                          </div>
                        ) : (
                          <div>
                            <div className="font-bold text-sm text-zinc-900">
                              R$ {displayedPaidOrExpected.toFixed(2)}
                            </div>
                            {activeCount > 1 && (
                              <span className="text-[10px] text-indigo-700 font-sans font-semibold block">
                                Soma de {activeCount} modalidades
                              </span>
                            )}
                            {isPartiallyPaid && (
                              <span className="text-[10px] text-emerald-700 font-sans font-semibold block mt-0.5">
                                Pago: R$ {paidTotal.toFixed(2)} · Aberto: R$ {pendingTotal.toFixed(2)}
                              </span>
                            )}
                            {totalDiscountFromOriginal > 0 && (
                              <div className="flex flex-wrap items-center gap-1.5 mt-0.5 font-sans">
                                <span className="line-through text-[11px] text-zinc-400 font-mono">
                                  Orig. R$ {originalTotal.toFixed(2)}
                                </span>
                                <span className="px-1.5 py-0.2 rounded bg-amber-100 text-amber-800 font-bold text-[10px]">
                                  -R$ {totalDiscountFromOriginal.toFixed(2)}
                                </span>
                              </div>
                            )}
                            {isUpcoming ? (
                              <span className="text-[10px] text-amber-700 font-sans font-medium block mt-0.5">
                                {minDaysUntilDue === 0
                                  ? 'Vence hoje (no prazo)'
                                  : `Vence em ${minDaysUntilDue} dia(s)`}
                              </span>
                            ) : (
                              <span className="text-[10px] text-rose-600 font-sans font-medium block mt-0.5">
                                Vencido há {maxDaysOverdue} dia(s)
                              </span>
                            )}
                          </div>
                        )}
                      </td>

                      {/* Status */}
                      <td className="p-3.5 align-top">
                        <div className="flex flex-col items-start gap-1">
                          <span className={`px-2.5 py-1 rounded-full text-[11px] font-semibold inline-flex items-center gap-1 ${
                            isOverdue
                              ? 'bg-rose-100 text-rose-800'
                              : isUpcoming
                              ? 'bg-amber-100 text-amber-800'
                              : 'bg-emerald-100 text-emerald-800'
                          }`}>
                            {isOverdue ? (
                              <>
                                <AlertCircle className="w-3.5 h-3.5" />
                                <span>
                                  {isPartiallyPaid
                                    ? `Parcial (${paidCount}/${activeCount}) · Em Atraso`
                                    : 'Vencido / Em Atraso'}
                                </span>
                              </>
                            ) : isUpcoming ? (
                              <>
                                <Clock className="w-3.5 h-3.5" />
                                <span>
                                  {isPartiallyPaid
                                    ? `Parcial (${paidCount}/${activeCount} pagas)`
                                    : minDaysUntilDue === 0
                                    ? 'Vence Hoje'
                                    : 'A Vencer (No Prazo)'}
                                </span>
                              </>
                            ) : (
                              <>
                                <CheckCircle2 className="w-3.5 h-3.5" />
                                <span>Em Dia / Pago</span>
                              </>
                            )}
                          </span>

                          {paymentMethods.length > 0 && (
                            <div className="flex flex-wrap gap-1">
                              {paymentMethods.map((pm) => (
                                <span
                                  key={pm}
                                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-semibold bg-teal-50 text-teal-800 border border-teal-200/80"
                                >
                                  {pm === 'Pix' && <QrCode className="w-3 h-3 text-teal-700" />}
                                  {pm === 'Dinheiro' && <Banknote className="w-3 h-3 text-teal-700" />}
                                  {(pm === 'Débito' || pm === 'Crédito') && (
                                    <CreditCard className="w-3 h-3 text-teal-700" />
                                  )}
                                  <span>{pm}</span>
                                </span>
                              ))}
                            </div>
                          )}

                          {evaluations.some((ev) => ev.billing.status === 'pago' && ev.billing.commissionBasis === 'valor_pago') && (
                            <span
                              className="inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-semibold bg-amber-50 text-amber-800 border border-amber-200/80"
                              title="Comissão do professor calculada com base no valor efetivamente pago"
                            >
                              Comissão s/ valor pago
                            </span>
                          )}
                        </div>
                      </td>

                      {/* Ações: Baixa com Data/Desconto, Editar e Excluir */}
                      <td className="p-3.5 text-right align-top">
                        <div className="flex items-center justify-end gap-1.5">
                          <button
                            onClick={() => handleOpenBaixa(student)}
                            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors flex items-center gap-1.5 ${
                              !isPaid
                                ? 'bg-emerald-600 hover:bg-emerald-500 text-white shadow-2xs'
                                : 'bg-teal-50 hover:bg-teal-100 text-teal-900 border border-teal-200/70'
                            }`}
                            title={!isPaid ? 'Registrar Baixa / Pagamento' : 'Ver / Ajustar Baixa e Desconto'}
                          >
                            <Check className="w-3.5 h-3.5" />
                            <span>{!isPaid ? 'Dar Baixa' : 'Ajustar Baixa'}</span>
                          </button>

                          <button
                            onClick={() => handleOpenEdit(student)}
                            className="p-1.5 text-zinc-400 hover:text-zinc-700 hover:bg-zinc-100 rounded-lg transition-colors"
                            title="Editar Valores e Vencimento"
                          >
                            <Edit3 className="w-4 h-4" />
                          </button>

                          {onDeleteEnrollment && (
                            <button
                              onClick={() => {
                                if (activeCount === 1) {
                                  if (confirm(`Deseja cancelar/excluir a matrícula de ${student.name}?`)) {
                                    onDeleteEnrollment(student.id, evaluations[0].enrollmentId);
                                  }
                                } else {
                                  handleOpenEdit(student);
                                }
                              }}
                              className="p-1.5 text-zinc-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-colors"
                              title={
                                activeCount > 1
                                  ? 'Selecionar matrícula para editar ou cancelar'
                                  : 'Cancelar Matrícula'
                              }
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          )}
                        </div>
                      </td>

                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Rodapé explicativo da regra de comissão solicitada */}
        <div className="p-4 bg-teal-50/50 border-t border-zinc-200 flex flex-col sm:flex-row items-center justify-between text-xs text-zinc-600 gap-2">
          <p className="text-[11px] text-teal-900 leading-relaxed">
            <strong>Regra de Comissionamento:</strong> Por padrão, a comissão do professor é calculada com base no <strong>valor integral da matrícula</strong> (mesmo com descontos concedidos). Quando necessário — como nos meses proporcionais (ex.: Dezembro) — é possível optar na baixa pelo cálculo sobre o <strong>valor efetivamente pago</strong>.
          </p>
          <span className="font-mono text-zinc-700 shrink-0">
            {filteredSummaries.length} aluno(s) · {filteredSummaries.reduce((acc, s) => acc + s.activeCount, 0)} matrícula(s)
          </span>
        </div>

      </div>

      {/* Modal de Baixa com Desconto e Data Efetiva */}
      {baixaModalStudent && (() => {
        const { summary, targetEval, originalFee, discountedFee, isPaid: isCurrentlyPaid } =
          getBaixaBaseValues(baixaModalStudent, baixaTargetId);
        const hasRecDiscount = originalFee > discountedFee;
        const recDiscountAmount = roundCurrency(Math.max(0, originalFee - discountedFee));
        const paidVal = parseFloat(effectivePaidAmount) || 0;
        const punctualDiscountVal = parseFloat(discountAmountInput) || Math.max(0, roundCurrency(discountedFee - paidVal));
        const totalDiscountVal = roundCurrency(Math.max(0, originalFee - paidVal));

        const targetEvaluations = targetEval ? [targetEval] : summary.evaluations;
        const distributedPaidByEnr =
          commissionBasis === 'valor_pago'
            ? distributePaidAmountAcrossEnrollments(
                targetEvaluations.map((ev) => ({
                  id: ev.enrollmentId,
                  expectedFee: ev.discountedFee,
                })),
                Math.max(0, paidVal)
              )
            : {};

        const instructorCommissionLines = targetEvaluations.flatMap((ev) => {
          const enrBaseFee =
            commissionBasis === 'valor_pago'
              ? (distributedPaidByEnr[ev.enrollmentId] ?? 0)
              : ev.originalFee;
          return getEnrollmentInstructorShares(ev.enrollment).map((sh) => {
            const matchedInst = instructors.find((i) => i.id === sh.instructorId);
            const pct = matchedInst?.commissionPercentage ?? 30;
            const baseFee = roundCurrency(enrBaseFee * sh.share);
            const amount = roundCurrency((baseFee * pct) / 100);
            return {
              key: `${ev.enrollmentId}::${sh.instructorId || sh.instructorName}`,
              modalityName: ev.enrollment.modalityName,
              instructorName: sh.instructorName,
              slotCount: sh.slotCount,
              totalSlots: sh.totalSlots,
              pct,
              baseFee,
              amount,
            };
          });
        });
        const totalCommissionPreview = roundCurrency(
          instructorCommissionLines.reduce((acc, l) => acc + l.amount, 0)
        );
        const effectiveCommissionBaseTotal =
          commissionBasis === 'valor_pago' ? roundCurrency(Math.max(0, paidVal)) : originalFee;

        return (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4 overflow-y-auto">
            <div className="bg-white rounded-2xl border border-zinc-200 shadow-2xl max-w-md w-full p-6 animate-in fade-in zoom-in-95 duration-150 my-auto max-h-[92vh] overflow-y-auto">
              <div className="flex items-center gap-3 pb-3 border-b border-zinc-100">
                <div className="w-10 h-10 rounded-xl bg-emerald-100 text-emerald-800 flex items-center justify-center font-bold">
                  <DollarSign className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-zinc-900">
                    {isCurrentlyPaid ? 'Ajustar Baixa / Desconto de Mensalidade' : 'Registrar Baixa de Mensalidade'}
                  </h3>
                  <p className="text-xs text-zinc-500">
                    Aluno: <span className="font-semibold text-zinc-800">{baixaModalStudent.name}</span> · Competência: <span className="font-semibold text-teal-800">{periodBounds.monthName}/{selectedYear}</span>
                  </p>
                </div>
              </div>

              <div className="py-4 space-y-4 text-xs">

                {/* Seletor quando aluno possui múltiplas matrículas */}
                {summary.activeCount > 1 && (
                  <div className="space-y-1.5">
                    <label className="font-semibold text-zinc-700 block">
                      Escopo da Baixa ({summary.activeCount} matrículas ativas):
                    </label>
                    <div className="flex flex-wrap gap-1.5">
                      <button
                        type="button"
                        onClick={() => applyBaixaTarget(baixaModalStudent, 'ALL')}
                        className={`px-2.5 py-1.5 rounded-lg text-[11px] font-semibold border transition-colors ${
                          baixaTargetId === 'ALL'
                            ? 'bg-zinc-900 text-white border-zinc-900'
                            : 'bg-zinc-50 text-zinc-700 border-zinc-200 hover:bg-zinc-100'
                        }`}
                      >
                        Todas somadas (R$ {summary.discountedTotal.toFixed(2)})
                      </button>
                      {summary.evaluations.map((ev) => (
                        <button
                          key={ev.enrollmentId}
                          type="button"
                          onClick={() => applyBaixaTarget(baixaModalStudent, ev.enrollmentId)}
                          className={`px-2.5 py-1.5 rounded-lg text-[11px] font-semibold border transition-colors ${
                            baixaTargetId === ev.enrollmentId
                              ? 'bg-teal-600 text-white border-teal-600'
                              : 'bg-white text-zinc-700 border-zinc-200 hover:bg-zinc-50'
                          }`}
                        >
                          {ev.enrollment.modalityName} (R$ {ev.discountedFee.toFixed(2)})
                        </button>
                      ))}
                    </div>
                  </div>
                )}
                
                {/* Resumo Contratual */}
                <div className="p-3 bg-zinc-50 rounded-xl border border-zinc-100 space-y-1.5">
                  <div className="text-zinc-500">
                    <span className="block mb-1">
                      {targetEvaluations.length > 1 ? 'Modalidades incluídas:' : 'Modalidade:'}
                    </span>
                    <div className="space-y-1">
                      {targetEvaluations.map((ev) => (
                        <div key={ev.enrollmentId} className="flex justify-between items-center text-zinc-800 font-medium">
                          <span>• {ev.enrollment.modalityName}</span>
                          <span className="font-mono text-[11px]">R$ {ev.discountedFee.toFixed(2)}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                  <div className="flex justify-between text-zinc-500 pt-1 border-t border-zinc-200/60">
                    <span>Valor Original {targetEvaluations.length > 1 ? 'Somado' : 'da Modalidade'}:</span>
                    <span className={`font-bold font-mono text-sm ${hasRecDiscount ? 'line-through text-zinc-400' : 'text-zinc-900'}`}>
                      R$ {originalFee.toFixed(2)}
                    </span>
                  </div>
                  {hasRecDiscount && (
                    <>
                      <div className="flex justify-between text-amber-800">
                        <span>Descontos Recorrentes:</span>
                        <span className="font-bold font-mono">- R$ {recDiscountAmount.toFixed(2)}</span>
                      </div>
                      <div className="flex justify-between text-teal-900 pt-1 border-t border-zinc-200/60">
                        <span className="font-semibold">Valor c/ Desconto (Base de Cobrança):</span>
                        <span className="font-extrabold font-mono text-sm">R$ {discountedFee.toFixed(2)}</span>
                      </div>
                    </>
                  )}
                  {isCurrentlyPaid && (
                    <div className="flex justify-between text-zinc-500 pt-1 border-t border-zinc-200/60">
                      <span>Status Atual:</span>
                      <span className="font-bold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded text-[10px]">
                        Quitado neste período
                      </span>
                    </div>
                  )}
                </div>

                {/* Campos de Valor Recebido e Desconto */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <label className="font-semibold text-zinc-700 block">
                      Valor Efetivo Recebido (R$) *
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      value={effectivePaidAmount}
                      onChange={(e) => handlePaidAmountChange(e.target.value)}
                      className="w-full bg-emerald-50/50 border border-emerald-300 rounded-xl px-3 py-2 text-xs font-mono font-bold text-emerald-950 focus:bg-white focus:outline-none focus:ring-1 focus:ring-emerald-500"
                      placeholder="0.00"
                    />
                  </div>

                  <div className="space-y-1">
                    <label className="font-semibold text-zinc-700 block">
                      {hasRecDiscount ? 'Desconto Adicional na Baixa (R$)' : 'Desconto Aplicado (R$)'}
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      value={discountAmountInput}
                      onChange={(e) => handleDiscountAmountChange(e.target.value)}
                      className="w-full bg-amber-50/50 border border-amber-300 rounded-xl px-3 py-2 text-xs font-mono font-bold text-amber-950 focus:bg-white focus:outline-none focus:ring-1 focus:ring-amber-500"
                      placeholder="0.00"
                    />
                  </div>
                </div>

                {/* Atalhos Rápidos de Desconto */}
                <div className="space-y-1.5">
                  <span className="text-[10px] text-zinc-500 font-medium block">
                    Atalhos de desconto adicional:
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    <button
                      type="button"
                      onClick={() => handleApplyQuickDiscount(0)}
                      className={`px-2.5 py-1 rounded-lg text-[10px] font-semibold border transition-colors ${
                        punctualDiscountVal === 0
                          ? 'bg-zinc-900 text-white border-zinc-900'
                          : 'bg-zinc-50 text-zinc-700 border-zinc-200 hover:bg-zinc-100'
                      }`}
                    >
                      {hasRecDiscount ? 'Valor da Matrícula (Sem extra)' : 'Integral (Sem Desconto)'}
                    </button>
                    {[20, 30, 50].map(disc => (
                      <button
                        key={disc}
                        type="button"
                        onClick={() => handleApplyQuickDiscount(disc)}
                        className={`px-2 py-1 rounded-lg text-[10px] font-semibold border transition-colors ${
                          punctualDiscountVal === disc
                            ? 'bg-amber-600 text-white border-amber-600'
                            : 'bg-amber-50 text-amber-800 border-amber-200 hover:bg-amber-100'
                        }`}
                      >
                        -R$ {disc},00
                      </button>
                    ))}
                    <button
                      type="button"
                      onClick={() => handleApplyQuickDiscount(roundCurrency(discountedFee * 0.1))}
                      className="px-2 py-1 rounded-lg text-[10px] font-semibold bg-amber-50 text-amber-800 border border-amber-200 hover:bg-amber-100 transition-colors"
                    >
                      -10% (-R$ {(discountedFee * 0.1).toFixed(2)})
                    </button>
                  </div>
                </div>

                {/* Data Efetiva */}
                <div className="space-y-1">
                  <label className="font-semibold text-zinc-700 block">
                    Data Efetiva do Recebimento *
                  </label>
                  <input
                    type="date"
                    value={effectivePaymentDate}
                    onChange={(e) => setEffectivePaymentDate(e.target.value)}
                    className="w-full bg-zinc-50 border border-zinc-200 rounded-xl px-3 py-2 text-xs focus:ring-1 focus:ring-emerald-500"
                  />
                </div>

                {/* Flag de Forma de Pagamento */}
                <div className="space-y-1.5">
                  <label className="font-semibold text-zinc-700 block">
                    Forma de Pagamento *
                  </label>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2" role="radiogroup" aria-label="Forma de Pagamento">
                    {PAYMENT_METHODS.map((method) => {
                      const isSelected = selectedPaymentMethod === method.value;
                      return (
                        <button
                          key={method.value}
                          type="button"
                          role="radio"
                          aria-checked={isSelected}
                          onClick={() => setSelectedPaymentMethod(method.value)}
                          className={`min-h-[44px] px-2.5 py-2 rounded-xl border text-xs font-semibold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                            isSelected
                              ? 'bg-emerald-600 text-white border-emerald-600 shadow-xs ring-2 ring-emerald-200'
                              : 'bg-zinc-50 text-zinc-700 border-zinc-200 hover:bg-zinc-100'
                          }`}
                        >
                          {method.icon}
                          <span>{method.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Critério de Comissão do Professor */}
                <div className="space-y-1.5">
                  <label className="font-semibold text-zinc-700 block">
                    Critério de Comissão do Professor *
                  </label>
                  <div
                    className="space-y-2"
                    role="radiogroup"
                    aria-label="Critério de Comissão do Professor"
                  >
                    <button
                      type="button"
                      role="radio"
                      aria-checked={commissionBasis === 'matricula'}
                      onClick={() => setCommissionBasis('matricula')}
                      className={`w-full text-left p-2.5 rounded-xl border transition-all flex items-start gap-2.5 cursor-pointer ${
                        commissionBasis === 'matricula'
                          ? 'bg-teal-50 border-teal-500 ring-2 ring-teal-200'
                          : 'bg-zinc-50 border-zinc-200 hover:bg-zinc-100'
                      }`}
                    >
                      <span
                        className={`mt-0.5 w-4 h-4 rounded-full border flex items-center justify-center shrink-0 ${
                          commissionBasis === 'matricula'
                            ? 'border-teal-600 bg-teal-600'
                            : 'border-zinc-400 bg-white'
                        }`}
                      >
                        {commissionBasis === 'matricula' && (
                          <span className="w-1.5 h-1.5 rounded-full bg-white" />
                        )}
                      </span>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center justify-between gap-2 flex-wrap">
                          <span className="font-bold text-zinc-900">
                            Com base no valor da matrícula
                          </span>
                          <span className="px-1.5 py-0.5 rounded bg-teal-100 text-teal-900 border border-teal-200 text-[10px] font-bold">
                            Padrão · R$ {originalFee.toFixed(2)}
                          </span>
                        </div>
                        <p className="text-[10.5px] text-zinc-600 mt-0.5 leading-snug">
                          Considerar comissão para o Professor com base no valor integral da matrícula.
                        </p>
                      </div>
                    </button>

                    <button
                      type="button"
                      role="radio"
                      aria-checked={commissionBasis === 'valor_pago'}
                      onClick={() => setCommissionBasis('valor_pago')}
                      className={`w-full text-left p-2.5 rounded-xl border transition-all flex items-start gap-2.5 cursor-pointer ${
                        commissionBasis === 'valor_pago'
                          ? 'bg-amber-50 border-amber-500 ring-2 ring-amber-200'
                          : 'bg-zinc-50 border-zinc-200 hover:bg-zinc-100'
                      }`}
                    >
                      <span
                        className={`mt-0.5 w-4 h-4 rounded-full border flex items-center justify-center shrink-0 ${
                          commissionBasis === 'valor_pago'
                            ? 'border-amber-600 bg-amber-600'
                            : 'border-zinc-400 bg-white'
                        }`}
                      >
                        {commissionBasis === 'valor_pago' && (
                          <span className="w-1.5 h-1.5 rounded-full bg-white" />
                        )}
                      </span>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center justify-between gap-2 flex-wrap">
                          <span className="font-bold text-zinc-900">
                            Com base no valor efetivamente pago
                          </span>
                          <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-900 border border-amber-200 text-[10px] font-bold font-mono">
                            R$ {Math.max(0, paidVal).toFixed(2)}
                          </span>
                        </div>
                        <p className="text-[10.5px] text-zinc-600 mt-0.5 leading-snug">
                          Considerar comissão do professor com base no valor efetivamente pago (ideal para meses proporcionais, como Dezembro).
                        </p>
                      </div>
                    </button>
                  </div>
                </div>

                {/* Box de Confirmação da Regra de Negócio Solicitada */}
                <div className={`p-3 rounded-xl border space-y-2 ${
                  commissionBasis === 'valor_pago'
                    ? 'bg-amber-50/70 border-amber-200'
                    : 'bg-teal-50/70 border-teal-200'
                }`}>
                  <div className="flex justify-between items-center text-teal-950 font-semibold">
                    <span>Total a registrar em Recebidos:</span>
                    <span className="font-extrabold font-mono text-sm text-teal-900">
                      R$ {paidVal.toFixed(2)}
                    </span>
                  </div>
                  <div className="flex justify-between items-center text-[11px] text-teal-900">
                    <span>Forma de Pagamento:</span>
                    <span className="font-bold px-2 py-0.5 rounded bg-white border border-teal-200 text-teal-900">
                      {selectedPaymentMethod}
                    </span>
                  </div>
                  {totalDiscountVal > 0 && (
                    <div className="flex justify-between items-center text-[11px] text-amber-800">
                      <span>Desconto Total vs Valor Original:</span>
                      <span className="font-mono font-bold">- R$ {totalDiscountVal.toFixed(2)}</span>
                    </div>
                  )}
                  <div className={`pt-2 border-t text-[11px] leading-relaxed space-y-1 ${
                    commissionBasis === 'valor_pago'
                      ? 'border-amber-200/80 text-amber-950'
                      : 'border-teal-200/70 text-teal-900'
                  }`}>
                    <div>
                      <strong>Regra da Comissão:</strong>{' '}
                      {commissionBasis === 'valor_pago' ? (
                        <>
                          Apurada sobre o <strong>valor efetivamente pago de R$ {effectiveCommissionBaseTotal.toFixed(2)}</strong>:
                        </>
                      ) : (
                        <>
                          Apurada sobre o <strong>valor integral da matrícula de R$ {effectiveCommissionBaseTotal.toFixed(2)}</strong> (sem deduzir descontos):
                        </>
                      )}
                    </div>
                    {instructorCommissionLines.map((line) => (
                      <div key={line.key} className="flex justify-between text-[11px] font-medium gap-2">
                        <span className="truncate">
                          • {line.instructorName} ({line.modalityName} · {line.pct}%)
                        </span>
                        <strong className="font-mono shrink-0">R$ {line.amount.toFixed(2)}</strong>
                      </div>
                    ))}
                    {instructorCommissionLines.length > 1 && (
                      <div className="flex justify-between text-[11px] font-bold pt-1 border-t border-black/10">
                        <span>Total de Comissão nesta Baixa:</span>
                        <span className="font-mono">R$ {totalCommissionPreview.toFixed(2)}</span>
                      </div>
                    )}
                  </div>
                </div>

              </div>

              <div className="pt-3 border-t border-zinc-100 flex items-center justify-between gap-2">
                {isCurrentlyPaid || summary.isPartiallyPaid ? (
                  <button
                    type="button"
                    onClick={handleEstornarBaixa}
                    className="px-3 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-50 border border-rose-200 rounded-xl transition-colors"
                    title="Estornar baixa e retornar para A Vencer ou Vencido conforme data de vencimento"
                  >
                    Estornar Baixa
                  </button>
                ) : (
                  <div />
                )}

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setBaixaModalStudent(null)}
                    className="px-4 py-2 text-xs font-semibold text-zinc-600 hover:bg-zinc-100 rounded-xl"
                  >
                    Cancelar
                  </button>
                  <button
                    type="button"
                    onClick={handleConfirmBaixa}
                    className="px-4 py-2 bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold rounded-xl shadow-xs"
                  >
                    {isCurrentlyPaid ? 'Salvar Alterações' : 'Confirmar Recebimento (Em Dia)'}
                  </button>
                </div>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Modal de Edição de Matrícula/Mensalidade */}
      {editModalStudent && (() => {
        const editEnrollments = getStudentEnrollments(editModalStudent);
        const parsedFee = parseFloat(editFee) || 0;
        const parsedPct = editHasDiscount
          ? Math.min(100, Math.max(0, parseFloat(editDiscountPercent.replace(',', '.')) || 0))
          : 0;
        const preview = computeDiscountedValue(parsedFee, parsedPct);

        return (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4 overflow-y-auto">
            <div className="bg-white rounded-2xl border border-zinc-200 shadow-2xl max-w-md w-full p-6 animate-in fade-in zoom-in-95 duration-150 my-auto">
              <div className="flex items-center gap-3 pb-3 border-b border-zinc-100">
                <div className="w-10 h-10 rounded-xl bg-teal-100 text-teal-800 flex items-center justify-center font-bold">
                  <Edit3 className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-zinc-900">
                    Editar Mensalidade e Desconto Recorrente
                  </h3>
                  <p className="text-xs text-zinc-500">
                    {editModalStudent.name}
                  </p>
                </div>
              </div>

              <div className="py-4 space-y-3.5 text-xs">
                {editEnrollments.length > 1 && (
                  <div className="space-y-1">
                    <label className="font-semibold text-zinc-700 block">
                      Selecionar Matrícula para Editar:
                    </label>
                    <select
                      value={editTargetEnrollmentId}
                      onChange={(e) => loadEditFieldsForEnrollment(editModalStudent, e.target.value)}
                      className="w-full bg-zinc-50 border border-zinc-200 rounded-xl px-3 py-2 text-xs font-semibold text-zinc-900"
                    >
                      {editEnrollments.map((enr) => (
                        <option key={enr.id} value={enr.id}>
                          {enr.modalityName} · R$ {getEnrollmentOriginalFee(enr).toFixed(2)} (Dia {enr.dueDay})
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                <div className="space-y-1">
                  <label className="font-semibold text-zinc-700">Valor Original da Modalidade (R$)</label>
                  <input
                    type="number"
                    step="0.01"
                    value={editFee}
                    onChange={(e) => setEditFee(e.target.value)}
                    className="w-full bg-zinc-50 border border-zinc-200 rounded-xl px-3 py-2 text-xs font-mono font-bold"
                  />
                  <p className="text-[10px] text-zinc-400">
                    Este valor integral é a base fixa para cálculo de comissão dos professores.
                  </p>
                </div>

                <div className="space-y-1">
                  <label className="font-semibold text-zinc-700">Dia de Vencimento (1 a 31)</label>
                  <div className="flex items-center gap-2">
                    <input
                      type="number"
                      min={1}
                      max={31}
                      value={editDueDay}
                      onChange={(e) => setEditDueDay(e.target.value)}
                      onBlur={() => {
                        const parsed = parseInt(editDueDay, 10);
                        if (isNaN(parsed) || parsed < 1) setEditDueDay('1');
                        else if (parsed > 31) setEditDueDay('31');
                      }}
                      className="w-full bg-zinc-50 border border-zinc-200 rounded-xl px-3 py-2 text-xs font-mono font-bold focus:bg-white focus:outline-none focus:ring-1 focus:ring-teal-500"
                      placeholder="Ex: 10"
                    />
                  </div>
                  <p className="text-[10px] text-zinc-400">
                    Informe manualmente qualquer dia do mês (1 a 31).
                  </p>
                </div>

                {/* Desconto Recorrente na Mensalidade */}
                <div className="p-3 rounded-xl bg-amber-50/50 border border-amber-200 space-y-2.5">
                  <label className="flex items-center gap-2 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={editHasDiscount}
                      onChange={(e) => {
                        const checked = e.target.checked;
                        setEditHasDiscount(checked);
                        if (checked && (!editDiscountPercent || parseFloat(editDiscountPercent.replace(',', '.')) <= 0)) {
                          setEditDiscountPercent('5');
                        }
                      }}
                      className="w-4 h-4 accent-amber-600 rounded"
                    />
                    <span className="font-bold text-zinc-900">
                      Aplicar Desconto Recorrente (Padrão 5%)
                    </span>
                  </label>

                  {editHasDiscount && (
                    <div className="space-y-2 pt-2 border-t border-amber-200/70">
                      <div className="grid grid-cols-12 gap-2">
                        <div className="col-span-4">
                          <label className="text-[10px] font-semibold text-zinc-700 block mb-0.5">
                            Desconto (%)
                          </label>
                          <input
                            type="number"
                            min={0}
                            max={100}
                            step="0.5"
                            value={editDiscountPercent}
                            onChange={(e) => setEditDiscountPercent(e.target.value)}
                            className="w-full bg-white border border-amber-300 rounded-lg px-2 py-1.5 font-mono font-bold text-zinc-900"
                          />
                        </div>
                        <div className="col-span-8">
                          <label className="text-[10px] font-semibold text-zinc-700 block mb-0.5">
                            Motivo / Observação
                          </label>
                          <input
                            type="text"
                            value={editDiscountReason}
                            onChange={(e) => setEditDiscountReason(e.target.value)}
                            placeholder="Indicação / Matrícula em Família"
                            className="w-full bg-white border border-zinc-200 rounded-lg px-2 py-1.5 text-zinc-900"
                          />
                        </div>
                      </div>

                      <div className="flex items-center justify-between text-[11px] bg-white p-2 rounded-lg border border-amber-200/80">
                        <span className="text-zinc-500">
                          Orig.: <strong className="line-through font-mono">R$ {preview.originalFee.toFixed(2)}</strong>
                        </span>
                        <span className="text-teal-900 font-bold">
                          Valor a Cobrar: <strong className="font-mono">R$ {preview.discountedFee.toFixed(2)}</strong>
                        </span>
                      </div>
                    </div>
                  )}
                </div>
              </div>

              <div className="pt-3 border-t border-zinc-100 flex items-center justify-between gap-2">
                {onDeleteEnrollment ? (
                  <button
                    type="button"
                    onClick={() => {
                      const targetEnr = editEnrollments.find((e) => e.id === editTargetEnrollmentId);
                      if (
                        confirm(
                          `Deseja excluir apenas a matrícula "${targetEnr?.modalityName || ''}" de ${editModalStudent.name}?`
                        )
                      ) {
                        onDeleteEnrollment(editModalStudent.id, targetEnr?.id);
                        setEditModalStudent(null);
                      }
                    }}
                    className="px-3 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-50 border border-rose-200 rounded-xl transition-colors"
                  >
                    Excluir Matrícula
                  </button>
                ) : (
                  <div />
                )}

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setEditModalStudent(null)}
                    className="px-4 py-2 text-xs font-semibold text-zinc-600 hover:bg-zinc-100 rounded-xl"
                  >
                    Cancelar
                  </button>
                  <button
                    type="button"
                    onClick={handleSaveEdit}
                    className="px-4 py-2 bg-teal-600 hover:bg-teal-500 text-white text-xs font-semibold rounded-xl shadow-xs"
                  >
                    Salvar Alterações
                  </button>
                </div>
              </div>
            </div>
          </div>
        );
      })()}

    </div>
  );
};
