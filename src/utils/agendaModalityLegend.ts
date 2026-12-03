import {
  AgendaClassSession,
  BillingType,
  ClassStudentSlot,
  Modality,
  Student,
} from '../types/studio';
import { BILLING_TYPE_BLOCKS, compareModalityNames } from './modalitySort';
import { getStudentEnrollments } from './studentEnrollments';
import { getEnrollmentSlots } from './enrollmentSchedule';
import { DAY_NAME_TO_NUMBER } from './scheduleSlots';

export type LegendColorKey =
  | 'teal'
  | 'orange'
  | 'indigo'
  | 'sky'
  | 'rose'
  | 'emerald'
  | 'amber'
  | 'purple'
  | 'cyan'
  | 'fuchsia';

export interface LegendColorTheme {
  key: LegendColorKey;
  swatchBg: string;
  borderLeft: string;
  badgeClass: string;
  nameBannerClass: string;
  nameTextClass: string;
  weekChipClass: string;
  legendActiveClass: string;
}

export const LEGEND_COLOR_THEMES: Record<LegendColorKey, LegendColorTheme> = {
  teal: {
    key: 'teal',
    swatchBg: 'bg-teal-500',
    borderLeft: 'border-l-4 border-l-teal-500',
    badgeClass: 'bg-teal-50 text-teal-800 border-teal-200',
    nameBannerClass: 'bg-teal-50/90 border-teal-200/80',
    nameTextClass: 'text-teal-950',
    weekChipClass: 'bg-teal-50 text-teal-950 border-teal-200/90',
    legendActiveClass: 'bg-teal-100 border-teal-500 text-teal-950 ring-1 ring-teal-500',
  },
  orange: {
    key: 'orange',
    swatchBg: 'bg-orange-500',
    borderLeft: 'border-l-4 border-l-orange-500',
    badgeClass: 'bg-orange-50 text-orange-800 border-orange-200',
    nameBannerClass: 'bg-orange-50/90 border-orange-200/80',
    nameTextClass: 'text-orange-950',
    weekChipClass: 'bg-orange-50 text-orange-950 border-orange-200/90',
    legendActiveClass: 'bg-orange-100 border-orange-500 text-orange-950 ring-1 ring-orange-500',
  },
  indigo: {
    key: 'indigo',
    swatchBg: 'bg-indigo-500',
    borderLeft: 'border-l-4 border-l-indigo-500',
    badgeClass: 'bg-indigo-50 text-indigo-800 border-indigo-200',
    nameBannerClass: 'bg-indigo-50/90 border-indigo-200/80',
    nameTextClass: 'text-indigo-950',
    weekChipClass: 'bg-indigo-50 text-indigo-950 border-indigo-200/90',
    legendActiveClass: 'bg-indigo-100 border-indigo-500 text-indigo-950 ring-1 ring-indigo-500',
  },
  sky: {
    key: 'sky',
    swatchBg: 'bg-sky-500',
    borderLeft: 'border-l-4 border-l-sky-500',
    badgeClass: 'bg-sky-50 text-sky-800 border-sky-200',
    nameBannerClass: 'bg-sky-50/90 border-sky-200/80',
    nameTextClass: 'text-sky-950',
    weekChipClass: 'bg-sky-50 text-sky-950 border-sky-200/90',
    legendActiveClass: 'bg-sky-100 border-sky-500 text-sky-950 ring-1 ring-sky-500',
  },
  rose: {
    key: 'rose',
    swatchBg: 'bg-rose-500',
    borderLeft: 'border-l-4 border-l-rose-500',
    badgeClass: 'bg-rose-50 text-rose-800 border-rose-200',
    nameBannerClass: 'bg-rose-50/90 border-rose-200/80',
    nameTextClass: 'text-rose-950',
    weekChipClass: 'bg-rose-50 text-rose-950 border-rose-200/90',
    legendActiveClass: 'bg-rose-100 border-rose-500 text-rose-950 ring-1 ring-rose-500',
  },
  emerald: {
    key: 'emerald',
    swatchBg: 'bg-emerald-500',
    borderLeft: 'border-l-4 border-l-emerald-500',
    badgeClass: 'bg-emerald-50 text-emerald-800 border-emerald-200',
    nameBannerClass: 'bg-emerald-50/90 border-emerald-200/80',
    nameTextClass: 'text-emerald-950',
    weekChipClass: 'bg-emerald-50 text-emerald-950 border-emerald-200/90',
    legendActiveClass: 'bg-emerald-100 border-emerald-500 text-emerald-950 ring-1 ring-emerald-500',
  },
  amber: {
    key: 'amber',
    swatchBg: 'bg-amber-500',
    borderLeft: 'border-l-4 border-l-amber-500',
    badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
    nameBannerClass: 'bg-amber-50/90 border-amber-200/80',
    nameTextClass: 'text-amber-950',
    weekChipClass: 'bg-amber-50 text-amber-950 border-amber-200/90',
    legendActiveClass: 'bg-amber-100 border-amber-500 text-amber-950 ring-1 ring-amber-500',
  },
  purple: {
    key: 'purple',
    swatchBg: 'bg-purple-500',
    borderLeft: 'border-l-4 border-l-purple-500',
    badgeClass: 'bg-purple-50 text-purple-800 border-purple-200',
    nameBannerClass: 'bg-purple-50/90 border-purple-200/80',
    nameTextClass: 'text-purple-950',
    weekChipClass: 'bg-purple-50 text-purple-950 border-purple-200/90',
    legendActiveClass: 'bg-purple-100 border-purple-500 text-purple-950 ring-1 ring-purple-500',
  },
  cyan: {
    key: 'cyan',
    swatchBg: 'bg-cyan-500',
    borderLeft: 'border-l-4 border-l-cyan-500',
    badgeClass: 'bg-cyan-50 text-cyan-800 border-cyan-200',
    nameBannerClass: 'bg-cyan-50/90 border-cyan-200/80',
    nameTextClass: 'text-cyan-950',
    weekChipClass: 'bg-cyan-50 text-cyan-950 border-cyan-200/90',
    legendActiveClass: 'bg-cyan-100 border-cyan-500 text-cyan-950 ring-1 ring-cyan-500',
  },
  fuchsia: {
    key: 'fuchsia',
    swatchBg: 'bg-fuchsia-500',
    borderLeft: 'border-l-4 border-l-fuchsia-500',
    badgeClass: 'bg-fuchsia-50 text-fuchsia-800 border-fuchsia-200',
    nameBannerClass: 'bg-fuchsia-50/90 border-fuchsia-200/80',
    nameTextClass: 'text-fuchsia-950',
    weekChipClass: 'bg-fuchsia-50 text-fuchsia-950 border-fuchsia-200/90',
    legendActiveClass: 'bg-fuchsia-100 border-fuchsia-500 text-fuchsia-950 ring-1 ring-fuchsia-500',
  },
};

const PALETTE_ORDER: LegendColorKey[] = [
  'teal',
  'orange',
  'indigo',
  'sky',
  'rose',
  'emerald',
  'amber',
  'purple',
  'cyan',
  'fuchsia',
];

function normalizeText(value?: string): string {
  return (value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toLowerCase();
}

/**
 * Extrai apenas o título principal da modalidade removendo indicadores de frequência semanal
 * (ex: "(1x na semana)", "(2x na semana)", "(3x/sem)", "- 2x por semana", "2x/semana").
 */
export function extractModalityBaseTitle(name: string): string {
  const original = (name || '').trim();
  if (!original) return 'Modalidade';

  const cleaned = original
    // Remove "(1x na semana)", "(2x/sem)", "(3x por semana)", "(2x)"
    .replace(/\(\s*\d+\s*x(?:\s*(?:na|por|p\/)?\s*sem(?:ana)?|\/\s*sem(?:ana)?)?\s*\)/gi, ' ')
    // Remove "- 2x na semana", "/ 3x/sem", "| 2x" no final
    .replace(/[-–|/]\s*\d+\s*x(?:\s*(?:na|por|p\/)?\s*sem(?:ana)?|\/\s*sem(?:ana)?)?\s*$/gi, ' ')
    // Remove "2x na semana", "3x por semana", "2x/sem" no final sem parênteses
    .replace(/\s+\d+\s*x\s*(?:(?:na|por|p\/)\s*sem(?:ana)?|\/\s*sem(?:ana)?|sem(?:ana)?)\s*$/gi, ' ')
    // Normaliza espaços e remove separadores soltos no final
    .replace(/\s{2,}/g, ' ')
    .replace(/[-–|/,\s]+$/g, '')
    .trim();

  return cleaned || original;
}

export function inferSemanticColorKey(
  titleOrName?: string,
  billingType?: BillingType
): LegendColorKey {
  const norm = normalizeText(titleOrName);
  if (norm.includes('funcional') || norm.includes('treinamento')) return 'orange';
  if (norm.includes('personal')) return 'indigo';
  if (norm.includes('gestacional') || norm.includes('pos-parto') || norm.includes('pos parto')) return 'rose';
  if (norm.includes('fisioter') || norm.includes('reabilit')) return 'sky';
  if (norm.includes('pilates')) return 'teal';

  if (billingType === 'reposicao') return 'purple';
  if (billingType === 'pacote') return 'emerald';
  if (billingType === 'aula_avulsa') return 'amber';
  return 'teal';
}

export interface AgendaLegendEntry {
  key: string;
  baseTitle: string;
  billingType: BillingType;
  modalityIds: string[];
  theme: LegendColorTheme;
}

export interface AgendaLegendBlock {
  type: BillingType;
  title: string;
  entries: AgendaLegendEntry[];
}

export interface AgendaLegendIndex {
  blocks: AgendaLegendBlock[];
  byKey: Map<string, AgendaLegendEntry>;
  byModalityId: Map<string, AgendaLegendEntry>;
  byNormalizedBaseTitle: Map<string, AgendaLegendEntry>;
  byBillingTypeFirst: Map<BillingType, AgendaLegendEntry>;
}

/**
 * Agrupa modalidades ativas seguindo a separação por blocos de 2.3 Modalidades,
 * consolidando títulos repetidos (ex: 1x, 2x, 3x na semana) em uma única entrada por título.
 */
export function buildAgendaLegendIndex(modalities: Modality[]): AgendaLegendIndex {
  const activeModalities = modalities.filter(m => m.active);
  const blocks: AgendaLegendBlock[] = [];
  const byKey = new Map<string, AgendaLegendEntry>();
  const byModalityId = new Map<string, AgendaLegendEntry>();
  const byNormalizedBaseTitle = new Map<string, AgendaLegendEntry>();
  const byBillingTypeFirst = new Map<BillingType, AgendaLegendEntry>();
  const usedColorKeys = new Set<LegendColorKey>();

  BILLING_TYPE_BLOCKS.forEach(blockMeta => {
    const blockMods = activeModalities.filter(m => m.billingType === blockMeta.type);
    if (blockMods.length === 0) return;

    const groupedByTitle = new Map<
      string,
      { baseTitle: string; modalityIds: string[] }
    >();

    blockMods.forEach(mod => {
      const baseTitle = extractModalityBaseTitle(mod.name);
      const normTitle = normalizeText(baseTitle);
      const existing = groupedByTitle.get(normTitle);
      if (existing) {
        existing.modalityIds.push(mod.id);
      } else {
        groupedByTitle.set(normTitle, {
          baseTitle,
          modalityIds: [mod.id],
        });
      }
    });

    const sortedTitles = Array.from(groupedByTitle.entries()).sort((a, b) =>
      compareModalityNames(a[1].baseTitle, b[1].baseTitle)
    );

    const entries: AgendaLegendEntry[] = sortedTitles.map(([normTitle, info]) => {
      const preferredKey = inferSemanticColorKey(info.baseTitle, blockMeta.type);
      const chosenKey =
        !usedColorKeys.has(preferredKey)
          ? preferredKey
          : PALETTE_ORDER.find(k => !usedColorKeys.has(k)) || preferredKey;

      usedColorKeys.add(chosenKey);

      const entry: AgendaLegendEntry = {
        key: `${blockMeta.type}::${normTitle}`,
        baseTitle: info.baseTitle,
        billingType: blockMeta.type,
        modalityIds: info.modalityIds,
        theme: LEGEND_COLOR_THEMES[chosenKey],
      };

      byKey.set(entry.key, entry);
      info.modalityIds.forEach(id => byModalityId.set(id, entry));
      if (!byNormalizedBaseTitle.has(normTitle)) {
        byNormalizedBaseTitle.set(normTitle, entry);
      }
      if (!byBillingTypeFirst.has(blockMeta.type)) {
        byBillingTypeFirst.set(blockMeta.type, entry);
      }

      return entry;
    });

    blocks.push({
      type: blockMeta.type,
      title: blockMeta.title,
      entries,
    });
  });

  return {
    blocks,
    byKey,
    byModalityId,
    byNormalizedBaseTitle,
    byBillingTypeFirst,
  };
}

export interface ResolvedSlotLegendInfo {
  legendKey: string;
  baseTitle: string;
  fullModalityName: string;
  theme: LegendColorTheme;
}

export function resolveSlotLegendInfo(params: {
  slot: ClassStudentSlot;
  session?: AgendaClassSession;
  studentById: Map<string, Student>;
  modalities: Modality[];
  legendIndex: AgendaLegendIndex;
}): ResolvedSlotLegendInfo {
  const { slot, session, studentById, modalities, legendIndex } = params;
  const student = studentById.get(slot.studentId);
  const enrollments = getStudentEnrollments(student);

  // 1. Reposição explícita
  if (slot.isReplacement) {
    const repEntry = legendIndex.byBillingTypeFirst.get('reposicao');
    const repMod = modalities.find(m => m.billingType === 'reposicao');
    if (repEntry) {
      return {
        legendKey: repEntry.key,
        baseTitle: repEntry.baseTitle,
        fullModalityName: repMod?.name || repEntry.baseTitle,
        theme: repEntry.theme,
      };
    }
    return {
      legendKey: 'reposicao::aula de reposicao',
      baseTitle: 'Aula de Reposição',
      fullModalityName: repMod?.name || 'Aula de Reposição',
      theme: LEGEND_COLOR_THEMES.purple,
    };
  }

  // Descobre exatamente qual matrícula do aluno originou este horário
  const sessionDayOfWeek = session?.date
    ? new Date(session.date + 'T12:00:00').getDay()
    : undefined;

  const matchedEnrollment =
    (slot.enrollmentId && enrollments.find(e => e.id === slot.enrollmentId)) ||
    (slot.modalityId && enrollments.find(e => e.modalityId === slot.modalityId)) ||
    (slot.modalityName && enrollments.find(e => e.modalityName === slot.modalityName)) ||
    (slot.notes && enrollments.find(e => e.modalityName && slot.notes?.includes(e.modalityName))) ||
    (session && sessionDayOfWeek !== undefined
      ? enrollments.find(e =>
          getEnrollmentSlots(e).some(
            es =>
              DAY_NAME_TO_NUMBER[es.day] === sessionDayOfWeek &&
              es.time === session.time &&
              (!es.instructorId || !session.instructorId || es.instructorId === session.instructorId)
          )
        )
      : undefined) ||
    enrollments[0];

  // 2. Matrícula por ID da modalidade
  const enrollmentModId = slot.modalityId || matchedEnrollment?.modalityId;
  if (enrollmentModId) {
    const entryById = legendIndex.byModalityId.get(enrollmentModId);
    if (entryById) {
      const mod = modalities.find(m => m.id === enrollmentModId);
      return {
        legendKey: entryById.key,
        baseTitle: entryById.baseTitle,
        fullModalityName:
          mod?.name ||
          slot.modalityName ||
          matchedEnrollment?.modalityName ||
          entryById.baseTitle,
        theme: entryById.theme,
      };
    }
  }

  // 3. Nome da modalidade na matrícula ou sessão
  const rawName =
    slot.modalityName ||
    matchedEnrollment?.modalityName ||
    session?.modalityName ||
    'Pilates em Aparelhos';
  const baseFromRaw = extractModalityBaseTitle(rawName);
  const normBase = normalizeText(baseFromRaw);

  const entryByTitle = legendIndex.byNormalizedBaseTitle.get(normBase);
  if (entryByTitle) {
    return {
      legendKey: entryByTitle.key,
      baseTitle: entryByTitle.baseTitle,
      fullModalityName: rawName,
      theme: entryByTitle.theme,
    };
  }

  // Fallback semântico caso venha de modalidade inativa ou nome customizado
  const fallbackKey = inferSemanticColorKey(baseFromRaw);
  return {
    legendKey: `fallback::${normBase}`,
    baseTitle: baseFromRaw,
    fullModalityName: rawName,
    theme: LEGEND_COLOR_THEMES[fallbackKey],
  };
}
