export interface StudioTenureInfo {
  years: number;
  months: number;
  days: number;
  totalMonths: number;
  isFuture: boolean;
  startFormatted: string;
  label: string;
}

/**
 * Calcula o tempo de permanência do aluno no studio em anos e meses completos
 * a partir da data de início da matrícula (`startDate` no formato YYYY-MM-DD).
 */
export function calculateStudioTenure(
  startDate?: string | null,
  referenceDate: Date = new Date()
): StudioTenureInfo | null {
  if (!startDate || typeof startDate !== 'string') return null;

  const isoPart = startDate.trim().slice(0, 10);
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoPart);
  if (!match) return null;

  const sy = Number(match[1]);
  const sm = Number(match[2]);
  const sd = Number(match[3]);

  const parsedStart = new Date(sy, sm - 1, sd);
  if (
    parsedStart.getFullYear() !== sy ||
    parsedStart.getMonth() !== sm - 1 ||
    parsedStart.getDate() !== sd
  ) {
    return null;
  }

  const ry = referenceDate.getFullYear();
  const rm = referenceDate.getMonth() + 1;
  const rd = referenceDate.getDate();

  const startFormatted = `${String(sd).padStart(2, '0')}/${String(sm).padStart(2, '0')}/${sy}`;

  const startUtc = Date.UTC(sy, sm - 1, sd);
  const refUtc = Date.UTC(ry, rm - 1, rd);
  const diffDaysSigned = Math.round((refUtc - startUtc) / 86400000);

  if (diffDaysSigned < 0) {
    return {
      years: 0,
      months: 0,
      days: Math.abs(diffDaysSigned),
      totalMonths: 0,
      isFuture: true,
      startFormatted,
      label: `Inicia em ${startFormatted}`,
    };
  }

  let totalMonths = (ry - sy) * 12 + (rm - sm);
  const lastDayOfRefMonth = new Date(ry, rm, 0).getDate();
  if (rd < Math.min(sd, lastDayOfRefMonth)) {
    totalMonths -= 1;
  }
  totalMonths = Math.max(0, totalMonths);

  const years = Math.floor(totalMonths / 12);
  const months = totalMonths % 12;

  let label: string;
  if (years > 0 && months > 0) {
    label = `${years} ${years === 1 ? 'ano' : 'anos'} e ${months} ${months === 1 ? 'mês' : 'meses'}`;
  } else if (years > 0) {
    label = `${years} ${years === 1 ? 'ano' : 'anos'}`;
  } else if (months > 0) {
    label = `${months} ${months === 1 ? 'mês' : 'meses'}`;
  } else if (diffDaysSigned === 0) {
    label = 'Iniciou hoje';
  } else {
    label = `${diffDaysSigned} ${diffDaysSigned === 1 ? 'dia' : 'dias'}`;
  }

  return {
    years,
    months,
    days: diffDaysSigned,
    totalMonths,
    isFuture: false,
    startFormatted,
    label,
  };
}
