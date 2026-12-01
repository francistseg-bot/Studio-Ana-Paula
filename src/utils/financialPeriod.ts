export interface CalendarMonthBounds {
  month: number; // 1..12
  year: number;
  monthName: string;
  monthShort: string;
  periodKey: string; // 'YYYY-MM'
  lastDay: number; // 28, 29, 30 ou 31 conforme calendário oficial brasileiro
  startDateIso: string; // 'YYYY-MM-01'
  endDateIso: string;   // 'YYYY-MM-DD'
  startDateBr: string;  // '01/MM/YYYY'
  endDateBr: string;    // 'DD/MM/YYYY'
  rangeLabel: string;   // '01/MM/YYYY a DD/MM/YYYY'
}

export const MONTHS_PT_BR = [
  { num: 1, name: 'Janeiro', short: 'Jan' },
  { num: 2, name: 'Fevereiro', short: 'Fev' },
  { num: 3, name: 'Março', short: 'Mar' },
  { num: 4, name: 'Abril', short: 'Abr' },
  { num: 5, name: 'Maio', short: 'Mai' },
  { num: 6, name: 'Junho', short: 'Jun' },
  { num: 7, name: 'Julho', short: 'Jul' },
  { num: 8, name: 'Agosto', short: 'Ago' },
  { num: 9, name: 'Setembro', short: 'Set' },
  { num: 10, name: 'Outubro', short: 'Out' },
  { num: 11, name: 'Novembro', short: 'Nov' },
  { num: 12, name: 'Dezembro', short: 'Dez' },
] as const;

export function getPeriodKey(month: number, year: number): string {
  const safeMonth = Math.min(12, Math.max(1, Math.floor(month)));
  const safeYear = Math.floor(year);
  return `${safeYear}-${String(safeMonth).padStart(2, '0')}`;
}

/**
 * Retorna os limites oficiais do mês pelo calendário civil brasileiro:
 * dia 01 até o último dia real do mês (28, 29 em anos bissextos, 30 ou 31).
 */
export function getMonthCalendarBounds(month: number, year: number): CalendarMonthBounds {
  const safeMonth = Math.min(12, Math.max(1, Math.floor(month)));
  const safeYear = Math.floor(year);
  const lastDay = new Date(safeYear, safeMonth, 0).getDate();
  const mm = String(safeMonth).padStart(2, '0');
  const dd = String(lastDay).padStart(2, '0');
  const monthMeta = MONTHS_PT_BR.find(m => m.num === safeMonth) || MONTHS_PT_BR[0];

  const startDateIso = `${safeYear}-${mm}-01`;
  const endDateIso = `${safeYear}-${mm}-${dd}`;
  const startDateBr = `01/${mm}/${safeYear}`;
  const endDateBr = `${dd}/${mm}/${safeYear}`;

  return {
    month: safeMonth,
    year: safeYear,
    monthName: monthMeta.name,
    monthShort: monthMeta.short,
    periodKey: `${safeYear}-${mm}`,
    lastDay,
    startDateIso,
    endDateIso,
    startDateBr,
    endDateBr,
    rangeLabel: `${startDateBr} a ${endDateBr}`,
  };
}

export function getSelectableYears(referenceDate: Date = new Date()): number[] {
  const curYear = referenceDate.getFullYear();
  const set = new Set<number>([2025, 2026, 2027, curYear - 1, curYear, curYear + 1]);
  return Array.from(set).sort((a, b) => a - b);
}
