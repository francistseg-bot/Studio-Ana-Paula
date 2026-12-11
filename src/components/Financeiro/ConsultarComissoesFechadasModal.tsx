import React, { useMemo, useState } from 'react';
import {
  Calendar,
  CheckCircle2,
  Clock,
  DollarSign,
  FileDown,
  Lock,
  Search,
  X,
} from 'lucide-react';
import {
  CompanyData,
  Expense,
  Instructor,
  MonthlyCommissionClosing,
} from '../../types/studio';
import { compareCommissionItemsAlphabetically } from '../../utils/commissionCalculator';
import { getCommissionExpenseId } from '../../utils/commissionExpenseSync';
import { getEffectiveExpenseStatusForPeriod } from '../../utils/billingStatus';
import { getMonthCalendarBounds } from '../../utils/financialPeriod';
import {
  buildPdfPayloadFromClosing,
  exportIndividualCommissionPdf,
} from '../../utils/commissionPdfReport';

interface ConsultarComissoesFechadasModalProps {
  instructor: Instructor;
  currentMonthLabel: string;
  currentMonthForecast: number;
  closedPreviousCommissions: MonthlyCommissionClosing[];
  expenses?: Expense[];
  companyData?: Partial<CompanyData>;
  onClose: () => void;
}

const formatBRL = (value: number): string =>
  value.toLocaleString('pt-BR', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });

const formatIsoToPtBr = (dateStr?: string): string => {
  if (!dateStr) return '-';
  if (/^\d{4}-\d{2}-\d{2}/.test(dateStr)) {
    const [y, m, d] = dateStr.slice(0, 10).split('-');
    return `${d}/${m}/${y}`;
  }
  const parsed = new Date(dateStr);
  if (Number.isNaN(parsed.getTime())) return dateStr;
  return parsed.toLocaleDateString('pt-BR');
};

const formatItemTypeLabel = (
  type: 'mensalidade' | 'aula_avulsa' | 'reposicao' | 'reposicao_desconto'
): string => {
  if (type === 'mensalidade') return 'Matrícula Regular';
  if (type === 'reposicao') return 'Reposição';
  if (type === 'reposicao_desconto') return 'Desconto Reposição';
  return 'Aula Avulsa';
};

export const ConsultarComissoesFechadasModal: React.FC<
  ConsultarComissoesFechadasModalProps
> = ({
  instructor,
  currentMonthLabel,
  currentMonthForecast,
  closedPreviousCommissions,
  expenses = [],
  companyData,
  onClose,
}) => {
  const [selectedClosingId, setSelectedClosingId] = useState<string>(
    closedPreviousCommissions[0]?.id || ''
  );
  const [studentSearch, setStudentSearch] = useState('');

  const selectedClosing = useMemo(() => {
    if (closedPreviousCommissions.length === 0) return null;
    return (
      closedPreviousCommissions.find((c) => c.id === selectedClosingId) ||
      closedPreviousCommissions[0]
    );
  }, [closedPreviousCommissions, selectedClosingId]);

  const getPaymentStatusForClosing = (closing: MonthlyCommissionClosing) => {
    const expectedExpId = getCommissionExpenseId(
      closing.instructorId,
      closing.month,
      closing.year
    );
    const linkedExpense = expenses.find(
      (exp) => exp.id === expectedExpId || exp.commissionClosingId === closing.id
    );
    const effective = linkedExpense
      ? getEffectiveExpenseStatusForPeriod(
          linkedExpense,
          closing.month,
          closing.year,
          new Date()
        )
      : null;
    const isPaid = Boolean(effective?.isPaid || closing.status === 'pago');
    const paymentDate = effective?.paymentDate || linkedExpense?.paymentDate;
    return {
      isPaid,
      paymentDate,
      label: isPaid
        ? paymentDate
          ? `Pago em ${formatIsoToPtBr(paymentDate)}`
          : 'Pago'
        : 'Fechada (Aguardando pagamento)',
    };
  };

  const selectedRows = useMemo(() => {
    if (!selectedClosing) return [];
    const sorted = [...selectedClosing.attendedStudents].sort(
      compareCommissionItemsAlphabetically
    );
    if (!studentSearch.trim()) return sorted;
    const q = studentSearch.trim().toLowerCase();
    return sorted.filter(
      (item) =>
        item.studentName.toLowerCase().includes(q) ||
        (item.modalityName || '').toLowerCase().includes(q) ||
        (item.details || '').toLowerCase().includes(q)
    );
  }, [selectedClosing, studentSearch]);

  const selectedBounds = selectedClosing
    ? getMonthCalendarBounds(selectedClosing.month, selectedClosing.year)
    : null;
  const selectedPaymentStatus = selectedClosing
    ? getPaymentStatusForClosing(selectedClosing)
    : null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4 overflow-y-auto">
      <div className="bg-white rounded-2xl border border-zinc-200 shadow-2xl max-w-5xl w-full max-h-[92vh] flex flex-col overflow-hidden animate-in fade-in zoom-in-95 duration-150 my-auto text-xs">
        {/* Header */}
        <div className="bg-zinc-950 text-white px-6 py-4 flex items-center justify-between gap-4 shrink-0">
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-xl bg-teal-500/20 text-teal-300 border border-teal-500/30">
              <DollarSign className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-white">
                Fechamentos de Comissões — Consulta Individual
              </h3>
              <p className="text-[11px] text-zinc-400">
                {instructor.name} · {instructor.councilNumber} · Apenas competências anteriores já fechadas
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-zinc-800 transition-colors"
            title="Fechar"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 overflow-y-auto space-y-4 flex-1">
          {/* Mês Corrente: Apenas Valor Previsto */}
          <div className="p-3.5 rounded-xl bg-gradient-to-r from-teal-50 to-emerald-50/70 border border-teal-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start gap-2.5">
              <div className="p-1.5 rounded-lg bg-teal-100 text-teal-800 shrink-0 mt-0.5">
                <Clock className="w-4 h-4" />
              </div>
              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="font-bold text-teal-950 capitalize">
                    Mês corrente ({currentMonthLabel})
                  </span>
                  <span className="px-2 py-0.5 rounded-md bg-white border border-teal-200 text-teal-800 text-[10px] font-bold">
                    Apenas valor previsto
                  </span>
                </div>
                <p className="text-[11px] text-teal-800 mt-0.5">
                  O detalhamento da competência atual é liberado para consulta somente após o fechamento do mês pela administração.
                </p>
              </div>
            </div>

            <div className="sm:text-right shrink-0">
              <span className="text-[10px] uppercase tracking-wider font-bold text-teal-700 block">
                Previsão Estimada
              </span>
              <span className="text-lg font-extrabold font-mono text-teal-950 tabular-nums">
                R$ {formatBRL(currentMonthForecast)}
              </span>
            </div>
          </div>

          {closedPreviousCommissions.length === 0 ? (
            <div className="p-8 rounded-2xl border border-dashed border-zinc-300 bg-zinc-50/80 text-center space-y-2">
              <div className="w-10 h-10 rounded-full bg-zinc-200/80 text-zinc-600 flex items-center justify-center mx-auto">
                <Lock className="w-5 h-5" />
              </div>
              <h4 className="font-bold text-sm text-zinc-900">
                Nenhum fechamento anterior disponível para consulta
              </h4>
              <p className="text-xs text-zinc-500 max-w-md mx-auto leading-relaxed">
                Somente comissões de meses anteriores que já foram encerradas e homologadas pela administração aparecem neste histórico.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
              {/* Lista de Meses Anteriores Fechados */}
              <div className="lg:col-span-4 space-y-2">
                <div className="flex items-center justify-between px-1">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-zinc-500">
                    Competências Anteriores Fechadas
                  </span>
                  <span className="text-[10px] font-mono font-bold text-teal-700">
                    {closedPreviousCommissions.length}{' '}
                    {closedPreviousCommissions.length === 1 ? 'mês' : 'meses'}
                  </span>
                </div>

                <div className="space-y-2 max-h-[380px] overflow-y-auto pr-1">
                  {closedPreviousCommissions.map((closing) => {
                    const bounds = getMonthCalendarBounds(closing.month, closing.year);
                    const payInfo = getPaymentStatusForClosing(closing);
                    const isSelected = selectedClosing?.id === closing.id;

                    return (
                      <button
                        key={closing.id}
                        type="button"
                        onClick={() => {
                          setSelectedClosingId(closing.id);
                          setStudentSearch('');
                        }}
                        className={`w-full text-left p-3 rounded-xl border transition-all flex items-center justify-between gap-2 ${
                          isSelected
                            ? 'bg-zinc-950 text-white border-zinc-950 shadow-sm'
                            : 'bg-white text-zinc-900 border-zinc-200 hover:border-teal-400 hover:bg-teal-50/30'
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <Calendar
                              className={`w-3.5 h-3.5 shrink-0 ${
                                isSelected ? 'text-teal-400' : 'text-teal-700'
                              }`}
                            />
                            <span className="font-bold text-xs truncate">
                              {bounds.monthName}/{closing.year}
                            </span>
                          </div>
                          <span
                            className={`text-[10px] block mt-0.5 ${
                              isSelected ? 'text-zinc-400' : 'text-zinc-500'
                            }`}
                          >
                            Fechada em {formatIsoToPtBr(closing.closedAt)}
                          </span>
                          <span
                            className={`mt-1.5 inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-semibold ${
                              payInfo.isPaid
                                ? isSelected
                                  ? 'bg-emerald-500/20 text-emerald-300'
                                  : 'bg-emerald-100 text-emerald-800'
                                : isSelected
                                ? 'bg-teal-500/20 text-teal-300'
                                : 'bg-teal-100 text-teal-800'
                            }`}
                          >
                            <CheckCircle2 className="w-3 h-3" />
                            <span>{payInfo.isPaid ? 'Pago' : 'Fechado'}</span>
                          </span>
                        </div>

                        <div className="text-right shrink-0">
                          <span
                            className={`font-mono font-extrabold text-sm tabular-nums ${
                              isSelected ? 'text-teal-300' : 'text-zinc-900'
                            }`}
                          >
                            R$ {formatBRL(closing.totalFinalCommission)}
                          </span>
                          <span
                            className={`block text-[10px] ${
                              isSelected ? 'text-zinc-400' : 'text-zinc-500'
                            }`}
                          >
                            {closing.attendedStudents.length}{' '}
                            {closing.attendedStudents.length === 1 ? 'item' : 'itens'}
                          </span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Detalhamento do Fechamento Selecionado */}
              {selectedClosing && selectedBounds && selectedPaymentStatus && (
                <div className="lg:col-span-8 bg-zinc-50/70 rounded-2xl border border-zinc-200 p-4 space-y-4">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-zinc-200">
                    <div>
                      <div className="flex items-center gap-2 flex-wrap">
                        <h4 className="text-sm font-extrabold text-zinc-900">
                          {selectedBounds.monthName} de {selectedClosing.year}
                        </h4>
                        <span
                          className={`px-2 py-0.5 rounded-md text-[10px] font-bold border ${
                            selectedPaymentStatus.isPaid
                              ? 'bg-emerald-100 text-emerald-800 border-emerald-200'
                              : 'bg-teal-100 text-teal-800 border-teal-200'
                          }`}
                        >
                          {selectedPaymentStatus.label}
                        </span>
                      </div>
                      <p className="text-[11px] text-zinc-500 mt-0.5">
                        Período: {selectedBounds.rangeLabel} · Percentual aplicado:{' '}
                        <strong>{selectedClosing.commissionPercentage}%</strong> · Homologada em{' '}
                        {formatIsoToPtBr(selectedClosing.closedAt)}
                      </p>
                    </div>

                    <button
                      type="button"
                      onClick={() =>
                        exportIndividualCommissionPdf(
                          buildPdfPayloadFromClosing(
                            selectedClosing,
                            selectedPaymentStatus.label
                          ),
                          companyData
                        )
                      }
                      className="px-3 py-2 rounded-xl bg-zinc-950 hover:bg-zinc-800 text-white font-semibold text-xs flex items-center justify-center gap-1.5 transition-colors shadow-2xs shrink-0"
                    >
                      <FileDown className="w-3.5 h-3.5 text-teal-400" />
                      <span>Baixar PDF Individual</span>
                    </button>
                  </div>

                  {/* Cards de Resumo do Mês Fechado */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                    <div className="p-2.5 rounded-xl bg-white border border-zinc-200">
                      <span className="text-[10px] text-zinc-500 font-semibold block">
                        Mensalidades
                      </span>
                      <span className="font-mono font-bold text-sm text-zinc-900 tabular-nums">
                        R$ {formatBRL(selectedClosing.totalMonthlyCommission)}
                      </span>
                    </div>
                    <div className="p-2.5 rounded-xl bg-white border border-zinc-200">
                      <span className="text-[10px] text-zinc-500 font-semibold block">
                        Reposições
                      </span>
                      <span
                        className={`font-mono font-bold text-sm tabular-nums ${
                          selectedClosing.totalReplacementCommission < 0
                            ? 'text-rose-700'
                            : 'text-purple-800'
                        }`}
                      >
                        {selectedClosing.totalReplacementCommission < 0
                          ? `- R$ ${formatBRL(Math.abs(selectedClosing.totalReplacementCommission))}`
                          : `R$ ${formatBRL(selectedClosing.totalReplacementCommission)}`}
                      </span>
                    </div>
                    <div className="p-2.5 rounded-xl bg-white border border-zinc-200">
                      <span className="text-[10px] text-zinc-500 font-semibold block">
                        Aulas Avulsas
                      </span>
                      <span className="font-mono font-bold text-sm text-blue-800 tabular-nums">
                        R$ {formatBRL(selectedClosing.totalSingleClassesCommission)}
                      </span>
                    </div>
                    <div className="p-2.5 rounded-xl bg-teal-950 text-white border border-teal-900">
                      <span className="text-[10px] text-teal-300 font-semibold block">
                        Total Fechado
                      </span>
                      <span className="font-mono font-extrabold text-sm text-white tabular-nums">
                        R$ {formatBRL(selectedClosing.totalFinalCommission)}
                      </span>
                    </div>
                  </div>

                  {selectedClosing.notes && (
                    <div className="p-2.5 rounded-xl bg-amber-50/80 border border-amber-200 text-[11px] text-amber-900">
                      <strong>Observação do fechamento:</strong> {selectedClosing.notes}
                    </div>
                  )}

                  {/* Busca e Tabela de Alunos do Fechamento */}
                  <div className="space-y-2">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <span className="text-[11px] font-bold text-zinc-700">
                        Detalhamento de Comissões ({selectedRows.length}{' '}
                        {selectedRows.length === 1 ? 'item' : 'itens'})
                      </span>
                      <div className="relative w-full sm:w-64">
                        <Search className="w-3.5 h-3.5 text-zinc-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                        <input
                          type="text"
                          value={studentSearch}
                          onChange={(e) => setStudentSearch(e.target.value)}
                          placeholder="Buscar aluno neste mês..."
                          className="w-full pl-8 pr-3 py-1.5 bg-white border border-zinc-200 rounded-lg text-xs text-zinc-900 focus:outline-none focus:ring-1 focus:ring-teal-600"
                        />
                      </div>
                    </div>

                    <div className="bg-white rounded-xl border border-zinc-200 overflow-hidden">
                      <div className="overflow-x-auto max-h-[260px]">
                        <table className="w-full text-left border-collapse text-xs">
                          <thead className="bg-zinc-100/90 text-[10px] uppercase tracking-wider text-zinc-500 sticky top-0">
                            <tr>
                              <th className="py-2 px-3 font-bold">#</th>
                              <th className="py-2 px-3 font-bold">Aluno</th>
                              <th className="py-2 px-3 font-bold">Tipo</th>
                              <th className="py-2 px-3 font-bold">Modalidade / Regra</th>
                              <th className="py-2 px-3 font-bold text-right">Sua Comissão</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-zinc-100">
                            {selectedRows.length === 0 ? (
                              <tr>
                                <td
                                  colSpan={5}
                                  className="py-6 px-3 text-center text-zinc-400 italic"
                                >
                                  Nenhum registro encontrado para este filtro.
                                </td>
                              </tr>
                            ) : (
                              selectedRows.map((item, idx) => (
                                <tr key={`${item.studentId}-${idx}`} className="hover:bg-zinc-50/70">
                                  <td className="py-2 px-3 font-mono text-[11px] text-zinc-400">
                                    {idx + 1}
                                  </td>
                                  <td className="py-2 px-3 font-semibold text-zinc-900">
                                    {item.studentName}
                                  </td>
                                  <td className="py-2 px-3">
                                    <span
                                      className={`px-1.5 py-0.5 rounded text-[10px] font-semibold ${
                                        item.type === 'reposicao'
                                          ? 'bg-purple-100 text-purple-800'
                                          : item.type === 'reposicao_desconto'
                                          ? 'bg-rose-100 text-rose-800'
                                          : item.type === 'aula_avulsa'
                                          ? 'bg-blue-100 text-blue-800'
                                          : 'bg-teal-100 text-teal-800'
                                      }`}
                                    >
                                      {formatItemTypeLabel(item.type)}
                                    </span>
                                  </td>
                                  <td className="py-2 px-3 text-zinc-600">
                                    <span className="font-medium text-zinc-800 block">
                                      {item.modalityName}
                                      {item.date ? ` · ${item.date}` : ''}
                                    </span>
                                    <span className="text-[10px] text-zinc-500 block">
                                      {item.details}
                                    </span>
                                  </td>
                                  <td
                                    className={`py-2 px-3 text-right font-mono font-bold tabular-nums ${
                                      item.commissionAmount < 0 ? 'text-rose-700' : 'text-teal-800'
                                    }`}
                                  >
                                    {item.commissionAmount < 0
                                      ? `- R$ ${formatBRL(Math.abs(item.commissionAmount))}`
                                      : `R$ ${formatBRL(item.commissionAmount)}`}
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
        </div>

        {/* Footer */}
        <div className="px-6 py-3 border-t border-zinc-200 bg-zinc-50 flex items-center justify-between gap-3 shrink-0">
          <span className="text-[11px] text-zinc-500">
            Valores exibidos em modo consulta conforme fechamentos homologados.
          </span>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl bg-zinc-900 hover:bg-zinc-800 text-white font-semibold text-xs transition-colors"
          >
            Fechar
          </button>
        </div>
      </div>
    </div>
  );
};
