import { StudioUnitId } from '../types/studio';

export interface StudioUnitDefinition {
  id: StudioUnitId;
  label: string;
  shortLabel: string;
  subtitle: string;
  collectionPrefix: string;
  storagePrefix: string;
}

export type UnitScopedCollectionBase =
  | 'students'
  | 'modalities'
  | 'instructors'
  | 'agendaSessions'
  | 'expenses'
  | 'expenseCategories'
  | 'commissionClosings'
  | 'settings';

export const STUDIO_UNITS: StudioUnitDefinition[] = [
  {
    id: 'unidade-1',
    label: 'Unidade 1',
    shortLabel: 'Unid. 1',
    subtitle: 'Operação Principal (Matriz)',
    collectionPrefix: '',
    storagePrefix: '',
  },
  {
    id: 'unidade-2',
    label: 'Unidade 2',
    shortLabel: 'Unid. 2',
    subtitle: '2º CNPJ / Nova Operação',
    collectionPrefix: 'u2_',
    storagePrefix: 'u2_',
  },
];

export const ALL_UNIT_IDS: StudioUnitId[] = STUDIO_UNITS.map((u) => u.id);

export function getUnitDefinition(unitId: StudioUnitId): StudioUnitDefinition {
  return STUDIO_UNITS.find((u) => u.id === unitId) || STUDIO_UNITS[0];
}

export function getUnitLabel(unitId: StudioUnitId): string {
  return getUnitDefinition(unitId).label;
}

export function getUnitCollectionName(
  unitId: StudioUnitId,
  baseCollection: UnitScopedCollectionBase
): string {
  const def = getUnitDefinition(unitId);
  return `${def.collectionPrefix}${baseCollection}`;
}

export function getUnitStorageKey(unitId: StudioUnitId, key: string): string {
  const def = getUnitDefinition(unitId);
  return `${def.storagePrefix}${key}`;
}
