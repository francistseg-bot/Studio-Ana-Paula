import { Instructor, MainNavigation, Student, StudioUnitId, UserAccount } from '../types/studio';
import { getInstructorShareForEnrollment } from './enrollmentSchedule';
import { getStudentEnrollments } from './studentEnrollments';
import { ALL_UNIT_IDS } from './units';

export interface PermissionDefinition {
  id: string;
  label: string;
  description: string;
}

export const AVAILABLE_PERMISSIONS: PermissionDefinition[] = [
  {
    id: 'Acesso Total',
    label: 'Acesso Total',
    description: 'Acesso irrestrito a todos os menus e configurações',
  },
  {
    id: 'Visualizar Visão Geral',
    label: '1. Visão Geral (Hub)',
    description: 'Painel inicial do Studio e aniversariantes',
  },
  {
    id: 'Configurar Studio',
    label: '2.1 Empresa & Contrato',
    description: 'Dados da empresa e modelo de contrato',
  },
  {
    id: 'Gerenciar Usuários',
    label: '2.2 Usuários',
    description: 'Cadastrar usuários e controlar permissões',
  },
  {
    id: 'Editar Modalidades',
    label: '2.3 Modalidades',
    description: 'Planos, valores e reajustes',
  },
  {
    id: 'Gerenciar Alunos',
    label: '2.4 Alunos',
    description: 'Cadastro de alunos, fichas e fotos',
  },
  {
    id: 'Registrar Matrículas',
    label: 'Matrículas & Contratos',
    description: 'Vincular matrículas e emitir contratos',
  },
  {
    id: 'Gerenciar Professores',
    label: '2.5 Professores',
    description: 'Cadastro de professores e comissões',
  },
  {
    id: 'Gerenciar Despesas',
    label: '2.6 Despesas & 4.1 Pagar',
    description: 'Categorias de despesas e contas a pagar',
  },
  {
    id: 'Agendar Horários',
    label: '3. Agenda',
    description: 'Agendamentos, presenças e remarcações',
  },
  {
    id: 'Visualizar Múltiplas Agendas',
    label: 'Múltiplas Agendas (Todos)',
    description: 'Ver agenda e dados de outros professores (desmarcado = apenas sua agenda)',
  },
  {
    id: 'Registrar Evolução Clínica',
    label: 'Evolução Clínica',
    description: 'Registrar atendimentos e notas clínicas na agenda',
  },
  {
    id: 'Visualizar Financeiro',
    label: '4. Financeiro (Geral)',
    description: 'Contas a Pagar, Contas a Receber, Comissões e DRE',
  },
  {
    id: 'Visualizar DRE',
    label: '4.4 DRE',
    description: 'Acesso específico ao demonstrativo DRE',
  },
  {
    id: 'Fechar Comissões',
    label: '4.3 Comissões & Fechamento',
    description: 'Acessar menu Comissões, editar e homologar fechamentos',
  },
];

export const ALL_PERMISSION_IDS = AVAILABLE_PERMISSIONS.map((p) => p.id);

export function isMasterAdmin(user?: UserAccount | null): boolean {
  if (!user) return false;
  return user.email?.trim().toLowerCase() === 'admin@studioanapaula.com.br';
}

export function hasFullAccess(user?: UserAccount | null): boolean {
  if (!user || user.status !== 'Ativo') return false;
  if (isMasterAdmin(user)) return true;
  return (user.permissions || []).includes('Acesso Total');
}

export function getAllowedUnitsForUser(user?: UserAccount | null): StudioUnitId[] {
  if (!user || user.status !== 'Ativo') return [];
  if (isMasterAdmin(user)) return [...ALL_UNIT_IDS];

  const configured = Array.isArray(user.allowedUnits)
    ? user.allowedUnits.filter((u): u is StudioUnitId => ALL_UNIT_IDS.includes(u))
    : [];

  if (configured.length > 0) {
    return Array.from(new Set(configured));
  }

  // Retrocompatibilidade para contas legadas sem campo allowedUnits configurado
  if (hasFullAccess(user)) {
    return [...ALL_UNIT_IDS];
  }

  return ['unidade-1'];
}

export function canAccessUnit(
  user: UserAccount | null | undefined,
  unitId: StudioUnitId
): boolean {
  return getAllowedUnitsForUser(user).includes(unitId);
}

export function getDefaultUnitForUser(
  user?: UserAccount | null,
  preferredUnit?: StudioUnitId
): StudioUnitId {
  const allowed = getAllowedUnitsForUser(user);
  if (preferredUnit && allowed.includes(preferredUnit)) {
    return preferredUnit;
  }
  return allowed[0] || 'unidade-1';
}

export function hasAnyPermission(
  user: UserAccount | null | undefined,
  requiredPermissions: string[]
): boolean {
  if (!user || user.status !== 'Ativo') return false;
  if (hasFullAccess(user)) return true;
  const userPerms = user.permissions || [];
  return requiredPermissions.some((perm) => userPerms.includes(perm));
}

export function canViewRevenueAmounts(user?: UserAccount | null): boolean {
  if (!user || user.status !== 'Ativo') return false;
  if (hasFullAccess(user)) return true;
  return hasAnyPermission(user, ['Visualizar Financeiro', 'Visualizar DRE']);
}

export function canCloseInstructorCommissions(user?: UserAccount | null): boolean {
  if (!user || user.status !== 'Ativo') return false;
  if (hasFullAccess(user)) return true;
  return hasAnyPermission(user, ['Fechar Comissões', 'Visualizar Financeiro', 'Visualizar DRE']);
}

export function canViewMultipleAgendas(user?: UserAccount | null): boolean {
  if (!user || user.status !== 'Ativo') return false;
  if (hasFullAccess(user)) return true;
  const perms = user.permissions || [];
  if (perms.includes('Visualizar Múltiplas Agendas')) return true;
  if (perms.includes('Restringir à Própria Agenda')) return false;
  if (user.role === 'Fisioterapeuta / Instrutor' || Boolean(user.instructorId)) {
    return false;
  }
  return true;
}

function normalizePersonName(value?: string): string {
  return (value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toLowerCase()
    .replace(/^(dr\.?|dra\.?|prof\.?|profa\.?)\s+/i, '')
    .replace(/\s+/g, ' ');
}

export function resolveUserInstructor(
  user: UserAccount | null | undefined,
  instructors: Instructor[]
): Instructor | null {
  if (!user || instructors.length === 0) return null;

  if (user.instructorId) {
    const byId = instructors.find((i) => i.id === user.instructorId);
    if (byId) return byId;
  }

  const userEmail = user.email?.trim().toLowerCase();
  if (userEmail) {
    const byEmail = instructors.find((i) => i.email?.trim().toLowerCase() === userEmail);
    if (byEmail) return byEmail;
  }

  const userNameNorm = normalizePersonName(user.name);
  if (userNameNorm) {
    const byName = instructors.find((i) => normalizePersonName(i.name) === userNameNorm);
    if (byName) return byName;
  }

  return null;
}

export function studentBelongsToInstructor(
  student: Student,
  instructor: Instructor | null | undefined
): boolean {
  if (!instructor) return false;
  const enrollments = getStudentEnrollments(student);
  return enrollments.some((enr) => getInstructorShareForEnrollment(enr, instructor).share > 0);
}

export function filterStudentsForUser(
  students: Student[],
  user: UserAccount | null | undefined,
  instructors: Instructor[],
  options?: { includeUnassigned?: boolean }
): Student[] {
  if (canViewMultipleAgendas(user)) return students;
  const ownInstructor = resolveUserInstructor(user, instructors);
  if (!ownInstructor) return [];
  return students.filter((student) => {
    const enrollments = getStudentEnrollments(student);
    if (enrollments.length === 0) {
      return Boolean(options?.includeUnassigned);
    }
    return studentBelongsToInstructor(student, ownInstructor);
  });
}

export function canAccessTab(
  user: UserAccount | null | undefined,
  tab: MainNavigation
): boolean {
  if (!user || user.status !== 'Ativo') return false;
  if (hasFullAccess(user)) return true;

  switch (tab) {
    case 'dashboard':
      return hasAnyPermission(user, ['Visualizar Visão Geral']);
    case 'cadastros-empresa':
      return hasAnyPermission(user, ['Configurar Studio']);
    case 'cadastros-usuarios':
      return hasAnyPermission(user, ['Gerenciar Usuários']);
    case 'cadastros-modalidades':
      return hasAnyPermission(user, ['Editar Modalidades', 'Gerenciar Modalidades']);
    case 'cadastros-alunos':
      return hasAnyPermission(user, ['Gerenciar Alunos', 'Registrar Matrículas']);
    case 'cadastros-professores':
      return hasAnyPermission(user, ['Gerenciar Professores']);
    case 'cadastros-despesas':
      return hasAnyPermission(user, ['Gerenciar Despesas']);
    case 'agenda':
      return hasAnyPermission(user, ['Agendar Horários', 'Registrar Evolução Clínica', 'Visualizar Múltiplas Agendas']);
    case 'financeiro-pagar':
      return hasAnyPermission(user, ['Visualizar Financeiro', 'Gerenciar Despesas']);
    case 'financeiro-receber':
      return hasAnyPermission(user, ['Visualizar Financeiro']);
    case 'financeiro-comissoes':
      return hasAnyPermission(user, ['Fechar Comissões', 'Visualizar Financeiro', 'Visualizar DRE']);
    case 'financeiro-dre':
      return hasAnyPermission(user, ['Visualizar DRE', 'Visualizar Financeiro', 'Fechar Comissões']);
    default:
      return false;
  }
}

const ORDERED_TABS: MainNavigation[] = [
  'dashboard',
  'agenda',
  'cadastros-alunos',
  'financeiro-receber',
  'financeiro-pagar',
  'financeiro-comissoes',
  'financeiro-dre',
  'cadastros-modalidades',
  'cadastros-professores',
  'cadastros-despesas',
  'cadastros-empresa',
  'cadastros-usuarios',
];

export function getDefaultTabForUser(user: UserAccount | null | undefined): MainNavigation | null {
  if (!user || user.status !== 'Ativo') return null;
  for (const tab of ORDERED_TABS) {
    if (canAccessTab(user, tab)) {
      return tab;
    }
  }
  return null;
}
