import { BillingType, Modality } from '../types/studio';
import { getConfiguredPlanKeys } from './modalityPlans';

export type ModalitySortMode =
  | 'alpha_asc'
  | 'alpha_desc'
  | 'type_alpha'
  | 'price_asc'
  | 'price_desc';

export const BILLING_TYPE_ORDER: Record<BillingType, number> = {
  mensalidade: 1,
  pacote: 2,
  aula_avulsa: 3,
  reposicao: 4,
};

export const BILLING_TYPE_BLOCKS: Array<{
  type: BillingType;
  title: string;
  subtitle: string;
}> = [
  {
    type: 'mensalidade',
    title: 'Mensalidades',
    subtitle: 'Planos recorrentes com frequência semanal definida',
  },
  {
    type: 'pacote',
    title: 'Pacotes de Aulas',
    subtitle: 'Planos fechados com quantidade fixa de atendimentos',
  },
  {
    type: 'aula_avulsa',
    title: 'Aulas Avulsas',
    subtitle: 'Sessões pontuais cobradas por atendimento',
  },
  {
    type: 'reposicao',
    title: 'Reposições',
    subtitle: 'Aulas de reposição atendidas por outro professor',
  },
];

const PLAN_SORT_ORDER: Record<string, number> = {
  mensal: 1,
  trimestral: 2,
  semestral: 3,
  anual: 4,
};

export function normalizeModalityNameForSort(value: string): string {
  return (value || '').replace(/\s+/g, ' ').trim();
}

function getModalityPlanSortRank(mod: Modality): number {
  const keys = getConfiguredPlanKeys(mod);
  if (keys.length === 0) return 1;
  return Math.min(...keys.map((k) => PLAN_SORT_ORDER[k] ?? 99));
}

export function compareModalityNames(a: string, b: string): number {
  return normalizeModalityNameForSort(a).localeCompare(
    normalizeModalityNameForSort(b),
    'pt-BR',
    {
      sensitivity: 'base',
      numeric: true,
    }
  );
}

function compareByNameAndPlan(a: Modality, b: Modality, desc = false): number {
  const nameDiff = desc
    ? compareModalityNames(b.name, a.name)
    : compareModalityNames(a.name, b.name);
  if (nameDiff !== 0) return nameDiff;

  const planDiff = getModalityPlanSortRank(a) - getModalityPlanSortRank(b);
  if (planDiff !== 0) return desc ? -planDiff : planDiff;

  const typeDiff =
    (BILLING_TYPE_ORDER[a.billingType] ?? 99) -
    (BILLING_TYPE_ORDER[b.billingType] ?? 99);
  if (typeDiff !== 0) return typeDiff;

  if (a.price !== b.price) return a.price - b.price;
  return a.id.localeCompare(b.id);
}

export function sortModalities(
  modalities: Modality[],
  mode: ModalitySortMode = 'type_alpha'
): Modality[] {
  return [...modalities].sort((a, b) => {
    if (mode === 'type_alpha') {
      const typeDiff =
        (BILLING_TYPE_ORDER[a.billingType] ?? 99) -
        (BILLING_TYPE_ORDER[b.billingType] ?? 99);
      if (typeDiff !== 0) return typeDiff;
      return compareByNameAndPlan(a, b, false);
    }

    if (mode === 'alpha_asc') {
      return compareByNameAndPlan(a, b, false);
    }

    if (mode === 'alpha_desc') {
      return compareByNameAndPlan(a, b, true);
    }

    if (mode === 'price_asc') {
      if (a.price !== b.price) return a.price - b.price;
      return compareByNameAndPlan(a, b, false);
    }

    if (mode === 'price_desc') {
      if (a.price !== b.price) return b.price - a.price;
      return compareByNameAndPlan(a, b, false);
    }

    return compareByNameAndPlan(a, b, false);
  });
}
