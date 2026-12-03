import { BillingType, Modality } from '../types/studio';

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

export function compareModalityNames(a: string, b: string): number {
  return a.trim().localeCompare(b.trim(), 'pt-BR', {
    sensitivity: 'base',
    numeric: true,
  });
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
      return compareModalityNames(a.name, b.name);
    }

    if (mode === 'alpha_asc') {
      return compareModalityNames(a.name, b.name);
    }

    if (mode === 'alpha_desc') {
      return compareModalityNames(b.name, a.name);
    }

    if (mode === 'price_asc') {
      if (a.price !== b.price) return a.price - b.price;
      return compareModalityNames(a.name, b.name);
    }

    if (mode === 'price_desc') {
      if (a.price !== b.price) return b.price - a.price;
      return compareModalityNames(a.name, b.name);
    }

    return compareModalityNames(a.name, b.name);
  });
}
