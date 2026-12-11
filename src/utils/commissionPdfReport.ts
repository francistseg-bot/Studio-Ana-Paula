import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import {
  AttendedStudentCommissionItem,
  CompanyData,
  Instructor,
  MonthlyCommissionClosing,
} from '../types/studio';
import {
  compareCommissionItemsAlphabetically,
  InstructorCommissionCalculation,
} from './commissionCalculator';
import { getMonthCalendarBounds } from './financialPeriod';

export interface IndividualCommissionPdfPayload {
  instructorId: string;
  instructorName: string;
  instructorCouncil: string;
  month: number;
  year: number;
  commissionPercentage: number;
  isClosed: boolean;
  closedAt?: string;
  totalMonthlyCommission: number;
  totalSingleClassesCommission: number;
  totalReplacementCommission: number;
  totalFinalCommission: number;
  attendedStudents: AttendedStudentCommissionItem[];
  payableStatusLabel?: string;
}

interface JsPdfWithAutoTable extends jsPDF {
  lastAutoTable?: {
    finalY?: number;
  };
}

const formatBRL = (value: number): string => {
  const absFormatted = Math.abs(value).toLocaleString('pt-BR', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  return value < 0 ? `- R$ ${absFormatted}` : `R$ ${absFormatted}`;
};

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

const sanitizeFilePart = (text: string): string =>
  (text || 'Professor')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');

const formatTypeLabel = (type: AttendedStudentCommissionItem['type']): string => {
  if (type === 'mensalidade') return 'Matrícula Regular';
  if (type === 'reposicao') return 'Reposição';
  if (type === 'reposicao_desconto') return 'Desc. Reposição';
  return 'Aula Avulsa';
};

/**
 * Converte cálculo ao vivo ou fechamento homologado em payload padronizado para PDF individual.
 */
export function buildIndividualCommissionPdfPayload(params: {
  instructor: Pick<Instructor, 'id' | 'name' | 'councilNumber'>;
  month: number;
  year: number;
  calc: Pick<
    InstructorCommissionCalculation,
    | 'isClosed'
    | 'closedAt'
    | 'commissionPercentage'
    | 'totalMonthlyCommission'
    | 'totalSingleClassesCommission'
    | 'totalReplacementCommission'
    | 'totalFinalCommission'
    | 'attendedStudents'
  >;
  payableStatusLabel?: string;
}): IndividualCommissionPdfPayload {
  const { instructor, month, year, calc, payableStatusLabel } = params;
  return {
    instructorId: instructor.id,
    instructorName: instructor.name,
    instructorCouncil: instructor.councilNumber,
    month,
    year,
    commissionPercentage: calc.commissionPercentage,
    isClosed: calc.isClosed,
    closedAt: calc.closedAt || undefined,
    totalMonthlyCommission: calc.totalMonthlyCommission,
    totalSingleClassesCommission: calc.totalSingleClassesCommission,
    totalReplacementCommission: calc.totalReplacementCommission,
    totalFinalCommission: calc.totalFinalCommission,
    attendedStudents: calc.attendedStudents,
    payableStatusLabel,
  };
}

export function buildPdfPayloadFromClosing(
  closing: MonthlyCommissionClosing,
  payableStatusLabel?: string
): IndividualCommissionPdfPayload {
  return {
    instructorId: closing.instructorId,
    instructorName: closing.instructorName,
    instructorCouncil: closing.instructorCouncil,
    month: closing.month,
    year: closing.year,
    commissionPercentage: closing.commissionPercentage,
    isClosed: true,
    closedAt: closing.closedAt,
    totalMonthlyCommission: closing.totalMonthlyCommission,
    totalSingleClassesCommission: closing.totalSingleClassesCommission,
    totalReplacementCommission: closing.totalReplacementCommission,
    totalFinalCommission: closing.totalFinalCommission,
    attendedStudents: closing.attendedStudents,
    payableStatusLabel,
  };
}

function renderSingleInstructorReportSection(
  doc: JsPdfWithAutoTable,
  payload: IndividualCommissionPdfPayload,
  companyData?: Partial<CompanyData>
): void {
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const marginX = 14;
  const contentWidth = pageWidth - marginX * 2;
  const bounds = getMonthCalendarBounds(payload.month, payload.year);
  const studioName = (companyData?.tradeName || companyData?.corporateName || 'Studio Ana Paula Rodrigues').trim();
  const studioContactParts = [
    companyData?.cnpj ? `CNPJ: ${companyData.cnpj}` : '',
    companyData?.phone ? `Tel: ${companyData.phone}` : '',
  ].filter(Boolean);

  // 1. Cabeçalho Institucional Limpo
  doc.setFillColor(24, 24, 27); // zinc-900
  doc.roundedRect(marginX, 12, contentWidth, 24, 3, 3, 'F');

  doc.setTextColor(45, 212, 191); // teal-400
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.text('RELATÓRIO INDIVIDUAL DE COMISSÃO DO PROFESSOR', marginX + 5, 18.5);

  doc.setTextColor(255, 255, 255);
  doc.setFontSize(13);
  doc.text(studioName.toUpperCase(), marginX + 5, 25.5);

  doc.setTextColor(212, 212, 216); // zinc-300
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.text(
    studioContactParts.length > 0
      ? studioContactParts.join('  ·  ')
      : 'Pilates & Fisioterapia Integrada · Financeiro 4.3 Comissões',
    marginX + 5,
    31.5
  );

  // Bloco à direita do cabeçalho: Competência e Emissão
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.text(`${bounds.monthName}/${payload.year}`, pageWidth - marginX - 5, 20, { align: 'right' });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(212, 212, 216);
  doc.text(`Período: ${bounds.rangeLabel}`, pageWidth - marginX - 5, 25.5, { align: 'right' });
  doc.text(`Emitido em ${new Date().toLocaleDateString('pt-BR')}`, pageWidth - marginX - 5, 31, {
    align: 'right',
  });

  // 2. Cartão de Identificação Exclusiva do Professor
  let cursorY = 41;
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(226, 232, 240);
  doc.roundedRect(marginX, cursorY, contentWidth, 21, 2.5, 2.5, 'FD');

  const col1X = marginX + 4;
  const col2X = marginX + contentWidth * 0.44;
  const col3X = marginX + contentWidth * 0.66;
  const col4X = marginX + contentWidth * 0.81;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7);
  doc.setTextColor(113, 113, 122);
  doc.text('PROFISSIONAL', col1X, cursorY + 6);
  doc.text('REGISTRO CONSELHO', col2X, cursorY + 6);
  doc.text('COMISSÃO', col3X, cursorY + 6);
  doc.text('SITUAÇÃO', col4X, cursorY + 6);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(24, 24, 27);
  doc.text(doc.splitTextToSize(payload.instructorName, contentWidth * 0.4)[0] || payload.instructorName, col1X, cursorY + 12.5);

  doc.setFontSize(9);
  doc.setTextColor(63, 63, 70);
  doc.text(payload.instructorCouncil || '-', col2X, cursorY + 12.5);

  doc.setTextColor(15, 118, 110); // teal-700
  doc.text(`${payload.commissionPercentage}%`, col3X, cursorY + 12.5);

  doc.setTextColor(payload.isClosed ? 4 : 180, payload.isClosed ? 120 : 83, payload.isClosed ? 87 : 9);
  doc.text(payload.isClosed ? 'Fechada' : 'Prévia / Aberta', col4X, cursorY + 12.5);

  if (payload.payableStatusLabel || payload.closedAt) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7);
    doc.setTextColor(100, 116, 139);
    const metaText = [
      payload.closedAt ? `Homologada em ${formatIsoToPtBr(payload.closedAt)}` : '',
      payload.payableStatusLabel ? `Contas a Pagar: ${payload.payableStatusLabel}` : '',
    ]
      .filter(Boolean)
      .join('  ·  ');
    if (metaText) {
      doc.text(metaText, col1X, cursorY + 18);
    }
  }

  // 3. Compilado Financeiro do Professor (4 cards de totais individuais)
  cursorY += 26;
  const gap = 3;
  const boxW = (contentWidth - gap * 3) / 4;
  const boxH = 18;
  const extraCommTotal =
    Math.round((payload.totalSingleClassesCommission + payload.totalReplacementCommission) * 100) / 100;

  type RgbTuple = [number, number, number];
  const summaryCards: Array<{
    label: string;
    value: string;
    bg: RgbTuple;
    border: RgbTuple;
    labelColor: RgbTuple;
    valueColor: RgbTuple;
  }> = [
    {
      label: 'ATENDIMENTOS',
      value: `${payload.attendedStudents.length} ${payload.attendedStudents.length === 1 ? 'item' : 'itens'}`,
      bg: [244, 244, 245],
      border: [228, 228, 231],
      labelColor: [113, 113, 122],
      valueColor: [24, 24, 27],
    },
    {
      label: `MATRÍCULAS (${payload.commissionPercentage}%)`,
      value: formatBRL(payload.totalMonthlyCommission),
      bg: [240, 253, 250],
      border: [153, 246, 228],
      labelColor: [15, 118, 110],
      valueColor: [19, 78, 74],
    },
    {
      label: 'AVULSAS & REPOSIÇÕES',
      value: formatBRL(extraCommTotal),
      bg: [250, 245, 255],
      border: [233, 213, 255],
      labelColor: [126, 34, 206],
      valueColor: [88, 28, 135],
    },
    {
      label: 'TOTAL DO PROFESSOR',
      value: formatBRL(payload.totalFinalCommission),
      bg: [19, 78, 74],
      border: [15, 118, 110],
      labelColor: [153, 246, 228],
      valueColor: [255, 255, 255],
    },
  ];

  summaryCards.forEach((card, idx) => {
    const x = marginX + idx * (boxW + gap);
    doc.setFillColor(card.bg[0], card.bg[1], card.bg[2]);
    doc.setDrawColor(card.border[0], card.border[1], card.border[2]);
    doc.roundedRect(x, cursorY, boxW, boxH, 2.5, 2.5, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.5);
    doc.setTextColor(card.labelColor[0], card.labelColor[1], card.labelColor[2]);
    doc.text(card.label, x + 3.5, cursorY + 5.5);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10.5);
    doc.setTextColor(card.valueColor[0], card.valueColor[1], card.valueColor[2]);
    doc.text(card.value, x + 3.5, cursorY + 13.5);
  });

  // 4. Título da Tabela Detalhada
  cursorY += boxH + 7;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(24, 24, 27);
  doc.text('COMPILADO DE ALUNOS E COMISSÕES DO PROFESSOR', marginX, cursorY);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(113, 113, 122);
  doc.text(
    'Exibe exclusivamente as comissões devidas ao profissional (valores integrais ocultados).',
    marginX,
    cursorY + 4.5
  );

  // 5. Tabela com autoTable (sempre em ordem alfabética por aluno)
  const sortedAttendedStudents = [...payload.attendedStudents].sort(
    compareCommissionItemsAlphabetically
  );

  const tableRows =
    sortedAttendedStudents.length > 0
      ? sortedAttendedStudents.map((item, idx) => [
          String(idx + 1),
          item.studentName,
          formatTypeLabel(item.type),
          item.modalityName || '-',
          item.details || '-',
          formatIsoToPtBr(item.date),
          formatBRL(item.commissionAmount),
        ])
      : [['-', 'Nenhum atendimento ou matrícula registrada nesta competência.', '-', '-', '-', '-', formatBRL(0)]];

  autoTable(doc, {
    startY: cursorY + 7,
    margin: { left: marginX, right: marginX, bottom: 22 },
    head: [['#', 'Aluno', 'Tipo', 'Modalidade', 'Detalhamento da Regra', 'Data', 'Comissão']],
    body: tableRows,
    foot: [
      [
        {
          content: `TOTAL DE COMISSÕES A RECEBER — ${payload.instructorName.toUpperCase()} (${bounds.monthName}/${payload.year}):`,
          colSpan: 6,
          styles: { halign: 'right', fontStyle: 'bold', fillColor: [24, 24, 27], textColor: [255, 255, 255] },
        },
        {
          content: formatBRL(payload.totalFinalCommission),
          styles: { halign: 'right', fontStyle: 'bold', fillColor: [24, 24, 27], textColor: [94, 234, 212] },
        },
      ],
    ],
    showFoot: 'lastPage',
    theme: 'grid',
    styles: {
      font: 'helvetica',
      fontSize: 8,
      cellPadding: 2.5,
      textColor: [39, 39, 42],
      lineColor: [228, 228, 231],
      lineWidth: 0.2,
      valign: 'middle',
    },
    headStyles: {
      fillColor: [244, 244, 245],
      textColor: [24, 24, 27],
      fontStyle: 'bold',
      fontSize: 7.8,
    },
    alternateRowStyles: {
      fillColor: [250, 250, 250],
    },
    columnStyles: {
      0: { cellWidth: 8, halign: 'center', textColor: [113, 113, 122] },
      1: { cellWidth: 36, fontStyle: 'bold' },
      2: { cellWidth: 24 },
      3: { cellWidth: 36 },
      4: { cellWidth: 'auto' },
      5: { cellWidth: 19, halign: 'center' },
      6: { cellWidth: 25, halign: 'right', fontStyle: 'bold' },
    },
    didParseCell: (hookData) => {
      if (hookData.section === 'body') {
        const rawItem = sortedAttendedStudents[hookData.row.index];
        if (rawItem && (rawItem.type === 'reposicao_desconto' || rawItem.commissionAmount < 0)) {
          if (hookData.column.index === 2 || hookData.column.index === 6) {
            hookData.cell.styles.textColor = [190, 18, 60];
          }
        }
      }
    },
  });

  // 6. Bloco de Assinaturas (garante espaço suficiente ou cria página)
  let afterTableY = doc.lastAutoTable?.finalY ?? cursorY + 30;
  if (afterTableY + 34 > pageHeight - 16) {
    doc.addPage();
    afterTableY = 20;
  }

  const sigY = afterTableY + 18;
  const sigLineWidth = (contentWidth - 18) / 2;

  doc.setDrawColor(161, 161, 170);
  doc.setLineWidth(0.3);

  // Assinatura do Professor
  doc.line(marginX, sigY, marginX + sigLineWidth, sigY);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(24, 24, 27);
  doc.text(payload.instructorName, marginX + sigLineWidth / 2, sigY + 4.5, { align: 'center' });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(113, 113, 122);
  doc.text(
    `Profissional (${payload.instructorCouncil || 'Registro Profissional'})`,
    marginX + sigLineWidth / 2,
    sigY + 8.5,
    { align: 'center' }
  );

  // Assinatura do Studio
  const rightSigX = marginX + sigLineWidth + 18;
  doc.line(rightSigX, sigY, rightSigX + sigLineWidth, sigY);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(24, 24, 27);
  doc.text(studioName, rightSigX + sigLineWidth / 2, sigY + 4.5, { align: 'center' });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(113, 113, 122);
  doc.text('Direção Geral / Financeiro', rightSigX + sigLineWidth / 2, sigY + 8.5, {
    align: 'center',
  });
}

function addPageFooters(doc: JsPdfWithAutoTable, footerLabel: string): void {
  const totalPages = doc.getNumberOfPages();
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();

  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7);
    doc.setTextColor(161, 161, 170);
    doc.text(footerLabel, 14, pageHeight - 8);
    doc.text(`Página ${p} de ${totalPages}`, pageWidth - 14, pageHeight - 8, { align: 'right' });
  }
}

/**
 * Gera e baixa um PDF limpo e exclusivo para UM único professor.
 */
export function buildIndividualCommissionPdfDocument(
  payload: IndividualCommissionPdfPayload,
  companyData?: Partial<CompanyData>
): JsPdfWithAutoTable {
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
  }) as JsPdfWithAutoTable;

  renderSingleInstructorReportSection(doc, payload, companyData);
  const bounds = getMonthCalendarBounds(payload.month, payload.year);
  addPageFooters(
    doc,
    `Relatório Individual — ${payload.instructorName} · Competência ${bounds.monthName}/${payload.year}`
  );
  return doc;
}

export function exportIndividualCommissionPdf(
  payload: IndividualCommissionPdfPayload,
  companyData?: Partial<CompanyData>
): void {
  const doc = buildIndividualCommissionPdfDocument(payload, companyData);
  const safeName = sanitizeFilePart(payload.instructorName);
  const monthStr = String(payload.month).padStart(2, '0');
  doc.save(`Comissao_Individual_${safeName}_${monthStr}_${payload.year}.pdf`);
}

/**
 * Gera um PDF contendo relatórios individuais separados (cada professor inicia em uma nova página, nunca misturados).
 */
export function buildBatchIndividualCommissionsPdfDocument(
  payloads: IndividualCommissionPdfPayload[],
  month: number,
  year: number,
  companyData?: Partial<CompanyData>
): JsPdfWithAutoTable {
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
  }) as JsPdfWithAutoTable;

  payloads.forEach((payload, index) => {
    if (index > 0) {
      doc.addPage();
    }
    renderSingleInstructorReportSection(doc, payload, companyData);
  });

  const bounds = getMonthCalendarBounds(month, year);
  addPageFooters(
    doc,
    `Relatórios Individuais Separados (${payloads.length} professor(es)) · Competência ${bounds.monthName}/${year}`
  );
  return doc;
}

export function exportBatchIndividualCommissionsPdf(
  payloads: IndividualCommissionPdfPayload[],
  month: number,
  year: number,
  companyData?: Partial<CompanyData>
): void {
  if (payloads.length === 0) return;
  if (payloads.length === 1) {
    exportIndividualCommissionPdf(payloads[0], companyData);
    return;
  }
  const doc = buildBatchIndividualCommissionsPdfDocument(payloads, month, year, companyData);
  const monthStr = String(month).padStart(2, '0');
  doc.save(`Comissoes_Relatorios_Individuais_${monthStr}_${year}.pdf`);
}
