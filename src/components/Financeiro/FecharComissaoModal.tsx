import React, { useState, useMemo } from 'react';
import { 
  X, 
  CheckCircle2, 
  Calendar, 
  DollarSign, 
  FileSpreadsheet, 
  Lock, 
  Unlock, 
  Users, 
  Sparkles,
  AlertCircle,
  GraduationCap,
  ArrowRight,
  ShieldCheck,
  FileText,
  FileDown,
  Search,
  Edit3
} from 'lucide-react';
import { 
  Instructor, 
  Student, 
  AgendaClassSession, 
  Modality, 
  MonthlyCommissionClosing,
  CommissionOverridesMap,
  CompanyData
} from '../../types/studio';
import { calculateInstructorCommission } from '../../utils/commissionCalculator';
import {
  buildIndividualCommissionPdfPayload,
  exportIndividualCommissionPdf,
} from '../../utils/commissionPdfReport';
import {
  getMonthCalendarBounds,
  getSelectableYears,
  MONTHS_PT_BR,
} from '../../utils/financialPeriod';

interface FecharComissaoModalProps {
  isOpen: boolean;
  onClose: () => void;
  instructors: Instructor[];
  students: Student[];
  agendaSessions: AgendaClassSession[];
  modalities: Modality[];
  commissionClosings: MonthlyCommissionClosing[];
  commissionOverrides?: CommissionOverridesMap;
  onSaveClosing: (closing: MonthlyCommissionClosing) => void;
  onReopenClosing: (closingId: string) => void;
  preselectedInstructorId?: string;
  initialMonth?: number;
  initialYear?: number;
  companyData?: Partial<CompanyData>;
  onOpenEditStudents?: (instructorId: string) => void;
}

export const FecharComissaoModal: React.FC<FecharComissaoModalProps> = ({
  isOpen,
  onClose,
  instructors,
  students,
  agendaSessions,
  modalities,
  commissionClosings,
  commissionOverrides = {},
  onSaveClosing,
  onReopenClosing,
  preselectedInstructorId,
  initialMonth,
  initialYear,
  companyData,
  onOpenEditStudents,
}) => {
  const currentDate = new Date();
  const [selectedMonth, setSelectedMonth] = useState<number>(initialMonth || currentDate.getMonth() + 1);
  const [selectedYear, setSelectedYear] = useState<number>(initialYear || currentDate.getFullYear());
  const [selectedInstructorId, setSelectedInstructorId] = useState<string>(
    preselectedInstructorId || instructors[0]?.id || ''
  );
  const [activeView, setActiveView] = useState<'painel' | 'relatorio'>('painel');
  const [studentSearch, setStudentSearch] = useState<string>('');

  const periodBounds = getMonthCalendarBounds(selectedMonth, selectedYear);
  const selectableYears = getSelectableYears(currentDate);

  const currentInstructor = instructors.find(i => i.id === selectedInstructorId) || instructors[0];

  // Verifica se já existe fechamento gravado para este professor nesta competência
  const existingClosing = useMemo(() => {
    return commissionClosings.find(
      c => c.instructorId === selectedInstructorId && c.month === selectedMonth && c.year === selectedYear
    );
  }, [commissionClosings, selectedInstructorId, selectedMonth, selectedYear]);

  // Se já fechado, usa o snapshot histórico; se aberto, calcula em tempo real respeitando ajustes manuais por aluno
  const calculationData = useMemo(() => {
    if (!currentInstructor) {
      return {
        isClosed: false,
        closingId: '',
        closedAt: '',
        commissionPercentage: 40,
        attendedStudents: [],
        totalMonthlyCommission: 0,
        totalSingleClassesCommission: 0,
        totalReplacementCommission: 0,
        totalFinalCommission: 0,
      };
    }

    return calculateInstructorCommission({
      instructor: currentInstructor,
      month: selectedMonth,
      year: selectedYear,
      students,
      agendaSessions,
      modalities,
      commissionClosings,
      commissionOverrides,
    });
  }, [
    currentInstructor,
    students,
    agendaSessions,
    modalities,
    commissionClosings,
    commissionOverrides,
    selectedMonth,
    selectedYear,
  ]);

  const filteredAttendedStudents = useMemo(() => {
    const term = studentSearch.trim().toLowerCase();
    if (!term) return calculationData.attendedStudents;
    return calculationData.attendedStudents.filter(
      item =>
        item.studentName.toLowerCase().includes(term) ||
        item.modalityName.toLowerCase().includes(term) ||
        item.details.toLowerCase().includes(term) ||
        (item.date && item.date.toLowerCase().includes(term))
    );
  }, [calculationData.attendedStudents, studentSearch]);

  if (!isOpen || !currentInstructor) return null;

  const handleExecuteClosing = () => {
    if (!currentInstructor) return;

    const newClosing: MonthlyCommissionClosing = {
      id: `comm-${currentInstructor.id}-${selectedMonth}-${selectedYear}-${Date.now()}`,
      instructorId: currentInstructor.id,
      instructorName: currentInstructor.name,
      instructorCouncil: currentInstructor.councilNumber,
      month: selectedMonth,
      year: selectedYear,
      closedAt: new Date().toISOString(),
      status: 'fechado',
      commissionPercentage: calculationData.commissionPercentage,
      totalMonthlyCommission: calculationData.totalMonthlyCommission,
      totalSingleClassesCommission: calculationData.totalSingleClassesCommission,
      totalReplacementCommission: calculationData.totalReplacementCommission,
      totalFinalCommission: calculationData.totalFinalCommission,
      attendedStudents: calculationData.attendedStudents,
      notes: `Fechamento de comissões de ${periodBounds.monthName}/${selectedYear} (${periodBounds.rangeLabel}).`,
    };

    onSaveClosing(newClosing);
    setActiveView('relatorio');
  };

  const handleExecuteReopen = () => {
    if (existingClosing) {
      if (confirm(`Deseja realmente reabrir a comissão de ${currentInstructor.name} para a competência ${selectedMonth}/${selectedYear}? Os valores serão recalculados.`)) {
        onReopenClosing(existingClosing.id);
      }
    }
  };

  const handleExportCSV = () => {
    const monthName = periodBounds.monthName;
    const rows = [
      ['STUDIO ANA PAULA RODRIGUES - DEMONSTRATIVO DE COMISSÃO DO PROFESSOR'],
      [`Professor(a): ${currentInstructor.name} (${currentInstructor.councilNumber})`],
      [`Competência: ${monthName} / ${selectedYear} (${periodBounds.rangeLabel})`],
      [`Percentual Contratual: ${calculationData.commissionPercentage}%`],
      [`Data de Emissão: ${new Date().toLocaleDateString('pt-BR')}`],
      ['Status:', calculationData.isClosed ? 'COMISSÃO FECHADA E HOMOLOGADA' : 'PRÉVIA / PENDENTE DE FECHAMENTO'],
      [''],
      ['ALUNO ATENDIDO', 'TIPO DE ATENDIMENTO', 'DETALHES / REGRA', 'VALOR DA COMISSÃO (R$)'],
      ...calculationData.attendedStudents.map(item => [
        item.studentName,
        item.type === 'mensalidade'
          ? 'Matrícula Regular'
          : item.type === 'reposicao'
          ? 'Aula de Reposição'
          : item.type === 'reposicao_desconto'
          ? 'Desconto Reposição (Rateio)'
          : 'Aula Avulsa',
        item.details + (item.date ? ` (${item.date})` : ''),
        item.commissionAmount.toFixed(2)
      ]),
      [''],
      ['RESUMO FINANCEIRO DA COMISSÃO'],
      ['Total de Comissões de Mensalidades (R$):', calculationData.totalMonthlyCommission.toFixed(2)],
      ['Total de Aulas Avulsas (R$):', calculationData.totalSingleClassesCommission.toFixed(2)],
      ['Saldo de Reposições / Rateio (R$):', calculationData.totalReplacementCommission.toFixed(2)],
      ['VALOR TOTAL LÍQUIDO A PAGAR AO PROFESSOR (R$):', calculationData.totalFinalCommission.toFixed(2)],
    ];

    const csvContent = "data:text/csv;charset=utf-8,\uFEFF" + rows.map(e => e.map(item => `"${item}"`).join(";")).join("\n");
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement("a");
    link.setAttribute("href", encodedUri);
    link.setAttribute("download", `Comissao_${currentInstructor.name.replace(/\s+/g, '_')}_${selectedMonth}_${selectedYear}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const handleExportIndividualPdf = () => {
    const payload = buildIndividualCommissionPdfPayload({
      instructor: currentInstructor,
      month: selectedMonth,
      year: selectedYear,
      calc: calculationData,
    });
    exportIndividualCommissionPdf(payload, companyData);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4 overflow-y-auto">
      <div className="bg-white rounded-3xl border border-zinc-200 shadow-2xl max-w-4xl w-full p-6 sm:p-8 animate-in fade-in zoom-in-95 duration-150 my-auto text-xs max-h-[92vh] flex flex-col">
        
        {/* Header do Modal */}
        <div className="flex items-center justify-between pb-4 border-b border-zinc-100 shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-zinc-950 text-teal-400 flex items-center justify-center shadow-xs">
              <GraduationCap className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-base sm:text-lg font-bold text-zinc-900">
                  Fechamento de Comissão Mensal do Professor
                </h3>
                {calculationData.isClosed ? (
                  <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-200 flex items-center gap-1">
                    <Lock className="w-3 h-3" />
                    <span>Fechada</span>
                  </span>
                ) : (
                  <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-900 border border-amber-200 flex items-center gap-1">
                    <Unlock className="w-3 h-3" />
                    <span>Pendente</span>
                  </span>
                )}
              </div>
              <p className="text-zinc-500 text-xs">
                Apure os alunos atendidos, comissões, reposições e emita o demonstrativo individual do profissional
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={onClose}
              className="p-1.5 text-zinc-400 hover:text-zinc-700 hover:bg-zinc-100 rounded-xl transition-colors"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Barra de Filtro de Competência e Professor */}
        <div className="p-3.5 bg-zinc-50 rounded-2xl border border-zinc-200/80 my-4 flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3 flex-wrap">
            
            {/* Seleção de Professor */}
            <div>
              <label className="text-[10px] uppercase font-bold text-zinc-500 block mb-1">
                Professor / Instrutor
              </label>
              <select
                value={selectedInstructorId}
                onChange={(e) => {
                  setSelectedInstructorId(e.target.value);
                  setStudentSearch('');
                }}
                className="bg-white border border-zinc-300 rounded-xl px-3 py-1.5 text-xs font-bold text-zinc-800 focus:outline-none focus:ring-1 focus:ring-teal-600"
              >
                {instructors.map(inst => (
                  <option key={inst.id} value={inst.id}>
                    {inst.name} ({inst.councilNumber}) - {inst.commissionPercentage}%
                  </option>
                ))}
              </select>
            </div>

            {/* Seleção de Competência (Mês / Ano) */}
            <div>
              <label className="text-[10px] uppercase font-bold text-zinc-500 block mb-1">
                Competência (Mês / Ano)
              </label>
              <div className="flex items-center gap-1.5 bg-white border border-zinc-300 rounded-xl px-2 py-1">
                <Calendar className="w-3.5 h-3.5 text-zinc-400 ml-1" />
                <select
                  value={selectedMonth}
                  onChange={(e) => setSelectedMonth(parseInt(e.target.value, 10))}
                  className="bg-transparent font-semibold text-zinc-800 text-xs focus:outline-none"
                >
                  {MONTHS_PT_BR.map(m => (
                    <option key={m.num} value={m.num}>{m.name}</option>
                  ))}
                </select>
                <select
                  value={selectedYear}
                  onChange={(e) => setSelectedYear(parseInt(e.target.value, 10))}
                  className="bg-transparent font-semibold text-zinc-800 text-xs focus:outline-none border-l border-zinc-200 pl-1.5"
                >
                  {selectableYears.map(yr => (
                    <option key={yr} value={yr}>{yr}</option>
                  ))}
                </select>
                <span className="hidden sm:inline text-[10px] font-mono text-teal-800 bg-teal-50 border border-teal-200 px-2 py-0.5 rounded-lg ml-1">
                  {periodBounds.rangeLabel}
                </span>
              </div>
            </div>

          </div>

          {/* Abas: Painel de Apuração vs Relatório Formatado */}
          <div className="flex items-center gap-1.5 bg-zinc-200/70 p-1 rounded-xl">
            <button
              type="button"
              onClick={() => setActiveView('painel')}
              className={`px-3 py-1.5 rounded-lg font-semibold transition-colors ${
                activeView === 'painel'
                  ? 'bg-white text-zinc-900 shadow-2xs'
                  : 'text-zinc-600 hover:text-zinc-900'
              }`}
            >
              Painel de Fechamento
            </button>
            <button
              type="button"
              onClick={() => setActiveView('relatorio')}
              className={`px-3 py-1.5 rounded-lg font-semibold flex items-center gap-1 transition-colors ${
                activeView === 'relatorio'
                  ? 'bg-white text-teal-900 shadow-2xs font-bold'
                  : 'text-zinc-600 hover:text-zinc-900'
              }`}
            >
              <FileText className="w-3.5 h-3.5 text-teal-700" />
              <span>Relatório Individual</span>
            </button>
          </div>
        </div>

        {/* CONTEÚDO PRINCIPAL (Scrollable) */}
        <div className="flex-1 overflow-y-auto space-y-4 pr-1">

          {activeView === 'painel' ? (
            <>
              {/* Cards de Resumo da Comissão do Mês */}
              <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                <div className="p-3.5 rounded-2xl bg-zinc-50 border border-zinc-200">
                  <span className="text-[10px] uppercase font-bold text-zinc-500 block">
                    Alunos Atendidos
                  </span>
                  <div className="text-xl font-extrabold text-zinc-900 font-mono mt-0.5">
                    {calculationData.attendedStudents.length}
                  </div>
                  <span className="text-[10px] text-zinc-400">
                    Na competência selecionada
                  </span>
                </div>

                <div className="p-3.5 rounded-2xl bg-teal-50 border border-teal-200">
                  <span className="text-[10px] uppercase font-bold text-teal-800 block">
                    Comissão Matrículas ({calculationData.commissionPercentage}%)
                  </span>
                  <div className="text-xl font-extrabold text-teal-950 font-mono mt-0.5">
                    R$ {calculationData.totalMonthlyCommission.toFixed(2)}
                  </div>
                  <span className="text-[10px] text-teal-700">
                    Apurado sobre os contratos ativos
                  </span>
                </div>

                {(() => {
                  const extraComm =
                    calculationData.totalReplacementCommission +
                    calculationData.totalSingleClassesCommission;
                  return (
                    <div className="p-3.5 rounded-2xl bg-purple-50 border border-purple-200">
                      <span className="text-[10px] uppercase font-bold text-purple-800 block">
                        Reposições & Avulsas
                      </span>
                      <div className={`text-xl font-extrabold font-mono mt-0.5 ${extraComm < 0 ? 'text-rose-700' : 'text-purple-950'}`}>
                        {extraComm < 0
                          ? `- R$ ${Math.abs(extraComm).toFixed(2)}`
                          : `R$ ${extraComm.toFixed(2)}`}
                      </div>
                      <span className="text-[10px] text-purple-700">
                        Créditos p/ substituição, descontos e avulsas
                      </span>
                    </div>
                  );
                })()}

                <div className="p-3.5 rounded-2xl bg-zinc-950 text-white border border-zinc-900 shadow-sm">
                  <span className="text-[10px] uppercase font-bold text-teal-400 block">
                    Total Líquido a Pagar
                  </span>
                  <div className="text-xl font-extrabold text-teal-400 font-mono mt-0.5">
                    R$ {calculationData.totalFinalCommission.toFixed(2)}
                  </div>
                  <span className="text-[10px] text-zinc-400">
                    {calculationData.isClosed ? 'Fechado para o DRE' : 'Prévia a fechar'}
                  </span>
                </div>
              </div>

              {/* Informação sobre a Regra de Ocultação do Valor Integral */}
              <div className="p-3 rounded-xl bg-teal-50/70 border border-teal-200/80 flex items-center justify-between text-teal-900">
                <div className="flex items-center gap-2">
                  <ShieldCheck className="w-4 h-4 text-teal-700 shrink-0" />
                  <span className="text-[11px] leading-tight">
                    <strong>Regra de Confidencialidade Ativada:</strong> O demonstrativo do professor apresenta <strong>exclusivamente os valores de comissão devidos</strong>, aulas avulsas e reposições, sem exibir os valores integrais das mensalidades pagas pelos alunos ao Studio.
                  </span>
                </div>
              </div>

              {/* Tabela de Alunos Atendidos com apenas valores de comissão */}
              <div className="bg-white rounded-2xl border border-zinc-200 overflow-hidden shadow-2xs">
                <div className="p-3.5 bg-zinc-100/70 border-b border-zinc-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                  <div>
                    <span className="font-bold text-zinc-800 block">
                      Relação de Alunos Atendidos ({calculationData.attendedStudents.length}) · Ordem Alfabética
                    </span>
                    <span className="text-[11px] text-zinc-500">
                      {studentSearch.trim()
                        ? `Exibindo ${filteredAttendedStudents.length} de ${calculationData.attendedStudents.length} atendimento(s)`
                        : 'Apenas comissões a repassar ao profissional'}
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <div className="relative">
                      <Search className="w-3.5 h-3.5 text-zinc-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        value={studentSearch}
                        onChange={(e) => setStudentSearch(e.target.value)}
                        placeholder="Buscar aluno..."
                        aria-label="Buscar aluno no fechamento de comissão"
                        className="w-full sm:w-56 pl-8 pr-7 py-1.5 bg-white border border-zinc-300 rounded-xl text-xs text-zinc-800 focus:outline-none focus:ring-1 focus:ring-teal-600"
                      />
                      {studentSearch && (
                        <button
                          type="button"
                          onClick={() => setStudentSearch('')}
                          aria-label="Limpar busca de aluno"
                          className="absolute right-2 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-zinc-700"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>

                    {!calculationData.isClosed && onOpenEditStudents && (
                      <button
                        type="button"
                        onClick={() => onOpenEditStudents(currentInstructor.id)}
                        className="px-2.5 py-1.5 rounded-xl bg-teal-50 hover:bg-teal-100 text-teal-900 border border-teal-300 font-semibold text-xs inline-flex items-center gap-1 transition-colors"
                        title="Abrir tela de edição manual de valores por aluno"
                      >
                        <Edit3 className="w-3.5 h-3.5 text-teal-700" />
                        <span>Editar Alunos</span>
                      </button>
                    )}
                  </div>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="bg-zinc-50 border-b border-zinc-200 text-zinc-600 font-semibold">
                        <th className="p-3">Aluno</th>
                        <th className="p-3">Modalidade / Tipo</th>
                        <th className="p-3">Detalhamento da Regra</th>
                        <th className="p-3 text-right font-bold text-zinc-900">Comissão Devida</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-zinc-100">
                      {calculationData.attendedStudents.length === 0 ? (
                        <tr>
                          <td colSpan={4} className="p-6 text-center text-zinc-400 italic">
                            Nenhum atendimento ou aluno vinculado a este professor no período selecionado.
                          </td>
                        </tr>
                      ) : filteredAttendedStudents.length === 0 ? (
                        <tr>
                          <td colSpan={4} className="p-6 text-center text-zinc-500">
                            <span className="italic">Nenhum aluno encontrado para "{studentSearch}".</span>{' '}
                            <button
                              type="button"
                              onClick={() => setStudentSearch('')}
                              className="text-teal-700 font-semibold hover:underline ml-1"
                            >
                              Limpar busca
                            </button>
                          </td>
                        </tr>
                      ) : (
                        filteredAttendedStudents.map((item, idx) => (
                          <tr key={`${item.studentId}-${idx}`} className="hover:bg-zinc-50/60">
                            <td className="p-3 font-bold text-zinc-900">
                              {item.studentName}
                            </td>
                            <td className="p-3">
                              <span className={`px-2 py-0.5 rounded text-[10px] font-semibold ${
                                item.type === 'mensalidade'
                                  ? 'bg-teal-50 text-teal-800 border border-teal-200/60'
                                  : item.type === 'reposicao'
                                  ? 'bg-purple-50 text-purple-800 border border-purple-200/60'
                                  : item.type === 'reposicao_desconto'
                                  ? 'bg-rose-50 text-rose-800 border border-rose-200/60'
                                  : 'bg-amber-50 text-amber-800 border border-amber-200/60'
                              }`}>
                                {item.modalityName}
                              </span>
                            </td>
                            <td className="p-3 text-zinc-600">
                              <span>{item.details}</span>
                              {item.date && (
                                <span className="block text-[10px] text-zinc-400 font-mono mt-0.5">
                                  {item.date}
                                </span>
                              )}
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
                    <tfoot className="bg-zinc-50 border-t border-zinc-200 font-bold">
                      <tr>
                        <td colSpan={3} className="p-3 text-right text-zinc-700">
                          Total Geral de Comissão:
                        </td>
                        <td className="p-3 text-right font-mono text-sm text-teal-900 font-extrabold">
                          R$ {calculationData.totalFinalCommission.toFixed(2)}
                        </td>
                      </tr>
                    </tfoot>
                  </table>
                </div>
              </div>
            </>
          ) : (
            /* RELATÓRIO INDIVIDUAL DO PROFESSOR (FORMATO IMPRESSÃO / AUDITORIA) */
            <div className="print-isolated-report bg-white border border-zinc-300 rounded-2xl p-6 sm:p-8 space-y-6 shadow-sm print:border-none print:shadow-none print:p-0">
              
              {/* Header do Relatório com Branding */}
              <div className="flex items-center justify-between border-b-2 border-zinc-900 pb-4">
                <div className="flex items-center gap-3">
                  <div className="w-12 h-12 rounded-2xl bg-zinc-950 text-teal-400 flex items-center justify-center font-bold text-lg font-mono">
                    AP
                  </div>
                  <div>
                    <h2 className="text-base sm:text-lg font-extrabold text-zinc-950 uppercase tracking-tight">
                      Studio Ana Paula Rodrigues
                    </h2>
                    <p className="text-[11px] text-zinc-600">
                      Pilates & Fisioterapia Integrada · Gestão Financeira Profissional
                    </p>
                  </div>
                </div>

                <div className="text-right font-mono text-[11px] text-zinc-600">
                  <span className="font-bold block text-zinc-900 text-xs uppercase">
                    Demonstrativo de Comissão
                  </span>
                  <span>Competência: {periodBounds.monthName} / {selectedYear}</span>
                  <span className="block text-[10px] text-zinc-500">Período: {periodBounds.rangeLabel}</span>
                </div>
              </div>

              {/* Dados do Professor */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 p-4 bg-zinc-50 rounded-xl border border-zinc-200 text-xs">
                <div>
                  <span className="text-[10px] uppercase font-bold text-zinc-400 block">Profissional</span>
                  <span className="font-bold text-zinc-900 text-sm">{currentInstructor.name}</span>
                </div>
                <div>
                  <span className="text-[10px] uppercase font-bold text-zinc-400 block">Registro Conselho</span>
                  <span className="font-mono text-zinc-800 font-semibold">{currentInstructor.councilNumber}</span>
                </div>
                <div>
                  <span className="text-[10px] uppercase font-bold text-zinc-400 block">Percentual Contratado</span>
                  <span className="font-mono text-teal-800 font-extrabold">{calculationData.commissionPercentage}%</span>
                </div>
                <div>
                  <span className="text-[10px] uppercase font-bold text-zinc-400 block">Status do Fechamento</span>
                  <span className={`font-bold inline-block px-2 py-0.5 rounded text-[10px] ${
                    calculationData.isClosed ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'
                  }`}>
                    {calculationData.isClosed ? 'Comissão Homologada / Fechada' : 'Prévia / Aberta'}
                  </span>
                </div>
              </div>

              {/* Tabela do Relatório - SEM VALORES INTEGRAIS (em ordem alfabética) */}
              <div>
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-2">
                  <h4 className="text-xs font-bold text-zinc-900 uppercase tracking-wider">
                    Detalhamento de Alunos Atendidos e Valores de Comissão
                  </h4>
                  <div className="print:hidden flex items-center gap-2">
                    <div className="relative">
                      <Search className="w-3.5 h-3.5 text-zinc-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        value={studentSearch}
                        onChange={(e) => setStudentSearch(e.target.value)}
                        placeholder="Buscar aluno..."
                        aria-label="Buscar aluno no relatório individual"
                        className="w-full sm:w-52 pl-8 pr-7 py-1 bg-zinc-50 border border-zinc-300 rounded-lg text-xs text-zinc-800 focus:bg-white focus:outline-none focus:ring-1 focus:ring-teal-600"
                      />
                      {studentSearch && (
                        <button
                          type="button"
                          onClick={() => setStudentSearch('')}
                          aria-label="Limpar busca de aluno"
                          className="absolute right-2 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-zinc-700"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                    {!calculationData.isClosed && onOpenEditStudents && (
                      <button
                        type="button"
                        onClick={() => onOpenEditStudents(currentInstructor.id)}
                        className="px-2.5 py-1 rounded-lg bg-teal-50 hover:bg-teal-100 text-teal-900 border border-teal-300 font-semibold text-xs inline-flex items-center gap-1 transition-colors"
                      >
                        <Edit3 className="w-3 h-3 text-teal-700" />
                        <span>Editar</span>
                      </button>
                    )}
                  </div>
                </div>
                
                <table className="w-full text-left text-xs border border-zinc-200 rounded-xl overflow-hidden">
                  <thead>
                    <tr className="bg-zinc-100 text-zinc-700 font-semibold border-b border-zinc-200">
                      <th className="p-2.5">#</th>
                      <th className="p-2.5">Nome do Aluno</th>
                      <th className="p-2.5">Tipo de Atendimento</th>
                      <th className="p-2.5">Descrição</th>
                      <th className="p-2.5 text-right font-bold text-zinc-900">Comissão (R$)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-100">
                    {filteredAttendedStudents.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="p-4 text-center text-zinc-500 italic">
                          {studentSearch.trim()
                            ? `Nenhum aluno encontrado para "${studentSearch}".`
                            : 'Nenhum atendimento registrado neste período.'}
                        </td>
                      </tr>
                    ) : (
                      filteredAttendedStudents.map((st, i) => (
                        <tr key={`${st.studentId}-${i}`} className="hover:bg-zinc-50/50">
                          <td className="p-2.5 text-zinc-400 font-mono text-[10px]">{i + 1}</td>
                          <td className="p-2.5 font-bold text-zinc-900">{st.studentName}</td>
                          <td className={`p-2.5 ${st.type === 'reposicao_desconto' ? 'text-rose-700 font-semibold' : 'text-zinc-700'}`}>
                            {st.modalityName}
                          </td>
                          <td className="p-2.5 text-zinc-600">
                            {st.details}
                            {st.date && <span className="block text-[10px] text-zinc-400 font-mono">{st.date}</span>}
                          </td>
                          <td className={`p-2.5 text-right font-mono font-bold ${st.commissionAmount < 0 ? 'text-rose-700' : 'text-zinc-900'}`}>
                            {st.commissionAmount < 0
                              ? `- R$ ${Math.abs(st.commissionAmount).toFixed(2)}`
                              : `R$ ${st.commissionAmount.toFixed(2)}`}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                  <tfoot className="bg-zinc-100/80 border-t border-zinc-200 font-bold text-zinc-900">
                    <tr>
                      <td colSpan={4} className="p-3 text-right">
                        VALOR LÍQUIDO A RECEBER PELO PROFISSIONAL:
                      </td>
                      <td className="p-3 text-right font-mono text-sm text-teal-900 font-extrabold">
                        R$ {calculationData.totalFinalCommission.toFixed(2)}
                      </td>
                    </tr>
                  </tfoot>
                </table>
              </div>

              {/* Assinaturas para Formalização */}
              <div className="pt-10 grid grid-cols-2 gap-8 text-center text-xs text-zinc-600">
                <div className="border-t border-zinc-300 pt-2">
                  <p className="font-bold text-zinc-900">{currentInstructor.name}</p>
                  <p className="text-[10px] text-zinc-500">Profissional / Fisioterapeuta ({currentInstructor.councilNumber})</p>
                </div>
                <div className="border-t border-zinc-300 pt-2">
                  <p className="font-bold text-zinc-900">Studio Ana Paula Rodrigues</p>
                  <p className="text-[10px] text-zinc-500">Direção Geral / Financeiro</p>
                </div>
              </div>

            </div>
          )}

        </div>

        {/* Footer com Botões de Ação */}
        <div className="pt-4 border-t border-zinc-100 flex items-center justify-between flex-wrap gap-2 shrink-0">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleExportIndividualPdf}
              className="px-3.5 py-2 bg-zinc-900 hover:bg-zinc-800 text-white rounded-xl font-semibold flex items-center gap-1.5 shadow-2xs transition-colors"
              title="Baixar relatório individual em PDF apenas deste professor"
            >
              <FileDown className="w-3.5 h-3.5 text-teal-400" />
              <span>Baixar PDF Individual</span>
            </button>

            <button
              type="button"
              onClick={handleExportCSV}
              className="px-3 py-2 bg-zinc-100 hover:bg-zinc-200 text-zinc-700 rounded-xl font-semibold flex items-center gap-1.5 transition-colors"
              title="Exportar planilha Excel (CSV)"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              <span>Exportar Excel</span>
            </button>
          </div>

          <div className="flex items-center gap-2">
            {calculationData.isClosed ? (
              <button
                type="button"
                onClick={handleExecuteReopen}
                className="px-3.5 py-2 border border-rose-300 bg-rose-50 hover:bg-rose-100 text-rose-800 rounded-xl font-semibold flex items-center gap-1.5 transition-colors"
                title="Reabrir a comissão para permitir recálculo"
              >
                <Unlock className="w-3.5 h-3.5" />
                <span>Reabrir Comissão</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={handleExecuteClosing}
                className="px-4 py-2 bg-teal-600 hover:bg-teal-500 text-white rounded-xl font-bold flex items-center gap-1.5 shadow-2xs transition-colors"
                title="Fechar e homologar a comissão mensal deste professor para compor o DRE"
              >
                <Lock className="w-3.5 h-3.5" />
                <span>Fechar Comissão Mensal</span>
              </button>
            )}

            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-zinc-600 hover:bg-zinc-100 rounded-xl font-medium"
            >
              Concluir / Fechar
            </button>
          </div>
        </div>

      </div>
    </div>
  );
};
