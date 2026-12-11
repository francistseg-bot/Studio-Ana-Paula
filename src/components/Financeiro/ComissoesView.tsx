import React, { useMemo, useState } from 'react';
import {
  Calendar,
  CheckCircle2,
  DollarSign,
  FileDown,
  FileSpreadsheet,
  FileText,
  GraduationCap,
  Lock,
  RotateCcw,
  Search,
  ShieldCheck,
  Unlock,
  Users,
  ArrowUpRight,
} from 'lucide-react';
import {
  AgendaClassSession,
  CommissionOverridesMap,
  CompanyData,
  Expense,
  Instructor,
  MainNavigation,
  Modality,
  MonthlyCommissionClosing,
  Student,
  StudentCommissionOverride,
} from '../../types/studio';
import {
  calculateInstructorCommission,
  compareCommissionItemsAlphabetically,
} from '../../utils/commissionCalculator';
import {
  buildIndividualCommissionPdfPayload,
  buildPdfPayloadFromClosing,
  exportBatchIndividualCommissionsPdf,
  exportIndividualCommissionPdf,
} from '../../utils/commissionPdfReport';
import {
  buildMonthlyCommissionClosingRecord,
  getCommissionExpenseId,
} from '../../utils/commissionExpenseSync';
import { getEffectiveExpenseStatusForPeriod } from '../../utils/billingStatus';
import {
  getMonthCalendarBounds,
  getSelectableYears,
  MONTHS_PT_BR,
} from '../../utils/financialPeriod';
import { FecharComissaoModal } from './FecharComissaoModal';
import { EditarComissaoAlunosModal } from './EditarComissaoAlunosModal';

interface ComissoesViewProps {
  instructors: Instructor[];
  students: Student[];
  agendaSessions: AgendaClassSession[];
  modalities: Modality[];
  expenses: Expense[];
  commissionClosings: MonthlyCommissionClosing[];
  commissionOverrides: CommissionOverridesMap;
  companyData?: Partial<CompanyData>;
  canViewRevenue?: boolean;
  canManageClosings?: boolean;
  onUpdateCommissionOverrides: (
    periodKey: string,
    overrides: Record<string, StudentCommissionOverride>
  ) => void;
  onSaveCommissionClosing: (closing: MonthlyCommissionClosing) => void;
  onSaveMultipleCommissionClosings?: (closings: MonthlyCommissionClosing[]) => void;
  onReopenCommissionClosing: (closingId: string) => void;
  onNavigateTab?: (tab: MainNavigation) => void;
}

export const ComissoesView: React.FC<ComissoesViewProps> = ({
  instructors,
  students,
  agendaSessions,
  modalities,
  expenses,
  commissionClosings,
  commissionOverrides,
  companyData,
  canViewRevenue = true,
  canManageClosings = true,
  onUpdateCommissionOverrides,
  onSaveCommissionClosing,
  onSaveMultipleCommissionClosings,
  onReopenCommissionClosing,
  onNavigateTab,
}) => {
  const currentDate = new Date();
  const currentMonth = currentDate.getMonth() + 1;
  const currentYear = currentDate.getFullYear();

  const [selectedMonth, setSelectedMonth] = useState<number>(currentMonth);
  const [selectedYear, setSelectedYear] = useState<number>(currentYear);
  const [statusFilter, setStatusFilter] = useState<'todos' | 'abertos' | 'fechados'>('todos');
  const [searchTerm, setSearchTerm] = useState('');
  const [compiledInstructorFilter, setCompiledInstructorFilter] = useState<string>('todos');

  // Modais
  const [editingStudentsInstructorId, setEditingStudentsInstructorId] = useState<string | null>(null);
  const [closingModalInstructorId, setClosingModalInstructorId] = useState<string | null>(null);

  const periodBounds = getMonthCalendarBounds(selectedMonth, selectedYear);
  const selectableYears = getSelectableYears(currentDate);
  const isCurrentPeriod = selectedMonth === currentMonth && selectedYear === currentYear;

  // Apenas professores ativos no módulo de apuração mensal (ordenados alfabeticamente)
  const activeInstructors = useMemo(
    () =>
      instructors
        .filter((inst) => inst.status !== 'Inativo')
        .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR')),
    [instructors]
  );

  // Contabilidade individual de cada professor ativo na competência selecionada
  const instructorRows = useMemo(() => {
    return activeInstructors.map((inst) => {
      const calc = calculateInstructorCommission({
        instructor: inst,
        month: selectedMonth,
        year: selectedYear,
        students,
        agendaSessions,
        modalities,
        commissionClosings,
        commissionOverrides,
      });

      const expectedExpenseId = getCommissionExpenseId(inst.id, selectedMonth, selectedYear);
      const linkedExpense = expenses.find(
        (exp) =>
          exp.id === expectedExpenseId ||
          (calc.closingId && exp.commissionClosingId === calc.closingId)
      );
      const linkedExpenseStatus = linkedExpense
        ? getEffectiveExpenseStatusForPeriod(linkedExpense, selectedMonth, selectedYear, currentDate)
        : null;

      return {
        instructor: inst,
        calc,
        linkedExpense,
        linkedExpenseStatus,
      };
    });
  }, [
    activeInstructors,
    selectedMonth,
    selectedYear,
    students,
    agendaSessions,
    modalities,
    commissionClosings,
    commissionOverrides,
    expenses,
  ]);

  const filteredInstructorRows = useMemo(() => {
    return instructorRows.filter(({ instructor, calc }) => {
      const matchesSearch =
        !searchTerm.trim() ||
        instructor.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
        instructor.councilNumber.toLowerCase().includes(searchTerm.toLowerCase());
      if (!matchesSearch) return false;
      if (statusFilter === 'abertos') return !calc.isClosed;
      if (statusFilter === 'fechados') return calc.isClosed;
      return true;
    });
  }, [instructorRows, searchTerm, statusFilter]);

  // Totais do período selecionado
  const closedCount = instructorRows.filter((r) => r.calc.isClosed).length;
  const openCount = instructorRows.length - closedCount;

  const totalOpenAmount = instructorRows
    .filter((r) => !r.calc.isClosed)
    .reduce((acc, r) => acc + r.calc.totalFinalCommission, 0);

  const totalClosedAmount = instructorRows
    .filter((r) => r.calc.isClosed)
    .reduce((acc, r) => acc + r.calc.totalFinalCommission, 0);

  const totalOverallAmount = Math.round((totalOpenAmount + totalClosedAmount) * 100) / 100;

  const paidInPayablesAmount = instructorRows.reduce((acc, r) => {
    if (r.calc.isClosed && r.linkedExpense && r.linkedExpenseStatus?.isPaid) {
      return acc + r.linkedExpense.amount;
    }
    return acc;
  }, 0);

  // Fechamentos consolidados da competência (inclui eventual histórico caso algum professor tenha sido pausado depois)
  const periodClosings = useMemo(() => {
    return commissionClosings
      .filter((c) => c.month === selectedMonth && c.year === selectedYear)
      .sort((a, b) => a.instructorName.localeCompare(b.instructorName, 'pt-BR'));
  }, [commissionClosings, selectedMonth, selectedYear]);

  // Compilado de todos os recebíveis dos professores fechados no período
  const compiledReceivables = useMemo(() => {
    const entries: Array<{
      closingId: string;
      instructorId: string;
      instructorName: string;
      instructorCouncil: string;
      studentName: string;
      type: 'mensalidade' | 'aula_avulsa' | 'reposicao' | 'reposicao_desconto';
      modalityName: string;
      details: string;
      date?: string;
      commissionAmount: number;
    }> = [];

    periodClosings.forEach((closing) => {
      if (compiledInstructorFilter !== 'todos' && closing.instructorId !== compiledInstructorFilter) {
        return;
      }
      closing.attendedStudents.forEach((item) => {
        entries.push({
          closingId: closing.id,
          instructorId: closing.instructorId,
          instructorName: closing.instructorName,
          instructorCouncil: closing.instructorCouncil,
          studentName: item.studentName,
          type: item.type,
          modalityName: item.modalityName,
          details: item.details,
          date: item.date,
          commissionAmount: item.commissionAmount,
        });
      });
    });

    entries.sort((a, b) => {
      const byInst = a.instructorName.localeCompare(b.instructorName, 'pt-BR', {
        sensitivity: 'base',
      });
      if (byInst !== 0) return byInst;
      return compareCommissionItemsAlphabetically(a, b);
    });

    return entries;
  }, [periodClosings, compiledInstructorFilter]);

  const totalCompiledReceivables = useMemo(
    () =>
      Math.round(
        compiledReceivables.reduce((acc, item) => acc + item.commissionAmount, 0) * 100
      ) / 100,
    [compiledReceivables]
  );

  // Fechamento em lote de todos os professores ativos ainda em aberto no período
  const handleCloseAllOpenForPeriod = () => {
    const openRows = instructorRows.filter((r) => !r.calc.isClosed);
    if (openRows.length === 0) return;

    const totalBatchValue = openRows.reduce(
      (acc, r) => acc + r.calc.totalFinalCommission,
      0
    );

    const confirmed = confirm(
      `Confirmar fechamento das comissões de ${openRows.length} professor(es) ativo(s) na competência ${periodBounds.monthName}/${selectedYear}?\n\n` +
        `Valor total a fechar e integrar em 4.1 Contas a Pagar (${periodBounds.monthName}/${selectedYear}): R$ ${totalBatchValue.toFixed(2)}`
    );
    if (!confirmed) return;

    const nowIso = new Date().toISOString();
    const newClosings = openRows.map((row) =>
      buildMonthlyCommissionClosingRecord({
        instructor: row.instructor,
        month: selectedMonth,
        year: selectedYear,
        calc: row.calc,
        closedAtIso: nowIso,
      })
    );

    if (onSaveMultipleCommissionClosings) {
      onSaveMultipleCommissionClosings(newClosings);
    } else {
      newClosings.forEach((c) => onSaveCommissionClosing(c));
    }
  };

  const selectedCompiledClosing = useMemo(
    () =>
      compiledInstructorFilter === 'todos'
        ? null
        : periodClosings.find((c) => c.instructorId === compiledInstructorFilter) || null,
    [compiledInstructorFilter, periodClosings]
  );

  const getPayableStatusLabel = (
    instructorId: string,
    closingId?: string,
    totalFinalCommission?: number
  ): string | undefined => {
    if (totalFinalCommission !== undefined && totalFinalCommission <= 0) {
      return 'Sem valor a pagar';
    }
    const exp = expenses.find(
      (e) =>
        e.id === getCommissionExpenseId(instructorId, selectedMonth, selectedYear) ||
        (closingId && e.commissionClosingId === closingId)
    );
    if (!exp) return closingId ? 'Pendente' : undefined;
    const expEval = getEffectiveExpenseStatusForPeriod(exp, selectedMonth, selectedYear, currentDate);
    return expEval.isPaid
      ? `Pago (${expEval.paymentDate ? expEval.paymentDate.split('-').reverse().join('/') : 'Baixado'})`
      : 'Integrado a Pagar (Pendente)';
  };

  const handleDownloadInstructorPdf = (row: (typeof instructorRows)[number]) => {
    const payload = buildIndividualCommissionPdfPayload({
      instructor: row.instructor,
      month: selectedMonth,
      year: selectedYear,
      calc: row.calc,
      payableStatusLabel: row.calc.isClosed
        ? getPayableStatusLabel(row.instructor.id, row.calc.closingId, row.calc.totalFinalCommission)
        : undefined,
    });
    exportIndividualCommissionPdf(payload, companyData);
  };

  const handleDownloadAllVisibleIndividualPdfs = () => {
    if (filteredInstructorRows.length === 0) return;
    const payloads = filteredInstructorRows.map((row) =>
      buildIndividualCommissionPdfPayload({
        instructor: row.instructor,
        month: selectedMonth,
        year: selectedYear,
        calc: row.calc,
        payableStatusLabel: row.calc.isClosed
          ? getPayableStatusLabel(row.instructor.id, row.calc.closingId, row.calc.totalFinalCommission)
          : undefined,
      })
    );
    exportBatchIndividualCommissionsPdf(payloads, selectedMonth, selectedYear, companyData);
  };

  const handleDownloadClosingIndividualPdf = (closing: MonthlyCommissionClosing) => {
    const payload = buildPdfPayloadFromClosing(
      closing,
      getPayableStatusLabel(closing.instructorId, closing.id, closing.totalFinalCommission)
    );
    exportIndividualCommissionPdf(payload, companyData);
  };

  const handleDownloadCompiledPdf = () => {
    if (selectedCompiledClosing) {
      handleDownloadClosingIndividualPdf(selectedCompiledClosing);
      return;
    }
    if (periodClosings.length === 0) return;
    const payloads = periodClosings.map((closing) =>
      buildPdfPayloadFromClosing(
        closing,
        getPayableStatusLabel(closing.instructorId, closing.id, closing.totalFinalCommission)
      )
    );
    exportBatchIndividualCommissionsPdf(payloads, selectedMonth, selectedYear, companyData);
  };

  // Exportação CSV do compilado de recebíveis fechados do período (respeitando filtro individual quando ativo)
  const handleExportCompiledCSV = () => {
    const targetClosings = selectedCompiledClosing ? [selectedCompiledClosing] : periodClosings;
    const rows: string[][] = [
      [
        selectedCompiledClosing
          ? `STUDIO ANA PAULA RODRIGUES - RELATÓRIO INDIVIDUAL DE COMISSÃO (${selectedCompiledClosing.instructorName})`
          : 'STUDIO ANA PAULA RODRIGUES - COMPILADO DE COMISSÕES & RECEBÍVEIS DOS PROFESSORES',
      ],
      [`Competência: ${periodBounds.monthName} / ${selectedYear} (${periodBounds.rangeLabel})`],
      [`Data de Emissão: ${new Date().toLocaleDateString('pt-BR')}`],
      [''],
      [selectedCompiledClosing ? 'RESUMO DO PROFESSOR' : 'RESUMO POR PROFESSOR FECHADO'],
      ['Professor', 'Conselho', '%', 'Matrículas (R$)', 'Avulsas (R$)', 'Reposições (R$)', 'Total Fechado (R$)', 'Contas a Pagar'],
      ...targetClosings.map((c) => {
        const exp = expenses.find(
          (e) =>
            e.id === getCommissionExpenseId(c.instructorId, selectedMonth, selectedYear) ||
            e.commissionClosingId === c.id
        );
        const expStatus = exp
          ? getEffectiveExpenseStatusForPeriod(exp, selectedMonth, selectedYear, currentDate)
          : null;
        return [
          c.instructorName,
          c.instructorCouncil,
          `${c.commissionPercentage}%`,
          c.totalMonthlyCommission.toFixed(2),
          c.totalSingleClassesCommission.toFixed(2),
          c.totalReplacementCommission.toFixed(2),
          c.totalFinalCommission.toFixed(2),
          c.totalFinalCommission <= 0
            ? 'Sem valor a pagar'
            : expStatus?.isPaid
            ? `Pago (${expStatus.paymentDate || ''})`
            : exp
            ? 'Integrado (Pendente)'
            : 'Pendente',
        ];
      }),
      [''],
      ['RECEBÍVEIS COMPILADOS POR ALUNO / ATENDIMENTO'],
      ['Professor', 'Aluno', 'Modalidade / Tipo', 'Detalhamento', 'Data', 'Comissão Devida (R$)'],
      ...compiledReceivables.map((item) => [
        item.instructorName,
        item.studentName,
        item.modalityName,
        item.details,
        item.date || '-',
        item.commissionAmount.toFixed(2),
      ]),
      ['', '', '', '', 'TOTAL DE COMISSÕES (R$)', totalCompiledReceivables.toFixed(2)],
    ];

    const csvContent =
      'data:text/csv;charset=utf-8,\uFEFF' +
      rows.map((r) => r.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(';')).join('\n');
    const link = document.createElement('a');
    link.setAttribute('href', encodeURI(csvContent));
    const fileSuffix = selectedCompiledClosing
      ? selectedCompiledClosing.instructorName.replace(/\s+/g, '_')
      : 'Compilado';
    link.setAttribute(
      'download',
      `Comissoes_${fileSuffix}_${selectedMonth}_${selectedYear}.csv`
    );
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  return (
    <div className="space-y-6">
      {/* Header Banner */}
      <div className="bg-white rounded-2xl border border-zinc-200 p-6 shadow-2xs flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-xs font-semibold text-purple-700 uppercase tracking-wider mb-1">
            <span className="w-2 h-2 rounded-full bg-purple-600" />
            <span>Módulo Financeiro 4.3</span>
          </div>
          <h2 className="text-xl sm:text-2xl font-bold text-zinc-900">
            Comissões dos Professores
          </h2>
          <p className="text-xs text-zinc-500 mt-0.5">
            Apuração mensal para <strong>{activeInstructors.length}</strong> professor(es) ativo(s) em{' '}
            <strong className="text-zinc-800">
              {periodBounds.monthName}/{selectedYear}
            </strong>{' '}
            ({periodBounds.rangeLabel} · {periodBounds.lastDay} dias).
          </p>
        </div>

        {/* KPIs Rápidos do Período */}
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="px-3.5 py-2 rounded-xl bg-zinc-50 border border-zinc-200 text-zinc-900">
            <span className="text-[10px] font-semibold uppercase tracking-wider block text-zinc-500">
              Fechamentos
            </span>
            <span className="text-sm font-extrabold font-mono text-zinc-900">
              {closedCount}/{activeInstructors.length} profs
            </span>
          </div>

          <div className="px-3.5 py-2 rounded-xl bg-amber-50/80 border border-amber-200 text-amber-950">
            <span className="text-[10px] font-semibold uppercase tracking-wider block text-amber-700">
              Em Aberto (Prévia)
            </span>
            <span className="text-sm font-extrabold font-mono text-amber-900">
              R$ {totalOpenAmount.toFixed(2)}
            </span>
          </div>

          <div className="px-3.5 py-2 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-950">
            <span className="text-[10px] font-semibold uppercase tracking-wider block text-emerald-700">
              Fechadas (Contas a Pagar)
            </span>
            <span className="text-sm font-extrabold font-mono text-emerald-800">
              R$ {totalClosedAmount.toFixed(2)}
            </span>
          </div>

          <div className="px-3.5 py-2 rounded-xl bg-purple-950 text-white border border-purple-900">
            <span className="text-[10px] font-semibold uppercase tracking-wider block text-purple-300">
              Total da Competência
            </span>
            <span className="text-sm font-extrabold font-mono text-teal-300">
              R$ {totalOverallAmount.toFixed(2)}
            </span>
          </div>
        </div>
      </div>

      {/* Barra de Filtro por Período (Mês / Ano) — Padrão Calendário Brasileiro */}
      <div className="bg-white rounded-2xl border border-zinc-200 px-4 sm:px-5 py-3 shadow-2xs flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5 text-xs">
          <span className="font-bold text-zinc-700 flex items-center gap-1.5">
            <Calendar className="w-4 h-4 text-purple-700" />
            <span>Período de Competência:</span>
          </span>
          <div className="flex items-center gap-1 bg-zinc-50 border border-zinc-200 rounded-xl p-1 shadow-2xs">
            <select
              aria-label="Selecionar Mês de Competência"
              value={selectedMonth}
              onChange={(e) => {
                setSelectedMonth(parseInt(e.target.value, 10));
                setCompiledInstructorFilter('todos');
              }}
              className="bg-transparent font-semibold text-zinc-800 px-2 py-1 focus:outline-none cursor-pointer"
            >
              {MONTHS_PT_BR.map((m) => (
                <option key={m.num} value={m.num}>
                  {m.name}
                </option>
              ))}
            </select>
            <select
              aria-label="Selecionar Ano de Competência"
              value={selectedYear}
              onChange={(e) => {
                setSelectedYear(parseInt(e.target.value, 10));
                setCompiledInstructorFilter('todos');
              }}
              className="bg-transparent font-semibold text-zinc-800 px-2 py-1 focus:outline-none border-l border-zinc-200 cursor-pointer"
            >
              {selectableYears.map((yr) => (
                <option key={yr} value={yr}>
                  {yr}
                </option>
              ))}
            </select>
          </div>
          {!isCurrentPeriod && (
            <button
              type="button"
              onClick={() => {
                setSelectedMonth(currentMonth);
                setSelectedYear(currentYear);
                setCompiledInstructorFilter('todos');
              }}
              className="px-2.5 py-1.5 rounded-lg bg-purple-700 hover:bg-purple-600 text-white text-[11px] font-semibold transition-colors"
            >
              Mês Atual
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span className="px-2.5 py-1 rounded-lg bg-purple-50/80 border border-purple-200 text-purple-900 font-mono text-[11px] font-semibold">
            Período: {periodBounds.rangeLabel} · {periodBounds.lastDay} dias
          </span>
          {canManageClosings && openCount > 0 && (
            <button
              type="button"
              onClick={handleCloseAllOpenForPeriod}
              className="px-4 py-2 rounded-xl bg-purple-700 hover:bg-purple-600 text-white text-xs font-bold shadow-2xs flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <Lock className="w-3.5 h-3.5" />
              <span>Fechar Comissões do Período ({openCount})</span>
            </button>
          )}
          {openCount === 0 && activeInstructors.length > 0 && (
            <span className="px-3 py-1.5 rounded-xl bg-emerald-100 text-emerald-900 border border-emerald-200 text-xs font-bold inline-flex items-center gap-1.5">
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700" />
              <span>Período Integralmente Fechado</span>
            </span>
          )}
        </div>
      </div>

      {/* Aviso de Regra Contábil: Reinício Mensal & Integração Contas a Pagar */}
      <div className="p-3.5 rounded-2xl bg-purple-50/70 border border-purple-200/80 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-purple-950">
        <div className="flex items-start gap-2.5">
          <ShieldCheck className="w-4 h-4 text-purple-700 shrink-0 mt-0.5" />
          <div className="text-[11px] leading-relaxed">
            <strong>Regra de Competência e Integração Contábil:</strong> A contagem de comissões reinicia automaticamente a cada virada de mês (dia 01 a {periodBounds.lastDay}), sempre utilizando o valor integral da modalidade (sem descontos comerciais). Ao fechar as comissões de <strong>{periodBounds.monthName}/{selectedYear}</strong>, os valores são compilados e lançados automaticamente em <strong>4.1 Contas a Pagar</strong> da respectiva competência.
          </div>
        </div>
        {onNavigateTab && (
          <button
            type="button"
            onClick={() => onNavigateTab('financeiro-pagar')}
            className="px-3 py-1.5 rounded-xl bg-white hover:bg-purple-100 text-purple-900 border border-purple-300 font-semibold text-[11px] inline-flex items-center gap-1 shrink-0 transition-colors"
          >
            <span>Ir para 4.1 Contas a Pagar</span>
            <ArrowUpRight className="w-3.5 h-3.5" />
          </button>
        )}
      </div>

      {/* Tabela de Professores Ativos & Contabilidade do Período */}
      <div className="bg-white rounded-2xl border border-zinc-200 shadow-2xs overflow-hidden">
        <div className="p-4 sm:p-5 border-b border-zinc-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-zinc-50/50">
          <div>
            <h3 className="text-sm font-bold text-zinc-900 flex items-center gap-2">
              <GraduationCap className="w-4 h-4 text-purple-700" />
              <span>Professores Ativos — Apuração de {periodBounds.monthName}/{selectedYear}</span>
            </h3>
            <p className="text-xs text-zinc-500">
              {filteredInstructorRows.length} professor(es) ativo(s) exibido(s) ·{' '}
              {paidInPayablesAmount > 0
                ? `R$ ${paidInPayablesAmount.toFixed(2)} já baixado(s) em Contas a Pagar`
                : 'Acompanhamento individual de matrículas, reposições e fechamento'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-zinc-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Buscar professor..."
                className="pl-8 pr-3 py-1.5 bg-white border border-zinc-200 rounded-lg text-xs focus:outline-none focus:ring-1 focus:ring-purple-500"
              />
            </div>

            {(['todos', 'abertos', 'fechados'] as const).map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setStatusFilter(st)}
                className={`px-3 py-1.5 rounded-lg font-medium transition-colors ${
                  statusFilter === st
                    ? 'bg-zinc-900 text-white font-semibold'
                    : 'bg-white text-zinc-600 hover:bg-zinc-100 border border-zinc-200'
                }`}
              >
                {st === 'todos' && 'Todos'}
                {st === 'abertos' && `Em Aberto (${openCount})`}
                {st === 'fechados' && `Fechados (${closedCount})`}
              </button>
            ))}

            {filteredInstructorRows.length > 0 && (
              <button
                type="button"
                onClick={handleDownloadAllVisibleIndividualPdfs}
                title="Gera um PDF com páginas individuais separadas para cada professor exibido (sem misturar os professores)"
                className="px-3 py-1.5 rounded-lg bg-zinc-900 hover:bg-zinc-800 text-white font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
              >
                <FileDown className="w-3.5 h-3.5 text-teal-400" />
                <span>PDFs Individuais ({filteredInstructorRows.length})</span>
              </button>
            )}
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="bg-zinc-100/70 border-b border-zinc-200 text-zinc-700 font-semibold">
                <th className="p-3.5">Professor Ativo</th>
                <th className="p-3.5">Alunos / Atendimentos</th>
                <th className="p-3.5">%</th>
                <th className="p-3.5">Matrículas</th>
                <th className="p-3.5">Reposições & Avulsas</th>
                <th className="p-3.5 font-bold text-zinc-900">Comissão do Período</th>
                <th className="p-3.5">Status & Contas a Pagar</th>
                <th className="p-3.5 text-right">Ações</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100 text-zinc-800">
              {filteredInstructorRows.length === 0 ? (
                <tr>
                  <td colSpan={8} className="p-8 text-center text-zinc-400 italic">
                    {activeInstructors.length === 0
                      ? 'Nenhum professor ativo cadastrado no Studio.'
                      : 'Nenhum professor encontrado com os filtros selecionados.'}
                  </td>
                </tr>
              ) : (
                filteredInstructorRows.map(({ instructor, calc, linkedExpense, linkedExpenseStatus }) => {
                  const extraComm = calc.totalReplacementCommission + calc.totalSingleClassesCommission;
                  return (
                    <tr key={instructor.id} className="hover:bg-zinc-50/70 transition-colors">
                      <td className="p-3.5">
                        <div className="font-bold text-zinc-900 text-sm">{instructor.name}</div>
                        <div className="text-[11px] text-zinc-500 font-mono">
                          {instructor.councilNumber}
                          {canViewRevenue && calc.revenueGenerated > 0 && (
                            <span className="font-sans text-zinc-400">
                              {' '}· Base integral: R$ {calc.revenueGenerated.toFixed(2)}
                            </span>
                          )}
                        </div>
                      </td>

                      <td className="p-3.5">
                        <button
                          type="button"
                          onClick={() => setEditingStudentsInstructorId(instructor.id)}
                          className="inline-flex items-center gap-1.5 font-semibold text-teal-800 hover:text-teal-950 bg-teal-50/80 hover:bg-teal-100 border border-teal-200/80 px-2.5 py-1 rounded-lg transition-colors"
                        >
                          <Users className="w-3.5 h-3.5 text-teal-700" />
                          <span>{calc.rows.length} atendimento{calc.rows.length === 1 ? '' : 's'}</span>
                        </button>
                      </td>

                      <td className="p-3.5 font-mono font-bold text-purple-800">
                        {calc.commissionPercentage}%
                      </td>

                      <td className="p-3.5 font-mono text-zinc-700">
                        R$ {calc.totalMonthlyCommission.toFixed(2)}
                      </td>

                      <td className={`p-3.5 font-mono ${extraComm < 0 ? 'text-rose-700 font-bold' : 'text-zinc-700'}`}>
                        {extraComm < 0
                          ? `- R$ ${Math.abs(extraComm).toFixed(2)}`
                          : `R$ ${extraComm.toFixed(2)}`}
                      </td>

                      <td className="p-3.5 font-mono font-extrabold text-sm text-purple-950">
                        R$ {calc.totalFinalCommission.toFixed(2)}
                      </td>

                      <td className="p-3.5">
                        <div className="flex flex-col gap-1">
                          {calc.isClosed ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-200 w-max">
                              <Lock className="w-3 h-3 text-emerald-600" />
                              <span>Fechada</span>
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-800 border border-amber-200 w-max">
                              <Unlock className="w-3 h-3 text-amber-600" />
                              <span>Em Aberto</span>
                            </span>
                          )}

                          {calc.isClosed && linkedExpense && (
                            <span
                              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-semibold w-max ${
                                linkedExpenseStatus?.isPaid
                                  ? 'bg-teal-50 text-teal-800 border border-teal-200'
                                  : 'bg-zinc-100 text-zinc-700 border border-zinc-200'
                              }`}
                            >
                              <DollarSign className="w-3 h-3" />
                              <span>
                                {linkedExpenseStatus?.isPaid
                                  ? `Pago a Pagar${
                                      linkedExpenseStatus.paymentDate
                                        ? ` (${linkedExpenseStatus.paymentDate.split('-').reverse().join('/')})`
                                        : ''
                                    }`
                                  : 'Contas a Pagar (Pendente)'}
                              </span>
                            </span>
                          )}

                          {!calc.isClosed && calc.hasManualOverrides && (
                            <span className="inline-flex items-center px-2 py-0.5 rounded text-[10px] font-semibold bg-purple-100 text-purple-800 border border-purple-200 w-max">
                              Ajustado por aluno
                            </span>
                          )}
                        </div>
                      </td>

                      <td className="p-3.5 text-right">
                        <div className="inline-flex items-center justify-end gap-1.5 flex-wrap">
                          {canManageClosings && (
                            <button
                              type="button"
                              onClick={() => setEditingStudentsInstructorId(instructor.id)}
                              className="px-2.5 py-1.5 rounded-lg text-xs font-semibold border border-teal-300 bg-teal-50 hover:bg-teal-100 text-teal-900 inline-flex items-center gap-1 transition-colors"
                            >
                              <Users className="w-3.5 h-3.5 text-teal-700" />
                              <span>{calc.isClosed ? 'Ver Alunos' : 'Alunos / Editar'}</span>
                            </button>
                          )}

                          <button
                            type="button"
                            onClick={() =>
                              handleDownloadInstructorPdf({
                                instructor,
                                calc,
                                linkedExpense,
                                linkedExpenseStatus,
                              })
                            }
                            title={`Baixar relatório individual em PDF apenas de ${instructor.name}`}
                            className="px-2.5 py-1.5 rounded-lg text-xs font-semibold border border-zinc-300 bg-white hover:bg-zinc-100 text-zinc-800 inline-flex items-center gap-1 transition-colors cursor-pointer"
                          >
                            <FileDown className="w-3.5 h-3.5 text-teal-700" />
                            <span>PDF Individual</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => setClosingModalInstructorId(instructor.id)}
                            className={`px-3 py-1.5 rounded-lg text-xs font-semibold shadow-2xs inline-flex items-center gap-1.5 transition-colors ${
                              calc.isClosed
                                ? 'bg-zinc-900 hover:bg-zinc-800 text-white'
                                : 'bg-purple-700 hover:bg-purple-600 text-white'
                            }`}
                          >
                            <FileText className="w-3.5 h-3.5" />
                            <span>{calc.isClosed ? 'Ver Relatório' : 'Fechar Comissão'}</span>
                          </button>

                          {calc.isClosed && calc.closingId && canManageClosings && (
                            <button
                              type="button"
                              onClick={() => {
                                if (
                                  confirm(
                                    `Reabrir a comissão de ${instructor.name} (${periodBounds.monthName}/${selectedYear})? Se ainda não houver baixa em Contas a Pagar, o lançamento automático pendente será removido até o próximo fechamento.`
                                  )
                                ) {
                                  onReopenCommissionClosing(calc.closingId);
                                }
                              }}
                              title="Reabrir comissão do período"
                              className="p-1.5 rounded-lg border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 transition-colors"
                            >
                              <RotateCcw className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
            {filteredInstructorRows.length > 0 && (
              <tfoot className="bg-zinc-50 border-t border-zinc-200 font-bold text-zinc-900">
                <tr>
                  <td colSpan={5} className="p-3.5 text-right text-xs uppercase tracking-wider text-zinc-600">
                    Total das Comissões Exibidas ({periodBounds.monthName}/{selectedYear}):
                  </td>
                  <td className="p-3.5 font-mono text-base font-extrabold text-purple-950">
                    R${' '}
                    {filteredInstructorRows
                      .reduce((acc, r) => acc + r.calc.totalFinalCommission, 0)
                      .toFixed(2)}
                  </td>
                  <td colSpan={2} className="p-3.5 text-right text-[11px] text-zinc-500 font-normal">
                    Competência: {periodBounds.rangeLabel}
                  </td>
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      </div>

      {/* Compilado de Recebíveis Após Fechamento do Período */}
      <div className="bg-white rounded-2xl border border-zinc-200 shadow-2xs overflow-hidden">
        <div className="p-4 sm:p-5 border-b border-zinc-100 flex flex-col lg:flex-row lg:items-center justify-between gap-3 bg-zinc-50/70">
          <div>
            <h3 className="text-sm font-bold text-zinc-900 flex items-center gap-2">
              <FileText className="w-4 h-4 text-teal-700" />
              <span>
                Compilado de Recebíveis Fechados — {periodBounds.monthName}/{selectedYear}
              </span>
            </h3>
            <p className="text-xs text-zinc-500">
              {periodClosings.length === 0
                ? 'Feche as comissões do período acima para compilar todos os recebíveis dos professores e integrar ao Contas a Pagar.'
                : `${periodClosings.length} fechamento(s) homologado(s) com ${compiledReceivables.length} atendimento(s) compilado(s).`}
            </p>
          </div>

          {periodClosings.length > 0 && (
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={compiledInstructorFilter}
                onChange={(e) => setCompiledInstructorFilter(e.target.value)}
                className="bg-white border border-zinc-200 rounded-xl px-3 py-1.5 text-xs font-semibold text-zinc-800 focus:outline-none focus:ring-1 focus:ring-teal-600"
              >
                <option value="todos">Todos os Professores Fechados ({periodClosings.length})</option>
                {periodClosings.map((c) => (
                  <option key={c.id} value={c.instructorId}>
                    {c.instructorName} (R$ {c.totalFinalCommission.toFixed(2)})
                  </option>
                ))}
              </select>

              <button
                type="button"
                onClick={handleExportCompiledCSV}
                className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl text-xs font-semibold flex items-center gap-1.5 shadow-2xs transition-colors"
              >
                <FileSpreadsheet className="w-3.5 h-3.5" />
                <span>{selectedCompiledClosing ? 'Exportar CSV Individual' : 'Exportar Compilado CSV'}</span>
              </button>

              <button
                type="button"
                onClick={handleDownloadCompiledPdf}
                title={
                  selectedCompiledClosing
                    ? `Baixar relatório compilado em PDF apenas de ${selectedCompiledClosing.instructorName}`
                    : 'Gerar PDF com relatórios individuais separados por página (um professor por seção, sem misturar)'
                }
                className="px-3 py-1.5 bg-zinc-900 hover:bg-zinc-800 text-white rounded-xl text-xs font-semibold flex items-center gap-1.5 shadow-2xs transition-colors cursor-pointer"
              >
                <FileDown className="w-3.5 h-3.5 text-teal-400" />
                <span>
                  {selectedCompiledClosing
                    ? `PDF Individual (${selectedCompiledClosing.instructorName.split(' ')[0]})`
                    : 'PDFs Individuais (Separados)'}
                </span>
              </button>
            </div>
          )}
        </div>

        {periodClosings.length === 0 ? (
          <div className="p-8 text-center text-xs text-zinc-500 space-y-2">
            <p className="font-medium text-zinc-700">
              Nenhuma comissão foi fechada ainda para {periodBounds.monthName}/{selectedYear}.
            </p>
            <p className="text-zinc-400">
              Utilize o botão <strong>"Fechar Comissões do Período"</strong> acima ou feche individualmente cada professor para gerar o compilado oficial de recebíveis e lançar em 4.1 Contas a Pagar.
            </p>
          </div>
        ) : (
          <div className="p-4 sm:p-5 space-y-4">
            {/* Cards Resumo dos Professores Fechados */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {periodClosings.map((closing) => {
                const exp = expenses.find(
                  (e) =>
                    e.id ===
                      getCommissionExpenseId(closing.instructorId, selectedMonth, selectedYear) ||
                    e.commissionClosingId === closing.id
                );
                const expEval = exp
                  ? getEffectiveExpenseStatusForPeriod(exp, selectedMonth, selectedYear, currentDate)
                  : null;
                const isSelected = compiledInstructorFilter === closing.instructorId;

                return (
                  <div
                    key={closing.id}
                    className={`p-3.5 rounded-2xl border transition-all ${
                      isSelected
                        ? 'bg-teal-50/70 border-teal-500 ring-1 ring-teal-500/30'
                        : 'bg-zinc-50/70 border-zinc-200'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="font-bold text-zinc-900 text-xs">
                          {closing.instructorName}
                        </div>
                        <div className="text-[10px] text-zinc-500 font-mono">
                          {closing.instructorCouncil} · {closing.attendedStudents.length} recebível(is)
                        </div>
                      </div>
                      <span className="font-mono font-extrabold text-sm text-teal-900">
                        R$ {closing.totalFinalCommission.toFixed(2)}
                      </span>
                    </div>

                    <div className="mt-2.5 pt-2 border-t border-zinc-200/70 flex items-center justify-between gap-2 text-[10px]">
                      <span
                        className={`font-semibold px-2 py-0.5 rounded ${
                          closing.totalFinalCommission <= 0
                            ? 'bg-zinc-200 text-zinc-700'
                            : expEval?.isPaid
                            ? 'bg-emerald-100 text-emerald-800'
                            : 'bg-amber-100 text-amber-800'
                        }`}
                      >
                        {closing.totalFinalCommission <= 0
                          ? 'Sem valor a pagar'
                          : expEval?.isPaid
                          ? 'Pago em Contas a Pagar'
                          : 'Integrado a Pagar (Pendente)'}
                      </span>

                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => handleDownloadClosingIndividualPdf(closing)}
                          title={`Baixar PDF individual apenas de ${closing.instructorName}`}
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-zinc-900 hover:bg-zinc-800 text-white font-semibold transition-colors cursor-pointer"
                        >
                          <FileDown className="w-3 h-3 text-teal-400" />
                          <span>PDF Individual</span>
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setCompiledInstructorFilter(
                              isSelected ? 'todos' : closing.instructorId
                            )
                          }
                          className="font-semibold text-teal-800 hover:underline"
                        >
                          {isSelected ? 'Mostrar todos' : 'Filtrar'}
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            {selectedCompiledClosing && (
              <div className="p-3.5 rounded-2xl bg-teal-50/80 border border-teal-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <div className="text-[10px] font-bold uppercase tracking-wider text-teal-800">
                    Compilado Individual Selecionado
                  </div>
                  <div className="text-sm font-extrabold text-zinc-900">
                    {selectedCompiledClosing.instructorName}{' '}
                    <span className="text-xs font-mono font-normal text-zinc-500">
                      ({selectedCompiledClosing.instructorCouncil} · {selectedCompiledClosing.commissionPercentage}%)
                    </span>
                  </div>
                  <div className="text-[11px] text-zinc-600 mt-0.5">
                    Matrículas: <strong className="font-mono">R$ {selectedCompiledClosing.totalMonthlyCommission.toFixed(2)}</strong>
                    {' · '}Avulsas: <strong className="font-mono">R$ {selectedCompiledClosing.totalSingleClassesCommission.toFixed(2)}</strong>
                    {' · '}Reposições:{' '}
                    <strong className={`font-mono ${selectedCompiledClosing.totalReplacementCommission < 0 ? 'text-rose-700' : ''}`}>
                      {selectedCompiledClosing.totalReplacementCommission < 0
                        ? `- R$ ${Math.abs(selectedCompiledClosing.totalReplacementCommission).toFixed(2)}`
                        : `R$ ${selectedCompiledClosing.totalReplacementCommission.toFixed(2)}`}
                    </strong>
                  </div>
                </div>
                <div className="flex items-center gap-3">
                  <div className="text-right">
                    <span className="text-[10px] font-bold uppercase text-teal-800 block">
                      Total do Professor
                    </span>
                    <span className="text-lg font-extrabold font-mono text-teal-950">
                      R$ {selectedCompiledClosing.totalFinalCommission.toFixed(2)}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleDownloadClosingIndividualPdf(selectedCompiledClosing)}
                    className="px-3.5 py-2 bg-zinc-900 hover:bg-zinc-800 text-white rounded-xl text-xs font-bold inline-flex items-center gap-1.5 shadow-2xs transition-colors cursor-pointer"
                  >
                    <FileDown className="w-3.5 h-3.5 text-teal-400" />
                    <span>Baixar PDF Individual</span>
                  </button>
                </div>
              </div>
            )}

            {/* Tabela Compilada de Todos os Recebíveis */}
            <div className="overflow-x-auto border border-zinc-200 rounded-2xl">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="bg-zinc-100/80 border-b border-zinc-200 text-zinc-700 font-semibold">
                    <th className="p-3">Professor</th>
                    <th className="p-3">Aluno</th>
                    <th className="p-3">Modalidade / Tipo</th>
                    <th className="p-3">Detalhamento da Regra</th>
                    <th className="p-3">Data</th>
                    <th className="p-3 text-right font-bold text-zinc-900">Valor a Receber (R$)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-100">
                  {compiledReceivables.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="p-6 text-center text-zinc-400 italic">
                        Nenhum atendimento registrado para este fechamento.
                      </td>
                    </tr>
                  ) : (
                    compiledReceivables.map((item, idx) => (
                      <tr key={`${item.closingId}-${idx}`} className="hover:bg-zinc-50/60">
                        <td className="p-3 font-semibold text-zinc-800">{item.instructorName}</td>
                        <td className="p-3 font-bold text-zinc-900">{item.studentName}</td>
                        <td className="p-3">
                          <span
                            className={`px-2 py-0.5 rounded text-[10px] font-semibold ${
                              item.type === 'mensalidade'
                                ? 'bg-teal-50 text-teal-800 border border-teal-200/70'
                                : item.type === 'reposicao'
                                ? 'bg-purple-50 text-purple-800 border border-purple-200/70'
                                : item.type === 'reposicao_desconto'
                                ? 'bg-rose-50 text-rose-800 border border-rose-200/70'
                                : 'bg-amber-50 text-amber-800 border border-amber-200/70'
                            }`}
                          >
                            {item.modalityName}
                          </span>
                        </td>
                        <td className="p-3 text-zinc-600">{item.details}</td>
                        <td className="p-3 font-mono text-[11px] text-zinc-500">
                          {item.date || '-'}
                        </td>
                        <td className={`p-3 text-right font-mono font-bold ${item.commissionAmount < 0 ? 'text-rose-700' : 'text-zinc-900'}`}>
                          {item.commissionAmount < 0
                            ? `- R$ ${Math.abs(item.commissionAmount).toFixed(2)}`
                            : `R$ ${item.commissionAmount.toFixed(2)}`}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
                <tfoot className="bg-zinc-950 text-white font-bold">
                  <tr>
                    <td colSpan={5} className="p-3.5 text-right text-xs uppercase tracking-wider text-zinc-300">
                      {selectedCompiledClosing
                        ? `Total de Comissões — ${selectedCompiledClosing.instructorName} (${periodBounds.monthName}/${selectedYear}):`
                        : `Total Compilado de Recebíveis (${periodBounds.monthName}/${selectedYear}):`}
                    </td>
                    <td className="p-3.5 text-right font-mono text-base font-extrabold text-teal-400">
                      R$ {totalCompiledReceivables.toFixed(2)}
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>
          </div>
        )}
      </div>

      {/* Modal de Edição Manual de Comissão por Aluno (Pré-Fechamento) */}
      {editingStudentsInstructorId && (() => {
        const targetInstructor = activeInstructors.find(
          (i) => i.id === editingStudentsInstructorId
        );
        if (!targetInstructor) return null;
        return (
          <EditarComissaoAlunosModal
            key={`edit-${selectedMonth}-${selectedYear}-${targetInstructor.id}`}
            isOpen={true}
            onClose={() => setEditingStudentsInstructorId(null)}
            instructor={targetInstructor}
            month={selectedMonth}
            monthName={periodBounds.monthName}
            year={selectedYear}
            students={students}
            agendaSessions={agendaSessions}
            modalities={modalities}
            commissionClosings={commissionClosings}
            commissionOverrides={commissionOverrides}
            onSaveOverrides={onUpdateCommissionOverrides}
            onOpenClosingModal={() => {
              setClosingModalInstructorId(targetInstructor.id);
            }}
          />
        );
      })()}

      {/* Modal de Fechamento Individual / Emissão de Relatório */}
      {closingModalInstructorId && (
        <FecharComissaoModal
          key={`close-${selectedMonth}-${selectedYear}-${closingModalInstructorId}`}
          isOpen={true}
          onClose={() => setClosingModalInstructorId(null)}
          instructors={activeInstructors}
          students={students}
          agendaSessions={agendaSessions}
          modalities={modalities}
          commissionClosings={commissionClosings}
          commissionOverrides={commissionOverrides}
          onSaveClosing={onSaveCommissionClosing}
          onReopenClosing={onReopenCommissionClosing}
          preselectedInstructorId={closingModalInstructorId}
          initialMonth={selectedMonth}
          initialYear={selectedYear}
          companyData={companyData}
          onOpenEditStudents={
            canManageClosings
              ? (instId) => {
                  setClosingModalInstructorId(null);
                  setEditingStudentsInstructorId(instId);
                }
              : undefined
          }
        />
      )}
    </div>
  );
};
