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
