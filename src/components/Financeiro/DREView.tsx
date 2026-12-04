import React, { useState } from 'react';
import { 
  TrendingUp, 
  TrendingDown, 
  DollarSign, 
  FileSpreadsheet, 
  Printer, 
  Calendar, 
  ChevronRight, 
  ArrowUpRight, 
  ArrowDownRight, 
  Users, 
  GraduationCap, 
  CheckCircle2, 
  AlertCircle,
  HelpCircle,
  FileText,
  Lock,
  Unlock,
  BarChart3
} from 'lucide-react';
import { 
  Student, 
  Expense, 
  Instructor, 
  MainNavigation, 
  AgendaClassSession, 
  Modality, 
  MonthlyCommissionClosing,
  CommissionOverridesMap
} from '../../types/studio';
import { calculateInstructorCommission } from '../../utils/commissionCalculator';
import { isCommissionClosingExpense } from '../../utils/commissionExpenseSync';
import {
  getEffectiveBillingStatusForPeriod,
  getEffectiveExpenseStatusForPeriod,
  isEnrollmentActiveInPeriod,
  isExpenseInPeriod,
} from '../../utils/billingStatus';
import {
  getMonthCalendarBounds,
  getSelectableYears,
  MONTHS_PT_BR,
} from '../../utils/financialPeriod';
import { formatEnrollmentInstructorsSummary } from '../../utils/enrollmentSchedule';
import {
  getEnrollmentDiscountedFee,
  getEnrollmentOriginalFee,
  getEnrollmentRecurringDiscountPercent,
  hasEnrollmentRecurringDiscount,
  roundCurrency,
} from '../../utils/enrollmentPricing';
import { getActiveStudentEnrollmentsInPeriod } from '../../utils/studentEnrollments';

interface DREViewProps {
  students: Student[];
  expenses: Expense[];
  instructors: Instructor[];
  agendaSessions?: AgendaClassSession[];
  modalities?: Modality[];
  commissionClosings?: MonthlyCommissionClosing[];
  commissionOverrides?: CommissionOverridesMap;
  onNavigateTab?: (tab: MainNavigation) => void;
}

export const DREView: React.FC<DREViewProps> = ({ 
  students, 
  expenses, 
  instructors,
  agendaSessions = [],
  modalities = [],
  commissionClosings = [],
  commissionOverrides = {},
  onNavigateTab
}) => {
  const currentDate = new Date();
  const [selectedMonth, setSelectedMonth] = useState<number>(currentDate.getMonth() + 1);
  const [selectedYear, setSelectedYear] = useState<number>(currentDate.getFullYear());
  const [activeDrillDown, setActiveDrillDown] = useState<
    'faturamento' | 'recebidos' | 'pendentes' | 'comissoes' | 'despesas' | 'ticket_medio' | null
  >(null);

  const periodBounds = getMonthCalendarBounds(selectedMonth, selectedYear);
  const selectableYears = getSelectableYears(currentDate);

  // Filtro de matrículas ativas na competência selecionada (suporta múltiplas modalidades por aluno)
  const activeEnrollmentEntries = students
    .filter((s) => s.status === 'ativo')
    .flatMap((s) =>
      getActiveStudentEnrollmentsInPeriod(s, selectedMonth, selectedYear).map((enr, idx) => ({
        student: s,
        enrollment: enr,
        enrollmentId: enr.id || `${s.id}__enr_${idx}`,
        billing: getEffectiveBillingStatusForPeriod(enr, selectedMonth, selectedYear, s.createdAt),
      }))
    );

  const uniqueActiveStudentCount = new Set(activeEnrollmentEntries.map((e) => e.student.id)).size;

  // 1. Faturamento Integral (Valor Original das Modalidades — Base de Comissão)
  const totalFaturamentoIntegral = roundCurrency(
    activeEnrollmentEntries.reduce(
      (acc, entry) => acc + getEnrollmentOriginalFee(entry.enrollment),
      0
    )
  );

  // 2. Faturamento Recebido na competência - CONSIDERANDO DESCONTOS RECORRENTES E PONTUAIS
  const alunosRecebidosPairs = activeEnrollmentEntries.filter((p) => p.billing.status === 'pago');
  const totalRecebidos = roundCurrency(
    alunosRecebidosPairs.reduce(
      (acc, p) => acc + (p.billing.effectivePaidAmount ?? getEnrollmentDiscountedFee(p.enrollment)),
      0
    )
  );

  // 3. Ainda Pendentes (A Vencer + Vencidos na competência, já considerando desconto recorrente)
  const alunosPendentesPairs = activeEnrollmentEntries.filter((p) => p.billing.status !== 'pago');
  const totalPendentes = roundCurrency(
    alunosPendentesPairs.reduce(
      (acc, p) => acc + getEnrollmentDiscountedFee(p.enrollment),
      0
    )
  );

  // 4. Faturamento Previsto Líquido de Descontos (Recebidos Efetivos + Pendentes a Receber)
  const totalFaturamentoPrevisto = roundCurrency(totalRecebidos + totalPendentes);

  // Total de Descontos Comerciais Concedidos no Período (recorrentes + pontuais na baixa)
  const totalDescontosConcedidos = roundCurrency(
    Math.max(0, totalFaturamentoIntegral - totalFaturamentoPrevisto)
  );

  // Ticket Médio do Mês (Previsto por Aluno Ativo, por Matrícula Ativa e Realizado em Caixa)
  const ticketMedioPorAluno =
    uniqueActiveStudentCount > 0
      ? roundCurrency(totalFaturamentoPrevisto / uniqueActiveStudentCount)
      : 0;

  const ticketMedioPorMatricula =
    activeEnrollmentEntries.length > 0
      ? roundCurrency(totalFaturamentoPrevisto / activeEnrollmentEntries.length)
      : 0;

  const uniquePaidStudentCount = new Set(alunosRecebidosPairs.map((p) => p.student.id)).size;
  const ticketMedioRecebidoPorAluno =
    uniquePaidStudentCount > 0
      ? roundCurrency(totalRecebidos / uniquePaidStudentCount)
      : 0;

  // Composição do Ticket Médio por Aluno (agrupando múltiplas matrículas no mesmo aluno)
  const ticketMedioStudentBreakdown = Array.from(
    activeEnrollmentEntries
      .reduce((map, entry) => {
        const fee =
          entry.billing.status === 'pago'
            ? entry.billing.effectivePaidAmount ?? getEnrollmentDiscountedFee(entry.enrollment)
            : getEnrollmentDiscountedFee(entry.enrollment);
        const existing = map.get(entry.student.id);
        if (existing) {
          existing.modalities.push(entry.enrollment.modalityName);
          existing.totalAmount = roundCurrency(existing.totalAmount + fee);
          if (entry.billing.status !== 'pago') existing.allPaid = false;
        } else {
          map.set(entry.student.id, {
            studentId: entry.student.id,
            studentName: entry.student.name,
            modalities: [entry.enrollment.modalityName],
            totalAmount: roundCurrency(fee),
            allPaid: entry.billing.status === 'pago',
          });
        }
        return map;
      }, new Map<string, { studentId: string; studentName: string; modalities: string[]; totalAmount: number; allPaid: boolean }>())
      .values()
  ).sort((a, b) => b.totalAmount - a.totalAmount || a.studentName.localeCompare(b.studentName, 'pt-BR'));

  // Composição do Ticket Médio por Modalidade
  const ticketMedioModalityBreakdown = Array.from(
    activeEnrollmentEntries
      .reduce((map, entry) => {
        const modName = entry.enrollment.modalityName || 'Modalidade';
        const fee =
          entry.billing.status === 'pago'
            ? entry.billing.effectivePaidAmount ?? getEnrollmentDiscountedFee(entry.enrollment)
            : getEnrollmentDiscountedFee(entry.enrollment);
        const existing = map.get(modName);
        if (existing) {
          existing.count += 1;
          existing.totalRevenue = roundCurrency(existing.totalRevenue + fee);
        } else {
          map.set(modName, {
            modalityName: modName,
            count: 1,
            totalRevenue: roundCurrency(fee),
          });
        }
        return map;
      }, new Map<string, { modalityName: string; count: number; totalRevenue: number }>())
      .values()
  ).sort((a, b) => b.totalRevenue - a.totalRevenue);

  // 4. Comissões dos Professores (Calculada sobre valor integral + ajustes por aluno pré-fechamento + fechamentos homologados)
  const instructorCommissions = instructors.map(inst => {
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

    return {
      instructor: inst,
      studentCount: calc.rows.length,
      revenueGenerated: calc.revenueGenerated,
      commissionPercentage: calc.commissionPercentage,
      commissionValue: calc.totalFinalCommission,
      isClosed: calc.isClosed,
      closedAt: calc.closedAt || undefined,
      closedRecord: calc.closingRecord,
      hasManualOverrides: calc.hasManualOverrides,
    };
  });

  const totalComissoes = instructorCommissions.reduce((acc, item) => acc + item.commissionValue, 0);
  const totalComissoesFechadas = instructorCommissions.filter(c => c.isClosed).length;

  // 5. Despesas Operacionais do Mês Selecionado (01 a 28/29/30/31 pelo calendário brasileiro)
  // Exclui lançamentos integrados de fechamento de comissão (já deduzidos na seção 2. COMISSÕES para evitar dupla dedução no DRE)
  const monthExpensePairs = expenses
    .filter((exp) => !isCommissionClosingExpense(exp) && isExpenseInPeriod(exp, selectedMonth, selectedYear))
    .map((exp) => ({
      expense: exp,
      evalStatus: getEffectiveExpenseStatusForPeriod(exp, selectedMonth, selectedYear, currentDate),
    }));

  const totalDespesasPagas = monthExpensePairs
    .filter((item) => item.evalStatus.isPaid)
    .reduce((acc, item) => acc + item.expense.amount, 0);

  const totalDespesasPendentes = monthExpensePairs
    .filter((item) => !item.evalStatus.isPaid)
    .reduce((acc, item) => acc + item.expense.amount, 0);

  const totalDespesasGeral = monthExpensePairs.reduce((acc, item) => acc + item.expense.amount, 0);

  // 6. Saldo Geral do Período
  // Saldo Previsto = Faturamento Previsto - (Total Despesas Geral + Total Comissões)
  const saldoGeralPrevisto = totalFaturamentoPrevisto - (totalDespesasGeral + totalComissoes);
  // Saldo Realizado = Recebidos - (Total Despesas Pagas + Total Comissões)
  const saldoGeralRealizado = totalRecebidos - (totalDespesasPagas + totalComissoes);

  // Margem Operacional Líquida
  const margemOperacional = totalFaturamentoPrevisto > 0 
    ? ((saldoGeralPrevisto / totalFaturamentoPrevisto) * 100).toFixed(1)
    : '0';

  // Exportação Excel (CSV Formatado)
  const handleExportCSV = (tipo: string) => {
    let rows: string[][] = [];

    if (tipo === 'completo') {
      rows = [
        ['STUDIO ANA PAULA RODRIGUES - DEMONSTRAÇÃO DO RESULTADO (DRE)'],
        [`Competência: ${periodBounds.monthName} / ${selectedYear} (${periodBounds.rangeLabel})`],
        ['Data de Emissão:', new Date().toLocaleDateString('pt-BR')],
        [''],
        ['RUBRICA FINANCEIRA', 'VALOR (R$)', 'PERCENTUAL (%)'],
        ['(+) Faturamento Previsto (Líquido de Descontos)', totalFaturamentoPrevisto.toFixed(2), '100%'],
        ...(totalDescontosConcedidos > 0 ? [
          ['   - Valor Integral de Tabela (Base de Comissão)', totalFaturamentoIntegral.toFixed(2), ''],
          ['   - Descontos Concedidos (Matrícula / Baixa)', `-${totalDescontosConcedidos.toFixed(2)}`, '']
        ] : []),
        ['   - Recebidos Efetivos no Caixa (Em Dia)', totalRecebidos.toFixed(2), `${((totalRecebidos/totalFaturamentoPrevisto)*100 || 0).toFixed(1)}%`],
        ['   - Pendentes / Em Atraso', totalPendentes.toFixed(2), `${((totalPendentes/totalFaturamentoPrevisto)*100 || 0).toFixed(1)}%`],
        ['(-) Despesas Operacionais Totais', totalDespesasGeral.toFixed(2), `${((totalDespesasGeral/totalFaturamentoPrevisto)*100 || 0).toFixed(1)}%`],
        ['   - Despesas Efetivamente Pagas', totalDespesasPagas.toFixed(2), ''],
        ['   - Despesas a Liquidar', totalDespesasPendentes.toFixed(2), ''],
        ['(-) Comissões Totais dos Professores (Calculadas sobre Valor Integral)', totalComissoes.toFixed(2), `${((totalComissoes/totalFaturamentoPrevisto)*100 || 0).toFixed(1)}%`],
        ['(=) SALDO LÍQUIDO OPERACIONAL', saldoGeralPrevisto.toFixed(2), `${margemOperacional}%`],
        [''],
        ['INDICADORES GERENCIAIS DO MÊS', 'VALOR / QTD', 'REFERÊNCIA'],
        ['Ticket Médio do Mês (Por Aluno Ativo)', ticketMedioPorAluno.toFixed(2), `${uniqueActiveStudentCount} aluno(s) ativo(s)`],
        ['Ticket Médio por Matrícula Ativa', ticketMedioPorMatricula.toFixed(2), `${activeEnrollmentEntries.length} matrícula(s) ativa(s)`],
        ['Ticket Médio Realizado em Caixa (Por Aluno Quitado)', ticketMedioRecebidoPorAluno.toFixed(2), `${uniquePaidStudentCount} aluno(s) quitado(s)`],
        [''],
        ['DETALHAMENTO DE COMISSÕES POR PROFISSIONAL'],
        ['Professor', 'Nº Alunos', 'Base de Faturamento (R$)', 'Comissão (%)', 'Valor a Pagar (R$)'],
        ...instructorCommissions.map(c => [
          c.instructor.name,
          c.studentCount.toString(),
          c.revenueGenerated.toFixed(2),
          `${c.commissionPercentage}%`,
          c.commissionValue.toFixed(2)
        ]),
        [''],
        ['DETALHAMENTO DE DESPESAS DO PERÍODO'],
        ['Descrição', 'Categoria', 'Tipo', 'Vencimento', 'Status', 'Valor (R$)'],
        ...monthExpensePairs.map(({ expense: e, evalStatus }) => [
          e.description,
          e.categoryName || 'Geral',
          e.type,
          evalStatus.dueDateIso,
          evalStatus.isPaid ? 'Pago' : 'Pendente',
          e.amount.toFixed(2)
        ])
      ];
    }

    const csvContent = "data:text/csv;charset=utf-8,\uFEFF" + rows.map(e => e.map(item => `"${item}"`).join(";")).join("\n");
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement("a");
    link.setAttribute("href", encodedUri);
    link.setAttribute("download", `DRE_Studio_AnaPaula_${selectedMonth}_${selectedYear}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const handlePrintPDF = () => {
    window.print();
  };

  return (
    <div className="space-y-6">
      
      {/* Top Banner & Período Filter */}
      <div className="bg-white rounded-2xl border border-zinc-200 p-6 shadow-2xs flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-xs font-semibold text-teal-700 uppercase tracking-wider mb-1">
            <span className="w-2 h-2 rounded-full bg-teal-500" />
            <span>Módulo Financeiro 4.4</span>
          </div>
          <h2 className="text-xl sm:text-2xl font-bold text-zinc-900">
            DRE - Demonstração do Resultado do Exercício
          </h2>
          <p className="text-xs text-zinc-500 mt-0.5">
            Relatório gerencial de receitas, despesas, comissões médicas e margem operacional do Studio.
          </p>
        </div>

        {/* Filtro por Período & Botões de Exportar */}
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="flex items-center gap-1.5 bg-zinc-50 border border-zinc-200 rounded-xl p-1 text-xs">
            <Calendar className="w-3.5 h-3.5 text-zinc-500 ml-2" />
            <select
              value={selectedMonth}
              onChange={(e) => setSelectedMonth(parseInt(e.target.value, 10))}
              className="bg-transparent font-semibold text-zinc-800 p-1.5 focus:outline-none"
            >
              {MONTHS_PT_BR.map(m => (
                <option key={m.num} value={m.num}>{m.name}</option>
              ))}
            </select>
            <select
              value={selectedYear}
              onChange={(e) => setSelectedYear(parseInt(e.target.value, 10))}
              className="bg-transparent font-semibold text-zinc-800 p-1.5 focus:outline-none border-l border-zinc-200"
            >
              {selectableYears.map(yr => (
                <option key={yr} value={yr}>{yr}</option>
              ))}
            </select>
          </div>

          <button
            onClick={() => handleExportCSV('completo')}
            className="px-3.5 py-2 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl text-xs font-semibold shadow-2xs flex items-center gap-1.5 transition-colors"
            title="Exportar para Excel / Planilha CSV"
          >
            <FileSpreadsheet className="w-4 h-4" />
            <span>Exportar Excel</span>
          </button>

          <button
            onClick={handlePrintPDF}
            className="px-3.5 py-2 bg-zinc-900 hover:bg-zinc-800 text-white rounded-xl text-xs font-semibold shadow-2xs flex items-center gap-1.5 transition-colors"
            title="Imprimir / Salvar em PDF"
          >
            <Printer className="w-4 h-4" />
            <span>PDF / Imprimir</span>
          </button>
        </div>
      </div>

      {/* 7 BALÕES DETALHADOS COM LINK DIRETO PARA A RELAÇÃO DOS DADOS */}
      <div>
        <div className="flex items-center justify-between mb-3">
          <h3 className="text-xs font-bold uppercase tracking-wider text-zinc-500">
            Resumo dos Indicadores Financeiros (Clique nos balões para abrir a relação detalhada)
          </h3>
          <span className="text-xs text-teal-700 font-semibold">
            Competência: {periodBounds.monthName} / {selectedYear} ({periodBounds.rangeLabel})
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3.5">
          
          {/* Balão 1: Faturamento Total Previsto */}
          <button
            onClick={() => setActiveDrillDown(activeDrillDown === 'faturamento' ? null : 'faturamento')}
            className={`p-4 rounded-2xl border text-left transition-all shadow-2xs flex flex-col justify-between ${
              activeDrillDown === 'faturamento'
                ? 'bg-teal-50 border-teal-500 ring-2 ring-teal-500/20'
                : 'bg-white border-zinc-200 hover:border-teal-400 hover:bg-teal-50/30'
            }`}
          >
            <div>
              <div className="flex items-center justify-between text-xs text-zinc-500 mb-1.5">
                <span className="font-semibold text-zinc-700">Faturamento Previsto</span>
                <span className="p-1 rounded-md bg-teal-100 text-teal-800">
                  <DollarSign className="w-3.5 h-3.5" />
                </span>
              </div>
              <div className="text-xl font-extrabold font-mono text-zinc-900">
                R$ {totalFaturamentoPrevisto.toFixed(2)}
              </div>
              <p className="text-[10px] text-teal-700 font-medium mt-1">
                {activeEnrollmentEntries.length} matrículas ({uniqueActiveStudentCount} alunos)
                {totalDescontosConcedidos > 0 ? ` · Orig: R$ ${totalFaturamentoIntegral.toFixed(2)}` : ''}
              </p>
            </div>
            <div className="mt-3 pt-2 border-t border-zinc-100 flex items-center justify-between text-[11px] text-teal-700 font-semibold">
              <span>Ver relação</span>
              <ChevronRight className="w-3.5 h-3.5" />
            </div>
          </button>

          {/* Balão 2: Recebidos (Em Dia) */}
          <button
            onClick={() => setActiveDrillDown(activeDrillDown === 'recebidos' ? null : 'recebidos')}
            className={`p-4 rounded-2xl border text-left transition-all shadow-2xs flex flex-col justify-between ${
              activeDrillDown === 'recebidos'
                ? 'bg-emerald-50 border-emerald-500 ring-2 ring-emerald-500/20'
                : 'bg-white border-zinc-200 hover:border-emerald-400 hover:bg-emerald-50/30'
            }`}
          >
            <div>
              <div className="flex items-center justify-between text-xs text-zinc-500 mb-1.5">
                <span className="font-semibold text-emerald-800">Recebidos</span>
                <span className="p-1 rounded-md bg-emerald-100 text-emerald-800">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                </span>
              </div>
              <div className="text-xl font-extrabold font-mono text-emerald-800">
                R$ {totalRecebidos.toFixed(2)}
              </div>
              <p className="text-[10px] text-emerald-700 font-medium mt-1">
                {alunosRecebidosPairs.length} quitados {totalDescontosConcedidos > 0 ? `· Desc: -R$ ${totalDescontosConcedidos.toFixed(2)}` : ''}
              </p>
            </div>
            <div className="mt-3 pt-2 border-t border-zinc-100 flex items-center justify-between text-[11px] text-emerald-700 font-semibold">
              <span>Ver quitados</span>
              <ChevronRight className="w-3.5 h-3.5" />
            </div>
          </button>

          {/* Balão 3: Ainda Pendentes */}
          <button
            onClick={() => setActiveDrillDown(activeDrillDown === 'pendentes' ? null : 'pendentes')}
            className={`p-4 rounded-2xl border text-left transition-all shadow-2xs flex flex-col justify-between ${
              activeDrillDown === 'pendentes'
                ? 'bg-rose-50 border-rose-500 ring-2 ring-rose-500/20'
                : 'bg-white border-zinc-200 hover:border-rose-400 hover:bg-rose-50/30'
            }`}
          >
            <div>
              <div className="flex items-center justify-between text-xs text-zinc-500 mb-1.5">
                <span className="font-semibold text-rose-800">Ainda Pendentes</span>
                <span className="p-1 rounded-md bg-rose-100 text-rose-800">
                  <AlertCircle className="w-3.5 h-3.5" />
                </span>
              </div>
              <div className="text-xl font-extrabold font-mono text-rose-700">
                R$ {totalPendentes.toFixed(2)}
              </div>
              <p className="text-[10px] text-rose-600 font-medium mt-1">
                {alunosPendentesPairs.length} em aberto
              </p>
            </div>
            <div className="mt-3 pt-2 border-t border-zinc-100 flex items-center justify-between text-[11px] text-rose-700 font-semibold">
              <span>Ver devedores</span>
              <ChevronRight className="w-3.5 h-3.5" />
            </div>
          </button>

          {/* Balão 4: Comissões dos Professores */}
          <button
            onClick={() => setActiveDrillDown(activeDrillDown === 'comissoes' ? null : 'comissoes')}
            className={`p-4 rounded-2xl border text-left transition-all shadow-2xs flex flex-col justify-between ${
              activeDrillDown === 'comissoes'
                ? 'bg-purple-50 border-purple-500 ring-2 ring-purple-500/20'
                : 'bg-white border-zinc-200 hover:border-purple-400 hover:bg-purple-50/30'
            }`}
          >
            <div>
              <div className="flex items-center justify-between text-xs text-zinc-500 mb-1.5">
                <span className="font-semibold text-purple-800">Comissões Total</span>
                <span className="p-1 rounded-md bg-purple-100 text-purple-800">
                  <GraduationCap className="w-3.5 h-3.5" />
                </span>
              </div>
              <div className="text-xl font-extrabold font-mono text-purple-900">
                R$ {totalComissoes.toFixed(2)}
              </div>
              <div className="flex items-center gap-1.5 mt-1">
                <span className={`px-1.5 py-0.5 rounded text-[9px] font-semibold ${
                  totalComissoesFechadas === instructors.length && instructors.length > 0
                    ? 'bg-purple-100 text-purple-800'
                    : 'bg-zinc-100 text-zinc-600'
                }`}>
                  {totalComissoesFechadas}/{instructors.length} Fechadas
                </span>
                <span className="text-[10px] text-purple-700 font-medium">
                  {instructors.length} profs
                </span>
              </div>
            </div>
            <div className="mt-3 pt-2 border-t border-zinc-100 flex items-center justify-between text-[11px] text-purple-700 font-semibold">
              <span>Ver comissões</span>
              <ChevronRight className="w-3.5 h-3.5" />
            </div>
          </button>

          {/* Balão 5: Contas a Pagar (Despesas) */}
          <button
            onClick={() => setActiveDrillDown(activeDrillDown === 'despesas' ? null : 'despesas')}
            className={`p-4 rounded-2xl border text-left transition-all shadow-2xs flex flex-col justify-between ${
              activeDrillDown === 'despesas'
                ? 'bg-amber-50 border-amber-500 ring-2 ring-amber-500/20'
                : 'bg-white border-zinc-200 hover:border-amber-400 hover:bg-amber-50/30'
            }`}
          >
            <div>
              <div className="flex items-center justify-between text-xs text-zinc-500 mb-1.5">
                <span className="font-semibold text-amber-900">Contas a Pagar</span>
                <span className="p-1 rounded-md bg-amber-100 text-amber-800">
                  <ArrowDownRight className="w-3.5 h-3.5" />
                </span>
              </div>
              <div className="text-xl font-extrabold font-mono text-amber-950">
                R$ {totalDespesasGeral.toFixed(2)}
              </div>
              <p className="text-[10px] text-amber-800 font-medium mt-1">
                R$ {totalDespesasPagas.toFixed(2)} pagas
              </p>
            </div>
            <div className="mt-3 pt-2 border-t border-zinc-100 flex items-center justify-between text-[11px] text-amber-800 font-semibold">
              <span>Ver despesas</span>
              <ChevronRight className="w-3.5 h-3.5" />
            </div>
          </button>

          {/* Balão 6: Ticket Médio do Mês */}
          <button
            onClick={() => setActiveDrillDown(activeDrillDown === 'ticket_medio' ? null : 'ticket_medio')}
            className={`p-4 rounded-2xl border text-left transition-all shadow-2xs flex flex-col justify-between ${
              activeDrillDown === 'ticket_medio'
                ? 'bg-sky-50 border-sky-500 ring-2 ring-sky-500/20'
                : 'bg-white border-zinc-200 hover:border-sky-400 hover:bg-sky-50/30'
            }`}
          >
            <div>
              <div className="flex items-center justify-between text-xs text-zinc-500 mb-1.5">
                <span className="font-semibold text-sky-900">Ticket Médio do Mês</span>
                <span className="p-1 rounded-md bg-sky-100 text-sky-800">
                  <BarChart3 className="w-3.5 h-3.5" />
                </span>
              </div>
              <div className="text-xl font-extrabold font-mono text-sky-950">
                R$ {ticketMedioPorAluno.toFixed(2)}
              </div>
              <p className="text-[10px] text-sky-800 font-medium mt-1">
                Por aluno · R$ {ticketMedioPorMatricula.toFixed(2)} / matrícula
              </p>
            </div>
            <div className="mt-3 pt-2 border-t border-zinc-100 flex items-center justify-between text-[11px] text-sky-800 font-semibold">
              <span>Ver composição</span>
              <ChevronRight className="w-3.5 h-3.5" />
            </div>
          </button>

          {/* Balão 7: Saldo Geral Líquido */}
          <div className="p-4 rounded-2xl border border-zinc-900 bg-zinc-950 text-white shadow-md flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between text-xs text-zinc-400 mb-1.5">
                <span className="font-semibold text-teal-300">Saldo Geral</span>
                <span className="p-1 rounded-md bg-zinc-800 text-teal-400">
                  <TrendingUp className="w-3.5 h-3.5" />
                </span>
              </div>
              <div className="text-xl font-extrabold font-mono text-teal-400">
                R$ {saldoGeralPrevisto.toFixed(2)}
              </div>
              <p className="text-[10px] text-zinc-400 mt-1">
                Margem: <span className="text-teal-300 font-bold">{margemOperacional}%</span>
              </p>
            </div>
            <div className="mt-3 pt-2 border-t border-zinc-800 flex items-center justify-between text-[10px] text-zinc-400">
              <span>Entradas - Saídas</span>
              <span className={`font-bold ${saldoGeralPrevisto >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                {saldoGeralPrevisto >= 0 ? 'Positivo' : 'Negativo'}
              </span>
            </div>
          </div>

        </div>
      </div>

      {/* PAINEL DE RELAÇÃO DETALHADA DOS DADOS (AO CLICAR NOS BALÕES) */}
      {activeDrillDown && (
        <div className="bg-white rounded-2xl border border-teal-500/50 shadow-md p-5 animate-in fade-in duration-200">
          
          <div className="flex items-center justify-between pb-3 mb-4 border-b border-zinc-100">
            <div>
              <h4 className="text-sm font-bold text-zinc-900 flex items-center gap-2">
                <FileText className="w-4 h-4 text-teal-700" />
                <span>
                  {activeDrillDown === 'faturamento' && 'Relação Detalhada: Faturamento Total Previsto'}
                  {activeDrillDown === 'recebidos' && 'Relação Detalhada: Mensalidades Efetivamente Recebidas'}
                  {activeDrillDown === 'pendentes' && 'Relação Detalhada: Mensalidades Ainda Pendentes (Cobrança)'}
                  {activeDrillDown === 'comissoes' && 'Relação Detalhada: Comissões Devidas aos Professores'}
                  {activeDrillDown === 'despesas' && 'Relação Detalhada: Contas a Pagar do Mês'}
                  {activeDrillDown === 'ticket_medio' && 'Composição do Ticket Médio do Mês'}
                </span>
              </h4>
              <p className="text-xs text-zinc-500">
                Dados consolidados para auditoria financeira imediata
              </p>
            </div>

            <div className="flex items-center gap-2">
              {onNavigateTab && (
                <button
                  onClick={() => {
                    if (activeDrillDown === 'despesas') onNavigateTab('financeiro-pagar');
                    else if (activeDrillDown === 'comissoes') onNavigateTab('financeiro-comissoes');
                    else onNavigateTab('financeiro-receber');
                  }}
                  className="px-3 py-1.5 text-xs font-semibold text-teal-700 hover:bg-teal-50 rounded-lg border border-teal-200"
                >
                  Abrir Tela Completa do Menu
                </button>
              )}
              <button
                onClick={() => setActiveDrillDown(null)}
                className="px-3 py-1.5 text-xs text-zinc-500 hover:bg-zinc-100 rounded-lg"
              >
                Fechar Detalhes
              </button>
            </div>
          </div>

          {/* Drill-down: Comissões */}
          {activeDrillDown === 'comissoes' && (
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead>
                  <tr className="bg-zinc-50 border-b border-zinc-200 text-zinc-600 font-semibold">
                    <th className="p-2.5">Professor / Fisioterapeuta</th>
                    <th className="p-2.5">Alunos Atendidos</th>
                    <th className="p-2.5">% Padrão</th>
                    <th className="p-2.5">Status do Mês</th>
                    <th className="p-2.5 text-right font-bold text-zinc-900">Valor no DRE</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-100">
                  {instructorCommissions.map(item => (
                    <tr key={item.instructor.id} className="hover:bg-zinc-50/50">
                      <td className="p-2.5">
                        <div className="font-bold text-zinc-900">{item.instructor.name}</div>
                        <div className="text-[10px] text-zinc-500 font-mono">
                          {item.instructor.councilNumber}
                        </div>
                      </td>
                      <td className="p-2.5">
                        <span className="inline-flex items-center gap-1.5 font-semibold text-teal-800 bg-teal-50/80 border border-teal-200/80 px-2.5 py-1 rounded-lg">
                          <Users className="w-3.5 h-3.5 text-teal-700" />
                          <span>{item.studentCount} alunos</span>
                        </span>
                      </td>
                      <td className="p-2.5 font-semibold text-purple-700">{item.commissionPercentage}%</td>
                      <td className="p-2.5">
                        <div className="flex flex-wrap items-center gap-1">
                          {item.isClosed ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-100 text-emerald-800 border border-emerald-200">
                              <Lock className="w-3 h-3 text-emerald-600" />
                              <span>Fechada {item.closedAt ? `(${new Date(item.closedAt).toLocaleDateString('pt-BR')})` : ''}</span>
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-amber-100 text-amber-800 border border-amber-200">
                              <Unlock className="w-3 h-3 text-amber-600" />
                              <span>Em Aberto</span>
                            </span>
                          )}
                          {item.hasManualOverrides && !item.isClosed && (
                            <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold bg-purple-100 text-purple-800 border border-purple-200">
                              Editado por aluno
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="p-2.5 text-right font-mono font-bold text-sm text-purple-900">
                        R$ {item.commissionValue.toFixed(2)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {/* Drill-down: Recebidos (com auditoria de desconto concedido e valor efetivo de entrada) */}
          {activeDrillDown === 'recebidos' && (
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead>
                  <tr className="bg-zinc-50 border-b border-zinc-200 text-zinc-600 font-semibold">
                    <th className="p-2.5">Aluno</th>
                    <th className="p-2.5">Modalidade</th>
                    <th className="p-2.5">Professor</th>
                    <th className="p-2.5">Valor Contrato (Integral)</th>
                    <th className="p-2.5">Desconto Comercial</th>
                    <th className="p-2.5 font-bold text-emerald-900">Valor Efetivo Recebido</th>
                    <th className="p-2.5">Data da Baixa</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-100">
                  {alunosRecebidosPairs.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="p-4 text-center text-zinc-400 italic">
                        Nenhuma mensalidade quitada no período.
                      </td>
                    </tr>
                  ) : (
                    alunosRecebidosPairs.map(({ student: st, enrollment, enrollmentId, billing }) => {
                      const fee = getEnrollmentOriginalFee(enrollment);
                      const paid = billing.effectivePaidAmount ?? getEnrollmentDiscountedFee(enrollment);
                      const discount = roundCurrency(Math.max(0, fee - paid));
                      const recPct = getEnrollmentRecurringDiscountPercent(enrollment);

                      return (
                        <tr key={`${st.id}::${enrollmentId}`} className="hover:bg-zinc-50/50">
                          <td className="p-2.5 font-bold text-zinc-900">{st.name}</td>
                          <td className="p-2.5 text-zinc-600">{enrollment.modalityName}</td>
                          <td className="p-2.5 font-medium">{formatEnrollmentInstructorsSummary(enrollment)}</td>
                          <td className="p-2.5 font-mono text-zinc-700">R$ {fee.toFixed(2)}</td>
                          <td className="p-2.5 font-mono">
                            {discount > 0 ? (
                              <span className="font-bold text-amber-800 bg-amber-50 px-2 py-0.5 rounded border border-amber-200/60">
                                - R$ {discount.toFixed(2)}{recPct > 0 ? ` (-${recPct}%)` : ''}
                              </span>
                            ) : (
                              <span className="text-zinc-400">Sem desconto</span>
                            )}
                          </td>
                          <td className="p-2.5 font-mono font-extrabold text-sm text-emerald-800">
                            R$ {paid.toFixed(2)}
                          </td>
                          <td className="p-2.5 text-zinc-500 font-mono">
                            <div>
                              {billing.paymentDate ? billing.paymentDate.split('-').reverse().join('/') : 'Em dia'}
                            </div>
                            {billing.paymentMethod && (
                              <span className="inline-block mt-0.5 px-1.5 py-0.5 rounded text-[10px] font-sans font-semibold bg-teal-50 text-teal-800 border border-teal-200/70">
                                {billing.paymentMethod}
                              </span>
                            )}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          )}

          {/* Drill-down: Faturamento Total ou Pendentes */}
          {(activeDrillDown === 'faturamento' || activeDrillDown === 'pendentes') && (
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead>
                  <tr className="bg-zinc-50 border-b border-zinc-200 text-zinc-600 font-semibold">
                    <th className="p-2.5">Aluno</th>
                    <th className="p-2.5">Modalidade</th>
                    <th className="p-2.5">Professor</th>
                    <th className="p-2.5">Dia Venc.</th>
                    <th className="p-2.5">Status</th>
                    <th className="p-2.5 font-bold text-zinc-900">Valor Mensal</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-100">
                  {(activeDrillDown === 'pendentes' ? alunosPendentesPairs : activeEnrollmentEntries).map(({ student: st, enrollment, enrollmentId, billing }) => {
                    const originalFee = getEnrollmentOriginalFee(enrollment);
                    const isPaidRow = billing.status === 'pago';
                    const displayFee = isPaidRow
                      ? (billing.effectivePaidAmount ?? getEnrollmentDiscountedFee(enrollment))
                      : getEnrollmentDiscountedFee(enrollment);
                    const hasRecDiscount = hasEnrollmentRecurringDiscount(enrollment);
                    const recPct = getEnrollmentRecurringDiscountPercent(enrollment);

                    return (
                      <tr key={`${st.id}::${enrollmentId}`} className="hover:bg-zinc-50/50">
                        <td className="p-2.5 font-bold text-zinc-900">{st.name}</td>
                        <td className="p-2.5 text-zinc-600">{enrollment.modalityName}</td>
                        <td className="p-2.5">{formatEnrollmentInstructorsSummary(enrollment)}</td>
                        <td className="p-2.5 font-mono">Dia {enrollment.dueDay}</td>
                        <td className="p-2.5">
                          <span className={`px-2 py-0.5 rounded text-[10px] font-semibold ${
                            billing?.status === 'vencido'
                              ? 'bg-rose-100 text-rose-800'
                              : billing?.status === 'a_vencer'
                              ? 'bg-amber-100 text-amber-800'
                              : 'bg-emerald-100 text-emerald-800'
                          }`}>
                            {billing?.status === 'vencido'
                              ? 'Vencido / Atrasado'
                              : billing?.status === 'a_vencer'
                              ? 'A Vencer (No Prazo)'
                              : 'Recebido'}
                          </span>
                        </td>
                        <td className="p-2.5 font-mono">
                          <div className="font-bold text-zinc-900">
                            R$ {displayFee.toFixed(2)}
                          </div>
                          {(hasRecDiscount || displayFee < originalFee) && (
                            <div className="text-[10px] text-zinc-500 flex items-center gap-1">
                              <span className="line-through">R$ {originalFee.toFixed(2)}</span>
                              {hasRecDiscount && (
                                <span className="px-1 rounded bg-amber-100 text-amber-800 font-bold font-sans">
                                  -{recPct}%
                                </span>
                              )}
                            </div>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}

          {/* Drill-down: Despesas */}
          {activeDrillDown === 'despesas' && (
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead>
                  <tr className="bg-zinc-50 border-b border-zinc-200 text-zinc-600 font-semibold">
                    <th className="p-2.5">Descrição</th>
                    <th className="p-2.5">Categoria / Centro de Custo</th>
                    <th className="p-2.5">Tipo</th>
                    <th className="p-2.5">Vencimento</th>
                    <th className="p-2.5">Status</th>
                    <th className="p-2.5 font-bold text-zinc-900">Valor</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-100">
                  {monthExpensePairs.map(({ expense: exp, evalStatus }) => (
                    <tr key={exp.id} className="hover:bg-zinc-50/50">
                      <td className="p-2.5 font-bold text-zinc-900">{exp.description}</td>
                      <td className="p-2.5">{exp.categoryName || 'Geral'}</td>
                      <td className="p-2.5 capitalize">{exp.type}</td>
                      <td className="p-2.5 font-mono">{evalStatus.dueDateIso.split('-').reverse().join('/')}</td>
                      <td className="p-2.5">
                        <span className={`px-2 py-0.5 rounded text-[10px] font-semibold ${
                          evalStatus.isPaid ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'
                        }`}>
                          {evalStatus.isPaid ? 'Pago' : 'Pendente'}
                        </span>
                      </td>
                      <td className="p-2.5 font-mono font-bold text-zinc-900">
                        R$ {exp.amount.toFixed(2)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {/* Drill-down: Ticket Médio do Mês */}
          {activeDrillDown === 'ticket_medio' && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="p-3.5 rounded-xl bg-sky-50 border border-sky-200">
                  <span className="text-[10px] uppercase font-bold text-sky-800 block">
                    Ticket Médio por Aluno Ativo
                  </span>
                  <div className="text-lg font-extrabold font-mono text-sky-950 mt-0.5">
                    R$ {ticketMedioPorAluno.toFixed(2)}
                  </div>
                  <span className="text-[10px] text-sky-700">
                    R$ {totalFaturamentoPrevisto.toFixed(2)} ÷ {uniqueActiveStudentCount} aluno(s)
                  </span>
                </div>

                <div className="p-3.5 rounded-xl bg-teal-50 border border-teal-200">
                  <span className="text-[10px] uppercase font-bold text-teal-800 block">
                    Ticket Médio por Matrícula
                  </span>
                  <div className="text-lg font-extrabold font-mono text-teal-950 mt-0.5">
                    R$ {ticketMedioPorMatricula.toFixed(2)}
                  </div>
                  <span className="text-[10px] text-teal-700">
                    R$ {totalFaturamentoPrevisto.toFixed(2)} ÷ {activeEnrollmentEntries.length} matrícula(s)
                  </span>
                </div>

                <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200">
                  <span className="text-[10px] uppercase font-bold text-emerald-800 block">
                    Ticket Médio Recebido (Caixa)
                  </span>
                  <div className="text-lg font-extrabold font-mono text-emerald-950 mt-0.5">
                    R$ {ticketMedioRecebidoPorAluno.toFixed(2)}
                  </div>
                  <span className="text-[10px] text-emerald-700">
                    R$ {totalRecebidos.toFixed(2)} ÷ {uniquePaidStudentCount} aluno(s) quitado(s)
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                <div className="border border-zinc-200 rounded-xl overflow-hidden">
                  <div className="px-3 py-2 bg-zinc-50 border-b border-zinc-200 font-bold text-xs text-zinc-800">
                    Média por Modalidade ({ticketMedioModalityBreakdown.length})
                  </div>
                  <table className="w-full text-xs text-left">
                    <thead>
                      <tr className="bg-zinc-50/70 border-b border-zinc-200 text-zinc-600 font-semibold">
                        <th className="p-2.5">Modalidade</th>
                        <th className="p-2.5 text-center">Matrículas</th>
                        <th className="p-2.5 text-right">Receita</th>
                        <th className="p-2.5 text-right font-bold text-sky-900">Média</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-zinc-100">
                      {ticketMedioModalityBreakdown.length === 0 ? (
                        <tr>
                          <td colSpan={4} className="p-4 text-center text-zinc-400 italic">
                            Nenhuma matrícula ativa na competência.
                          </td>
                        </tr>
                      ) : (
                        ticketMedioModalityBreakdown.map((item) => {
                          const avg = item.count > 0 ? roundCurrency(item.totalRevenue / item.count) : 0;
                          return (
                            <tr key={item.modalityName} className="hover:bg-zinc-50/50">
                              <td className="p-2.5 font-semibold text-zinc-900">{item.modalityName}</td>
                              <td className="p-2.5 text-center font-mono text-zinc-600">{item.count}</td>
                              <td className="p-2.5 text-right font-mono text-zinc-700">R$ {item.totalRevenue.toFixed(2)}</td>
                              <td className="p-2.5 text-right font-mono font-bold text-sky-900">R$ {avg.toFixed(2)}</td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                  </table>
                </div>

                <div className="border border-zinc-200 rounded-xl overflow-hidden">
                  <div className="px-3 py-2 bg-zinc-50 border-b border-zinc-200 font-bold text-xs text-zinc-800">
                    Receita Consolidada por Aluno ({ticketMedioStudentBreakdown.length})
                  </div>
                  <div className="max-h-64 overflow-y-auto">
                    <table className="w-full text-xs text-left">
                      <thead>
                        <tr className="bg-zinc-50/70 border-b border-zinc-200 text-zinc-600 font-semibold">
                          <th className="p-2.5">Aluno</th>
                          <th className="p-2.5">Modalidades</th>
                          <th className="p-2.5 text-right font-bold text-zinc-900">Total Mensal</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-zinc-100">
                        {ticketMedioStudentBreakdown.length === 0 ? (
                          <tr>
                            <td colSpan={3} className="p-4 text-center text-zinc-400 italic">
                              Nenhum aluno ativo na competência.
                            </td>
                          </tr>
                        ) : (
                          ticketMedioStudentBreakdown.map((st) => (
                            <tr key={st.studentId} className="hover:bg-zinc-50/50">
                              <td className="p-2.5 font-bold text-zinc-900">{st.studentName}</td>
                              <td className="p-2.5 text-zinc-600">{st.modalities.join(' + ')}</td>
                              <td className="p-2.5 text-right font-mono font-bold text-zinc-900">
                                R$ {st.totalAmount.toFixed(2)}
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            </div>
          )}

        </div>
      )}

      {/* ESTRUTURA FORMAL DE DEMONSTRAÇÃO DO RESULTADO (RELATÓRIO DRE) */}
      <div className="bg-white rounded-2xl border border-zinc-200 shadow-2xs overflow-hidden">
        
        <div className="p-5 border-b border-zinc-100 bg-zinc-50/60 flex items-center justify-between">
          <div>
            <h3 className="text-sm font-bold text-zinc-900">
              Demonstrativo de Resultado do Exercício (Visão Contábil / Gerencial)
            </h3>
            <p className="text-xs text-zinc-500">
              Competência apurada com base nas receitas contratuais e custos operacionais
            </p>
          </div>
          <span className="text-xs font-mono bg-zinc-200/80 px-2.5 py-1 rounded-lg text-zinc-700">
            {periodBounds.monthName} de {selectedYear} · {periodBounds.rangeLabel}
          </span>
        </div>

        <div className="p-5 space-y-4 text-xs font-mono">
          
          {/* 1. Receita Operacional Bruta */}
          <div className="space-y-1.5 pb-3 border-b border-zinc-100">
            <div className="flex justify-between items-center text-sm font-bold text-zinc-900 font-sans">
              <span className="flex items-center gap-2">
                <span className="w-2 h-2 rounded-full bg-teal-600" />
                <span>1. RECEITA OPERACIONAL PREVISTA (LÍQUIDA DE DESCONTOS)</span>
              </span>
              <span>R$ {totalFaturamentoPrevisto.toFixed(2)}</span>
            </div>
            {totalDescontosConcedidos > 0 && (
              <>
                <div className="flex justify-between items-center text-zinc-500 pl-4 text-xs">
                  <span>(=) Valor Integral das Modalidades (Base de Comissão)</span>
                  <span className="font-medium">R$ {totalFaturamentoIntegral.toFixed(2)}</span>
                </div>
                <div className="flex justify-between items-center text-zinc-400 pl-4 text-[11px]">
                  <span>(-) Descontos Aplicados (Matrícula / Baixa)</span>
                  <span className="text-amber-700 font-medium">(-) R$ {totalDescontosConcedidos.toFixed(2)}</span>
                </div>
              </>
            )}
            <div className="flex justify-between items-center text-zinc-500 pl-4 text-xs">
              <span>(+) Mensalidades em Dia / Efetivamente Recebidas (Caixa)</span>
              <span className="text-emerald-700 font-bold">R$ {totalRecebidos.toFixed(2)}</span>
            </div>
            <div className="flex justify-between items-center text-zinc-500 pl-4 text-xs">
              <span>(+) Mensalidades a Receber / Pendentes</span>
              <span className="text-rose-700">R$ {totalPendentes.toFixed(2)}</span>
            </div>
          </div>

          {/* 2. Custos com Profissionais (Comissões) */}
          <div className="space-y-1.5 pb-3 border-b border-zinc-100">
            <div className="flex justify-between items-center text-sm font-bold text-purple-900 font-sans">
              <span className="flex items-center gap-2">
                <span className="w-2 h-2 rounded-full bg-purple-600" />
                <span>2. DEDUÇÕES / COMISSÕES DOS PROFESSORES</span>
              </span>
              <span className="text-purple-900">(-) R$ {totalComissoes.toFixed(2)}</span>
            </div>
            {instructorCommissions.map(c => (
              <div key={c.instructor.id} className="flex justify-between items-center text-zinc-500 pl-4 text-xs">
                <span>
                  (-) {c.instructor.name} ({c.commissionPercentage}% sobre R$ {c.revenueGenerated.toFixed(2)}
                  {c.hasManualOverrides ? ' · Ajustado por aluno' : ''}
                  {c.isClosed ? ' · Fechado' : ''})
                </span>
                <span>R$ {c.commissionValue.toFixed(2)}</span>
              </div>
            ))}
          </div>

          {/* 3. Despesas Operacionais (Contas a Pagar) */}
          <div className="space-y-1.5 pb-3 border-b border-zinc-100">
            <div className="flex justify-between items-center text-sm font-bold text-amber-950 font-sans">
              <span className="flex items-center gap-2">
                <span className="w-2 h-2 rounded-full bg-amber-600" />
                <span>3. DESPESAS OPERACIONAIS E ADMINISTRATIVAS</span>
              </span>
              <span className="text-amber-900">(-) R$ {totalDespesasGeral.toFixed(2)}</span>
            </div>
            <div className="flex justify-between items-center text-zinc-500 pl-4 text-xs">
              <span>(-) Despesas Efetivamente Liquidadas / Pagas</span>
              <span>R$ {totalDespesasPagas.toFixed(2)}</span>
            </div>
            <div className="flex justify-between items-center text-zinc-500 pl-4 text-xs">
              <span>(-) Despesas Provisionadas a Pagar</span>
              <span>R$ {totalDespesasPendentes.toFixed(2)}</span>
            </div>
          </div>

          {/* 4. Resultado Líquido Final */}
          <div className="pt-2">
            <div className="flex justify-between items-center p-4 bg-zinc-950 text-white rounded-xl text-base font-bold font-sans shadow-xs">
              <div className="flex items-center gap-3">
                <div className="w-8 h-8 rounded-lg bg-teal-500/20 text-teal-400 flex items-center justify-center font-mono">
                  =
                </div>
                <div>
                  <span className="block leading-tight">RESULTADO LÍQUIDO DO PERÍODO (SALDO GERAL)</span>
                  <span className="text-xs text-zinc-400 font-normal">
                    Faturamento Líquido após Comissões e Contas a Pagar
                  </span>
                </div>
              </div>

              <div className="text-right">
                <div className="text-xl text-teal-400 font-mono">
                  R$ {saldoGeralPrevisto.toFixed(2)}
                </div>
                <div className="text-[11px] text-zinc-400">
                  Margem: <span className="text-white font-bold">{margemOperacional}%</span>
                </div>
              </div>
            </div>

            {/* Indicador Gerencial: Ticket Médio no Demonstrativo Formal */}
            <div className="mt-3 grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-3 border-t border-zinc-100 font-sans">
              <div className="px-3.5 py-2.5 rounded-xl bg-sky-50/80 border border-sky-200/80 flex items-center justify-between">
                <span className="text-[11px] font-semibold text-sky-900">
                  Ticket Médio / Aluno ({uniqueActiveStudentCount})
                </span>
                <span className="font-mono font-bold text-xs text-sky-950">
                  R$ {ticketMedioPorAluno.toFixed(2)}
                </span>
              </div>
              <div className="px-3.5 py-2.5 rounded-xl bg-zinc-50 border border-zinc-200 flex items-center justify-between">
                <span className="text-[11px] font-semibold text-zinc-700">
                  Ticket Médio / Matrícula ({activeEnrollmentEntries.length})
                </span>
                <span className="font-mono font-bold text-xs text-zinc-900">
                  R$ {ticketMedioPorMatricula.toFixed(2)}
                </span>
              </div>
              <div className="px-3.5 py-2.5 rounded-xl bg-emerald-50/70 border border-emerald-200/80 flex items-center justify-between">
                <span className="text-[11px] font-semibold text-emerald-900">
                  Ticket Médio Recebido ({uniquePaidStudentCount})
                </span>
                <span className="font-mono font-bold text-xs text-emerald-950">
                  R$ {ticketMedioRecebidoPorAluno.toFixed(2)}
                </span>
              </div>
            </div>
          </div>

        </div>

      </div>

    </div>
  );
};
