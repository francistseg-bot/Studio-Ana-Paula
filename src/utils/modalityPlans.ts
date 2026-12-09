import { Modality, ModalityPlanPeriod, ModalityPlanPrices } from '../types/studio';

export interface ModalityPlanDefinition {
  key: ModalityPlanPeriod;
  label: string;
  shortLabel: string;
  months: number;
}

export const MODALITY_PLAN_OPTIONS: ModalityPlanDefinition[] = [
  { key: 'mensal', label: 'Mensal', shortLabel: 'Mensal (1 mês)', months: 1 },
  { key: 'trimestral', label: 'Trimestral', shortLabel: 'Trimestral (3 meses)', months: 3 },
  { key: 'semestral', label: 'Semestral', shortLabel: 'Semestral (6 meses)', months: 6 },
  { key: 'anual', label: 'Anual', shortLabel: 'Anual (12 meses)', months: 12 },
];

export interface ResolvedModalityPlanOption extends ModalityPlanDefinition {
  monthlyPrice: number;
  totalCyclePrice: number;
  isExplicitlyConfigured: boolean;
}

function roundPrice(val: number): number {
  return Math.round((val + Number.EPSILON) * 100) / 100;
}

export function getPlanPeriodDefinition(planPeriod?: ModalityPlanPeriod): ModalityPlanDefinition {
  return (
    MODALITY_PLAN_OPTIONS.find((opt) => opt.key === planPeriod) || MODALITY_PLAN_OPTIONS[0]
  );
}

export function getPlanPeriodLabel(planPeriod?: ModalityPlanPeriod): string {
  return getPlanPeriodDefinition(planPeriod).label;
}

export function getPlanPeriodMonths(planPeriod?: ModalityPlanPeriod): number {
  return getPlanPeriodDefinition(planPeriod).months;
}

export function hasConfiguredPlanPrices(modality?: Modality | null): boolean {
  if (!modality?.planPrices) return false;
  return MODALITY_PLAN_OPTIONS.some(
    (opt) => typeof modality.planPrices?.[opt.key] === 'number'
  );
}

/**
 * Retorna os planos disponíveis de uma modalidade com seus respectivos valores mensais e totais de ciclo.
 * Caso a modalidade ainda não possua planPrices configurado (legado), disponibiliza todos os 4 planos
 * com o valor padrão da modalidade como ponto de partida editável.
 */
export function getAvailableModalityPlanOptions(
  modality?: Modality | null,
  includePeriodFallback?: ModalityPlanPeriod
): ResolvedModalityPlanOption[] {
  if (!modality) return [];

  const configured = hasConfiguredPlanPrices(modality);
  if (!configured) {
    return MODALITY_PLAN_OPTIONS.map((opt) => ({
      ...opt,
      monthlyPrice: roundPrice(Math.max(0, modality.price || 0)),
      totalCyclePrice: roundPrice(Math.max(0, modality.price || 0) * opt.months),
      isExplicitlyConfigured: opt.key === 'mensal',
    }));
  }

  const prices = modality.planPrices as ModalityPlanPrices;
  const resolved: ResolvedModalityPlanOption[] = [];

  MODALITY_PLAN_OPTIONS.forEach((opt) => {
    const val = prices[opt.key];
    if (typeof val === 'number' && !Number.isNaN(val)) {
      const safeVal = roundPrice(Math.max(0, val));
      resolved.push({
        ...opt,
        monthlyPrice: safeVal,
        totalCyclePrice: roundPrice(safeVal * opt.months),
        isExplicitlyConfigured: true,
      });
    } else if (includePeriodFallback && opt.key === includePeriodFallback) {
      const safeFallback = roundPrice(Math.max(0, modality.price || 0));
      resolved.push({
        ...opt,
        monthlyPrice: safeFallback,
        totalCyclePrice: roundPrice(safeFallback * opt.months),
        isExplicitlyConfigured: false,
      });
    }
  });

  if (resolved.length === 0) {
    const safePrice = roundPrice(Math.max(0, modality.price || 0));
    return [
      {
        ...MODALITY_PLAN_OPTIONS[0],
        monthlyPrice: safePrice,
        totalCyclePrice: safePrice,
        isExplicitlyConfigured: false,
      },
    ];
  }

  return resolved;
}

export function getModalityPriceForPlan(
  modality: Modality | undefined | null,
  planPeriod: ModalityPlanPeriod = 'mensal'
): number {
  if (!modality) return 0;
  const configuredVal = modality.planPrices?.[planPeriod];
  if (typeof configuredVal === 'number' && !Number.isNaN(configuredVal)) {
    return roundPrice(Math.max(0, configuredVal));
  }
  return roundPrice(Math.max(0, modality.price || 0));
}

export function getPrimaryPriceFromPlanPrices(
  planPrices: ModalityPlanPrices | undefined,
  fallbackPrice: number
): number {
  if (!planPrices) return roundPrice(Math.max(0, fallbackPrice || 0));
  if (typeof planPrices.mensal === 'number') return roundPrice(Math.max(0, planPrices.mensal));
  for (const opt of MODALITY_PLAN_OPTIONS) {
    const v = planPrices[opt.key];
    if (typeof v === 'number') return roundPrice(Math.max(0, v));
  }
  return roundPrice(Math.max(0, fallbackPrice || 0));
}

export interface PlanColorTheme {
  key: ModalityPlanPeriod;
  badgeClass: string;
  softBadgeClass: string;
  pillBoxClass: string;
  activeButtonClass: string;
  inactiveButtonClass: string;
  cardSurfaceClass: string;
  priceAccentClass: string;
  editorRowClass: string;
  subtextOnActiveClass: string;
}

const PLAN_COLOR_THEMES: Record<ModalityPlanPeriod, PlanColorTheme> = {
  mensal: {
    key: 'mensal',
    badgeClass: 'bg-teal-100 text-teal-900 border-teal-300',
    softBadgeClass: 'bg-teal-50 text-teal-800 border-teal-200',
    pillBoxClass: 'bg-teal-50/70 border-teal-200/70 text-teal-900',
    activeButtonClass: 'bg-teal-700 text-white border-teal-700 shadow-2xs',
    inactiveButtonClass:
      'bg-zinc-50 text-zinc-700 border-zinc-200 hover:bg-teal-50/50 hover:border-teal-300',
    cardSurfaceClass: 'bg-white border-zinc-200 hover:border-teal-500/80 shadow-2xs',
    priceAccentClass: 'text-zinc-900',
    editorRowClass: 'bg-white border-teal-200/90',
    subtextOnActiveClass: 'text-teal-100',
  },
  trimestral: {
    key: 'trimestral',
    badgeClass: 'bg-sky-100 text-sky-950 border-sky-300',
    softBadgeClass: 'bg-sky-50 text-sky-900 border-sky-300',
    pillBoxClass: 'bg-sky-50 border-sky-300 text-sky-950',
    activeButtonClass: 'bg-sky-600 text-white border-sky-600 shadow-2xs',
    inactiveButtonClass:
      'bg-sky-50/40 text-sky-900 border-sky-200 hover:bg-sky-50 hover:border-sky-400',
    cardSurfaceClass:
      'bg-sky-50/60 border-sky-300 hover:border-sky-500 ring-1 ring-sky-200/70 shadow-2xs',
    priceAccentClass: 'text-sky-950',
    editorRowClass: 'bg-sky-50/70 border-sky-300',
    subtextOnActiveClass: 'text-sky-100',
  },
  semestral: {
    key: 'semestral',
    badgeClass: 'bg-amber-100 text-amber-950 border-amber-300',
    softBadgeClass: 'bg-amber-50 text-amber-900 border-amber-300',
    pillBoxClass: 'bg-amber-50 border-amber-300 text-amber-950',
    activeButtonClass: 'bg-amber-600 text-white border-amber-600 shadow-2xs',
    inactiveButtonClass:
      'bg-amber-50/40 text-amber-900 border-amber-200 hover:bg-amber-50 hover:border-amber-400',
    cardSurfaceClass:
      'bg-amber-50/60 border-amber-300 hover:border-amber-500 ring-1 ring-amber-200/80 shadow-2xs',
    priceAccentClass: 'text-amber-950',
    editorRowClass: 'bg-amber-50/70 border-amber-300',
    subtextOnActiveClass: 'text-amber-100',
  },
  anual: {
    key: 'anual',
    badgeClass: 'bg-indigo-100 text-indigo-950 border-indigo-300',
    softBadgeClass: 'bg-indigo-50 text-indigo-900 border-indigo-300',
    pillBoxClass: 'bg-indigo-50 border-indigo-300 text-indigo-950',
    activeButtonClass: 'bg-indigo-600 text-white border-indigo-600 shadow-2xs',
    inactiveButtonClass:
      'bg-indigo-50/40 text-indigo-900 border-indigo-200 hover:bg-indigo-50 hover:border-indigo-400',
    cardSurfaceClass:
      'bg-indigo-50/65 border-indigo-300 hover:border-indigo-500 ring-1 ring-indigo-200/80 shadow-2xs',
    priceAccentClass: 'text-indigo-950',
    editorRowClass: 'bg-indigo-50/70 border-indigo-300',
    subtextOnActiveClass: 'text-indigo-100',
  },
};

export function getPlanColorTheme(planPeriod?: ModalityPlanPeriod): PlanColorTheme {
  return PLAN_COLOR_THEMES[planPeriod || 'mensal'] || PLAN_COLOR_THEMES.mensal;
}

export function getConfiguredPlanKeys(modality?: Modality | null): ModalityPlanPeriod[] {
  if (!modality?.planPrices) return [];
  return MODALITY_PLAN_OPTIONS.filter(
    (opt) => typeof modality.planPrices?.[opt.key] === 'number'
  ).map((opt) => opt.key);
}

export interface ModalityHighlightInfo {
  primaryPlan: ModalityPlanPeriod;
  configuredPlans: ModalityPlanPeriod[];
  nonMonthlyPlans: ModalityPlanPeriod[];
  hasNonMonthly: boolean;
  isNonMonthlyOnly: boolean;
}

export function getModalityHighlightPlan(modality?: Modality | null): ModalityHighlightInfo {
  if (!modality || modality.billingType !== 'mensalidade') {
    return {
      primaryPlan: 'mensal',
      configuredPlans: [],
      nonMonthlyPlans: [],
      hasNonMonthly: false,
      isNonMonthlyOnly: false,
    };
  }

  const configuredPlans = getConfiguredPlanKeys(modality);
  const nonMonthlyPlans = configuredPlans.filter((k) => k !== 'mensal');
  const hasNonMonthly = nonMonthlyPlans.length > 0;
  const hasMensal = configuredPlans.includes('mensal');
  const isNonMonthlyOnly = hasNonMonthly && !hasMensal;
  const primaryPlan: ModalityPlanPeriod =
    nonMonthlyPlans.length > 0
      ? nonMonthlyPlans[nonMonthlyPlans.length - 1]
      : configuredPlans[0] || 'mensal';

  return {
    primaryPlan,
    configuredPlans,
    nonMonthlyPlans,
    hasNonMonthly,
    isNonMonthlyOnly,
  };
}

export function getModalityPlanBadgeSuffix(modality?: Modality | null): string {
  const info = getModalityHighlightPlan(modality);
  if (!info.hasNonMonthly) return '';
  if (info.isNonMonthlyOnly) {
    return ` [${info.nonMonthlyPlans.map((k) => getPlanPeriodLabel(k)).join(' / ')}]`;
  }
  return '';
}
