import React, { useState } from 'react';
import { 
  Plus, 
  Trash2, 
  DollarSign, 
  Calendar, 
  Repeat, 
  CheckCircle2, 
  Clock, 
  AlertCircle,
  FileText,
  Filter,
  ArrowDownCircle,
  Check
} from 'lucide-react';
import { Expense, ExpenseCategory } from '../../types/studio';
import { toLocalIsoDate } from '../../utils/agendaProjection';
import {
  getEffectiveExpenseStatusForPeriod,
  isExpenseInPeriod,
} from '../../utils/billingStatus';
import { isCommissionClosingExpense } from '../../utils/commissionExpenseSync';
import {
  getMonthCalendarBounds,
  getSelectableYears,
  MONTHS_PT_BR,
} from '../../utils/financialPeriod';

interface ContasAPagarViewProps {
  expenses: Expense[];
  categories: ExpenseCategory[];
  onAddExpense: (expense: Expense) => void;
  onTogglePaid: (
    expenseId: string,
    effectiveDate?: string,
    targetPeriod?: { month: number; year: number }
  ) => void;
  onDeleteExpense: (expenseId: string) => void;
}

export const ContrasAPagarView: React.FC<ContasAPagarViewProps> = ({
  expenses,
  categories,
  onAddExpense,
  onTogglePaid,
  onDeleteExpense,
}) => {
  const currentDate = new Date();
  const currentMonth = currentDate.getMonth() + 1;
  const currentYear = currentDate.getFullYear();
  const todayIso = toLocalIsoDate(currentDate);
  const todayYm = todayIso.slice(0, 7);

  // Form states
  const [description, setDescription] = useState('');
  const [amount, setAmount] = useState('');
  const [categoryId, setCategoryId] = useState(categories[0]?.id || '');
  const [dueDate, setDueDate] = useState(todayIso);
  const [type, setType] = useState<'fixa' | 'eventual'>('fixa');
  const [isRecurring, setIsRecurring] = useState(true);
  const [filterType, setFilterType] = useState<'todos' | 'pagos' | 'pendentes' | 'fixas' | 'eventuais'>('todos');
  const [selectedMonth, setSelectedMonth] = useState(currentMonth);
  const [selectedYear, setSelectedYear] = useState(currentYear);

  const periodBounds = getMonthCalendarBounds(selectedMonth, selectedYear);
  const selectableYears = getSelectableYears(currentDate);
  const isCurrentPeriod = selectedMonth === currentMonth && selectedYear === currentYear;

  // Modal de Baixa com Data Efetiva
  const [baixaModalExpense, setBaixaModalExpense] = useState<Expense | null>(null);
  const [effectivePaymentDate, setEffectivePaymentDate] = useState(todayIso);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!description.trim() || !amount) return;

    const cat = categories.find(c => c.id === categoryId);

    const newExpense: Expense = {
      id: `exp-${Date.now()}`,
      description: description.trim(),
      amount: parseFloat(amount),
      categoryId,
      categoryName: cat?.name || 'Geral',
      dueDate,
      type,
      isRecurring: type === 'fixa' ? isRecurring : false,
      isPaid: false
    };

    onAddExpense(newExpense);

    if (!isExpenseInPeriod(newExpense, selectedMonth, selectedYear) && /^\d{4}-\d{2}-\d{2}$/.test(dueDate)) {
      const [dy, dm] = dueDate.split('-').map(Number);
      if (dy && dm) {
        setSelectedYear(dy);
        setSelectedMonth(dm);
      }
    }

    setDescription('');
    setAmount('');
  };

  const handleConfirmBaixa = () => {
    if (baixaModalExpense) {
      onTogglePaid(baixaModalExpense.id, effectivePaymentDate, {
        month: selectedMonth,
        year: selectedYear,
      });
      setBaixaModalExpense(null);
    }
  };

  const periodExpenses = expenses
    .filter((exp) => isExpenseInPeriod(exp, selectedMonth, selectedYear))
    .map((exp) => ({
      expense: exp,
      evalStatus: getEffectiveExpenseStatusForPeriod(exp, selectedMonth, selectedYear, currentDate),
    }));

  const filteredExpenses = periodExpenses.filter(({ expense, evalStatus }) => {
    if (filterType === 'pagos') return evalStatus.isPaid;
    if (filterType === 'pendentes') return !evalStatus.isPaid;
    if (filterType === 'fixas') return expense.type === 'fixa';
    if (filterType === 'eventuais') return expense.type === 'eventual';
    return true;
  });

  const totalPendente = periodExpenses
    .filter(({ evalStatus }) => !evalStatus.isPaid)
    .reduce((acc, { expense }) => acc + expense.amount, 0);
  const totalPago = periodExpenses
    .filter(({ evalStatus }) => evalStatus.isPaid)
    .reduce((acc, { expense }) => acc + expense.amount, 0);
  const totalEmAtraso = periodExpenses
    .filter(({ evalStatus }) => evalStatus.isOverdue)
    .reduce((acc, { expense }) => acc + expense.amount, 0);

  return (
    <div className="space-y-6">
      
      {/* Header Info */}
      <div className="bg-white rounded-2xl border border-zinc-200 p-6 shadow-2xs flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-xs font-semibold text-rose-700 uppercase tracking-wider mb-1">
            <span className="w-2 h-2 rounded-full bg-rose-500" />
            <span>Módulo Financeiro 4.1</span>
          </div>
          <h2 className="text-xl sm:text-2xl font-bold text-zinc-900">
            Contas a Pagar do Studio
          </h2>
          <p className="text-xs text-zinc-500 mt-0.5">
            Competência <strong className="text-zinc-800">{periodBounds.monthName}/{selectedYear}</strong> ({periodBounds.rangeLabel} · {periodBounds.lastDay} dias) — despesas fixas recorrentes iniciam zeradas a cada virada de mês.
          </p>
        </div>

        {/* Resumo Rápido */}
        <div className="flex flex-wrap items-center gap-3">
          <div className="px-3.5 py-2 rounded-xl bg-amber-50/70 border border-amber-200 text-amber-950">
            <span className="text-[10px] font-semibold uppercase tracking-wider block text-amber-700">A Pagar</span>
            <span className="text-sm font-extrabold font-mono text-amber-900">R$ {totalPendente.toFixed(2)}</span>
          </div>
          {totalEmAtraso > 0 && (
            <div className="px-3.5 py-2 rounded-xl bg-rose-50 border border-rose-200 text-rose-900">
              <span className="text-[10px] font-semibold uppercase tracking-wider block text-rose-700">Em Atraso</span>
              <span className="text-sm font-extrabold font-mono text-rose-700">R$ {totalEmAtraso.toFixed(2)}</span>
            </div>
          )}
          <div className="px-3.5 py-2 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900">
            <span className="text-[10px] font-semibold uppercase tracking-wider block text-emerald-700">Efetivamente Pago</span>
            <span className="text-sm font-extrabold font-mono text-emerald-800">R$ {totalPago.toFixed(2)}</span>
          </div>
        </div>
      </div>

      {/* Barra de Filtro por Período (Mês / Ano) — Topo da Tela (Igual ao 4.2 Contas a Receber) */}
      <div className="bg-white rounded-2xl border border-zinc-200 px-4 sm:px-5 py-3 shadow-2xs flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5 text-xs">
          <span className="font-bold text-zinc-700 flex items-center gap-1.5">
            <Calendar className="w-4 h-4 text-rose-700" />
            <span>Período de Competência:</span>
          </span>
          <div className="flex items-center gap-1 bg-zinc-50 border border-zinc-200 rounded-xl p-1 shadow-2xs">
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
              className="px-2.5 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-[11px] font-semibold transition-colors"
            >
              Mês Atual
            </button>
          )}
        </div>

        <span className="px-2.5 py-1 rounded-lg bg-rose-50/60 border border-rose-200 text-rose-900 font-mono text-[11px] font-semibold w-max">
          Período: {periodBounds.rangeLabel} · {periodBounds.lastDay} dias
        </span>
      </div>

      {/* Formulário de Novo Lançamento de Despesa */}
      <div className="bg-white rounded-2xl border border-zinc-200 p-6 shadow-2xs">
        <h3 className="text-sm font-bold text-zinc-900 mb-3 flex items-center gap-2">
          <Plus className="w-4 h-4 text-rose-600" />
          <span>Novo Lançamento de Despesa</span>
        </h3>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            
            {/* Descrição */}
            <div className="space-y-1">
              <label className="text-xs font-medium text-zinc-700">Descrição da Despesa *</label>
              <input
                type="text"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Ex: Aluguel sala, Conta de Luz, Manutenção..."
                className="w-full bg-zinc-50 border border-zinc-200 rounded-xl px-3 py-2 text-xs focus:outline-none focus:ring-1 focus:ring-rose-500"
                required
              />
            </div>

            {/* Valor */}
            <div className="space-y-1">
              <label className="text-xs font-medium text-zinc-700">Valor (R$) *</label>
              <div className="relative">
                <span className="absolute left-3 top-2 text-xs text-zinc-400">R$</span>
                <input
                  type="number"
                  step="0.01"
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  placeholder="0,00"
                  className="w-full bg-zinc-50 border border-zinc-200 rounded-xl pl-9 pr-3 py-2 text-xs focus:outline-none focus:ring-1 focus:ring-rose-500 font-mono font-medium"
                  required
                />
              </div>
            </div>

            {/* Categoria / Centro de Custo */}
            <div className="space-y-1">
              <label className="text-xs font-medium text-zinc-700">Centro de Custo / Categoria</label>
              <select
                value={categoryId}
                onChange={(e) => setCategoryId(e.target.value)}
                className="w-full bg-zinc-50 border border-zinc-200 rounded-xl px-3 py-2 text-xs focus:outline-none focus:ring-1 focus:ring-rose-500"
              >
                {categories.length === 0 ? (
                  <option value="">Geral (Sem categoria)</option>
                ) : (
                  categories.map((cat) => (
                    <option key={cat.id} value={cat.id}>
                      {cat.name}
                    </option>
                  ))
                )}
              </select>
            </div>

            {/* Data de Vencimento */}
            <div className="space-y-1">
              <label className="text-xs font-medium text-zinc-700">Data de Vencimento</label>
              <input
                type="date"
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
                className="w-full bg-zinc-50 border border-zinc-200 rounded-xl px-3 py-2 text-xs focus:outline-none focus:ring-1 focus:ring-rose-500"
                required
              />
            </div>

          </div>

          {/* Tipo e Recorrência */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pt-3 border-t border-zinc-100">
            <div className="flex flex-wrap items-center gap-6 text-xs">
              <div className="flex items-center gap-3">
                <span className="font-semibold text-zinc-700">Tipo de Despesa:</span>
                <label className="flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="radio"
                    name="type"
                    checked={type === 'fixa'}
                    onChange={() => {
                      setType('fixa');
                      setIsRecurring(true);
                    }}
                    className="text-rose-600 focus:ring-rose-500"
                  />
                  <span>Despesa Fixa</span>
                </label>
                <label className="flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="radio"
                    name="type"
                    checked={type === 'eventual'}
                    onChange={() => {
                      setType('eventual');
                      setIsRecurring(false);
                    }}
                    className="text-rose-600 focus:ring-rose-500"
                  />
                  <span>Eventual / Pontual</span>
                </label>
              </div>

              {type === 'fixa' && (
                <label className="flex items-center gap-1.5 cursor-pointer bg-amber-50 px-3 py-1 rounded-lg border border-amber-200 text-amber-900 font-medium">
                  <input
                    type="checkbox"
                    checked={isRecurring}
                    onChange={(e) => setIsRecurring(e.target.checked)}
                    className="text-amber-600 focus:ring-amber-500 rounded"
                  />
                  <Repeat className="w-3.5 h-3.5 text-amber-600" />
                  <span>Recorrente automática nos meses seguintes</span>
                </label>
              )}
            </div>

            <button
              type="submit"
              className="px-5 py-2.5 bg-rose-600 hover:bg-rose-700 text-white rounded-xl text-xs font-semibold shadow-xs flex items-center justify-center gap-2 transition-colors self-end"
            >
              <Plus className="w-4 h-4" />
              <span>Cadastrar Despesa</span>
            </button>
          </div>
        </form>
      </div>

      {/* Tabela de Contas a Pagar com Filtros */}
      <div className="bg-white rounded-2xl border border-zinc-200 shadow-2xs overflow-hidden">
        
        {/* Filtros da Barra Superior */}
        <div className="p-4 sm:p-5 border-b border-zinc-100 flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-zinc-50/50">
          <div>
            <h3 className="text-sm font-bold text-zinc-900">
              Lançamentos Financeiros de Saídas — {periodBounds.monthName}/{selectedYear}
            </h3>
            <p className="text-xs text-zinc-500">
              {filteredExpenses.length} lançamentos encontrados no período ({periodBounds.rangeLabel})
            </p>
          </div>

          {/* Abas de Filtros */}
          <div className="flex flex-wrap items-center gap-1.5 text-xs">
            {(['todos', 'pendentes', 'pagos', 'fixas', 'eventuais'] as const).map((ft) => (
              <button
                key={ft}
                onClick={() => setFilterType(ft)}
                className={`px-3 py-1.5 rounded-lg font-medium transition-colors capitalize ${
                  filterType === ft
                    ? 'bg-zinc-900 text-white font-semibold'
                    : 'bg-white text-zinc-600 hover:bg-zinc-100 border border-zinc-200'
                }`}
              >
                {ft === 'todos' && 'Todos'}
                {ft === 'pendentes' && 'Pendentes (A Pagar)'}
                {ft === 'pagos' && 'Pagos'}
                {ft === 'fixas' && 'Despesas Fixas'}
                {ft === 'eventuais' && 'Eventuais'}
              </button>
            ))}
          </div>
        </div>

        {/* Tabela Responsiva */}
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="bg-zinc-100/70 border-b border-zinc-200 text-zinc-700 font-semibold">
                <th className="p-3.5">Descrição</th>
                <th className="p-3.5">Categoria / Centro de Custo</th>
                <th className="p-3.5">Tipo</th>
                <th className="p-3.5">Vencimento</th>
                <th className="p-3.5">Valor (R$)</th>
                <th className="p-3.5">Status & Data Efetiva</th>
                <th className="p-3.5 text-right">Ações</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100 text-zinc-800">
              {filteredExpenses.length === 0 ? (
                <tr>
                  <td colSpan={7} className="p-8 text-center text-zinc-400 italic">
                    Nenhuma despesa encontrada com os filtros selecionados.
                  </td>
                </tr>
              ) : (
                filteredExpenses.map(({ expense: exp, evalStatus }) => {
                  const isOverdue = evalStatus.isOverdue;
                  const isPaid = evalStatus.isPaid;

                  return (
                    <tr key={exp.id} className="hover:bg-zinc-50/70 transition-colors">
                      
                      {/* Descrição */}
                      <td className="p-3.5 font-medium text-zinc-900">
                        <div className="flex items-center gap-2">
                          {isPaid ? (
                            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                          ) : isOverdue ? (
                            <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
                          ) : (
                            <Clock className="w-4 h-4 text-amber-500 shrink-0" />
                          )}
                          <div>
                            <span className="block">{exp.description}</span>
                            {isCommissionClosingExpense(exp) && (
                              <span className="inline-block mt-0.5 px-1.5 py-0.5 rounded text-[10px] font-semibold bg-purple-50 text-purple-800 border border-purple-200/80">
                                Integrada · 4.3 Comissões
                              </span>
                            )}
                          </div>
                        </div>
                      </td>

                      {/* Categoria */}
                      <td className="p-3.5 text-zinc-600">
                        <span className="bg-zinc-100 px-2 py-0.5 rounded text-[11px] border border-zinc-200/80">
                          {exp.categoryName || 'Despesa Geral'}
                        </span>
                      </td>

                      {/* Tipo */}
                      <td className="p-3.5">
                        <span className={`px-2 py-0.5 rounded text-[10px] font-semibold flex items-center gap-1 w-max ${
                          exp.type === 'fixa'
                            ? 'bg-blue-50 text-blue-700 border border-blue-200'
                            : 'bg-purple-50 text-purple-700 border border-purple-200'
                        }`}>
                          {exp.type === 'fixa' && <Repeat className="w-3 h-3" />}
                          {exp.type === 'fixa' ? 'Fixa / Recorrente' : 'Eventual'}
                        </span>
                      </td>

                      {/* Vencimento */}
                      <td className="p-3.5 font-mono text-[11px]">
                        <span className={isOverdue ? 'text-rose-600 font-bold' : 'text-zinc-700'}>
                          {evalStatus.dueDateIso.split('-').reverse().join('/')}
                        </span>
                        {isOverdue && (
                          <span className="block text-[10px] text-rose-500 font-sans font-semibold">
                            Em atraso
                          </span>
                        )}
                      </td>

                      {/* Valor */}
                      <td className="p-3.5 font-mono font-bold text-zinc-900 text-sm">
                        R$ {exp.amount.toFixed(2)}
                      </td>

                      {/* Status & Data Efetiva de Pagamento */}
                      <td className="p-3.5">
                        {isPaid ? (
                          <div className="space-y-0.5">
                            <span className="px-2.5 py-1 rounded-full text-[11px] font-semibold bg-emerald-100 text-emerald-800 inline-flex items-center gap-1">
                              <Check className="w-3 h-3" /> Pago
                            </span>
                            {evalStatus.paymentDate && (
                              <span className="block text-[10px] text-zinc-400 font-mono">
                                Efetivado: {evalStatus.paymentDate.split('-').reverse().join('/')}
                              </span>
                            )}
                          </div>
                        ) : (
                          <span className="px-2.5 py-1 rounded-full text-[11px] font-semibold bg-amber-100 text-amber-800 inline-block">
                            Pendente
                          </span>
                        )}
                      </td>

                      {/* Ações */}
                      <td className="p-3.5 text-right">
                        <div className="flex items-center justify-end gap-2">
                          <button
                            onClick={() => {
                              if (isPaid) {
                                onTogglePaid(exp.id, undefined, {
                                  month: selectedMonth,
                                  year: selectedYear,
                                });
                              } else {
                                setEffectivePaymentDate(
                                  periodBounds.periodKey === todayYm ? todayIso : evalStatus.dueDateIso
                                );
                                setBaixaModalExpense(exp);
                              }
                            }}
                            className={`px-3 py-1.5 rounded-lg font-semibold text-xs transition-colors flex items-center gap-1 ${
                              isPaid
                                ? 'bg-zinc-100 hover:bg-zinc-200 text-zinc-700'
                                : 'bg-emerald-600 hover:bg-emerald-500 text-white shadow-2xs'
                            }`}
                          >
                            {isPaid ? 'Desfazer Baixa' : 'Dar Baixa / Pago'}
                          </button>

                          <button
                            onClick={() => {
                              if (confirm(`Deseja realmente excluir a despesa "${exp.description}"?`)) {
                                onDeleteExpense(exp.id);
                              }
                            }}
                            className="p-1.5 text-zinc-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-colors"
                            title="Excluir Despesa"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </td>

                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Rodapé com Totalizadores */}
        <div className="p-4 bg-zinc-50 border-t border-zinc-200 flex flex-col sm:flex-row items-center justify-between text-xs text-zinc-600 gap-3">
          <span>
            Mostrando <strong>{filteredExpenses.length}</strong> de <strong>{periodExpenses.length}</strong> despesas em {periodBounds.monthName}/{selectedYear}
          </span>
          <div className="flex items-center gap-4">
            <span>Total Filtrado: <strong className="text-zinc-900 font-mono text-sm">R$ {filteredExpenses.reduce((acc, item) => acc + item.expense.amount, 0).toFixed(2)}</strong></span>
          </div>
        </div>

      </div>

      {/* Modal de Confirmação de Baixa com Data Efetiva */}
      {baixaModalExpense && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4">
          <div className="bg-white rounded-2xl border border-zinc-200 shadow-2xl max-w-sm w-full p-6 animate-in fade-in zoom-in-95 duration-150">
            <div className="flex items-center gap-3 pb-3 border-b border-zinc-100">
              <div className="w-10 h-10 rounded-xl bg-emerald-100 text-emerald-800 flex items-center justify-center font-bold">
                <Check className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-base font-bold text-zinc-900">
                  Confirmar Baixa de Despesa
                </h3>
                <p className="text-xs text-zinc-500">
                  {baixaModalExpense.description} · Competência: <span className="font-semibold text-rose-800">{periodBounds.monthName}/{selectedYear}</span>
                </p>
              </div>
            </div>

            <div className="py-4 space-y-3">
              <div className="p-3 bg-zinc-50 rounded-xl border border-zinc-100 text-xs flex justify-between items-center">
                <span className="text-zinc-500">Valor a liquidar:</span>
                <span className="text-base font-extrabold font-mono text-zinc-900">
                  R$ {baixaModalExpense.amount.toFixed(2)}
                </span>
              </div>

              <div className="space-y-1">
                <label className="text-xs font-semibold text-zinc-700">
                  Data Efetiva do Pagamento *
                </label>
                <input
                  type="date"
                  value={effectivePaymentDate}
                  onChange={(e) => setEffectivePaymentDate(e.target.value)}
                  className="w-full bg-zinc-50 border border-zinc-200 rounded-xl px-3 py-2 text-xs focus:ring-1 focus:ring-emerald-500"
                />
                <span className="text-[11px] text-zinc-400">
                  Essa data constará no fluxo de caixa e relatórios do DRE.
                </span>
              </div>
            </div>

            <div className="pt-3 border-t border-zinc-100 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setBaixaModalExpense(null)}
                className="px-4 py-2 text-xs font-semibold text-zinc-600 hover:bg-zinc-100 rounded-xl"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleConfirmBaixa}
                className="px-4 py-2 bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold rounded-xl shadow-xs"
              >
                Confirmar Pagamento
              </button>
            </div>
          </div>
        </div>
      )}

    </div>
  );
};
