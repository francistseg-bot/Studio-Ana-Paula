import React, { useState, useEffect, useRef } from 'react';
import { Sidebar } from './components/Sidebar';
import { DashboardOverview } from './components/DashboardOverview';
import { EmpresaView } from './components/Cadastros/EmpresaView';
import { UsuariosView } from './components/Cadastros/UsuariosView';
import { ModalidadesView } from './components/Cadastros/ModalidadesView';
import { AlunosView } from './components/Cadastros/AlunosView';
import { ProfessoresView } from './components/Cadastros/ProfessoresView';
import { DespesasView } from './components/Cadastros/DespesasView';
import { ContrasAPagarView } from './components/Financeiro/ContrasAPagarView';
import { ContasAReceberView } from './components/Financeiro/ContasAReceberView';
import { ComissoesView } from './components/Financeiro/ComissoesView';
import { DREView } from './components/Financeiro/DREView';
import { AgendaView } from './components/Agenda/AgendaView';
import { StudentDetailView } from './components/Modals/StudentDetailView';
import { ContratoModal } from './components/Modals/ContratoModal';
import { LoginView } from './components/Auth/LoginView';
import { LogOut, Cloud } from 'lucide-react';
import { 
  testFirestoreConnection, 
  subscribeToCollection, 
  saveDocument, 
  saveMultipleDocuments,
  deleteDocument 
} from './services/firebase';

import { 
  MainNavigation, 
  Student, 
  Modality, 
  Instructor, 
  UserAccount,
  CompanyData,
  AgendaClassSession,
  StudioOperatingConfig,
  Enrollment,
  Expense,
  ExpenseCategory,
  MonthlyCommissionClosing,
  PaymentMethod,
  CommissionOverridesMap,
  StudentCommissionOverride,
  MonthlyEnrollmentPaymentRecord,
  MonthlyExpensePaymentRecord,
  StudioUnitId,
  CommissionCalculationBasis
} from './types/studio';

import { 
  INITIAL_USERS,
  getStudioData,
  setStudioData,
  getInitialUnitDefaults,
  getUnitStudioData,
  setUnitStudioData
} from './data/studioData';
import { toLocalIsoDate } from './utils/agendaProjection';
import {
  getCycleDueDateIso,
  getEffectiveBillingStatus,
  getEffectiveBillingStatusForPeriod,
  getEffectiveExpenseStatusForPeriod,
  getPeriodDueDateIso,
  isEnrollmentActiveInPeriod,
  isEnrollmentPausedOnDate,
} from './utils/billingStatus';
import { getEnrollmentSlots, instructorMatchesSlot } from './utils/enrollmentSchedule';
import { getEnrollmentDiscountedFee, getEnrollmentOriginalFee } from './utils/enrollmentPricing';
import { getPeriodKey } from './utils/financialPeriod';
import {
  buildExpenseFromCommissionClosing,
  getCommissionExpenseId,
  resolveCommissionExpenseCategory,
} from './utils/commissionExpenseSync';
import {
  canAccessTab,
  canAccessUnit,
  canCloseInstructorCommissions,
  canViewMultipleAgendas,
  canViewRevenueAmounts,
  filterStudentsForUser,
  getAllowedUnitsForUser,
  getDefaultTabForUser,
  getDefaultUnitForUser,
  hasAnyPermission,
  isMasterAdmin,
  resolveUserInstructor,
} from './utils/permissions';
import {
  distributePaidAmountAcrossEnrollments,
  getStudentEnrollments,
  withSyncedEnrollments,
} from './utils/studentEnrollments';
import {
  appendStudentEvolution,
  CreateEvolutionInput,
  removeStudentEvolution,
} from './utils/studentEvolutions';
import { consolidateDuplicateStudents } from './utils/studentConsolidation';
import {
  getUnitCollectionName,
  getUnitLabel,
  UnitScopedCollectionBase,
} from './utils/units';

export default function App() {
  const [currentTab, setCurrentTab] = useState<MainNavigation>('dashboard');

  const [isCloudConnected, setIsCloudConnected] = useState<boolean>(false);

  // Sessão de Usuário Autenticado (Login Inicial) — global entre unidades
  const [currentUser, setCurrentUser] = useState<UserAccount | null>(() =>
    getStudioData('currentUser', null)
  );

  // Unidade / Operação ativa ('unidade-1' ou 'unidade-2')
  const [activeUnit, setActiveUnit] = useState<StudioUnitId>(() => {
    const savedUser = getStudioData<UserAccount | null>('currentUser', null);
    const savedUnit = getStudioData<StudioUnitId>('activeUnit', 'unidade-1');
    if (savedUser) {
      return getDefaultUnitForUser(savedUser, savedUnit);
    }
    return savedUnit === 'unidade-2' ? 'unidade-2' : 'unidade-1';
  });

  // Garante que caches locais só gravem quando todos os estados corresponderem à unidade ativa
  const stateUnitRef = useRef<StudioUnitId>(activeUnit);

  const initialUnitDefaults = getInitialUnitDefaults(activeUnit);

  // State with Unit-Scoped LocalStorage Persistence
  const [companyData, setCompanyData] = useState<CompanyData>(() =>
    getUnitStudioData(activeUnit, 'companyData', initialUnitDefaults.companyData)
  );

  const [students, setStudents] = useState<Student[]>(() =>
    getUnitStudioData(activeUnit, 'students', initialUnitDefaults.students)
  );

  const [modalities, setModalities] = useState<Modality[]>(() =>
    getUnitStudioData(activeUnit, 'modalities', initialUnitDefaults.modalities)
  );

  const [instructors, setInstructors] = useState<Instructor[]>(() =>
    getUnitStudioData(activeUnit, 'instructors', initialUnitDefaults.instructors)
  );

  const [users, setUsers] = useState<UserAccount[]>(() => {
    // Garante que a conta do Administrador Master oficial esteja sempre ativa com acesso a ambas as unidades
    const saved = getStudioData('users', INITIAL_USERS);
    const masterAccount = saved?.find(
      (u: UserAccount) => u.email.trim().toLowerCase() === 'admin@studioanapaula.com.br'
    );
    if (!masterAccount) {
      const merged = [INITIAL_USERS[0], ...(Array.isArray(saved) ? saved : [])];
      setStudioData('users', merged);
      return merged;
    }
    return saved;
  });

  const [agendaSessions, setAgendaSessions] = useState<AgendaClassSession[]>(() =>
    getUnitStudioData(activeUnit, 'agendaSessions', initialUnitDefaults.agendaSessions)
  );

  const [operatingConfig, setOperatingConfig] = useState<StudioOperatingConfig>(() =>
    getUnitStudioData(activeUnit, 'operatingConfig', initialUnitDefaults.operatingConfig)
  );

  const [expenses, setExpenses] = useState<Expense[]>(() =>
    getUnitStudioData(activeUnit, 'expenses', initialUnitDefaults.expenses)
  );
  
  const [expenseCategories, setExpenseCategories] = useState<ExpenseCategory[]>(() =>
    getUnitStudioData(activeUnit, 'expenseCategories', initialUnitDefaults.expenseCategories)
  );

  const [commissionClosings, setCommissionClosings] = useState<MonthlyCommissionClosing[]>(() =>
    getUnitStudioData(activeUnit, 'commissionClosings', initialUnitDefaults.commissionClosings)
  );

  const [commissionOverrides, setCommissionOverrides] = useState<CommissionOverridesMap>(() =>
    getUnitStudioData(activeUnit, 'commissionOverrides', initialUnitDefaults.commissionOverrides)
  );

  // Filter passed from dashboard balloon click to AlunosView
  const [alunosFilter, setAlunosFilter] = useState<{
    status?: 'ativo' | 'inativo';
    paymentStatus?: 'em_dia' | 'atrasado';
  } | undefined>(undefined);

  // Student detailed view modal
  const [selectedStudent, setSelectedStudent] = useState<Student | null>(null);

  // Contract emission modal from StudentDetailView
  const [contractStudent, setContractStudent] = useState<Student | null>(null);

  // Alerta inline não bloqueante caso alguma gravação na nuvem falhe (especialmente em conexões móveis instáveis)
  const [syncError, setSyncError] = useState<string | null>(null);

  // Helpers Firestore escopados pela Unidade ativa
  const saveUnitDoc = <T extends { id: string }>(
    base: UnitScopedCollectionBase,
    item: T,
    targetUnit: StudioUnitId = activeUnit
  ) =>
    saveDocument(getUnitCollectionName(targetUnit, base), item)
      .then(() => {
        setSyncError((prev) => (prev ? null : prev));
      })
      .catch((err) => {
        console.error(`[Sync] Falha ao salvar ${base}/${item.id}:`, err);
        setSyncError('Não foi possível salvar a última alteração na nuvem. Verifique sua conexão e tente novamente.');
      });

  const saveUnitDocs = <T extends { id: string }>(
    base: UnitScopedCollectionBase,
    items: T[],
    targetUnit: StudioUnitId = activeUnit
  ) => {
    if (!items || items.length === 0) return Promise.resolve();
    return saveMultipleDocuments(getUnitCollectionName(targetUnit, base), items)
      .then(() => {
        setSyncError((prev) => (prev ? null : prev));
      })
      .catch((err) => {
        console.error(`[Sync] Falha ao salvar lote em ${base}:`, err);
        setSyncError('Não foi possível sincronizar as alterações da agenda na nuvem. Verifique sua conexão e tente novamente.');
      });
  };

  const deleteUnitDoc = (
    base: UnitScopedCollectionBase,
    id: string,
    targetUnit: StudioUnitId = activeUnit
  ) =>
    deleteDocument(getUnitCollectionName(targetUnit, base), id)
      .then(() => {
        setSyncError((prev) => (prev ? null : prev));
      })
      .catch((err) => {
        console.error(`[Sync] Falha ao remover ${base}/${id}:`, err);
        setSyncError('Não foi possível remover o registro na nuvem. Verifique sua conexão e tente novamente.');
      });

  // Conexão Firestore e Usuários Globais (compartilhados entre todas as unidades)
  useEffect(() => {
    testFirestoreConnection().then(connected => {
      setIsCloudConnected(connected);
    });

    const unsubUsers = subscribeToCollection<UserAccount>(
      'users',
      (cloudUsers) => {
        if (cloudUsers && cloudUsers.length > 0) {
          const masterAccount = cloudUsers.find(
            u => u.email.trim().toLowerCase() === 'admin@studioanapaula.com.br'
          );
          if (!masterAccount) {
            const master = INITIAL_USERS[0];
            saveDocument('users', master);
            setUsers([master, ...cloudUsers]);
          } else {
            setUsers(cloudUsers);
          }
        }
      },
      INITIAL_USERS
    );

    return () => {
      unsubUsers();
    };
  }, []);

  // Sincronização em tempo real por Unidade / Operação (dados 100% separados entre Unidade 1 e Unidade 2)
  useEffect(() => {
    let isActiveSubscription = true;
    const defaults = getInitialUnitDefaults(activeUnit);
    const col = (base: UnitScopedCollectionBase) => getUnitCollectionName(activeUnit, base);

    // 1. Alunos
    const unsubStudents = subscribeToCollection<Student>(
      col('students'),
      (cloudStudents) => {
        if (!isActiveSubscription) return;
        setStudents(cloudStudents);
      },
      defaults.students
    );

    // 2. Modalidades
    const unsubModalities = subscribeToCollection<Modality>(
      col('modalities'),
      (cloudModalities) => {
        if (!isActiveSubscription) return;
        setModalities(cloudModalities);
      },
      defaults.modalities
    );

    // 3. Professores
    const unsubInstructors = subscribeToCollection<Instructor>(
      col('instructors'),
      (cloudInstructors) => {
        if (!isActiveSubscription) return;
        setInstructors(cloudInstructors);
      },
      defaults.instructors
    );

    // 4. Sessões e Horários da Agenda
    const unsubSessions = subscribeToCollection<AgendaClassSession>(
      col('agendaSessions'),
      (cloudSessions) => {
        if (!isActiveSubscription) return;
        setAgendaSessions(cloudSessions);
      },
      defaults.agendaSessions
    );

    // 5. Despesas
    const unsubExpenses = subscribeToCollection<Expense>(
      col('expenses'),
      (cloudExpenses) => {
        if (!isActiveSubscription) return;
        setExpenses(cloudExpenses);
      },
      defaults.expenses
    );

    // 6. Categorias de Despesas
    const unsubCategories = subscribeToCollection<ExpenseCategory>(
      col('expenseCategories'),
      (cloudCategories) => {
        if (!isActiveSubscription) return;
        setExpenseCategories(cloudCategories);
      },
      defaults.expenseCategories
    );

    // 7. Fechamentos de Comissões
    const unsubClosings = subscribeToCollection<MonthlyCommissionClosing>(
      col('commissionClosings'),
      (cloudClosings) => {
        if (!isActiveSubscription) return;
        setCommissionClosings(cloudClosings);
      },
      defaults.commissionClosings
    );

    // 8. Configurações gerais da Unidade (Empresa, Contrato, Horários e Ajustes de Comissão)
    const unsubSettings = subscribeToCollection<{ id: string; [key: string]: any }>(
      col('settings'),
      (cloudSettings) => {
        if (!isActiveSubscription) return;
        const company = cloudSettings.find(s => s.id === 'companyData');
        if (company) {
          const { id, ...rest } = company;
          setCompanyData(rest as CompanyData);
        } else {
          setCompanyData(defaults.companyData);
        }
        const opConfig = cloudSettings.find(s => s.id === 'operatingConfig');
        if (opConfig) {
          const { id, ...rest } = opConfig;
          setOperatingConfig(rest as StudioOperatingConfig);
        } else {
          setOperatingConfig(defaults.operatingConfig);
        }
        const commOverrides = cloudSettings.find(s => s.id === 'commissionOverrides');
        if (commOverrides && commOverrides.entries) {
          setCommissionOverrides(commOverrides.entries as CommissionOverridesMap);
        } else {
          setCommissionOverrides(defaults.commissionOverrides);
        }
      },
      [
        { id: 'companyData', ...defaults.companyData },
        { id: 'operatingConfig', ...defaults.operatingConfig },
        { id: 'commissionOverrides', entries: {} }
      ]
    );

    return () => {
      isActiveSubscription = false;
      unsubStudents();
      unsubModalities();
      unsubInstructors();
      unsubSessions();
      unsubExpenses();
      unsubCategories();
      unsubClosings();
      unsubSettings();
    };
  }, [activeUnit]);

  // Persist to unit-scoped local cache for instant cold start
  useEffect(() => {
    if (stateUnitRef.current !== activeUnit) return;
    setUnitStudioData(activeUnit, 'companyData', companyData);
  }, [activeUnit, companyData]);

  useEffect(() => {
    if (stateUnitRef.current !== activeUnit) return;
    setUnitStudioData(activeUnit, 'students', students);
  }, [activeUnit, students]);

  useEffect(() => {
    if (stateUnitRef.current !== activeUnit) return;
    setUnitStudioData(activeUnit, 'modalities', modalities);
  }, [activeUnit, modalities]);

  useEffect(() => {
    if (stateUnitRef.current !== activeUnit) return;
    setUnitStudioData(activeUnit, 'instructors', instructors);
  }, [activeUnit, instructors]);

  useEffect(() => {
    setStudioData('users', users);
  }, [users]);

  useEffect(() => {
    if (stateUnitRef.current !== activeUnit) return;
    setUnitStudioData(activeUnit, 'agendaSessions', agendaSessions);
  }, [activeUnit, agendaSessions]);

  useEffect(() => {
    if (stateUnitRef.current !== activeUnit) return;
    setUnitStudioData(activeUnit, 'operatingConfig', operatingConfig);
  }, [activeUnit, operatingConfig]);

  useEffect(() => {
    if (stateUnitRef.current !== activeUnit) return;
    setUnitStudioData(activeUnit, 'expenses', expenses);
  }, [activeUnit, expenses]);

  useEffect(() => {
    if (stateUnitRef.current !== activeUnit) return;
    setUnitStudioData(activeUnit, 'expenseCategories', expenseCategories);
  }, [activeUnit, expenseCategories]);

  useEffect(() => {
    if (stateUnitRef.current !== activeUnit) return;
    setUnitStudioData(activeUnit, 'commissionClosings', commissionClosings);
  }, [activeUnit, commissionClosings]);

  useEffect(() => {
    if (stateUnitRef.current !== activeUnit) return;
    setUnitStudioData(activeUnit, 'commissionOverrides', commissionOverrides);
  }, [activeUnit, commissionOverrides]);

  useEffect(() => {
    setStudioData('currentUser', currentUser);
  }, [currentUser]);

  const switchToUnit = (nextUnit: StudioUnitId) => {
    if (nextUnit === activeUnit) return;
    const defaults = getInitialUnitDefaults(nextUnit);

    stateUnitRef.current = nextUnit;
    setActiveUnit(nextUnit);
    setStudioData('activeUnit', nextUnit);

    setSelectedStudent(null);
    setContractStudent(null);
    setAlunosFilter(undefined);
    consolidationProcessedKeyRef.current = '';
    normalizedRolloverStudentsRef.current.clear();
    normalizedRolloverExpensesRef.current.clear();

    setCompanyData(getUnitStudioData(nextUnit, 'companyData', defaults.companyData));
    setStudents(getUnitStudioData(nextUnit, 'students', defaults.students));
    setModalities(getUnitStudioData(nextUnit, 'modalities', defaults.modalities));
    setInstructors(getUnitStudioData(nextUnit, 'instructors', defaults.instructors));
    setAgendaSessions(getUnitStudioData(nextUnit, 'agendaSessions', defaults.agendaSessions));
    setOperatingConfig(getUnitStudioData(nextUnit, 'operatingConfig', defaults.operatingConfig));
    setExpenses(getUnitStudioData(nextUnit, 'expenses', defaults.expenses));
    setExpenseCategories(getUnitStudioData(nextUnit, 'expenseCategories', defaults.expenseCategories));
    setCommissionClosings(getUnitStudioData(nextUnit, 'commissionClosings', defaults.commissionClosings));
    setCommissionOverrides(getUnitStudioData(nextUnit, 'commissionOverrides', defaults.commissionOverrides));
  };

  const handleSelectUnit = (unitId: StudioUnitId) => {
    if (currentUser && !canAccessUnit(currentUser, unitId)) return;
    switchToUnit(unitId);
  };

  // Auditoria e segurança contínua: se o usuário for excluído/inativado ou tiver permissões/unidades alteradas em 2.2 Usuários, aplica em tempo real
  useEffect(() => {
    if (currentUser && users.length > 0) {
      const activeAccount = users.find(
        u =>
          (u.id === currentUser.id ||
            u.email.trim().toLowerCase() === currentUser.email.trim().toLowerCase()) &&
          u.status === 'Ativo'
      );
      if (!activeAccount) {
        setCurrentUser(null);
        return;
      }
      const allowedUnitsForAccount = getAllowedUnitsForUser(activeAccount);
      if (allowedUnitsForAccount.length === 0) {
        setCurrentUser(null);
        return;
      }
      if (!canAccessUnit(activeAccount, activeUnit)) {
        switchToUnit(getDefaultUnitForUser(activeAccount));
      }
      if (JSON.stringify(activeAccount) !== JSON.stringify(currentUser)) {
        setCurrentUser(activeAccount);
      }
    }
  }, [users, currentUser, activeUnit]);

  // Garante que o usuário nunca permaneça em uma aba para a qual não tem permissão
  useEffect(() => {
    if (currentUser && !canAccessTab(currentUser, currentTab)) {
      const fallbackTab = getDefaultTabForUser(currentUser);
      if (fallbackTab && fallbackTab !== currentTab) {
        setCurrentTab(fallbackTab);
      }
    }
  }, [currentUser, currentTab]);

  // Consolidação automática de cadastros duplicados (agrupa múltiplas modalidades no mesmo cadastro do aluno)
  const consolidationProcessedKeyRef = useRef<string>('');
  useEffect(() => {
    if (students.length < 2) return;
    const result = consolidateDuplicateStudents(students, agendaSessions, commissionOverrides);
    if (!result.hasChanges) return;

    const dedupKey = result.duplicateStudentIdsToDelete.slice().sort().join('|');
    if (consolidationProcessedKeyRef.current === dedupKey) return;
    consolidationProcessedKeyRef.current = dedupKey;

    setStudents(result.consolidatedStudents);
    if (result.updatedPrimaryStudents.length > 0) {
      saveUnitDocs('students', result.updatedPrimaryStudents);
    }
    result.duplicateStudentIdsToDelete.forEach((dupId) => {
      deleteUnitDoc('students', dupId);
    });

    if (result.changedSessions.length > 0) {
      setAgendaSessions(result.updatedSessions);
      saveUnitDocs('agendaSessions', result.changedSessions);
    }
    if (result.overridesChanged) {
      setCommissionOverrides(result.updatedCommissionOverrides);
      saveUnitDoc('settings', {
        id: 'commissionOverrides',
        entries: result.updatedCommissionOverrides,
      });
    }
  }, [students, agendaSessions, commissionOverrides]);

  // Virada automática de mês: arquiva baixas de meses anteriores em monthlyPayments e zera os status para o mês vigente
  const normalizedRolloverStudentsRef = useRef<Set<string>>(new Set());
  useEffect(() => {
    const today = new Date();
    const todayIso = toLocalIsoDate(today);
    const todayYm = todayIso.slice(0, 7);
    const curMonth = today.getMonth() + 1;
    const curYear = today.getFullYear();

    const studentsToUpdate: Student[] = [];
    const nextStudents = students.map((s) => {
      const enrollments = getStudentEnrollments(s);
      if (enrollments.length === 0) return s;

      let studentChanged = false;
      const nextEnrollments = enrollments.map((enr) => {
        if (enr.isTrialClass) return enr;
        const prevPaidYm =
          enr.paymentDate && /^\d{4}-\d{2}/.test(enr.paymentDate)
            ? enr.paymentDate.slice(0, 7)
            : '';
        const hasStalePaidFlag =
          enr.paymentStatus === 'em_dia' &&
          Boolean(prevPaidYm) &&
          prevPaidYm < todayYm;

        const curDueDateIso = getPeriodDueDateIso(enr.dueDay, curMonth, curYear);
        const hasCurrentRecord = Boolean(enr.monthlyPayments?.[todayYm]);
        const needsOverdueSync =
          !hasCurrentRecord &&
          enr.paymentStatus === 'pendente' &&
          todayIso > curDueDateIso;

        if (!hasStalePaidFlag && !needsOverdueSync) return enr;

        const guardKey = `${s.id}@${enr.id || '0'}@${todayYm}@${
          hasStalePaidFlag ? 'paidReset' : 'overdue'
        }`;
        if (normalizedRolloverStudentsRef.current.has(guardKey)) return enr;
        normalizedRolloverStudentsRef.current.add(guardKey);
        studentChanged = true;

        const nextMonthlyPayments: Record<string, MonthlyEnrollmentPaymentRecord> = {
          ...(enr.monthlyPayments || {}),
        };

        if (hasStalePaidFlag && prevPaidYm && !nextMonthlyPayments[prevPaidYm]) {
          nextMonthlyPayments[prevPaidYm] = {
            periodKey: prevPaidYm,
            status: 'em_dia',
            originalFee: getEnrollmentOriginalFee(enr),
            discountedFee: getEnrollmentDiscountedFee(enr),
            effectivePaidAmount: enr.effectivePaidAmount ?? getEnrollmentDiscountedFee(enr),
            discountAmount: enr.discountAmount,
            paymentDate: enr.paymentDate,
            paymentMethod: enr.paymentMethod,
          };
        }

        const currentMonthRecord = nextMonthlyPayments[todayYm];
        const nextCurrentStatus: 'em_dia' | 'pendente' | 'atrasado' =
          currentMonthRecord?.status === 'em_dia'
            ? 'em_dia'
            : todayIso > curDueDateIso
            ? 'atrasado'
            : 'pendente';

        return {
          ...enr,
          monthlyPayments: nextMonthlyPayments,
          paymentStatus: nextCurrentStatus,
          effectivePaidAmount:
            nextCurrentStatus === 'em_dia' ? currentMonthRecord?.effectivePaidAmount : undefined,
          paymentDate:
            nextCurrentStatus === 'em_dia' ? currentMonthRecord?.paymentDate : undefined,
          discountAmount:
            nextCurrentStatus === 'em_dia' ? currentMonthRecord?.discountAmount : undefined,
          paymentMethod:
            nextCurrentStatus === 'em_dia' ? currentMonthRecord?.paymentMethod : undefined,
        };
      });

      if (!studentChanged) return s;

      const updated = withSyncedEnrollments(s, nextEnrollments);
      studentsToUpdate.push(updated);
      return updated;
    });

    if (studentsToUpdate.length > 0) {
      setStudents(nextStudents);
      saveUnitDocs('students', studentsToUpdate);
    }
  }, [students]);

  // Virada automática de mês para Contas a Pagar fixas recorrentes
  const normalizedRolloverExpensesRef = useRef<Set<string>>(new Set());
  useEffect(() => {
    const todayIso = toLocalIsoDate(new Date());
    const todayYm = todayIso.slice(0, 7);

    const expensesToUpdate: Expense[] = [];
    const nextExpenses = expenses.map((exp) => {
      if (!exp.isRecurring || exp.type !== 'fixa' || !exp.isPaid) return exp;
      const prevPaidYm =
        exp.paymentDate && /^\d{4}-\d{2}/.test(exp.paymentDate)
          ? exp.paymentDate.slice(0, 7)
          : (exp.dueDate || '').slice(0, 7);
      if (!prevPaidYm || prevPaidYm >= todayYm) return exp;

      const guardKey = `${exp.id}@${todayYm}`;
      if (normalizedRolloverExpensesRef.current.has(guardKey)) return exp;
      normalizedRolloverExpensesRef.current.add(guardKey);

      const nextMonthlyPayments: Record<string, MonthlyExpensePaymentRecord> = {
        ...(exp.monthlyPayments || {}),
      };
      if (!nextMonthlyPayments[prevPaidYm]) {
        nextMonthlyPayments[prevPaidYm] = {
          periodKey: prevPaidYm,
          isPaid: true,
          paymentDate: exp.paymentDate,
        };
      }

      const currentRec = nextMonthlyPayments[todayYm];
      const updated: Expense = {
        ...exp,
        monthlyPayments: nextMonthlyPayments,
        isPaid: Boolean(currentRec?.isPaid),
        paymentDate: currentRec?.isPaid ? currentRec.paymentDate : undefined,
      };
      expensesToUpdate.push(updated);
      return updated;
    });

    if (expensesToUpdate.length > 0) {
      setExpenses(nextExpenses);
      saveUnitDocs('expenses', expensesToUpdate);
    }
  }, [expenses]);

  // Handlers de Autenticação / Sessão
  const handleLogin = (user: UserAccount) => {
    const targetUnit = getDefaultUnitForUser(user, activeUnit);
    if (targetUnit !== activeUnit) {
      switchToUnit(targetUnit);
    }
    setCurrentUser(user);
    const defaultTab = getDefaultTabForUser(user);
    if (defaultTab) {
      setCurrentTab(defaultTab);
    }
  };

  const handleLogout = () => {
    setCurrentUser(null);
  };

  // Handlers para fechamento e reabertura de comissão dos professores (com integração automática em 4.1 Contas a Pagar)
  const syncCommissionClosingsToPayables = (closingsBatch: MonthlyCommissionClosing[]) => {
    if (closingsBatch.length === 0) return;

    const { category, needsPersist } = resolveCommissionExpenseCategory(expenseCategories);
    let categoriesForSync = expenseCategories;
    if (needsPersist) {
      categoriesForSync = [...expenseCategories, category];
      setExpenseCategories((prev) =>
        prev.some((c) => c.id === category.id) ? prev : [...prev, category]
      );
      saveUnitDoc('expenseCategories', category);
    }

    const nextExpenses = [...expenses];
    const expensesToSave: Expense[] = [];
    const expenseIdsToDelete: string[] = [];

    closingsBatch.forEach((closing) => {
      const expectedExpId = getCommissionExpenseId(
        closing.instructorId,
        closing.month,
        closing.year
      );
      const existingIdx = nextExpenses.findIndex(
        (e) => e.id === expectedExpId || e.commissionClosingId === closing.id
      );
      const existingExp = existingIdx >= 0 ? nextExpenses[existingIdx] : undefined;
      const built = buildExpenseFromCommissionClosing(
        closing,
        categoriesForSync,
        existingExp
      );

      if (built) {
        if (existingIdx >= 0) {
          nextExpenses[existingIdx] = built;
        } else {
          nextExpenses.unshift(built);
        }
        expensesToSave.push(built);
      } else if (existingIdx >= 0 && existingExp && !existingExp.isPaid) {
        expenseIdsToDelete.push(existingExp.id);
        nextExpenses.splice(existingIdx, 1);
      }
    });

    setExpenses(nextExpenses);

    if (expensesToSave.length > 0) {
      saveUnitDocs('expenses', expensesToSave);
    }
    expenseIdsToDelete.forEach((expId) => {
      deleteUnitDoc('expenses', expId);
    });
  };

  const handleSaveMultipleCommissionClosings = (closingsBatch: MonthlyCommissionClosing[]) => {
    if (closingsBatch.length === 0) return;

    setCommissionClosings((prev) => {
      const updated = [...prev];
      closingsBatch.forEach((closing) => {
        const existingIdx = updated.findIndex(
          (c) =>
            c.id === closing.id ||
            (c.instructorId === closing.instructorId &&
              c.month === closing.month &&
              c.year === closing.year)
        );
        if (existingIdx >= 0) {
          updated[existingIdx] = closing;
        } else {
          updated.unshift(closing);
        }
      });
      return updated;
    });

    saveUnitDocs('commissionClosings', closingsBatch);
    syncCommissionClosingsToPayables(closingsBatch);
  };

  const handleSaveCommissionClosing = (closing: MonthlyCommissionClosing) => {
    handleSaveMultipleCommissionClosings([closing]);
  };

  const handleReopenCommissionClosing = (closingId: string) => {
    const closingToReopen = commissionClosings.find((c) => c.id === closingId);
    setCommissionClosings((prev) => prev.filter((c) => c.id !== closingId));
    deleteUnitDoc('commissionClosings', closingId);

    if (closingToReopen) {
      const expectedExpId = getCommissionExpenseId(
        closingToReopen.instructorId,
        closingToReopen.month,
        closingToReopen.year
      );
      const linkedExp = expenses.find(
        (e) => e.id === expectedExpId || e.commissionClosingId === closingId
      );
      if (linkedExp && !linkedExp.isPaid) {
        setExpenses((prev) => prev.filter((e) => e.id !== linkedExp.id));
        deleteUnitDoc('expenses', linkedExp.id);
      }
    }
  };

  const handleUpdateCommissionOverrides = (
    periodKey: string,
    overrides: Record<string, StudentCommissionOverride>
  ) => {
    setCommissionOverrides(prev => {
      const next = { ...prev };
      if (Object.keys(overrides).length === 0) {
        delete next[periodKey];
      } else {
        next[periodKey] = overrides;
      }
      saveUnitDoc('settings', { id: 'commissionOverrides', entries: next });
      return next;
    });
  };

  // Navigation handler from balloons or menus (com bloqueio estrito de permissão)
  const handleNavigate = (
    tab: MainNavigation,
    filter?: { status?: 'ativo' | 'inativo'; paymentStatus?: 'em_dia' | 'atrasado' }
  ) => {
    if (currentUser && !canAccessTab(currentUser, tab)) {
      return;
    }
    setCurrentTab(tab);
    setAlunosFilter(filter);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  // Sync a student's enrollments into agenda sessions (immutable & local-timezone safe)
  const syncStudentToAgenda = (
    student: Student,
    currentSessions: AgendaClassSession[]
  ): { allSessions: AgendaClassSession[]; changedSessions: AgendaClassSession[] } => {
    const changedIds = new Set<string>();

    // Remove auto-generated scheduled slots for this student before re-applying (preserves reposições e histórico de presença/falta)
    const nextSessions: AgendaClassSession[] = currentSessions.map(sess => {
      const hadAutoSlot = sess.students.some(
        sl =>
          sl.studentId === student.id &&
          sl.attendanceStatus === 'agendado' &&
          !sl.notes?.includes('Reposição') &&
          !sl.isReplacement
      );
      if (!hadAutoSlot) {
        return sess;
      }
      changedIds.add(sess.id);
      return {
        ...sess,
        students: sess.students.filter(
          sl =>
            sl.studentId !== student.id ||
            sl.attendanceStatus !== 'agendado' ||
            Boolean(sl.notes?.includes('Reposição')) ||
            Boolean(sl.isReplacement)
        ),
      };
    });

    const enrollments = getStudentEnrollments(student);
    if (student.status !== 'ativo' || enrollments.length === 0) {
      return {
        allSessions: nextSessions,
        changedSessions: nextSessions.filter(s => changedIds.has(s.id)),
      };
    }

    const daysOfWeekMap: Record<string, number> = {
      Domingo: 0,
      Segunda: 1,
      Terça: 2,
      Quarta: 3,
      Quinta: 4,
      Sexta: 5,
      Sábado: 6,
    };

    const todayIso = toLocalIsoDate(new Date());

    enrollments.forEach((enr, enrIndex) => {
      const enrId = enr.id || `${student.id}__enr_${enrIndex}`;

      if (enr.isTrialClass) {
        const dateIso = enr.trialDate;
        if (!dateIso || !/^\d{4}-\d{2}-\d{2}$/.test(dateIso)) return;
        if (isEnrollmentPausedOnDate(enr, dateIso)) return;

        const slotTime = enr.trialTime || enr.scheduleTime || '08:00';
        const slotInstructorId = enr.trialInstructorId || enr.instructorId || '';
        const slotInstructorName = enr.trialInstructorName || enr.instructorName || 'A definir';

        let sessionIndex = nextSessions.findIndex(
          s => s.date === dateIso && s.time === slotTime && s.instructorId === slotInstructorId
        );

        if (sessionIndex === -1) {
          const created: AgendaClassSession = {
            id: `sess-${dateIso}-${slotTime.replace(':', '')}-${slotInstructorId}`,
            date: dateIso,
            time: slotTime,
            instructorId: slotInstructorId,
            instructorName: slotInstructorName,
            modalityName: enr.modalityName,
            maxCapacity: operatingConfig.defaultCapacity || 4,
            students: [],
          };
          nextSessions.push(created);
          sessionIndex = nextSessions.length - 1;
        }

        const targetSession = nextSessions[sessionIndex];
        const isRemovedForDate = targetSession.removedStudentIds?.includes(student.id);
        const alreadyInSlot = targetSession.students.some(
          sl =>
            sl.studentId === student.id &&
            ((sl.enrollmentId && sl.enrollmentId === enrId) ||
              (!sl.enrollmentId && (!sl.modalityId || sl.modalityId === enr.modalityId)))
        );

        if (!isRemovedForDate && !alreadyInSlot) {
          nextSessions[sessionIndex] = {
            ...targetSession,
            students: [
              ...targetSession.students,
              {
                id: `slot-${student.id}-${dateIso}-${slotTime.replace(':', '')}-${enrId.slice(-6)}`,
                studentId: student.id,
                studentName: student.name,
                studentPhone: student.phone,
                studentPhoto: student.photoUrl,
                enrollmentId: enrId,
                modalityId: enr.modalityId,
                modalityName: enr.modalityName,
                attendanceStatus: 'agendado',
                isTrial: true,
                notes: `Aula Experimental (Sem custos): ${enr.modalityName}`,
              },
            ],
          };
          changedIds.add(targetSession.id);
        }
        return;
      }

      const { scheduleTime, instructorId, instructorName, modalityId, modalityName, startDate } = enr;
      const enrollmentSlots = getEnrollmentSlots(enr);
      const anchorIso = startDate && startDate > todayIso ? startDate : todayIso;
      const anchorDate = new Date(anchorIso + 'T12:00:00');
      const monday = new Date(anchorDate.getFullYear(), anchorDate.getMonth(), anchorDate.getDate(), 12, 0, 0);
      const diffToMonday = monday.getDay() === 0 ? -6 : 1 - monday.getDay();
      monday.setDate(monday.getDate() + diffToMonday);

      // Sincroniza a partir da Data de Início nas próximas 4 semanas respeitando horário e professor de cada dia
      for (let week = 0; week < 4; week++) {
        for (const slot of enrollmentSlots) {
          const dayName = slot.day;
          const slotTime = slot.time || scheduleTime;
          const slotInstructorId = slot.instructorId || instructorId;
          const slotInstructorName = slot.instructorName || instructorName;

          const dayOfWeek = daysOfWeekMap[dayName];
          if (dayOfWeek === undefined) continue;

          const offsetFromMonday = dayOfWeek === 0 ? 6 : dayOfWeek - 1;
          const sessionDate = new Date(monday);
          sessionDate.setDate(monday.getDate() + week * 7 + offsetFromMonday);
          const dateIso = toLocalIsoDate(sessionDate);

          if (startDate && dateIso < startDate) continue;
          if (isEnrollmentPausedOnDate(enr, dateIso)) continue;

          let sessionIndex = nextSessions.findIndex(
            s => s.date === dateIso && s.time === slotTime && s.instructorId === slotInstructorId
          );

          if (sessionIndex === -1) {
            const created: AgendaClassSession = {
              id: `sess-${dateIso}-${slotTime.replace(':', '')}-${slotInstructorId}`,
              date: dateIso,
              time: slotTime,
              instructorId: slotInstructorId,
              instructorName: slotInstructorName,
              modalityName,
              maxCapacity: operatingConfig.defaultCapacity || 4,
              students: [],
            };
            nextSessions.push(created);
            sessionIndex = nextSessions.length - 1;
          }

          const targetSession = nextSessions[sessionIndex];
          const isRemovedForDate = targetSession.removedStudentIds?.includes(student.id);
          const alreadyInSlot = targetSession.students.some(
            sl =>
              sl.studentId === student.id &&
              ((sl.enrollmentId && sl.enrollmentId === enrId) ||
                (!sl.enrollmentId && (!sl.modalityId || sl.modalityId === modalityId)))
          );

          if (!isRemovedForDate && !alreadyInSlot) {
            nextSessions[sessionIndex] = {
              ...targetSession,
              students: [
                ...targetSession.students,
                {
                  id: `slot-${student.id}-${dateIso}-${slotTime.replace(':', '')}-${enrId.slice(-6)}`,
                  studentId: student.id,
                  studentName: student.name,
                  studentPhone: student.phone,
                  studentPhoto: student.photoUrl,
                  enrollmentId: enrId,
                  modalityId,
                  modalityName,
                  attendanceStatus: 'agendado',
                  notes: `Matrícula: ${modalityName} (${dayName}s ${slotTime})`,
                },
              ],
            };
            changedIds.add(targetSession.id);
          }
        }
      }
    });

    return {
      allSessions: nextSessions,
      changedSessions: nextSessions.filter(s => changedIds.has(s.id)),
    };
  };

  // Student handlers
  const handleAddStudent = (newStudent: Student) => {
    const normalized = withSyncedEnrollments(newStudent, getStudentEnrollments(newStudent));
    setStudents((prev) => [normalized, ...prev]);
    saveUnitDoc('students', normalized);
    if (getStudentEnrollments(normalized).length > 0) {
      const { allSessions, changedSessions } = syncStudentToAgenda(normalized, agendaSessions);
      setAgendaSessions(allSessions);
      if (changedSessions.length > 0) {
        saveUnitDocs('agendaSessions', changedSessions);
      }
    }
  };

  const handleUpdateStudent = (updatedStudent: Student) => {
    const normalized = withSyncedEnrollments(updatedStudent, getStudentEnrollments(updatedStudent));
    setStudents((prev) =>
      prev.map((s) => (s.id === normalized.id ? normalized : s))
    );
    saveUnitDoc('students', normalized);
    if (selectedStudent && selectedStudent.id === normalized.id) {
      setSelectedStudent(normalized);
    }
    // Sincroniza imediatamente com a agenda
    const { allSessions, changedSessions } = syncStudentToAgenda(normalized, agendaSessions);
    setAgendaSessions(allSessions);
    if (changedSessions.length > 0) {
      saveUnitDocs('agendaSessions', changedSessions);
    }
  };

  const handleTogglePaymentStatus = (
    studentId: string,
    paidAmount?: number,
    paymentDate?: string,
    paymentMethod?: PaymentMethod,
    targetPeriod?: { month: number; year: number },
    targetEnrollmentId?: string,
    commissionBasis?: CommissionCalculationBasis
  ) => {
    const now = new Date();
    const todayIso = toLocalIsoDate(now);
    const todayYm = todayIso.slice(0, 7);
    const periodMonth = targetPeriod?.month || now.getMonth() + 1;
    const periodYear = targetPeriod?.year || now.getFullYear();
    const periodKey = getPeriodKey(periodMonth, periodYear);
    const isCurrentMonthPeriod = periodKey === todayYm;

    const updateSingleEnrollment = (
      enr: Enrollment,
      studentCreatedAt?: string,
      explicitPaidAmount?: number
    ): Enrollment => {
      const billing = getEffectiveBillingStatusForPeriod(
        enr,
        periodMonth,
        periodYear,
        studentCreatedAt,
        now
      );
      const isCurrentlyPaid = billing.status === 'pago';
      const originalFee = getEnrollmentOriginalFee(enr);
      const discountedFee = getEnrollmentDiscountedFee(enr);

      const nextMonthlyPayments: Record<string, MonthlyEnrollmentPaymentRecord> = {
        ...(enr.monthlyPayments || {}),
      };

      // Preserva histórico legado anterior caso ainda não tenha sido gravado em monthlyPayments
      if (
        enr.paymentStatus === 'em_dia' &&
        enr.paymentDate &&
        /^\d{4}-\d{2}/.test(enr.paymentDate)
      ) {
        const legacyYm = enr.paymentDate.slice(0, 7);
        if (legacyYm !== periodKey && !nextMonthlyPayments[legacyYm]) {
          nextMonthlyPayments[legacyYm] = {
            periodKey: legacyYm,
            status: 'em_dia',
            originalFee,
            discountedFee,
            effectivePaidAmount: enr.effectivePaidAmount ?? discountedFee,
            discountAmount: enr.discountAmount,
            paymentDate: enr.paymentDate,
            paymentMethod: enr.paymentMethod,
            ...(enr.commissionBasis ? { commissionBasis: enr.commissionBasis } : {}),
          };
        }
      }

      let periodRecord: MonthlyEnrollmentPaymentRecord;
      const resolvedBasis: CommissionCalculationBasis =
        commissionBasis === 'valor_pago' ? 'valor_pago' : 'matricula';

      if (explicitPaidAmount !== undefined) {
        const finalDate = paymentDate || todayIso;
        const discount = Math.max(0, originalFee - explicitPaidAmount);
        const finalMethod = paymentMethod || billing.paymentMethod || 'Pix';
        periodRecord = {
          periodKey,
          status: 'em_dia',
          originalFee,
          discountedFee,
          effectivePaidAmount: explicitPaidAmount,
          discountAmount: discount,
          paymentDate: finalDate,
          paymentMethod: finalMethod,
          commissionBasis: resolvedBasis,
        };
      } else if (isCurrentlyPaid) {
        const unpaidStatus = todayIso > billing.dueDateIso ? 'atrasado' : 'pendente';
        periodRecord = {
          periodKey,
          status: unpaidStatus,
          originalFee,
          discountedFee,
        };
      } else {
        const defaultPaid = discountedFee;
        const discount = Math.max(0, originalFee - defaultPaid);
        const finalMethod = paymentMethod || 'Pix';
        periodRecord = {
          periodKey,
          status: 'em_dia',
          originalFee,
          discountedFee,
          effectivePaidAmount: defaultPaid,
          discountAmount: discount,
          paymentDate: paymentDate || todayIso,
          paymentMethod: finalMethod,
          commissionBasis: resolvedBasis,
        };
      }

      nextMonthlyPayments[periodKey] = periodRecord;

      // Sincroniza campos de resumo para a competência vigente
      const currentEval = getEffectiveBillingStatusForPeriod(
        { ...enr, monthlyPayments: nextMonthlyPayments },
        now.getMonth() + 1,
        now.getFullYear(),
        studentCreatedAt,
        now
      );

      const topLevelStatus: 'em_dia' | 'pendente' | 'atrasado' = isCurrentMonthPeriod
        ? periodRecord.status
        : currentEval.status === 'pago'
        ? 'em_dia'
        : currentEval.status === 'vencido'
        ? 'atrasado'
        : 'pendente';

      const nextCommissionBasis = isCurrentMonthPeriod
        ? periodRecord.commissionBasis
        : currentEval.status === 'pago'
        ? currentEval.commissionBasis
        : undefined;

      const updatedEnr: Enrollment = {
        ...enr,
        monthlyPayments: nextMonthlyPayments,
        paymentStatus: topLevelStatus,
        effectivePaidAmount: isCurrentMonthPeriod
          ? periodRecord.effectivePaidAmount
          : currentEval.status === 'pago'
          ? currentEval.effectivePaidAmount
          : undefined,
        paymentDate: isCurrentMonthPeriod
          ? periodRecord.paymentDate
          : currentEval.status === 'pago'
          ? currentEval.paymentDate
          : undefined,
        discountAmount: isCurrentMonthPeriod
          ? periodRecord.discountAmount
          : currentEval.status === 'pago'
          ? currentEval.discountAmount
          : undefined,
        paymentMethod: isCurrentMonthPeriod
          ? periodRecord.paymentMethod
          : currentEval.status === 'pago'
          ? currentEval.paymentMethod
          : undefined,
      };
      if (nextCommissionBasis) {
        updatedEnr.commissionBasis = nextCommissionBasis;
      } else {
        delete updatedEnr.commissionBasis;
      }
      return updatedEnr;
    };

    const applyStudentPaymentUpdate = (s: Student): Student => {
      const enrollments = getStudentEnrollments(s);
      if (enrollments.length === 0) return s;

      if (targetEnrollmentId) {
        const nextEnrollments = enrollments.map((enr) =>
          enr.id === targetEnrollmentId
            ? updateSingleEnrollment(enr, s.createdAt, paidAmount)
            : enr
        );
        return withSyncedEnrollments(s, nextEnrollments);
      }

      // Baixa/estorno consolidado: considera todas as matrículas ativas (não pausadas) nesta competência
      const activeEnrIds = new Set(
        enrollments
          .filter((enr) => isEnrollmentActiveInPeriod(enr, periodMonth, periodYear, s.createdAt))
          .map((e) => e.id!)
      );
      const targetIds = activeEnrIds.size > 0
        ? activeEnrIds
        : new Set(enrollments.map((e) => e.id!));
      const targetEnrollments = enrollments.filter((e) => targetIds.has(e.id!));

      if (paidAmount !== undefined) {
        const distributed = distributePaidAmountAcrossEnrollments(
          targetEnrollments.map((e) => ({
            id: e.id!,
            expectedFee: getEnrollmentDiscountedFee(e),
          })),
          paidAmount
        );
        const nextEnrollments = enrollments.map((enr) =>
          targetIds.has(enr.id!)
            ? updateSingleEnrollment(enr, s.createdAt, distributed[enr.id!])
            : enr
        );
        return withSyncedEnrollments(s, nextEnrollments);
      }

      const allPaidInPeriod = targetEnrollments.every(
        (enr) =>
          getEffectiveBillingStatusForPeriod(enr, periodMonth, periodYear, s.createdAt, now)
            .status === 'pago'
      );

      const nextEnrollments = enrollments.map((enr) => {
        if (!targetIds.has(enr.id!)) return enr;
        const isEnrPaid =
          getEffectiveBillingStatusForPeriod(enr, periodMonth, periodYear, s.createdAt, now)
            .status === 'pago';
        if (allPaidInPeriod) {
          // Estorna todas
          return updateSingleEnrollment(enr, s.createdAt, undefined);
        }
        if (!isEnrPaid) {
          // Quita somente as pendentes mantendo eventuais já quitadas intactas
          return updateSingleEnrollment(enr, s.createdAt, undefined);
        }
        return enr;
      });

      return withSyncedEnrollments(s, nextEnrollments);
    };

    const existingStudent = students.find((s) => s.id === studentId);
    if (existingStudent && getStudentEnrollments(existingStudent).length > 0) {
      const updated = applyStudentPaymentUpdate(existingStudent);
      setStudents((prev) => prev.map((s) => (s.id === studentId ? updated : s)));
      saveUnitDoc('students', updated);

      if (selectedStudent && selectedStudent.id === studentId) {
        setSelectedStudent(updated);
      }
    }
  };

  const handleToggleStudentStatus = (studentId: string) => {
    const existing = students.find(s => s.id === studentId);
    if (!existing) return;

    const nextStatus: 'ativo' | 'inativo' = existing.status === 'ativo' ? 'inativo' : 'ativo';
    const updatedStudent: Student = {
      ...existing,
      status: nextStatus,
    };

    setStudents((prev) =>
      prev.map((s) => (s.id === studentId ? updatedStudent : s))
    );
    saveUnitDoc('students', updatedStudent);

    const { allSessions, changedSessions } = syncStudentToAgenda(updatedStudent, agendaSessions);
    setAgendaSessions(allSessions);
    if (changedSessions.length > 0) {
      saveUnitDocs('agendaSessions', changedSessions);
    }

    if (selectedStudent && selectedStudent.id === studentId) {
      setSelectedStudent(updatedStudent);
    }
  };

  const handleDeleteStudent = (studentId: string) => {
    if (!confirm('Tem certeza que deseja excluir permanentemente o cadastro deste aluno e todas as suas presenças agendadas?')) return;
    
    setStudents((prev) => prev.filter(s => s.id !== studentId));
    deleteUnitDoc('students', studentId);

    const changedSessions: AgendaClassSession[] = [];
    const removedSessionIds: string[] = [];
    const keptSessions: AgendaClassSession[] = [];

    agendaSessions.forEach((s) => {
      const nextSlots = s.students.filter((slot) => slot.studentId !== studentId);
      const removedAny = nextSlots.length !== s.students.length;
      if (!removedAny) {
        keptSessions.push(s);
        return;
      }
      if (nextSlots.length === 0) {
        removedSessionIds.push(s.id);
        return;
      }
      const nextSession = { ...s, students: nextSlots };
      changedSessions.push(nextSession);
      keptSessions.push(nextSession);
    });

    setAgendaSessions(keptSessions);
    if (changedSessions.length > 0) {
      saveUnitDocs('agendaSessions', changedSessions);
    }
    removedSessionIds.forEach((id) => deleteUnitDoc('agendaSessions', id));

    if (selectedStudent && selectedStudent.id === studentId) {
      setSelectedStudent(null);
    }
  };

  const handleSaveStudentSignature = (studentId: string, signature: string) => {
    const existing = students.find((s) => s.id === studentId);
    if (existing) {
      const updated = { ...existing, signature };
      setStudents((prev) => prev.map((s) => (s.id === studentId ? updated : s)));
      saveUnitDoc('students', updated);
    }
    if (selectedStudent && selectedStudent.id === studentId) {
      setSelectedStudent({ ...selectedStudent, signature });
    }
    if (contractStudent && contractStudent.id === studentId) {
      setContractStudent({ ...contractStudent, signature });
    }
  };

  const handleAddStudentEvolution = (studentId: string, evolutionInput: CreateEvolutionInput) => {
    const existing = students.find((s) => s.id === studentId);
    if (!existing) return;
    const updated = appendStudentEvolution(existing, evolutionInput);
    setStudents((prev) => prev.map((s) => (s.id === studentId ? updated : s)));
    saveUnitDoc('students', updated);
    if (selectedStudent && selectedStudent.id === studentId) {
      setSelectedStudent(updated);
    }
  };

  const handleDeleteStudentEvolution = (studentId: string, evolutionId: string) => {
    const existing = students.find((s) => s.id === studentId);
    if (!existing) return;
    const updated = removeStudentEvolution(existing, evolutionId);
    setStudents((prev) => prev.map((s) => (s.id === studentId ? updated : s)));
    saveUnitDoc('students', updated);
    if (selectedStudent && selectedStudent.id === studentId) {
      setSelectedStudent(updated);
    }
  };

  // Modality handlers
  const handleAddModality = (newMod: Modality) => {
    setModalities((prev) => [...prev, newMod]);
    saveUnitDoc('modalities', newMod);
  };

  const handleUpdateModality = (updatedMod: Modality) => {
    setModalities((prev) =>
      prev.map((m) => (m.id === updatedMod.id ? updatedMod : m))
    );
    saveUnitDoc('modalities', updatedMod);
  };

  const handleDeleteModality = (modId: string) => {
    setModalities((prev) => prev.filter((m) => m.id !== modId));
    deleteUnitDoc('modalities', modId);
  };

  const handleApplyAdjustment = (type: 'percent' | 'fixed', value: number) => {
    const adjustAmount = (base: number) =>
      type === 'percent'
        ? Math.round(base * (1 + value / 100) * 100) / 100
        : Math.max(0, Math.round((base + value) * 100) / 100);

    const adjusted = modalities.map((m) => {
      if (m.billingType === 'reposicao') return m;
      const newPrice = adjustAmount(m.price);
      if (!m.planPrices) {
        return {
          ...m,
          price: newPrice,
        };
      }
      const nextPlanPrices: NonNullable<Modality['planPrices']> = {};
      (['mensal', 'trimestral', 'semestral', 'anual'] as const).forEach((planKey) => {
        const val = m.planPrices?.[planKey];
        if (typeof val === 'number') {
          nextPlanPrices[planKey] = adjustAmount(val);
        }
      });
      return {
        ...m,
        price: newPrice,
        planPrices: nextPlanPrices,
      };
    });
    setModalities(adjusted);
    saveUnitDocs('modalities', adjusted);
    alert(`Reajuste de ${type === 'percent' ? `${value}%` : `R$ ${value.toFixed(2)}`} aplicado com sucesso em todas as modalidades!`);
  };

  const handleToggleModalityStatus = (modId: string) => {
    const existing = modalities.find((m) => m.id === modId);
    if (!existing) return;
    const updated = { ...existing, active: !existing.active };
    setModalities((prev) => prev.map((m) => (m.id === modId ? updated : m)));
    saveUnitDoc('modalities', updated);
  };

  // Instructor handlers
  const handleAddInstructor = (newInst: Instructor) => {
    setInstructors((prev) => [...prev, newInst]);
    saveUnitDoc('instructors', newInst);
  };

  const handleUpdateInstructor = (updatedInst: Instructor) => {
    setInstructors((prev) =>
      prev.map((i) => (i.id === updatedInst.id ? updatedInst : i))
    );
    saveUnitDoc('instructors', updatedInst);
  };

  const handleDeleteInstructor = (instId: string) => {
    setInstructors((prev) => prev.filter((i) => i.id !== instId));
    deleteUnitDoc('instructors', instId);
  };

  const handleToggleInstructorStatus = (instId: string) => {
    const existing = instructors.find((i) => i.id === instId);
    if (!existing) return;
    const updated: Instructor = {
      ...existing,
      status: (existing.status === 'Ativo' ? 'Inativo' : 'Ativo') as 'Ativo' | 'Inativo',
    };
    setInstructors((prev) => prev.map((i) => (i.id === instId ? updated : i)));
    saveUnitDoc('instructors', updated);
  };

  // User handlers (globais entre unidades, com allowedUnits configurado no cadastro)
  const handleAddUser = (newUser: UserAccount) => {
    setUsers((prev) => [...prev, newUser]);
    saveDocument('users', newUser);
  };

  const handleUpdateUser = (updatedUser: UserAccount) => {
    const safeUser = isMasterAdmin(updatedUser)
      ? {
          ...updatedUser,
          role: 'Administrador' as const,
          status: 'Ativo' as const,
          allowedUnits: ['unidade-1', 'unidade-2'] as StudioUnitId[],
        }
      : updatedUser;
    setUsers((prev) =>
      prev.map((u) => (u.id === safeUser.id ? safeUser : u))
    );
    saveDocument('users', safeUser);
  };

  const handleDeleteUser = (userId: string) => {
    const target = users.find((u) => u.id === userId);
    if (isMasterAdmin(target)) return;
    setUsers((prev) => prev.filter((u) => u.id !== userId));
    deleteDocument('users', userId);
  };

  const handleToggleUserStatus = (userId: string) => {
    const target = users.find((u) => u.id === userId);
    if (isMasterAdmin(target)) return;
    setUsers((prev) =>
      prev.map((u) => {
        if (u.id === userId) {
          const updated: UserAccount = { ...u, status: (u.status === 'Ativo' ? 'Inativo' : 'Ativo') as 'Ativo' | 'Inativo' };
          saveDocument('users', updated);
          return updated;
        }
        return u;
      })
    );
  };

  const allowMultipleAgendas = !currentUser || canViewMultipleAgendas(currentUser);
  const canViewRevenue = canViewRevenueAmounts(currentUser);
  const canManageClosings = canCloseInstructorCommissions(currentUser);
  const ownInstructor = currentUser ? resolveUserInstructor(currentUser, instructors) : null;
  const scopedStudents = allowMultipleAgendas
    ? students
    : filterStudentsForUser(students, currentUser, instructors);
  const scopedStudentsForAlunos = allowMultipleAgendas
    ? students
    : filterStudentsForUser(students, currentUser, instructors, { includeUnassigned: true });
  const scopedInstructors = allowMultipleAgendas
    ? instructors
    : ownInstructor
    ? [ownInstructor]
    : [];
  const scopedAgendaSessions = allowMultipleAgendas
    ? agendaSessions
    : agendaSessions.filter(
        (s) =>
          ownInstructor &&
          instructorMatchesSlot(
            { instructorId: s.instructorId || '', instructorName: s.instructorName || '' },
            ownInstructor
          )
      );

  const activeStudentsCount = scopedStudents.filter((s) => s.status === 'ativo').length;
  const inactiveStudentsCount = scopedStudents.filter((s) => s.status === 'inativo').length;
  const allowedUnitsForCurrentUser = getAllowedUnitsForUser(currentUser);
  const currentUnitLabel = getUnitLabel(activeUnit);

  // Tela Inicial de Login / Bloqueio de Acesso (inalterada)
  if (!currentUser) {
    return (
      <LoginView
        users={users}
        onLogin={handleLogin}
        companyData={companyData}
      />
    );
  }

  return (
    <div className="min-h-screen bg-zinc-100/70 text-zinc-900 flex flex-col font-sans antialiased selection:bg-teal-500/20 selection:text-teal-900">
      
      {/* Left Sidebar Navigation */}
      <Sidebar
        currentTab={currentTab}
        onSelectTab={(tab) => handleNavigate(tab)}
        activeStudentsCount={activeStudentsCount}
        inactiveStudentsCount={inactiveStudentsCount}
        currentUser={currentUser}
        onLogout={handleLogout}
        activeUnit={activeUnit}
        allowedUnits={allowedUnitsForCurrentUser}
        onSelectUnit={handleSelectUnit}
        companyCnpj={companyData.cnpj}
      />

      {/* Main Content Viewport (offset by 288px on lg screens for left sidebar) */}
      <div className="lg:pl-72 flex-1 flex flex-col min-w-0">
        
        {/* Top Breadcrumb & Status Bar */}
        <header className="sticky top-0 z-30 bg-white/95 backdrop-blur-md border-b border-zinc-200/80 px-4 sm:px-8 py-3 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-xs truncate">
            <span className="font-semibold text-zinc-900 truncate">
              Studio Ana Paula Rodrigues
            </span>
            <span
              className={`px-2 py-0.5 rounded-md text-[10px] font-bold border shrink-0 ${
                activeUnit === 'unidade-2'
                  ? 'bg-indigo-50 text-indigo-800 border-indigo-200'
                  : 'bg-teal-50 text-teal-800 border-teal-200'
              }`}
            >
              {currentUnitLabel}
            </span>
            <span className="text-zinc-400">/</span>
            <span className="text-teal-700 font-semibold capitalize truncate">
              {currentTab === 'dashboard' && '1. Visão Geral (Dashboard)'}
              {currentTab === 'cadastros-empresa' && '2. Cadastros / 2.1 Empresa & Contrato'}
              {currentTab === 'cadastros-usuarios' && '2. Cadastros / 2.2 Usuários'}
              {currentTab === 'cadastros-modalidades' && '2. Cadastros / 2.3 Modalidades'}
              {currentTab === 'cadastros-alunos' && '2. Cadastros / 2.4 Alunos & Matrícula'}
              {currentTab === 'cadastros-professores' && '2. Cadastros / 2.5 Professores & Comissões'}
              {currentTab === 'cadastros-despesas' && '2. Cadastros / 2.6 Categorias de Despesas'}
              {currentTab === 'agenda' && '3. Agenda / Agendamentos & Presenças'}
              {currentTab === 'financeiro-pagar' && '4. Financeiro / 4.1 Contas a Pagar'}
              {currentTab === 'financeiro-receber' && '4. Financeiro / 4.2 Contas a Receber'}
              {currentTab === 'financeiro-comissoes' && '4. Financeiro / 4.3 Comissões'}
              {currentTab === 'financeiro-dre' && '4. Financeiro / 4.4 DRE & Demonstrativo'}
            </span>
          </div>

          {/* User Profile Bar & Cloud Status & Logout */}
          <div className="flex items-center gap-2.5 text-xs shrink-0">
            {/* Indicador de Sincronização em Nuvem (Multi-dispositivos Web e Mobile) */}
            <div 
              className={`hidden sm:flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-xs ${
                isCloudConnected 
                  ? 'bg-emerald-50 text-emerald-800 border-emerald-200/90' 
                  : 'bg-zinc-50 text-zinc-600 border-zinc-200'
              }`}
              title="Sincronização em tempo real na nuvem (Firestore) ativa para acesso simultâneo em computadores e celulares"
            >
              <Cloud className={`w-3.5 h-3.5 ${isCloudConnected ? 'text-emerald-600' : 'text-zinc-400'}`} />
              <span className="font-medium text-[11px]">
                {isCloudConnected ? 'Nuvem Conectada' : 'Conectando à Nuvem...'}
              </span>
            </div>

            <div className="hidden sm:flex items-center gap-2 px-2.5 py-1 rounded-lg bg-zinc-50 border border-zinc-200/80">
              <div className="w-5 h-5 rounded-full bg-teal-600 text-white font-bold text-[10px] flex items-center justify-center shrink-0">
                {currentUser?.name ? currentUser.name[0] : 'U'}
              </div>
              <span className="font-semibold text-zinc-800 truncate max-w-[140px]">
                {currentUser?.name}
              </span>
              <span className="text-[10px] text-teal-700 font-medium">
                ({currentUser?.role})
              </span>
            </div>

            <button
              onClick={handleLogout}
              title="Sair do sistema e voltar para tela de login"
              className="px-2.5 py-1.5 rounded-lg bg-zinc-50 hover:bg-rose-50 text-zinc-600 hover:text-rose-600 border border-zinc-200 hover:border-rose-200 transition-colors flex items-center gap-1.5 cursor-pointer text-xs"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span className="font-medium hidden md:inline">Sair</span>
            </button>
          </div>
        </header>

        {/* View Content */}
        <main
          className={`p-4 ${
            currentTab === 'cadastros-alunos' ? 'sm:p-6 max-w-[1560px]' : 'sm:p-8 max-w-7xl'
          } w-full mx-auto flex-1`}
        >
          {syncError && (
            <div className="mb-4 px-4 py-3 rounded-xl border border-rose-200 bg-rose-50 text-rose-800 text-xs flex items-center justify-between gap-3">
              <span className="font-medium leading-relaxed">{syncError}</span>
              <button
                type="button"
                onClick={() => setSyncError(null)}
                className="px-2.5 py-1 rounded-lg text-[11px] font-bold text-rose-700 hover:bg-rose-100 transition-colors shrink-0 cursor-pointer"
              >
                Fechar
              </button>
            </div>
          )}
          {!canAccessTab(currentUser, currentTab) ? (
            <div className="bg-white rounded-2xl border border-zinc-200 p-8 text-center max-w-md mx-auto mt-10 shadow-2xs space-y-3">
              <h2 className="text-base font-bold text-zinc-900">
                Acesso Restrito
              </h2>
              <p className="text-xs text-zinc-500 leading-relaxed">
                Seu usuário não possui permissão ativa para visualizar módulos no momento. Solicite à administração a liberação das permissões em <strong>2.2 Usuários</strong>.
              </p>
              <button
                onClick={handleLogout}
                className="px-4 py-2 bg-zinc-900 hover:bg-zinc-800 text-white rounded-xl text-xs font-semibold transition-colors"
              >
                Voltar ao Login
              </button>
            </div>
          ) : (
            <>
              {currentTab === 'dashboard' && canAccessTab(currentUser, 'dashboard') && (
                <DashboardOverview
                  key={`dash-${activeUnit}`}
                  students={students}
                  instructors={instructors}
                  agendaSessions={agendaSessions}
                  modalities={modalities}
                  commissionClosings={commissionClosings}
                  commissionOverrides={commissionOverrides}
                  expenses={expenses}
                  companyData={companyData}
                  currentUser={currentUser}
                  onNavigate={handleNavigate}
                  onSelectStudentDetail={(student) => setSelectedStudent(student)}
                />
              )}

              {currentTab === 'cadastros-empresa' && canAccessTab(currentUser, 'cadastros-empresa') && (
                <EmpresaView
                  key={`empresa-${activeUnit}`}
                  companyData={companyData}
                  activeUnitLabel={currentUnitLabel}
                  onSaveCompanyData={(data) => {
                    setCompanyData(data);
                    saveUnitDoc('settings', { id: 'companyData', ...data });
                  }}
                />
              )}

              {currentTab === 'cadastros-usuarios' && canAccessTab(currentUser, 'cadastros-usuarios') && (
                <UsuariosView
                  key={`usuarios-${activeUnit}`}
                  users={users}
                  instructors={instructors}
                  currentUser={currentUser}
                  activeUnit={activeUnit}
                  onAddUser={handleAddUser}
                  onUpdateUser={handleUpdateUser}
                  onDeleteUser={handleDeleteUser}
                  onToggleUserStatus={handleToggleUserStatus}
                />
              )}

          {currentTab === 'cadastros-modalidades' && (
            <ModalidadesView
              key={`mod-${activeUnit}`}
              modalities={modalities}
              onAddModality={handleAddModality}
              onUpdateModality={handleUpdateModality}
              onDeleteModality={handleDeleteModality}
              onApplyAdjustment={handleApplyAdjustment}
              onToggleStatus={handleToggleModalityStatus}
            />
          )}

          {currentTab === 'cadastros-alunos' && (
            <AlunosView
              key={`alunos-${activeUnit}`}
              students={scopedStudentsForAlunos}
              modalities={modalities}
              instructors={scopedInstructors}
              companyData={companyData}
              operatingConfig={operatingConfig}
              initialFilter={alunosFilter}
              canViewFinancialInfo={canViewRevenue}
              onAddStudent={handleAddStudent}
              onUpdateStudent={handleUpdateStudent}
              onDeleteStudent={handleDeleteStudent}
              onToggleStudentStatus={handleToggleStudentStatus}
              onSelectStudentDetail={(student) => setSelectedStudent(student)}
            />
          )}

          {currentTab === 'cadastros-professores' && (
            <ProfessoresView
              key={`prof-${activeUnit}`}
              instructors={scopedInstructors}
              students={students}
              agendaSessions={scopedAgendaSessions}
              modalities={modalities}
              commissionClosings={commissionClosings}
              commissionOverrides={commissionOverrides}
              isRestrictedInstructor={!allowMultipleAgendas}
              canViewRevenue={canViewRevenue}
              onAddInstructor={handleAddInstructor}
              onUpdateInstructor={handleUpdateInstructor}
              onDeleteInstructor={handleDeleteInstructor}
              onToggleStatus={handleToggleInstructorStatus}
            />
          )}

          {currentTab === 'cadastros-despesas' && (
            <DespesasView
              key={`desp-${activeUnit}`}
              categories={expenseCategories}
              onAddCategory={(cat) => {
                setExpenseCategories(prev => [...prev, cat]);
                saveUnitDoc('expenseCategories', cat);
              }}
              onDeleteCategory={(id) => {
                setExpenseCategories(prev => prev.filter(c => c.id !== id));
                deleteUnitDoc('expenseCategories', id);
              }}
            />
          )}

          {currentTab === 'agenda' && (
            <AgendaView
              key={`agenda-${activeUnit}`}
              sessions={agendaSessions}
              instructors={instructors}
              students={students}
              modalities={modalities}
              operatingConfig={operatingConfig}
              currentUser={currentUser}
              onUpdateSessions={(updated, changedSessions) => {
                const docsToSave = changedSessions
                  ? changedSessions
                  : (() => {
                      const prevById = new Map(agendaSessions.map((s) => [s.id, s]));
                      return updated.filter((s) => prevById.get(s.id) !== s);
                    })();
                setAgendaSessions(updated);
                if (docsToSave.length > 0) {
                  saveUnitDocs('agendaSessions', docsToSave);
                }
              }}
              onUpdateOperatingConfig={(cfg) => {
                setOperatingConfig(cfg);
                saveUnitDoc('settings', { id: 'operatingConfig', ...cfg });
              }}
              onSelectStudentDetail={(student) => setSelectedStudent(student)}
              onAddStudentEvolution={handleAddStudentEvolution}
            />
          )}

          {currentTab === 'financeiro-pagar' && (
            <ContrasAPagarView
              key={`pagar-${activeUnit}`}
              expenses={expenses}
              categories={expenseCategories}
              onAddExpense={(exp) => {
                setExpenses(prev => [exp, ...prev]);
                saveUnitDoc('expenses', exp);
              }}
              onTogglePaid={(id, effectiveDate, targetPeriod) => {
                const now = new Date();
                const todayIso = toLocalIsoDate(now);
                const todayYm = todayIso.slice(0, 7);
                const periodMonth = targetPeriod?.month || now.getMonth() + 1;
                const periodYear = targetPeriod?.year || now.getFullYear();
                const periodKey = getPeriodKey(periodMonth, periodYear);

                setExpenses(prev => prev.map(e => {
                  if (e.id === id) {
                    const periodEval = getEffectiveExpenseStatusForPeriod(e, periodMonth, periodYear, now);
                    const willBePaid = !periodEval.isPaid;
                    const resolvedPayDate = willBePaid ? (effectiveDate || todayIso) : undefined;
                    const nextMonthlyPayments: Record<string, MonthlyExpensePaymentRecord> = {
                      ...(e.monthlyPayments || {}),
                      [periodKey]: {
                        periodKey,
                        isPaid: willBePaid,
                        paymentDate: resolvedPayDate,
                      },
                    };
                    const isCurrentMonthOrOneOff = !e.isRecurring || e.type !== 'fixa' || periodKey === todayYm;
                    const updated: Expense = {
                      ...e,
                      monthlyPayments: nextMonthlyPayments,
                      isPaid: isCurrentMonthOrOneOff ? willBePaid : e.isPaid,
                      paymentDate: isCurrentMonthOrOneOff ? resolvedPayDate : e.paymentDate,
                    };
                    saveUnitDoc('expenses', updated);
                    return updated;
                  }
                  return e;
                }));
              }}
              onDeleteExpense={(id) => {
                setExpenses(prev => prev.filter(e => e.id !== id));
                deleteUnitDoc('expenses', id);
              }}
            />
          )}

          {currentTab === 'financeiro-receber' && (
            <ContasAReceberView
              key={`receber-${activeUnit}`}
              students={students}
              instructors={instructors}
              onTogglePaid={(studentId, paidAmount, paymentDate, paymentMethod, targetPeriod, targetEnrollmentId, commissionBasis) =>
                handleTogglePaymentStatus(studentId, paidAmount, paymentDate, paymentMethod, targetPeriod, targetEnrollmentId, commissionBasis)
              }
              onUpdateFee={(studentId, newFee, dueDay, discountConfig, targetEnrollmentId) => {
                const todayIso = toLocalIsoDate(new Date());
                const existing = students.find((s) => s.id === studentId);
                const enrollments = existing ? getStudentEnrollments(existing) : [];
                if (existing && enrollments.length > 0) {
                  const nextEnrollments = enrollments.map((enr, index) => {
                    const matches = targetEnrollmentId ? enr.id === targetEnrollmentId : index === 0;
                    if (!matches) return enr;

                    const billing = getEffectiveBillingStatus(enr, existing.createdAt);
                    const newDueDateIso = getCycleDueDateIso(dueDay, enr.startDate || existing.createdAt);
                    const updatedPaymentStatus: 'em_dia' | 'pendente' | 'atrasado' =
                      billing.status === 'pago'
                        ? 'em_dia'
                        : todayIso > newDueDateIso
                        ? 'atrasado'
                        : 'pendente';

                    const nextHasDiscount = discountConfig
                      ? discountConfig.hasRecurringDiscount && discountConfig.recurringDiscountPercent > 0
                      : enr.hasRecurringDiscount;
                    const nextDiscountPct = discountConfig
                      ? (nextHasDiscount ? discountConfig.recurringDiscountPercent : 0)
                      : enr.recurringDiscountPercent;
                    const nextDiscountReason = discountConfig
                      ? (nextHasDiscount && discountConfig.recurringDiscountReason?.trim()
                          ? discountConfig.recurringDiscountReason.trim()
                          : undefined)
                      : enr.recurringDiscountReason;

                    return {
                      ...enr,
                      monthlyFee: newFee,
                      dueDay,
                      paymentStatus: updatedPaymentStatus,
                      hasRecurringDiscount: nextHasDiscount,
                      recurringDiscountPercent: nextDiscountPct,
                      recurringDiscountReason: nextDiscountReason,
                    };
                  });

                  const updated = withSyncedEnrollments(existing, nextEnrollments);
                  setStudents((prev) => prev.map((s) => (s.id === studentId ? updated : s)));
                  saveUnitDoc('students', updated);
                }
              }}
              onDeleteEnrollment={(studentId, targetEnrollmentId) => {
                const existing = students.find((s) => s.id === studentId);
                if (!existing) return;
                const enrollments = getStudentEnrollments(existing);
                const remaining = targetEnrollmentId && enrollments.length > 1
                  ? enrollments.filter((e) => e.id !== targetEnrollmentId)
                  : [];
                const updated = withSyncedEnrollments(existing, remaining);
                setStudents((prev) => prev.map((s) => (s.id === studentId ? updated : s)));
                saveUnitDoc('students', updated);

                const { allSessions, changedSessions } = syncStudentToAgenda(updated, agendaSessions);
                setAgendaSessions(allSessions);
                if (changedSessions.length > 0) {
                  saveUnitDocs('agendaSessions', changedSessions);
                }
              }}
            />
          )}

              {currentTab === 'financeiro-comissoes' && canAccessTab(currentUser, 'financeiro-comissoes') && (
                <ComissoesView
                  key={`comissoes-${activeUnit}`}
                  instructors={allowMultipleAgendas ? instructors : scopedInstructors}
                  students={students}
                  agendaSessions={allowMultipleAgendas ? agendaSessions : scopedAgendaSessions}
                  modalities={modalities}
                  expenses={expenses}
                  commissionClosings={commissionClosings}
                  commissionOverrides={commissionOverrides}
                  companyData={companyData}
                  canViewRevenue={canViewRevenue}
                  canManageClosings={canManageClosings}
                  onUpdateCommissionOverrides={handleUpdateCommissionOverrides}
                  onSaveCommissionClosing={handleSaveCommissionClosing}
                  onSaveMultipleCommissionClosings={handleSaveMultipleCommissionClosings}
                  onReopenCommissionClosing={handleReopenCommissionClosing}
                  onNavigateTab={(tab) => handleNavigate(tab)}
                />
              )}

              {currentTab === 'financeiro-dre' && canAccessTab(currentUser, 'financeiro-dre') && (
                <DREView
                  key={`dre-${activeUnit}`}
                  students={students}
                  expenses={expenses}
                  instructors={instructors}
                  agendaSessions={agendaSessions}
                  modalities={modalities}
                  commissionClosings={commissionClosings}
                  commissionOverrides={commissionOverrides}
                  onNavigateTab={(tab) => handleNavigate(tab)}
                />
              )}
            </>
          )}
        </main>

        {/* Clean Footer */}
        <footer className="border-t border-zinc-200 bg-white py-5 px-6 sm:px-8 text-xs text-zinc-500 flex flex-col sm:flex-row items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <img
              src="/assets/aistudio/46419_453e5190b728e5f80b8f1cbecbd7b75d-19_02_2026__16_16_41_d3f20382.jpg"
              alt="Logo"
              className="w-5 h-5 rounded-full object-cover"
            />
            <span className="font-semibold text-zinc-800">
              Studio Ana Paula Rodrigues
            </span>
            <span>·</span>
            <span>{currentUnitLabel} · Pilates e Fisioterapia</span>
          </div>
          <p className="text-[11px] text-zinc-400">
            {companyData.address || 'Endereço não cadastrado para esta unidade'}
            {companyData.phone ? ` · Tel: ${companyData.phone}` : ''}
          </p>
        </footer>

      </div>

      {/* Student Detailed Sheet Modal */}
      {selectedStudent && (
        <StudentDetailView
          student={selectedStudent}
          onClose={() => setSelectedStudent(null)}
          onTogglePaymentStatus={handleTogglePaymentStatus}
          onToggleStudentStatus={handleToggleStudentStatus}
          onUpdateStudent={handleUpdateStudent}
          onAddStudentEvolution={handleAddStudentEvolution}
          onDeleteStudentEvolution={handleDeleteStudentEvolution}
          canManagePayments={hasAnyPermission(currentUser, ['Visualizar Financeiro'])}
          canViewFinancialInfo={canViewRevenue}
          onEmitContract={(student) => {
            setSelectedStudent(null);
            setContractStudent(student);
          }}
        />
      )}

      {/* Contract Modal triggered from StudentDetailView */}
      {contractStudent && (
        <ContratoModal
          student={contractStudent}
          companyData={companyData}
          onClose={() => setContractStudent(null)}
          onSaveSignature={(sig) => handleSaveStudentSignature(contractStudent.id, sig)}
        />
      )}

    </div>
  );
}
