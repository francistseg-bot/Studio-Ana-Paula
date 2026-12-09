import React, { useState, useEffect, useRef } from 'react';
import { 
  Users, 
  UserPlus, 
  Search, 
  MessageSquare, 
  Phone, 
  Calendar, 
  FileText, 
  CheckCircle2, 
  AlertCircle, 
  Edit3, 
  BookmarkCheck,
  UserCheck,
  UserX,
  X,
  Filter,
  Camera,
  Image as ImageIcon,
  FileCheck,
  MapPin,
  Mail,
  Upload,
  Trash2,
  Clock,
  Percent,
  Plus,
  Layers,
  PauseCircle,
  PlayCircle,
  Sparkles
} from 'lucide-react';
import { Student, Modality, Instructor, Enrollment, EnrollmentScheduleSlot, CompanyData, StudioOperatingConfig, ModalityPlanPeriod } from '../../types/studio';
import { ContratoModal } from '../Modals/ContratoModal';
import {
  getAvailableSlotsForEnrollment,
  getEffectiveScheduleForInstructor,
  getSlotsForDay,
  getAllEnabledSlotsForWeek,
  DAY_NAME_TO_NUMBER,
  NUMBER_TO_DAY_NAME
} from '../../utils/scheduleSlots';
import { toLocalIsoDate } from '../../utils/agendaProjection';
import {
  formatIsoDateBr,
  getCycleDueDateIso,
  getEffectiveBillingStatus,
  hasScheduledOrActivePause,
  isEnrollmentPausedOnDate,
} from '../../utils/billingStatus';
import {
  formatEnrollmentInstructorsSummary,
  formatEnrollmentScheduleSummary,
  getEnrollmentInstructorShares,
  getEnrollmentSlots,
  hasDistinctSlotTimesOrInstructors,
} from '../../utils/enrollmentSchedule';
import {
  computeDiscountedValue,
  getEnrollmentDiscountedFee,
  getEnrollmentOriginalFee,
  getEnrollmentRecurringDiscountPercent,
  hasEnrollmentRecurringDiscount,
  roundCurrency,
} from '../../utils/enrollmentPricing';
import {
  formatStudentModalitiesSummary,
  getEarliestEnrollmentStartDate,
  getStudentEffectiveBillingStatus,
  getStudentEnrollments,
  withSyncedEnrollments,
} from '../../utils/studentEnrollments';
import { calculateStudioTenure } from '../../utils/studentTenure';
import { sortModalities } from '../../utils/modalitySort';
import {
  getAvailableModalityPlanOptions,
  getModalityPlanBadgeSuffix,
  getModalityPriceForPlan,
  getPlanColorTheme,
  getPlanPeriodLabel,
  getPlanPeriodMonths,
} from '../../utils/modalityPlans';

const WEEKDAY_ORDER = ['Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado', 'Domingo'];

function sortWeekDays(days: string[]): string[] {
  return [...days].sort((a, b) => WEEKDAY_ORDER.indexOf(a) - WEEKDAY_ORDER.indexOf(b));
}

interface EnrollmentDraft {
  id?: string;
  modalityId: string;
  daysPerWeek: number;
  selectedDays: string[];
  scheduleTime: string;
  instructorId: string;
  scheduleSlots: EnrollmentScheduleSlot[];
  dueDayInput: string;
  startDate: string;
  paymentStatus: 'em_dia' | 'pendente' | 'atrasado';
  hasRecurringDiscount: boolean;
  recurringDiscountPercent: string;
  recurringDiscountReason: string;
  planPeriod: ModalityPlanPeriod;
  customMonthlyFee?: number;
  customFeeInput?: string;
  monthlyPayments?: Enrollment['monthlyPayments'];
  effectivePaidAmount?: number;
  paymentDate?: string;
  discountAmount?: number;
  paymentMethod?: Enrollment['paymentMethod'];
  isTrialClass: boolean;
  trialDate: string;
  trialTime: string;
  trialInstructorId: string;
}

interface AlunosViewProps {
  students: Student[];
  modalities: Modality[];
  instructors: Instructor[];
  companyData: CompanyData;
  operatingConfig: StudioOperatingConfig;
  initialFilter?: { status?: 'ativo' | 'inativo'; paymentStatus?: 'em_dia' | 'atrasado' };
  canViewFinancialInfo?: boolean;
  onAddStudent: (student: Student) => void;
  onUpdateStudent: (student: Student) => void;
  onDeleteStudent: (studentId: string) => void;
  onToggleStudentStatus?: (studentId: string) => void;
  onSelectStudentDetail: (student: Student) => void;
}

export const AlunosView: React.FC<AlunosViewProps> = ({
  students,
  modalities,
  instructors,
  companyData,
  operatingConfig,
  initialFilter,
  canViewFinancialInfo = true,
  onAddStudent,
  onUpdateStudent,
  onDeleteStudent,
  onToggleStudentStatus,
  onSelectStudentDetail,
}) => {
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'ativo' | 'pausado' | 'inativo'>(
    initialFilter?.status || 'all'
  );
  const [paymentFilter, setPaymentFilter] = useState<'all' | 'em_dia' | 'pendente' | 'atrasado'>(
    initialFilter?.paymentStatus || 'all'
  );
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('asc');

  // Barra de rolagem horizontal sincronizada (superior + inferior) da tabela de alunos
  const topScrollRef = useRef<HTMLDivElement | null>(null);
  const topScrollInnerRef = useRef<HTMLDivElement | null>(null);
  const tableScrollRef = useRef<HTMLDivElement | null>(null);
  const tableElRef = useRef<HTMLTableElement | null>(null);
  const activeScrollLockRef = useRef<'top' | 'bottom' | null>(null);
  const [hasHorizontalOverflow, setHasHorizontalOverflow] = useState(false);

  // Modal: Novo Aluno + Múltiplas Matrículas na mesma tela
  const [isAddStudentOpen, setIsAddStudentOpen] = useState(false);
  const [editingStudent, setEditingStudent] = useState<Student | null>(null);

  // Modal: Emissão de Contrato
  const [studentToContract, setStudentToContract] = useState<Student | null>(null);

  // Modal: Pausar Matrícula por Período
  const [pauseModalStudent, setPauseModalStudent] = useState<Student | null>(null);
  const [pauseTargetEnrollmentIds, setPauseTargetEnrollmentIds] = useState<string[]>([]);
  const [pauseStartInput, setPauseStartInput] = useState<string>(() => toLocalIsoDate(new Date()));
  const [pauseEndInput, setPauseEndInput] = useState<string>(() => {
    const d = new Date();
    d.setDate(d.getDate() + 30);
    return toLocalIsoDate(d);
  });
  const [pauseReasonInput, setPauseReasonInput] = useState<string>('');
  const [pauseFormError, setPauseFormError] = useState<string>('');

  // Form Fields - Aluno
  const [name, setName] = useState('');
  const [birthDate, setBirthDate] = useState('1990-01-01');
  const [cpf, setCpf] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [address, setAddress] = useState('');
  const [photoUrl, setPhotoUrl] = useState('');
  const [emergencyContact, setEmergencyContact] = useState('');
  const [emergencyPhone, setEmergencyPhone] = useState('');
  const [profession, setProfession] = useState('');
  const [observations, setObservations] = useState('');
  const [status, setStatus] = useState<'ativo' | 'inativo'>('ativo');
  const [consentImageUse, setConsentImageUse] = useState(true);
  const [consentMedicalCertificate, setConsentMedicalCertificate] = useState(true);

  const buildSlotForDay = (
    day: string,
    instId: string,
    preferredTime: string
  ): EnrollmentScheduleSlot => {
    const chosenInst = instructors.find(i => i.id === instId) || instructors[0];
    const resolvedInstId = chosenInst?.id || '';
    const dayNum = DAY_NAME_TO_NUMBER[day];
    const effectiveSchedule = getEffectiveScheduleForInstructor(operatingConfig, resolvedInstId);
    const daySlots = dayNum !== undefined ? getSlotsForDay(effectiveSchedule, dayNum) : [];
    const resolvedTime = daySlots.includes(preferredTime)
      ? preferredTime
      : daySlots[0] || preferredTime || '08:00';
    return {
      day,
      time: resolvedTime,
      instructorId: resolvedInstId,
      instructorName: chosenInst?.name || 'A definir',
    };
  };

  const createDefaultDraft = (existingEnrollments: Enrollment[] = []): EnrollmentDraft => {
    const activeMods = modalities.filter(m => m.active);
    const modPool = activeMods.length > 0 ? activeMods : modalities;
    const usedModIds = new Set(existingEnrollments.map(e => e.modalityId));
    const chosenMod = modPool.find(m => !usedModIds.has(m.id)) || modPool[0];
    const targetDaysCount =
      chosenMod && chosenMod.daysPerWeek > 0 ? chosenMod.daysPerWeek : 2;

    const baseInstId =
      instructors.find(i => i.status === 'Ativo')?.id || instructors[0]?.id || '';
    const baseInstSchedule = getEffectiveScheduleForInstructor(operatingConfig, baseInstId);
    const sundayIsEnabled = baseInstSchedule.find(d => d.dayOfWeek === 0)?.enabled;
    const allOpenDays = (
      sundayIsEnabled
        ? ['Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado', 'Domingo']
        : ['Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado']
    ).filter((day) => {
      const dayNum = DAY_NAME_TO_NUMBER[day];
      const cfg = baseInstSchedule.find(d => d.dayOfWeek === dayNum);
      return cfg?.enabled ?? true;
    });
    const candidateDaysPool = allOpenDays.length > 0 ? allOpenDays : ['Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta'];
    const occupiedDays = new Set(existingEnrollments.flatMap(e => e.scheduleDays || []));
    const nonConflictingDays = candidateDaysPool.filter(d => !occupiedDays.has(d));
    const chosenDays = sortWeekDays(
      (nonConflictingDays.length >= targetDaysCount
        ? nonConflictingDays
        : existingEnrollments.length === 0
        ? ['Terça', 'Quinta']
        : candidateDaysPool
      ).slice(0, targetDaysCount)
    );

    const scheduleInfoForDraft = getAvailableSlotsForEnrollment(
      operatingConfig,
      baseInstId,
      chosenDays
    );
    const defaultTime = scheduleInfoForDraft.slots[0] || '08:00';

    const defaultPlans = getAvailableModalityPlanOptions(chosenMod);
    const defaultPlanPeriod: ModalityPlanPeriod = defaultPlans[0]?.key || 'mensal';
    const defaultFee = getModalityPriceForPlan(chosenMod, defaultPlanPeriod);

    return {
      id: `enr-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      modalityId: chosenMod?.id || '',
      daysPerWeek: targetDaysCount,
      selectedDays: chosenDays,
      scheduleTime: defaultTime,
      instructorId: baseInstId,
      scheduleSlots: chosenDays.map(day => buildSlotForDay(day, baseInstId, defaultTime)),
      dueDayInput: (existingEnrollments[0]?.dueDay || 10).toString(),
      startDate: toLocalIsoDate(new Date()),
      paymentStatus: 'pendente',
      hasRecurringDiscount: false,
      recurringDiscountPercent: '5',
      recurringDiscountReason: 'Indicação / Matrícula em Família',
      planPeriod: defaultPlanPeriod,
      customMonthlyFee: defaultFee,
      customFeeInput: defaultFee.toFixed(2),
      isTrialClass: false,
      trialDate: toLocalIsoDate(new Date()),
      trialTime: defaultTime,
      trialInstructorId: baseInstId,
    };
  };

  const enrollmentToDraft = (enr: Enrollment, studentCreatedAt?: string): EnrollmentDraft => {
    const billing = getEffectiveBillingStatus(enr, studentCreatedAt);
    const existingSlots = getEnrollmentSlots(enr);
    const sortedSlots = [...existingSlots].sort(
      (a, b) => WEEKDAY_ORDER.indexOf(a.day) - WEEKDAY_ORDER.indexOf(b.day)
    );
    const hasDisc = Boolean(
      enr.hasRecurringDiscount && (enr.recurringDiscountPercent ?? 0) > 0
    );
    const trialMode = Boolean(enr.isTrialClass);
    const fallbackDate =
      enr.trialDate || enr.startDate || studentCreatedAt || toLocalIsoDate(new Date());
    const fallbackTime = enr.trialTime || sortedSlots[0]?.time || enr.scheduleTime || '08:00';
    const fallbackInstId =
      enr.trialInstructorId || sortedSlots[0]?.instructorId || enr.instructorId || '';

    return {
      id: enr.id,
      modalityId: enr.modalityId,
      daysPerWeek: enr.daysPerWeek,
      selectedDays: sortedSlots.map(s => s.day),
      scheduleTime: sortedSlots[0]?.time || enr.scheduleTime,
      instructorId: sortedSlots[0]?.instructorId || enr.instructorId,
      scheduleSlots: sortedSlots,
      dueDayInput: (enr.dueDay || 10).toString(),
      startDate: enr.startDate || studentCreatedAt || toLocalIsoDate(new Date()),
      paymentStatus:
        billing.status === 'pago'
          ? 'em_dia'
          : billing.status === 'a_vencer'
          ? 'pendente'
          : 'atrasado',
      hasRecurringDiscount: hasDisc,
      recurringDiscountPercent: hasDisc ? String(enr.recurringDiscountPercent) : '5',
      recurringDiscountReason:
        enr.recurringDiscountReason || 'Indicação / Matrícula em Família',
      planPeriod: enr.planPeriod || 'mensal',
      customMonthlyFee: enr.monthlyFee,
      customFeeInput: (enr.monthlyFee ?? 0).toFixed(2),
      monthlyPayments: enr.monthlyPayments,
      effectivePaidAmount: enr.effectivePaidAmount,
      paymentDate: enr.paymentDate,
      discountAmount: enr.discountAmount,
      paymentMethod: enr.paymentMethod,
      isTrialClass: trialMode,
      trialDate: fallbackDate,
      trialTime: fallbackTime,
      trialInstructorId: fallbackInstId,
    };
  };

  // Aula Experimental separada (antes de "Ativar matrícula agora")
  const [includeTrialClass, setIncludeTrialClass] = useState(false);
  const [trialEnrollmentId, setTrialEnrollmentId] = useState<string | undefined>(undefined);
  const [trialModalityId, setTrialModalityId] = useState<string>('');
  const [trialDate, setTrialDate] = useState<string>(() => toLocalIsoDate(new Date()));
  const [trialTime, setTrialTime] = useState<string>('08:00');
  const [trialInstructorId, setTrialInstructorId] = useState<string>(
    () => instructors.find(i => i.status === 'Ativo')?.id || instructors[0]?.id || ''
  );
  const [extraTrialEnrollments, setExtraTrialEnrollments] = useState<Enrollment[]>([]);
  const [enrollmentTouchedByUser, setEnrollmentTouchedByUser] = useState(false);

  // Form Fields - Múltiplas Matrículas (Modal Completo + Modal Rápido "+ Matrícula")
  const [includeEnrollment, setIncludeEnrollment] = useState(true);
  const [enrollmentDrafts, setEnrollmentDrafts] = useState<EnrollmentDraft[]>(() => [
    createDefaultDraft(),
  ]);
  const [activeDraftIndex, setActiveDraftIndex] = useState(0);

  // Modal para inclusão rápida de nova matrícula no mesmo aluno existente
  const [matriculaModalStudent, setMatriculaModalStudent] = useState<Student | null>(null);
  const [quickDraft, setQuickDraft] = useState<EnrollmentDraft>(() => createDefaultDraft());

  const safeActiveIndex = Math.min(activeDraftIndex, Math.max(0, enrollmentDrafts.length - 1));
  const activeDraft: EnrollmentDraft =
    enrollmentDrafts[safeActiveIndex] || enrollmentDrafts[0] || createDefaultDraft();

  const updateActiveDraft = (updater: (prev: EnrollmentDraft) => EnrollmentDraft) => {
    setEnrollmentDrafts((prev) => {
      if (prev.length === 0) return [updater(createDefaultDraft())];
      const targetIdx = Math.min(activeDraftIndex, prev.length - 1);
      return prev.map((draft, idx) => (idx === targetIdx ? updater(draft) : draft));
    });
  };

  const getDraftComputedSchedule = (draft: EnrollmentDraft) => {
    const instId = draft.instructorId || instructors[0]?.id || '';
    const effectiveSchedule = getEffectiveScheduleForInstructor(operatingConfig, instId);
    const info = getAvailableSlotsForEnrollment(operatingConfig, instId, draft.selectedDays);
    const sundayOpen = effectiveSchedule.find(d => d.dayOfWeek === 0)?.enabled;
    const weekDaysList = sundayOpen
      ? ['Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado', 'Domingo']
      : ['Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado'];
    return { effectiveSchedule, info, weekDaysList };
  };

  const parseDraftDueDay = (raw: string) => {
    const parsed = parseInt(raw, 10);
    if (isNaN(parsed)) return 10;
    return Math.min(31, Math.max(1, parsed));
  };

  const FALLBACK_TRIAL_SLOTS = [
    '07:00', '08:00', '09:00', '10:00', '11:00', '12:00',
    '13:00', '14:00', '15:00', '16:00', '17:00', '18:00',
    '19:00', '20:00', '21:00',
  ];

  const getTrialScheduleOptions = (trialDate: string, trialInstructorId: string) => {
    const parsed = /^\d{4}-\d{2}-\d{2}$/.test(trialDate)
      ? new Date(trialDate + 'T12:00:00')
      : new Date();
    const dayOfWeek = parsed.getDay();
    const dayName = NUMBER_TO_DAY_NAME[dayOfWeek] || 'Segunda';
    const effectiveSchedule = getEffectiveScheduleForInstructor(
      operatingConfig,
      trialInstructorId
    );
    const dayCfg = effectiveSchedule.find((d) => d.dayOfWeek === dayOfWeek);
    const daySlots = getSlotsForDay(effectiveSchedule, dayOfWeek);
    const weekFallback = getAllEnabledSlotsForWeek(operatingConfig, trialInstructorId);
    const slots =
      daySlots.length > 0
        ? daySlots
        : weekFallback.length > 0
        ? weekFallback
        : FALLBACK_TRIAL_SLOTS;
    const isConfiguredDay = Boolean(dayCfg?.enabled && daySlots.length > 0);
    const windowSummary =
      isConfiguredDay && dayCfg
        ? `${dayName}: ${dayCfg.startTime} às ${dayCfg.endTime}`
        : `${dayName}: horários livres disponíveis`;
    return { dayName, slots, windowSummary, isConfiguredDay };
  };

  const handleToggleStandaloneTrial = (checked: boolean) => {
    setIncludeTrialClass(checked);
    if (checked) {
      const tDate = trialDate || toLocalIsoDate(new Date());
      const tInstId =
        trialInstructorId ||
        instructors.find(i => i.status === 'Ativo')?.id ||
        instructors[0]?.id ||
        '';
      const opts = getTrialScheduleOptions(tDate, tInstId);
      const tTime =
        trialTime && opts.slots.includes(trialTime) ? trialTime : opts.slots[0] || '08:00';
      setTrialDate(tDate);
      setTrialInstructorId(tInstId);
      setTrialTime(tTime);
      if (!editingStudent && !enrollmentTouchedByUser) {
        setIncludeEnrollment(false);
      }
    }
  };

  const buildStandaloneTrialEnrollment = (existingTrial?: Enrollment): Enrollment => {
    const chosenMod = trialModalityId
      ? modalities.find(m => m.id === trialModalityId)
      : undefined;
    const tDate = trialDate || toLocalIsoDate(new Date());
    const parsedTrial = /^\d{4}-\d{2}-\d{2}$/.test(tDate)
      ? new Date(tDate + 'T12:00:00')
      : new Date();
    const tDayName = NUMBER_TO_DAY_NAME[parsedTrial.getDay()] || 'Segunda';
    const tInst =
      instructors.find(i => i.id === trialInstructorId) ||
      instructors.find(i => i.status === 'Ativo') ||
      instructors[0];
    const opts = getTrialScheduleOptions(tDate, tInst?.id || '');
    const tTime = trialTime || opts.slots[0] || '08:00';
    const singleSlot: EnrollmentScheduleSlot = {
      day: tDayName,
      time: tTime,
      instructorId: tInst?.id || '',
      instructorName: tInst?.name || 'A definir',
    };
    const trialEnr: Enrollment = {
      ...(existingTrial || {}),
      id:
        trialEnrollmentId ||
        existingTrial?.id ||
        `enr-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      modalityId: chosenMod?.id || 'trial-geral',
      modalityName: chosenMod?.name || 'Aula Experimental',
      daysPerWeek: 1,
      scheduleDays: [tDayName],
      scheduleTime: tTime,
      scheduleSlots: [singleSlot],
      instructorId: tInst?.id || '',
      instructorName: tInst?.name || 'A definir',
      monthlyFee: 0,
      hasRecurringDiscount: false,
      recurringDiscountPercent: 0,
      dueDay: parsedTrial.getDate(),
      paymentStatus: 'em_dia',
      startDate: tDate,
      isTrialClass: true,
      trialDate: tDate,
      trialTime: tTime,
      trialInstructorId: tInst?.id || '',
      trialInstructorName: tInst?.name || 'A definir',
      effectivePaidAmount: 0,
      discountAmount: 0,
    };
    delete trialEnr.planPeriod;
    delete trialEnr.recurringDiscountReason;
    delete trialEnr.paymentDate;
    delete trialEnr.paymentMethod;
    delete trialEnr.monthlyPayments;
    return trialEnr;
  };

  const toggleDraftTrialMode = (
    setDraftFn: (updater: (prev: EnrollmentDraft) => EnrollmentDraft) => void,
    checked: boolean
  ) => {
    setDraftFn((prev) => {
      if (checked) {
        const tDate = prev.trialDate || prev.startDate || toLocalIsoDate(new Date());
        const tInstId = prev.trialInstructorId || prev.instructorId || instructors[0]?.id || '';
        const opts = getTrialScheduleOptions(tDate, tInstId);
        const tTime =
          prev.trialTime && opts.slots.includes(prev.trialTime)
            ? prev.trialTime
            : prev.scheduleTime && opts.slots.includes(prev.scheduleTime)
            ? prev.scheduleTime
            : opts.slots[0] || '08:00';
        return {
          ...prev,
          isTrialClass: true,
          trialDate: tDate,
          trialInstructorId: tInstId,
          trialTime: tTime,
          hasRecurringDiscount: false,
          customMonthlyFee: 0,
          customFeeInput: '0.00',
        };
      }
      const mod = modalities.find((m) => m.id === prev.modalityId) || modalities[0];
      const nextModId = mod?.id || '';
      const restoredFee = getModalityPriceForPlan(mod, prev.planPeriod || 'mensal');
      return {
        ...prev,
        isTrialClass: false,
        modalityId: nextModId,
        customMonthlyFee: restoredFee,
        customFeeInput: restoredFee.toFixed(2),
      };
    });
  };

  const getDraftMonthlyFee = (draft: EnrollmentDraft) => {
    if (draft.isTrialClass) return 0;
    const chosenMod = modalities.find(m => m.id === draft.modalityId);
    if (
      draft.customMonthlyFee !== undefined &&
      !Number.isNaN(draft.customMonthlyFee) &&
      draft.customMonthlyFee >= 0
    ) {
      return roundCurrency(draft.customMonthlyFee);
    }
    return getModalityPriceForPlan(chosenMod, draft.planPeriod || 'mensal');
  };

  const toggleDraftDay = (
    draft: EnrollmentDraft,
    setDraftFn: (updater: (prev: EnrollmentDraft) => EnrollmentDraft) => void,
    day: string
  ) => {
    setDraftFn((prev) => {
      if (prev.selectedDays.includes(day)) {
        return {
          ...prev,
          selectedDays: prev.selectedDays.filter(d => d !== day),
          scheduleSlots: prev.scheduleSlots.filter(s => s.day !== day),
        };
      }
      const nextDays = sortWeekDays([...prev.selectedDays, day]);
      const newSlot = buildSlotForDay(
        day,
        prev.instructorId || instructors[0]?.id || '',
        prev.scheduleTime
      );
      return {
        ...prev,
        selectedDays: nextDays,
        scheduleSlots: [...prev.scheduleSlots.filter(s => s.day !== day), newSlot].sort(
          (a, b) => WEEKDAY_ORDER.indexOf(a.day) - WEEKDAY_ORDER.indexOf(b.day)
        ),
      };
    });
  };

  const changeDraftDefaultInstructor = (
    setDraftFn: (updater: (prev: EnrollmentDraft) => EnrollmentDraft) => void,
    newInstId: string
  ) => {
    const newInst = instructors.find(i => i.id === newInstId) || instructors[0];
    setDraftFn((prev) => {
      const prevInstId = prev.instructorId;
      if (!newInst) return { ...prev, instructorId: newInstId };
      const allMatchedPrev = prev.scheduleSlots.every(
        s => !s.instructorId || s.instructorId === prevInstId
      );
      const nextSlots = allMatchedPrev
        ? prev.scheduleSlots.map((slot) => {
            const dayNum = DAY_NAME_TO_NUMBER[slot.day];
            const instSched = getEffectiveScheduleForInstructor(operatingConfig, newInst.id);
            const dayAvailable = dayNum !== undefined ? getSlotsForDay(instSched, dayNum) : [];
            const nextTime =
              dayAvailable.length === 0 || dayAvailable.includes(slot.time)
                ? slot.time
                : dayAvailable[0];
            return {
              ...slot,
              time: nextTime,
              instructorId: newInst.id,
              instructorName: newInst.name,
            };
          })
        : prev.scheduleSlots;
      return {
        ...prev,
        instructorId: newInstId,
        scheduleSlots: nextSlots,
      };
    });
  };

  const changeDraftDefaultTime = (
    setDraftFn: (updater: (prev: EnrollmentDraft) => EnrollmentDraft) => void,
    newTime: string
  ) => {
    setDraftFn((prev) => {
      const prevTime = prev.scheduleTime;
      const allMatchedPrev = prev.scheduleSlots.every(s => !s.time || s.time === prevTime);
      return {
        ...prev,
        scheduleTime: newTime,
        scheduleSlots: allMatchedPrev
          ? prev.scheduleSlots.map(slot => ({ ...slot, time: newTime }))
          : prev.scheduleSlots,
      };
    });
  };

  const applyDraftDefaultToAllDays = (
    setDraftFn: (updater: (prev: EnrollmentDraft) => EnrollmentDraft) => void
  ) => {
    setDraftFn((prev) => {
      const targetInstId = prev.instructorId || instructors[0]?.id || '';
      return {
        ...prev,
        scheduleSlots: prev.scheduleSlots.map(slot =>
          buildSlotForDay(slot.day, targetInstId, prev.scheduleTime)
        ),
      };
    });
  };

  const changeDraftSlotTime = (
    setDraftFn: (updater: (prev: EnrollmentDraft) => EnrollmentDraft) => void,
    day: string,
    newTime: string
  ) => {
    setDraftFn((prev) => ({
      ...prev,
      scheduleSlots: prev.scheduleSlots.map(slot =>
        slot.day === day ? { ...slot, time: newTime } : slot
      ),
    }));
  };

  const changeDraftSlotInstructor = (
    setDraftFn: (updater: (prev: EnrollmentDraft) => EnrollmentDraft) => void,
    day: string,
    newInstId: string
  ) => {
    const chosenInst = instructors.find(i => i.id === newInstId);
    if (!chosenInst) return;
    const dayNum = DAY_NAME_TO_NUMBER[day];
    const instSched = getEffectiveScheduleForInstructor(operatingConfig, chosenInst.id);
    const dayAvailable = dayNum !== undefined ? getSlotsForDay(instSched, dayNum) : [];

    setDraftFn((prev) => ({
      ...prev,
      scheduleSlots: prev.scheduleSlots.map((slot) => {
        if (slot.day !== day) return slot;
        const nextTime =
          dayAvailable.length === 0 || dayAvailable.includes(slot.time)
            ? slot.time
            : dayAvailable[0];
        return {
          ...slot,
          time: nextTime,
          instructorId: chosenInst.id,
          instructorName: chosenInst.name,
        };
      }),
    }));
  };

  const draftToEnrollment = (draft: EnrollmentDraft, existingEnr?: Enrollment): Enrollment => {
    const chosenMod = modalities.find(m => m.id === draft.modalityId);

    if (draft.isTrialClass) {
      const tDate = draft.trialDate || draft.startDate || toLocalIsoDate(new Date());
      const parsedTrial = /^\d{4}-\d{2}-\d{2}$/.test(tDate)
        ? new Date(tDate + 'T12:00:00')
        : new Date();
      const tDayName = NUMBER_TO_DAY_NAME[parsedTrial.getDay()] || 'Segunda';
      const tInst =
        instructors.find(i => i.id === (draft.trialInstructorId || draft.instructorId)) ||
        instructors[0];
      const opts = getTrialScheduleOptions(tDate, tInst?.id || '');
      const tTime = draft.trialTime || draft.scheduleTime || opts.slots[0] || '08:00';
      const singleSlot: EnrollmentScheduleSlot = {
        day: tDayName,
        time: tTime,
        instructorId: tInst?.id || '',
        instructorName: tInst?.name || 'A definir',
      };
      const trialEnr: Enrollment = {
        ...(existingEnr || {}),
        id: draft.id || existingEnr?.id || `enr-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        modalityId: chosenMod?.id || 'trial-geral',
        modalityName: chosenMod?.name || 'Aula Experimental',
        daysPerWeek: 1,
        scheduleDays: [tDayName],
        scheduleTime: tTime,
        scheduleSlots: [singleSlot],
        instructorId: tInst?.id || '',
        instructorName: tInst?.name || 'A definir',
        monthlyFee: 0,
        hasRecurringDiscount: false,
        recurringDiscountPercent: 0,
        dueDay: parsedTrial.getDate(),
        paymentStatus: 'em_dia',
        startDate: tDate,
        isTrialClass: true,
        trialDate: tDate,
        trialTime: tTime,
        trialInstructorId: tInst?.id || '',
        trialInstructorName: tInst?.name || 'A definir',
        effectivePaidAmount: 0,
        discountAmount: 0,
      };
      delete trialEnr.planPeriod;
      delete trialEnr.recurringDiscountReason;
      delete trialEnr.paymentDate;
      delete trialEnr.paymentMethod;
      delete trialEnr.monthlyPayments;
      return trialEnr;
    }

    const chosenInst = instructors.find(i => i.id === draft.instructorId) || instructors[0];
    const parsedDueDay = parseDraftDueDay(draft.dueDayInput);
    const effectiveStart = draft.startDate || toLocalIsoDate(new Date());
    const todayIso = toLocalIsoDate(new Date());
    const dueDateIso = getCycleDueDateIso(parsedDueDay, effectiveStart);

    const normalizedSlots: EnrollmentScheduleSlot[] = (draft.scheduleSlots.length > 0
      ? draft.scheduleSlots
      : (draft.selectedDays.length > 0 ? draft.selectedDays : ['Segunda', 'Quarta']).map(day =>
          buildSlotForDay(day, chosenInst?.id || '', draft.scheduleTime)
        )
    ).map((sl) => {
      const matchedInst = instructors.find(i => i.id === sl.instructorId);
      return {
        day: sl.day,
        time: sl.time || draft.scheduleTime || '08:00',
        instructorId: matchedInst?.id || sl.instructorId || chosenInst?.id || '',
        instructorName: matchedInst?.name || sl.instructorName || chosenInst?.name || 'A definir',
      };
    });
    const primarySlot = normalizedSlots[0];
    const combinedInstructorName = formatEnrollmentInstructorsSummary({
      scheduleSlots: normalizedSlots,
    } as Enrollment);

    const normalizedStatus: 'em_dia' | 'pendente' | 'atrasado' =
      draft.paymentStatus === 'em_dia'
        ? 'em_dia'
        : todayIso > dueDateIso
        ? 'atrasado'
        : 'pendente';

    const monthlyFeeVal = getDraftMonthlyFee(draft);
    const parsedDiscountPct = draft.hasRecurringDiscount
      ? Math.min(100, Math.max(0, parseFloat(draft.recurringDiscountPercent.replace(',', '.')) || 0))
      : 0;
    const hasValidDiscount = draft.hasRecurringDiscount && parsedDiscountPct > 0;
    const pricingPreview = computeDiscountedValue(
      monthlyFeeVal,
      hasValidDiscount ? parsedDiscountPct : 0
    );
    const isPaid = normalizedStatus === 'em_dia';
    const unchangedPricing =
      existingEnr &&
      !existingEnr.isTrialClass &&
      roundCurrency(existingEnr.monthlyFee) === roundCurrency(monthlyFeeVal) &&
      Boolean(existingEnr.hasRecurringDiscount) === hasValidDiscount &&
      Number(existingEnr.recurringDiscountPercent ?? 0) === (hasValidDiscount ? parsedDiscountPct : 0);

    const resolvedPaidAmount = isPaid
      ? unchangedPricing && existingEnr?.effectivePaidAmount !== undefined
        ? existingEnr.effectivePaidAmount
        : pricingPreview.discountedFee
      : undefined;
    const resolvedDiscountAmount =
      isPaid && resolvedPaidAmount !== undefined
        ? roundCurrency(Math.max(0, monthlyFeeVal - resolvedPaidAmount))
        : undefined;
    const resolvedPaymentDate = isPaid ? (existingEnr?.paymentDate || draft.paymentDate || todayIso) : undefined;
    const resolvedPaymentMethod = isPaid ? (existingEnr?.paymentMethod || draft.paymentMethod) : undefined;

    const targetYm = dueDateIso.slice(0, 7);
    const nextMonthlyPayments = { ...(existingEnr?.monthlyPayments || draft.monthlyPayments || {}) };
    nextMonthlyPayments[targetYm] = {
      periodKey: targetYm,
      status: normalizedStatus,
      originalFee: monthlyFeeVal,
      discountedFee: pricingPreview.discountedFee,
      ...(isPaid
        ? {
            effectivePaidAmount: resolvedPaidAmount,
            discountAmount: resolvedDiscountAmount,
            paymentDate: resolvedPaymentDate,
            paymentMethod: resolvedPaymentMethod,
          }
        : {}),
    };

    const regularEnr: Enrollment = {
      ...(existingEnr || {}),
      id: draft.id || existingEnr?.id || `enr-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      modalityId: chosenMod?.id || existingEnr?.modalityId || 'mod-1',
      modalityName: chosenMod?.name || existingEnr?.modalityName || 'Pilates em Aparelhos',
      daysPerWeek: chosenMod?.daysPerWeek || normalizedSlots.length || draft.daysPerWeek,
      scheduleDays: normalizedSlots.map(s => s.day),
      scheduleTime: primarySlot?.time || draft.scheduleTime,
      scheduleSlots: normalizedSlots,
      instructorId: primarySlot?.instructorId || chosenInst?.id || '',
      instructorName: combinedInstructorName,
      monthlyFee: monthlyFeeVal,
      ...(chosenMod?.billingType === 'mensalidade' ? { planPeriod: draft.planPeriod || 'mensal' } : {}),
      hasRecurringDiscount: hasValidDiscount,
      recurringDiscountPercent: hasValidDiscount ? parsedDiscountPct : 0,
      recurringDiscountReason:
        hasValidDiscount && draft.recurringDiscountReason.trim()
          ? draft.recurringDiscountReason.trim()
          : undefined,
      dueDay: parsedDueDay,
      paymentStatus: normalizedStatus,
      startDate: effectiveStart,
      paymentDate: resolvedPaymentDate,
      effectivePaidAmount: resolvedPaidAmount,
      discountAmount: resolvedDiscountAmount,
      paymentMethod: resolvedPaymentMethod,
      monthlyPayments: nextMonthlyPayments,
      isTrialClass: false,
    };
    delete regularEnr.trialDate;
    delete regularEnr.trialTime;
    delete regularEnr.trialInstructorId;
    delete regularEnr.trialInstructorName;
    return regularEnr;
  };

  const handlePhotoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      const reader = new FileReader();
      reader.onloadend = () => {
        setPhotoUrl(reader.result as string);
      };
      reader.readAsDataURL(file);
    }
  };

  const resetForm = () => {
    setName('');
    setBirthDate('1990-01-01');
    setCpf('');
    setPhone('');
    setEmail('');
    setAddress('');
    setPhotoUrl('');
    setEmergencyContact('');
    setEmergencyPhone('');
    setProfession('');
    setObservations('');
    setStatus('ativo');
    setConsentImageUse(true);
    setConsentMedicalCertificate(true);

    const defaultInstId =
      instructors.find(i => i.status === 'Ativo')?.id || instructors[0]?.id || '';
    const todayDate = toLocalIsoDate(new Date());
    const defaultTrialOpts = getTrialScheduleOptions(todayDate, defaultInstId);
    setIncludeTrialClass(false);
    setTrialEnrollmentId(undefined);
    setTrialModalityId('');
    setTrialDate(todayDate);
    setTrialTime(defaultTrialOpts.slots[0] || '08:00');
    setTrialInstructorId(defaultInstId);
    setExtraTrialEnrollments([]);
    setEnrollmentTouchedByUser(false);

    setIncludeEnrollment(true);
    setEnrollmentDrafts([createDefaultDraft()]);
    setActiveDraftIndex(0);
    setEditingStudent(null);
  };

  const handleOpenAdd = () => {
    resetForm();
    setIsAddStudentOpen(true);
  };

  const handleOpenAddEnrollmentModal = (student: Student) => {
    const existing = getStudentEnrollments(student);
    setMatriculaModalStudent(student);
    setQuickDraft(createDefaultDraft(existing));
  };

  const handleOpenEdit = (student: Student) => {
    setEditingStudent(student);
    setName(student.name);
    setBirthDate(student.birthDate);
    setCpf(student.cpf || '');
    setPhone(student.phone);
    setEmail(student.email || '');
    setAddress(student.address || '');
    setPhotoUrl(student.photoUrl || '');
    setEmergencyContact(student.emergencyContact || '');
    setEmergencyPhone(student.emergencyPhone || '');
    setProfession(student.profession || '');
    setObservations(student.observations || '');
    setStatus(student.status);
    setConsentImageUse(student.consentImageUse ?? true);
    setConsentMedicalCertificate(student.consentMedicalCertificate ?? true);

    const existingEnrollments = getStudentEnrollments(student);
    const trialEnrollments = existingEnrollments.filter((enr) => Boolean(enr.isTrialClass));
    const regularEnrollments = existingEnrollments.filter((enr) => !enr.isTrialClass);

    if (trialEnrollments.length > 0) {
      const primaryTrial = trialEnrollments[0];
      const defaultInstId =
        primaryTrial.trialInstructorId ||
        primaryTrial.instructorId ||
        instructors.find(i => i.status === 'Ativo')?.id ||
        instructors[0]?.id ||
        '';
      const tDate =
        primaryTrial.trialDate || primaryTrial.startDate || toLocalIsoDate(new Date());
      const trialOpts = getTrialScheduleOptions(tDate, defaultInstId);
      setIncludeTrialClass(true);
      setTrialEnrollmentId(primaryTrial.id);
      setTrialModalityId(
        !primaryTrial.modalityId || primaryTrial.modalityId === 'trial-geral'
          ? ''
          : primaryTrial.modalityId
      );
      setTrialDate(tDate);
      setTrialTime(
        primaryTrial.trialTime || primaryTrial.scheduleTime || trialOpts.slots[0] || '08:00'
      );
      setTrialInstructorId(defaultInstId);
      setExtraTrialEnrollments(trialEnrollments.slice(1));
    } else {
      const defaultInstId =
        instructors.find(i => i.status === 'Ativo')?.id || instructors[0]?.id || '';
      const todayDate = toLocalIsoDate(new Date());
      const defaultTrialOpts = getTrialScheduleOptions(todayDate, defaultInstId);
      setIncludeTrialClass(false);
      setTrialEnrollmentId(undefined);
      setTrialModalityId('');
      setTrialDate(todayDate);
      setTrialTime(defaultTrialOpts.slots[0] || '08:00');
      setTrialInstructorId(defaultInstId);
      setExtraTrialEnrollments([]);
    }

    setEnrollmentTouchedByUser(true);

    if (regularEnrollments.length > 0) {
      setIncludeEnrollment(true);
      setEnrollmentDrafts(regularEnrollments.map(enr => enrollmentToDraft(enr, student.createdAt)));
      setActiveDraftIndex(0);
    } else {
      setIncludeEnrollment(false);
      setEnrollmentDrafts([createDefaultDraft()]);
      setActiveDraftIndex(0);
    }

    setIsAddStudentOpen(true);
  };

  const handleAddDraftTab = () => {
    setEnrollmentDrafts((prev) => {
      const virtualExisting = prev.map((d) => ({
        modalityId: d.modalityId,
        scheduleDays: d.selectedDays,
        dueDay: parseDraftDueDay(d.dueDayInput),
      })) as Enrollment[];
      const next = [...prev, createDefaultDraft(virtualExisting)];
      setActiveDraftIndex(next.length - 1);
      return next;
    });
  };

  const handleRemoveDraftTab = (indexToRemove: number) => {
    setEnrollmentDrafts((prev) => {
      if (prev.length <= 1) return prev;
      const next = prev.filter((_, i) => i !== indexToRemove);
      setActiveDraftIndex((curr) => Math.min(curr, next.length - 1));
      return next;
    });
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !phone.trim()) return;

    const existingEnrollments = editingStudent ? getStudentEnrollments(editingStudent) : [];
    const matchedExistingTrial = existingEnrollments.find(
      (enr) => enr.isTrialClass && (!trialEnrollmentId || enr.id === trialEnrollmentId)
    );
    const builtTrialEnrollments: Enrollment[] = includeTrialClass
      ? [buildStandaloneTrialEnrollment(matchedExistingTrial), ...extraTrialEnrollments]
      : [];

    const builtRegularEnrollments: Enrollment[] = includeEnrollment
      ? enrollmentDrafts
          .filter(d => Boolean(d.modalityId))
          .map((draft) => {
            const matchedExisting = existingEnrollments.find(e => e.id === draft.id);
            return draftToEnrollment(draft, matchedExisting);
          })
      : [];

    const builtEnrollments: Enrollment[] = [
      ...builtTrialEnrollments,
      ...builtRegularEnrollments,
    ];

    if (editingStudent) {
      const baseUpdated: Student = {
        ...editingStudent,
        name,
        birthDate,
        cpf,
        phone,
        email,
        address,
        photoUrl,
        emergencyContact,
        emergencyPhone,
        profession,
        observations,
        status,
        consentImageUse,
        consentMedicalCertificate,
      };
      onUpdateStudent(withSyncedEnrollments(baseUpdated, builtEnrollments));
    } else {
      const newStudentId = `std-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`;
      const baseNew: Student = {
        id: newStudentId,
        name,
        birthDate,
        cpf: cpf || '000.000.000-00',
        phone,
        email,
        address,
        photoUrl,
        emergencyContact,
        emergencyPhone,
        profession,
        observations: observations || 'Sem observações clínicas cadastradas.',
        consentImageUse,
        consentMedicalCertificate,
        status,
        createdAt: toLocalIsoDate(new Date()),
      };
      onAddStudent(withSyncedEnrollments(baseNew, builtEnrollments));
    }

    setIsAddStudentOpen(false);
    resetForm();
  };

  const todayIso = toLocalIsoDate(new Date());

  const addDaysIso = (baseIso: string, days: number): string => {
    const base = /^\d{4}-\d{2}-\d{2}$/.test(baseIso)
      ? new Date(baseIso + 'T12:00:00')
      : new Date();
    base.setDate(base.getDate() + days);
    return toLocalIsoDate(base);
  };

  const handleOpenPauseModal = (student: Student) => {
    const enrollments = getStudentEnrollments(student);
    const pausedEnrs = enrollments.filter((enr) => hasScheduledOrActivePause(enr, todayIso));
    const defaultStart = pausedEnrs[0]?.pauseStartDate || todayIso;
    const defaultEnd = pausedEnrs[0]?.pauseEndDate || addDaysIso(defaultStart, 30);

    setPauseModalStudent(student);
    setPauseTargetEnrollmentIds(
      pausedEnrs.length > 0
        ? pausedEnrs.map((e) => e.id!).filter(Boolean)
        : enrollments.map((e) => e.id!).filter(Boolean)
    );
    setPauseStartInput(defaultStart);
    setPauseEndInput(defaultEnd);
    setPauseReasonInput(pausedEnrs[0]?.pauseReason || '');
    setPauseFormError('');
  };

  const handleSavePause = (e: React.FormEvent) => {
    e.preventDefault();
    if (!pauseModalStudent) return;
    if (!pauseStartInput || !pauseEndInput) {
      setPauseFormError('Informe as datas de início e término da pausa.');
      return;
    }
    if (pauseEndInput < pauseStartInput) {
      setPauseFormError('A data de término não pode ser anterior à data de início.');
      return;
    }

    const enrollments = getStudentEnrollments(pauseModalStudent);
    if (enrollments.length === 0) return;

    const targetIds = new Set(
      pauseTargetEnrollmentIds.length > 0
        ? pauseTargetEnrollmentIds
        : enrollments.map((enr) => enr.id!).filter(Boolean)
    );
    if (targetIds.size === 0) {
      setPauseFormError('Selecione ao menos uma matrícula para pausar.');
      return;
    }

    const updatedEnrollments = enrollments.map((enr) => {
      if (!enr.id || !targetIds.has(enr.id)) return enr;
      return {
        ...enr,
        pauseStartDate: pauseStartInput,
        pauseEndDate: pauseEndInput,
        ...(pauseReasonInput.trim() ? { pauseReason: pauseReasonInput.trim() } : { pauseReason: undefined }),
      };
    });

    const updatedStudent = withSyncedEnrollments(
      { ...pauseModalStudent, status: 'ativo' },
      updatedEnrollments
    );
    onUpdateStudent(updatedStudent);
    setPauseModalStudent(null);
  };

  const handleResumeEnrollments = (clearOnlySelected: boolean = false) => {
    if (!pauseModalStudent) return;
    const enrollments = getStudentEnrollments(pauseModalStudent);
    const selectedSet = new Set(pauseTargetEnrollmentIds);

    const updatedEnrollments = enrollments.map((enr) => {
      if (clearOnlySelected && selectedSet.size > 0 && enr.id && !selectedSet.has(enr.id)) {
        return enr;
      }
      const next = { ...enr };
      delete next.pauseStartDate;
      delete next.pauseEndDate;
      delete next.pauseReason;
      return next;
    });

    const updatedStudent = withSyncedEnrollments(pauseModalStudent, updatedEnrollments);
    onUpdateStudent(updatedStudent);
    setPauseModalStudent(null);
  };

  // Totais gerais para cabeçalho/filtros (alunos únicos x matrículas não pausadas)
  const totalActiveEnrollmentsCount = students
    .filter(s => s.status === 'ativo')
    .reduce(
      (acc, s) =>
        acc + getStudentEnrollments(s).filter(enr => !isEnrollmentPausedOnDate(enr, todayIso)).length,
      0
    );

  const pausedStudentsCount = students.filter(
    s =>
      s.status === 'ativo' &&
      getStudentEnrollments(s).some(enr => hasScheduledOrActivePause(enr, todayIso))
  ).length;

  // Filter students
  const filteredStudents = students.filter((s) => {
    const term = searchTerm.toLowerCase();
    const modalitiesSummary = formatStudentModalitiesSummary(s).toLowerCase();
    const enrollmentsList = getStudentEnrollments(s);
    const matchesSearch = 
      s.name.toLowerCase().includes(term) ||
      s.phone.includes(searchTerm) ||
      modalitiesSummary.includes(term) ||
      enrollmentsList.some(e => e.instructorName.toLowerCase().includes(term)) ||
      (s.email && s.email.toLowerCase().includes(term)) ||
      (s.address && s.address.toLowerCase().includes(term)) ||
      (s.cpf && s.cpf.includes(searchTerm)) ||
      (s.profession && s.profession.toLowerCase().includes(term)) ||
      (s.observations && s.observations.toLowerCase().includes(term));

    const hasPause =
      s.status === 'ativo' &&
      enrollmentsList.some(enr => hasScheduledOrActivePause(enr, todayIso));

    const matchesStatus =
      statusFilter === 'all' ||
      (statusFilter === 'pausado' ? hasPause : s.status === statusFilter);

    let matchesPayment = true;
    if (canViewFinancialInfo && paymentFilter !== 'all') {
      if (enrollmentsList.length === 0) {
        matchesPayment = false;
      } else {
        const billing = getStudentEffectiveBillingStatus(s);
        if (
          billing.allPaused ||
          billing.unpausedCount === 0 ||
          billing.allTrial ||
          billing.billableCount === 0
        ) {
          matchesPayment = false;
        } else if (paymentFilter === 'em_dia') matchesPayment = billing.status === 'pago';
        else if (paymentFilter === 'pendente') matchesPayment = billing.status === 'a_vencer';
        else if (paymentFilter === 'atrasado') matchesPayment = billing.status === 'vencido';
      }
    }

    return matchesSearch && matchesStatus && matchesPayment;
  }).sort((a, b) => {
    const cmp = a.name.trim().localeCompare(b.name.trim(), 'pt-BR', { sensitivity: 'base' });
    if (cmp !== 0) return sortOrder === 'asc' ? cmp : -cmp;
    const modA = formatStudentModalitiesSummary(a);
    const modB = formatStudentModalitiesSummary(b);
    const modCmp = modA.localeCompare(modB, 'pt-BR', { sensitivity: 'base' });
    if (modCmp !== 0) return sortOrder === 'asc' ? modCmp : -modCmp;
    return a.id.localeCompare(b.id);
  });

  useEffect(() => {
    const tableScrollEl = tableScrollRef.current;
    const tableEl = tableElRef.current;
    if (!tableScrollEl) return;

    const updateTopScrollbarWidth = () => {
      const scrollWidth = tableScrollEl.scrollWidth;
      const clientWidth = tableScrollEl.clientWidth;
      setHasHorizontalOverflow(scrollWidth > clientWidth + 1);
      if (topScrollInnerRef.current) {
        topScrollInnerRef.current.style.width = `${scrollWidth}px`;
      }
      if (topScrollRef.current && topScrollRef.current.scrollLeft !== tableScrollEl.scrollLeft) {
        topScrollRef.current.scrollLeft = tableScrollEl.scrollLeft;
      }
    };

    updateTopScrollbarWidth();

    let resizeObserver: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      resizeObserver = new ResizeObserver(updateTopScrollbarWidth);
      resizeObserver.observe(tableScrollEl);
      if (tableEl) {
        resizeObserver.observe(tableEl);
      }
    }
    window.addEventListener('resize', updateTopScrollbarWidth);

    return () => {
      resizeObserver?.disconnect();
      window.removeEventListener('resize', updateTopScrollbarWidth);
    };
  }, [filteredStudents.length, canViewFinancialInfo]);

  const syncHorizontalScroll = (
    source: HTMLDivElement | null,
    target: HTMLDivElement | null,
    lockKey: 'top' | 'bottom'
  ) => {
    if (!source || !target) return;
    if (activeScrollLockRef.current && activeScrollLockRef.current !== lockKey) return;
    activeScrollLockRef.current = lockKey;
    if (target.scrollLeft !== source.scrollLeft) {
      target.scrollLeft = source.scrollLeft;
    }
    requestAnimationFrame(() => {
      if (activeScrollLockRef.current === lockKey) {
        activeScrollLockRef.current = null;
      }
    });
  };

  return (
    <div className="space-y-4">
      
      {/* Header */}
      <div className="bg-white rounded-2xl border border-zinc-200 p-4 sm:p-5 shadow-2xs flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2 text-xs font-semibold text-teal-700 mb-0.5">
            <Users className="w-4 h-4" />
            <span>
              {canViewFinancialInfo ? '2.4 Cadastros / Alunos, Fotos & Contrato' : '2.4 Cadastros / Alunos & Matrículas'}
            </span>
          </div>
          <h2 className="text-lg sm:text-xl font-bold text-zinc-900">
            {canViewFinancialInfo ? 'Cadastro de Alunos & Emissão de Contratos' : 'Cadastro de Alunos & Grade'}
          </h2>
          <p className="text-xs text-zinc-500">
            {canViewFinancialInfo
              ? 'Ficha cadastral com endereço, e-mail, fotos anexadas e emissão de contrato padrão com 1 clique'
              : 'Ficha cadastral com endereço, e-mail, fotos anexadas e horários vinculados'}
          </p>
        </div>

        <button
          onClick={handleOpenAdd}
          className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-zinc-950 hover:bg-zinc-800 text-white font-semibold text-xs transition-colors shadow-2xs shrink-0"
        >
          <UserPlus className="w-4 h-4 text-teal-400" />
          <span>Cadastrar Aluno & Matrícula</span>
        </button>
      </div>

      {/* Filter and Search Bar */}
      <div className="bg-white rounded-2xl border border-zinc-200 p-3.5 shadow-2xs flex flex-col xl:flex-row items-stretch xl:items-center justify-between gap-2.5 text-xs">
        
        {/* Search Input */}
        <div className="relative flex-1 min-w-0 xl:max-w-md">
          <Search className="w-4 h-4 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            placeholder="Buscar por nome, e-mail, endereço, telefone, CPF..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="w-full pl-9 pr-3 py-2 bg-zinc-50 border border-zinc-200 rounded-xl text-zinc-900 placeholder-zinc-400 focus:bg-white focus:outline-none focus:ring-1 focus:ring-teal-600"
          />
        </div>

        {/* Filters */}
        <div className="flex flex-wrap items-center gap-2">
          
          {/* Status Filter */}
          <div className="flex items-center gap-1 bg-zinc-100 p-1 rounded-xl">
            <button
              onClick={() => setStatusFilter('all')}
              className={`px-2.5 py-1 rounded-lg font-medium transition-colors ${
                statusFilter === 'all' ? 'bg-white text-zinc-900 shadow-2xs font-bold' : 'text-zinc-600 hover:text-zinc-900'
              }`}
            >
              Todos ({students.length})
            </button>
            <button
              onClick={() => setStatusFilter('ativo')}
              className={`px-2.5 py-1 rounded-lg font-medium transition-colors ${
                statusFilter === 'ativo' ? 'bg-white text-zinc-900 shadow-2xs font-bold' : 'text-zinc-600 hover:text-zinc-900'
              }`}
              title={`${students.filter(s => s.status === 'ativo').length} alunos únicos ativos (${totalActiveEnrollmentsCount} matrículas ativas em andamento)`}
            >
              Ativos ({students.filter(s => s.status === 'ativo').length} · {totalActiveEnrollmentsCount} matr.)
            </button>
            <button
              onClick={() => setStatusFilter('pausado')}
              className={`px-2.5 py-1 rounded-lg font-medium transition-colors ${
                statusFilter === 'pausado'
                  ? 'bg-white text-sky-900 shadow-2xs font-bold'
                  : 'text-zinc-600 hover:text-zinc-900'
              }`}
              title="Alunos ativos com matrícula em pausa ativa ou agendada"
            >
              Pausados ({pausedStudentsCount})
            </button>
            <button
              onClick={() => setStatusFilter('inativo')}
              className={`px-2.5 py-1 rounded-lg font-medium transition-colors ${
                statusFilter === 'inativo' ? 'bg-white text-zinc-900 shadow-2xs font-bold' : 'text-zinc-600 hover:text-zinc-900'
              }`}
            >
              Inativos ({students.filter(s => s.status === 'inativo').length})
            </button>
          </div>

          {/* Payment Status Filter */}
          {canViewFinancialInfo && (
            <div className="flex items-center gap-1 bg-zinc-100 p-1 rounded-xl">
              <button
                onClick={() => setPaymentFilter('all')}
                className={`px-2.5 py-1 rounded-lg font-medium ${
                  paymentFilter === 'all' ? 'bg-white text-zinc-900 shadow-2xs font-bold' : 'text-zinc-600'
                }`}
              >
                Financeiro: Todos
              </button>
              <button
                onClick={() => setPaymentFilter('em_dia')}
                className={`px-2.5 py-1 rounded-lg font-medium ${
                  paymentFilter === 'em_dia' ? 'bg-white text-emerald-800 shadow-2xs font-bold' : 'text-zinc-600'
                }`}
              >
                Pagos
              </button>
              <button
                onClick={() => setPaymentFilter('pendente')}
                className={`px-2.5 py-1 rounded-lg font-medium ${
                  paymentFilter === 'pendente' ? 'bg-white text-amber-800 shadow-2xs font-bold' : 'text-zinc-600'
                }`}
              >
                A Vencer
              </button>
              <button
                onClick={() => setPaymentFilter('atrasado')}
                className={`px-2.5 py-1 rounded-lg font-medium ${
                  paymentFilter === 'atrasado' ? 'bg-white text-rose-800 shadow-2xs font-bold' : 'text-zinc-600'
                }`}
              >
                Em Atraso
              </button>
            </div>
          )}

        </div>

      </div>

      {/* Students Data Grid */}
      <div className="bg-white rounded-2xl border border-zinc-200 shadow-2xs overflow-hidden">
        {/* Vista Mobile / Tablet (< lg): Cartões completos sem rolagem horizontal */}
        <div className="lg:hidden divide-y divide-zinc-100">
          <div className="px-4 py-2.5 bg-zinc-50/80 border-b border-zinc-200 flex items-center justify-between text-[11px] font-semibold text-zinc-500 uppercase">
            <span>Alunos ({filteredStudents.length})</span>
            <button
              type="button"
              onClick={() => setSortOrder(prev => (prev === 'asc' ? 'desc' : 'asc'))}
              className="inline-flex items-center gap-1.5 hover:text-zinc-900 cursor-pointer uppercase"
            >
              <span>Ordenar</span>
              <span className="px-1.5 py-0.5 rounded bg-teal-50 text-teal-800 border border-teal-200/70 text-[10px] font-mono font-bold">
                {sortOrder === 'asc' ? 'A→Z' : 'Z→A'}
              </span>
            </button>
          </div>
          {filteredStudents.length === 0 ? (
            <div className="px-4 py-8 text-center text-xs text-zinc-400 italic">
              Nenhum aluno encontrado com os filtros selecionados.
            </div>
          ) : (
            filteredStudents.map((student) => {
              const studentEnrollments = getStudentEnrollments(student);
              const billingSummary =
                studentEnrollments.length > 0 ? getStudentEffectiveBillingStatus(student) : null;
              const isAllPaused = Boolean(billingSummary?.allPaused);
              const isAllTrial = Boolean(billingSummary?.allTrial);
              const hasActivePauseToday = Boolean((billingSummary?.pausedCount ?? 0) > 0);
              const hasFuturePauseOnly = Boolean(
                !hasActivePauseToday && (billingSummary?.scheduledPauseCount ?? 0) > 0
              );
              const hasAnyPause = hasActivePauseToday || hasFuturePauseOnly;
              const isOverdue = !isAllPaused && !isAllTrial && billingSummary?.status === 'vencido';
              const isUpcoming = !isAllPaused && !isAllTrial && billingSummary?.status === 'a_vencer';
              const earliestStart = getEarliestEnrollmentStartDate(student);
              const tenure = earliestStart ? calculateStudioTenure(earliestStart) : null;

              return (
                <div key={student.id} className="p-4 space-y-3 text-xs">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2.5 min-w-0">
                      {student.photoUrl ? (
                        <img
                          src={student.photoUrl}
                          alt={student.name}
                          className="w-9 h-9 rounded-full object-cover ring-2 ring-teal-500/30 shrink-0"
                        />
                      ) : (
                        <div className="w-9 h-9 rounded-full bg-teal-100 text-teal-900 flex items-center justify-center font-bold text-xs shrink-0">
                          {student.name.split(' ').map(n => n[0]).slice(0, 2).join('')}
                        </div>
                      )}
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <button
                            onClick={() => onSelectStudentDetail(student)}
                            className="font-bold text-zinc-900 hover:text-teal-700 hover:underline text-left"
                          >
                            {student.name}
                          </button>
                          <span className={`inline-block px-1.5 py-0.2 rounded text-[10px] font-bold ${
                            student.status === 'ativo'
                              ? 'bg-teal-50 text-teal-800 border border-teal-200/60'
                              : 'bg-zinc-100 text-zinc-600 border border-zinc-200'
                          }`}>
                            {student.status === 'ativo' ? 'Ativo' : 'Inativo'}
                          </span>
                          {hasActivePauseToday && (
                            <span className="inline-block px-1.5 py-0.2 rounded text-[10px] font-bold bg-sky-100 text-sky-800 border border-sky-200">
                              Em Pausa
                            </span>
                          )}
                          {hasFuturePauseOnly && (
                            <span className="inline-block px-1.5 py-0.2 rounded text-[10px] font-bold bg-sky-50 text-sky-700 border border-sky-200">
                              Pausa Agendada
                            </span>
                          )}
                          {studentEnrollments.length > 1 && (
                            <span className="inline-block px-1.5 py-0.2 rounded text-[10px] font-bold bg-indigo-50 text-indigo-800 border border-indigo-200/70">
                              {studentEnrollments.length} matrículas
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-zinc-500 mt-0.5">
                          {student.phone} · Nasc: {student.birthDate}
                        </div>
                      </div>
                    </div>

                    {canViewFinancialInfo && billingSummary && (
                      <div className="text-right shrink-0">
                        {isAllPaused ? (
                          <>
                            <span className="inline-block px-2 py-0.5 rounded text-[10px] font-bold bg-sky-100 text-sky-800">
                              Pausada
                            </span>
                            <div className="text-[10px] text-sky-800 font-medium mt-0.5">
                              Sem cobrança
                            </div>
                          </>
                        ) : isAllTrial ? (
                          <>
                            <span className="inline-block px-2 py-0.5 rounded text-[10px] font-bold bg-violet-100 text-violet-900 border border-violet-200">
                              Experimental
                            </span>
                            <div className="text-[10px] text-violet-800 font-semibold mt-0.5">
                              Sem custos
                            </div>
                          </>
                        ) : (
                          <>
                            <span className={`inline-block px-2 py-0.5 rounded text-[10px] font-bold ${
                              isOverdue
                                ? 'bg-rose-100 text-rose-800'
                                : isUpcoming
                                ? 'bg-amber-100 text-amber-800'
                                : 'bg-emerald-100 text-emerald-800'
                            }`}>
                              {billingSummary.isPartiallyPaid
                                ? `Parcial (${billingSummary.paidCount}/${billingSummary.billableCount})`
                                : isOverdue
                                ? 'Vencida'
                                : isUpcoming && billingSummary.billableCount === 1
                                ? `Dia ${billingSummary.evaluations.find(e => !e.isPaused && !e.isTrial)?.enrollment.dueDay ?? studentEnrollments[0].dueDay}`
                                : isUpcoming
                                ? 'A Vencer'
                                : 'Pago'}
                            </span>
                            <div className="text-[11px] font-mono font-bold text-teal-900 mt-0.5">
                              R$ {billingSummary.discountedTotal.toFixed(2)}
                            </div>
                          </>
                        )}
                      </div>
                    )}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px] bg-zinc-50/80 p-2.5 rounded-xl border border-zinc-100">
                    <div className="min-w-0">
                      <span className="text-zinc-400 text-[10px] uppercase font-semibold block">Endereço & E-mail</span>
                      <div className="truncate text-zinc-800">{student.address || 'Endereço não cadastrado'}</div>
                      <div className="truncate text-zinc-500">{student.email || 'E-mail não cadastrado'}</div>
                    </div>
                    <div className="space-y-1.5">
                      <span className="text-zinc-400 text-[10px] uppercase font-semibold block">
                        Matrículas ({studentEnrollments.length}) & Tempo no Studio
                      </span>
                      {studentEnrollments.length > 0 ? (
                        <div className="space-y-1.5">
                          {studentEnrollments.map((enr, idx) => (
                            <div
                              key={enr.id || idx}
                              className={studentEnrollments.length > 1 ? 'pb-1 border-b border-zinc-200/70 last:border-b-0 last:pb-0' : ''}
                            >
                              <div className="flex items-center justify-between gap-2">
                                <span className="font-semibold text-zinc-900 flex items-center gap-1 flex-wrap">
                                  <span>{enr.modalityName}</span>
                                  {enr.isTrialClass ? (
                                    <span className="px-1.5 py-0.2 rounded bg-violet-100 text-violet-900 border border-violet-200 text-[9.5px] font-bold">
                                      Experimental
                                    </span>
                                  ) : (
                                    enr.planPeriod &&
                                    enr.planPeriod !== 'mensal' && (
                                      <span
                                        className={`px-1.5 py-0.2 rounded border text-[9.5px] font-bold ${
                                          getPlanColorTheme(enr.planPeriod).badgeClass
                                        }`}
                                      >
                                        {getPlanPeriodLabel(enr.planPeriod)}
                                      </span>
                                    )
                                  )}
                                </span>
                                {canViewFinancialInfo && (
                                  enr.isTrialClass ? (
                                    <span className="font-semibold text-violet-800 text-[10px]">
                                      Sem custos
                                    </span>
                                  ) : (
                                    <span className="font-mono font-semibold text-teal-800 text-[10px]">
                                      R$ {getEnrollmentDiscountedFee(enr).toFixed(2)}
                                    </span>
                                  )
                                )}
                              </div>
                              <span className="text-zinc-600 block">
                                {formatEnrollmentScheduleSummary(enr)} · {formatEnrollmentInstructorsSummary(enr)}
                              </span>
                              {hasScheduledOrActivePause(enr, todayIso) && (
                                <span className="inline-flex items-center gap-1 mt-0.5 px-1.5 py-0.5 rounded bg-sky-100 text-sky-900 text-[10px] font-semibold">
                                  <PauseCircle className="w-3 h-3 shrink-0" />
                                  Pausa: {formatIsoDateBr(enr.pauseStartDate)} → {formatIsoDateBr(enr.pauseEndDate)}
                                </span>
                              )}
                            </div>
                          ))}
                          {tenure && (
                            <span className="inline-flex items-center gap-1 mt-1 px-1.5 py-0.5 rounded bg-teal-50 text-teal-800 border border-teal-200/70 text-[10px] font-bold">
                              <Clock className="w-3 h-3" />
                              {tenure.label} (Início: {tenure.startFormatted})
                            </span>
                          )}
                        </div>
                      ) : (
                        <button
                          onClick={() => handleOpenAddEnrollmentModal(student)}
                          className="text-teal-700 font-semibold hover:underline"
                        >
                          + Vincular Matrícula
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    {student.status === 'ativo' ? (
                      <>
                        <button
                          onClick={() => onToggleStudentStatus?.(student.id)}
                          className="flex items-center gap-1 px-2 py-1 rounded-lg border border-amber-300 bg-amber-50 hover:bg-amber-100 text-amber-800 font-semibold text-[11px]"
                        >
                          <UserX className="w-3 h-3 text-amber-700" />
                          <span>Inativar</span>
                        </button>
                        {studentEnrollments.length > 0 && (
                          <button
                            onClick={() => handleOpenPauseModal(student)}
                            className={`flex items-center gap-1 px-2 py-1 rounded-lg border font-semibold text-[11px] ${
                              hasAnyPause
                                ? 'border-sky-400 bg-sky-100 hover:bg-sky-200 text-sky-900'
                                : 'border-sky-300 bg-sky-50 hover:bg-sky-100 text-sky-800'
                            }`}
                          >
                            <PauseCircle className="w-3 h-3 text-sky-700" />
                            <span>{hasAnyPause ? 'Pausa' : 'Pausar'}</span>
                          </button>
                        )}
                      </>
                    ) : (
                      <button
                        onClick={() => onToggleStudentStatus?.(student.id)}
                        className="flex items-center gap-1 px-2 py-1 rounded-lg border border-teal-300 bg-teal-50 hover:bg-teal-100 text-teal-800 font-semibold text-[11px]"
                      >
                        <UserCheck className="w-3 h-3 text-teal-700" />
                        <span>Reativar</span>
                      </button>
                    )}
                    {canViewFinancialInfo && (
                      <button
                        onClick={() => setStudentToContract(student)}
                        className="flex items-center gap-1 px-2 py-1 rounded-lg bg-teal-50 hover:bg-teal-100 text-teal-800 font-semibold text-[11px] border border-teal-200/60"
                      >
                        <FileCheck className="w-3 h-3 text-teal-700" />
                        <span>Contrato</span>
                      </button>
                    )}
                    <button
                      onClick={() => handleOpenAddEnrollmentModal(student)}
                      className="flex items-center gap-1 px-2 py-1 rounded-lg bg-indigo-50 hover:bg-indigo-100 text-indigo-800 font-semibold text-[11px] border border-indigo-200/70"
                    >
                      <Plus className="w-3 h-3 text-indigo-700" />
                      <span>Matrícula</span>
                    </button>
                    <button
                      onClick={() => handleOpenEdit(student)}
                      className="flex items-center gap-1 px-2 py-1 rounded-lg border border-zinc-200 text-zinc-700 hover:bg-zinc-100 font-medium text-[11px]"
                    >
                      <Edit3 className="w-3 h-3" />
                      <span>Editar</span>
                    </button>
                    <button
                      onClick={() => onSelectStudentDetail(student)}
                      className="flex items-center gap-1 px-2 py-1 rounded-lg border border-zinc-200 text-teal-800 hover:bg-zinc-100 font-medium text-[11px]"
                    >
                      <FileText className="w-3 h-3" />
                      <span>Prontuário</span>
                    </button>
                    <a
                      href={`https://wa.me/55${student.phone.replace(/\D/g, '')}?text=${encodeURIComponent(
                        canViewFinancialInfo && isOverdue && billingSummary
                          ? `Olá ${student.name.split(' ')[0]}! Aqui é do Studio Ana Paula Rodrigues. Passando para lembrar da sua mensalidade deste mês no valor de R$ ${billingSummary.discountedTotal.toFixed(2)}.`
                          : `Olá ${student.name.split(' ')[0]}! Tudo bem? Aqui é do Studio Ana Paula Rodrigues Pilates e Fisioterapia.`
                      )}`}
                      target="_blank"
                      rel="noreferrer"
                      className="flex items-center gap-1 px-2 py-1 rounded-lg bg-emerald-50 text-emerald-800 border border-emerald-200 text-[11px] font-medium"
                    >
                      <MessageSquare className="w-3 h-3" />
                      <span>WhatsApp</span>
                    </a>
                    <button
                      onClick={() => onDeleteStudent(student.id)}
                      className="flex items-center gap-1 px-2 py-1 rounded-lg border border-rose-200 bg-rose-50/70 text-rose-700 hover:bg-rose-100 text-[11px] font-medium"
                    >
                      <Trash2 className="w-3 h-3" />
                      <span>Excluir</span>
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Vista Desktop (>= lg): Tabela fixa 100% ajustada à largura da página sem barra de rolagem horizontal */}
        <div className="hidden lg:block">
          {/* Barra de rolagem superior sincronizada (aparece apenas como fallback caso haja zoom extremo) */}
          <div
            ref={topScrollRef}
            onScroll={() => syncHorizontalScroll(topScrollRef.current, tableScrollRef.current, 'top')}
            className={`overflow-x-auto bg-zinc-50 border-b border-zinc-200/80 ${
              hasHorizontalOverflow ? 'block' : 'hidden'
            }`}
            aria-label="Barra de rolagem horizontal superior da lista de alunos"
          >
            <div ref={topScrollInnerRef} className="h-3" />
          </div>

          <div
            ref={tableScrollRef}
            onScroll={() => syncHorizontalScroll(tableScrollRef.current, topScrollRef.current, 'bottom')}
            className="overflow-x-auto"
          >
            <table ref={tableElRef} className="w-full table-fixed text-left border-collapse text-xs">
              <thead>
                <tr className="bg-zinc-50/80 border-b border-zinc-200 text-[10px] xl:text-[11px] font-semibold text-zinc-500 uppercase tracking-tight xl:tracking-normal leading-tight">
                  <th className={`${canViewFinancialInfo ? 'w-[19%]' : 'w-[22%]'} px-2 xl:px-3 py-2.5`}>
                    <button
                      type="button"
                      onClick={() => setSortOrder(prev => (prev === 'asc' ? 'desc' : 'asc'))}
                      className="inline-flex items-center gap-1 hover:text-zinc-900 transition-colors cursor-pointer uppercase text-left"
                      title="Alternar ordenação alfabética (A–Z / Z–A)"
                    >
                      <span>Foto / Aluno</span>
                      <span className="px-1 py-0.5 rounded bg-teal-50 text-teal-800 border border-teal-200/70 text-[9.5px] font-mono font-bold shrink-0">
                        {sortOrder === 'asc' ? 'A→Z' : 'Z→A'}
                      </span>
                    </button>
                  </th>
                  <th className={`${canViewFinancialInfo ? 'w-[13%]' : 'w-[15%]'} px-2 xl:px-3 py-2.5`}>
                    Endereço & E-mail
                  </th>
                  <th className={`${canViewFinancialInfo ? 'w-[16%]' : 'w-[18%]'} px-2 xl:px-3 py-2.5`}>
                    Matrícula & Horário
                  </th>
                  <th className={`${canViewFinancialInfo ? 'w-[11%]' : 'w-[12%]'} px-2 xl:px-3 py-2.5`}>
                    Tempo no Studio
                  </th>
                  <th className={`${canViewFinancialInfo ? 'w-[11%]' : 'w-[13%]'} px-2 xl:px-3 py-2.5`}>
                    Professor
                  </th>
                  {canViewFinancialInfo && (
                    <th className="w-[11%] px-2 xl:px-3 py-2.5 text-center">Mensalidade</th>
                  )}
                  <th className={`${canViewFinancialInfo ? 'w-[19%]' : 'w-[20%]'} px-2 xl:px-3 py-2.5 text-right`}>
                    {canViewFinancialInfo ? 'Contrato & Ações' : 'Ações'}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100">
                {filteredStudents.length === 0 ? (
                  <tr>
                    <td colSpan={canViewFinancialInfo ? 7 : 6} className="px-4 py-8 text-center text-zinc-400 italic">
                      Nenhum aluno encontrado com os filtros selecionados.
                    </td>
                  </tr>
                ) : (
                  filteredStudents.map((student) => {
                    const studentEnrollments = getStudentEnrollments(student);
                    const billingSummary =
                      studentEnrollments.length > 0 ? getStudentEffectiveBillingStatus(student) : null;
                    const isAllPaused = Boolean(billingSummary?.allPaused);
                    const isAllTrial = Boolean(billingSummary?.allTrial);
                    const hasActivePauseToday = Boolean((billingSummary?.pausedCount ?? 0) > 0);
                    const hasFuturePauseOnly = Boolean(
                      !hasActivePauseToday && (billingSummary?.scheduledPauseCount ?? 0) > 0
                    );
                    const hasAnyPause = hasActivePauseToday || hasFuturePauseOnly;
                    const isOverdue = !isAllPaused && !isAllTrial && billingSummary?.status === 'vencido';
                    const isUpcoming = !isAllPaused && !isAllTrial && billingSummary?.status === 'a_vencer';
                    const earliestStart = getEarliestEnrollmentStartDate(student);

                    return (
                      <tr key={student.id} className="hover:bg-zinc-50/70 transition-colors align-top">
                        
                        {/* Photo + Name + Phone */}
                        <td className="px-2.5 xl:px-3 py-3">
                          <div className="flex items-start gap-2 min-w-0">
                            {student.photoUrl ? (
                              <img
                                src={student.photoUrl}
                                alt={student.name}
                                className="w-8 h-8 rounded-full object-cover ring-2 ring-teal-500/30 shrink-0 mt-0.5"
                              />
                            ) : (
                              <div className="w-8 h-8 rounded-full bg-teal-100 text-teal-900 flex items-center justify-center font-bold text-[11px] shrink-0 mt-0.5">
                                {student.name.split(' ').map(n => n[0]).slice(0, 2).join('')}
                              </div>
                            )}
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center gap-1 flex-wrap">
                                <button
                                  onClick={() => onSelectStudentDetail(student)}
                                  className="font-bold text-zinc-900 hover:text-teal-700 hover:underline text-left leading-tight break-words"
                                >
                                  {student.name}
                                </button>
                                <span className={`inline-block px-1.5 py-0.2 rounded text-[9.5px] font-bold shrink-0 ${
                                  student.status === 'ativo'
                                    ? 'bg-teal-50 text-teal-800 border border-teal-200/60'
                                    : 'bg-zinc-100 text-zinc-600 border border-zinc-200'
                                }`}>
                                  {student.status === 'ativo' ? 'Ativo' : 'Inativo'}
                                </span>
                                {hasActivePauseToday && (
                                  <span className="inline-block px-1.5 py-0.2 rounded text-[9.5px] font-bold shrink-0 bg-sky-100 text-sky-800 border border-sky-200">
                                    Em Pausa
                                  </span>
                                )}
                                {hasFuturePauseOnly && (
                                  <span className="inline-block px-1.5 py-0.2 rounded text-[9.5px] font-bold shrink-0 bg-sky-50 text-sky-700 border border-sky-200">
                                    Pausa Agendada
                                  </span>
                                )}
                                {studentEnrollments.length > 1 && (
                                  <span
                                    className="inline-block px-1.5 py-0.2 rounded text-[9.5px] font-bold shrink-0 bg-indigo-50 text-indigo-800 border border-indigo-200/70"
                                    title={`${studentEnrollments.length} modalidades matriculadas neste cadastro`}
                                  >
                                    {studentEnrollments.length} matr.
                                  </span>
                                )}
                              </div>
                              <div className="text-[10.5px] text-zinc-500 mt-0.5 leading-tight break-words">
                                <span>{student.phone}</span>
                                <span className="mx-1">·</span>
                                <span>Nasc: {student.birthDate}</span>
                              </div>
                              <div className="flex items-center flex-wrap gap-1 mt-1">
                                <span className={`inline-flex items-center gap-0.5 px-1 py-0.2 rounded text-[9.5px] font-medium ${
                                  student.consentImageUse 
                                    ? 'bg-teal-50 text-teal-700 border border-teal-200/60' 
                                    : 'bg-zinc-100 text-zinc-600 border border-zinc-200'
                                }`}>
                                  <span>Redes:</span>
                                  <strong>{student.consentImageUse ? 'Sim' : 'Não'}</strong>
                                </span>
                                <span className={`inline-flex items-center gap-0.5 px-1 py-0.2 rounded text-[9.5px] font-medium ${
                                  student.consentMedicalCertificate 
                                    ? 'bg-emerald-50 text-emerald-700 border border-emerald-200/60' 
                                    : 'bg-amber-50 text-amber-700 border border-amber-200/60'
                                }`}>
                                  <span>Atestado:</span>
                                  <strong>{student.consentMedicalCertificate ? 'Ciente' : 'Não'}</strong>
                                </span>
                              </div>
                            </div>
                          </div>
                        </td>

                        {/* Address & Email */}
                        <td className="px-2.5 xl:px-3 py-3">
                          <div className="min-w-0 space-y-1">
                            <div
                              className="text-zinc-800 font-medium truncate flex items-center gap-1 text-[11px]"
                              title={student.address || 'Endereço não cadastrado'}
                            >
                              <MapPin className="w-3 h-3 text-zinc-400 shrink-0" />
                              <span className="truncate">{student.address || 'Não cadastrado'}</span>
                            </div>
                            <div
                              className="text-[10.5px] text-zinc-500 truncate flex items-center gap-1"
                              title={student.email || 'E-mail não cadastrado'}
                            >
                              <Mail className="w-3 h-3 text-zinc-400 shrink-0" />
                              <span className="truncate">{student.email || 'Não cadastrado'}</span>
                            </div>
                          </div>
                        </td>

                        {/* Modality & Schedule */}
                        <td className="px-2.5 xl:px-3 py-3">
                          {studentEnrollments.length > 0 ? (
                            <div className="min-w-0 space-y-1.5">
                              {studentEnrollments.map((enr, idx) => (
                                <div
                                  key={enr.id || idx}
                                  className={studentEnrollments.length > 1 ? 'pb-1 border-b border-zinc-100 last:border-b-0 last:pb-0' : ''}
                                >
                                  <div className="flex items-center gap-1.5 flex-wrap">
                                    <span
                                      className="font-semibold text-zinc-900 leading-snug break-words text-[11px]"
                                      title={enr.modalityName}
                                    >
                                      {enr.modalityName}
                                    </span>
                                    {enr.isTrialClass ? (
                                      <span className="px-1.5 py-0.2 rounded bg-violet-100 border border-violet-200 text-violet-900 text-[9.5px] font-bold">
                                        Aula Experimental
                                      </span>
                                    ) : (
                                      enr.planPeriod && enr.planPeriod !== 'mensal' && (
                                        <span
                                          className={`px-1.5 py-0.2 rounded border text-[9.5px] font-bold ${
                                            getPlanColorTheme(enr.planPeriod).badgeClass
                                          }`}
                                        >
                                          {getPlanPeriodLabel(enr.planPeriod)}
                                        </span>
                                      )
                                    )}
                                  </div>
                                  {hasDistinctSlotTimesOrInstructors(enr) ? (
                                    <div className="flex flex-wrap gap-1 mt-0.5">
                                      {getEnrollmentSlots(enr).map((sl) => (
                                        <span
                                          key={`${enr.id}-${sl.day}`}
                                          className="inline-flex items-center px-1.5 py-0.2 rounded bg-zinc-100 text-zinc-700 font-mono text-[9.5px]"
                                        >
                                          {sl.day.slice(0, 3)} {sl.time}
                                        </span>
                                      ))}
                                    </div>
                                  ) : (
                                    <span className="text-[10.5px] text-zinc-500 block leading-snug break-words">
                                      {formatEnrollmentScheduleSummary(enr)}
                                    </span>
                                  )}
                                  {hasScheduledOrActivePause(enr, todayIso) && (
                                    <span
                                      className="inline-flex items-center gap-1 mt-0.5 px-1.5 py-0.2 rounded bg-sky-100 text-sky-900 text-[9.5px] font-semibold"
                                      title={enr.pauseReason ? `Motivo: ${enr.pauseReason}` : undefined}
                                    >
                                      <PauseCircle className="w-2.5 h-2.5 shrink-0" />
                                      Pausa: {formatIsoDateBr(enr.pauseStartDate)} → {formatIsoDateBr(enr.pauseEndDate)}
                                    </span>
                                  )}
                                </div>
                              ))}
                            </div>
                          ) : (
                            <button
                              onClick={() => handleOpenAddEnrollmentModal(student)}
                              className="text-[11px] text-teal-700 font-semibold hover:underline inline-flex items-center gap-1"
                            >
                              <BookmarkCheck className="w-3.5 h-3.5 shrink-0" />
                              <span>+ Matrícula</span>
                            </button>
                          )}
                        </td>

                        {/* Tempo no Studio */}
                        <td className="px-2 xl:px-3 py-3">
                          {studentEnrollments.length > 0 ? (
                            (() => {
                              const tenure = calculateStudioTenure(earliestStart);
                              if (!tenure) {
                                return (
                                  <span className="text-[10.5px] text-zinc-400 italic">
                                    Não informado
                                  </span>
                                );
                              }
                              return (
                                <div className="space-y-1">
                                  <span
                                    className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-bold leading-tight ${
                                      tenure.isFuture
                                        ? 'bg-amber-50 text-amber-800 border border-amber-200/70'
                                        : 'bg-teal-50 text-teal-800 border border-teal-200/70'
                                    }`}
                                  >
                                    <Clock className="w-2.5 h-2.5 shrink-0" />
                                    <span>{tenure.label}</span>
                                  </span>
                                  <span className="text-[10px] text-zinc-500 font-mono block">
                                    Início: {tenure.startFormatted}
                                  </span>
                                </div>
                              );
                            })()
                          ) : (
                            <span className="text-zinc-400 italic">-</span>
                          )}
                        </td>

                        {/* Instructor */}
                        <td className="px-2 xl:px-3 py-3 text-zinc-800">
                          {studentEnrollments.length > 0 ? (
                            <div className="min-w-0 space-y-1">
                              {studentEnrollments.map((enr, idx) => (
                                <div key={enr.id || idx}>
                                  <span className="font-medium block text-[11px] leading-snug break-words">
                                    {formatEnrollmentInstructorsSummary(enr)}
                                  </span>
                                  {getEnrollmentInstructorShares(enr).length > 1 && (
                                    <span className="text-[9.5px] text-teal-700 font-semibold block">
                                      {canViewFinancialInfo ? 'Comissão dividida' : 'Profs. alternados'}
                                    </span>
                                  )}
                                </div>
                              ))}
                            </div>
                          ) : (
                            <span className="text-zinc-400 italic">-</span>
                          )}
                        </td>

                        {/* Monthly Fee & Status */}
                        {canViewFinancialInfo && (
                          <td className="px-2 xl:px-3 py-3 text-center">
                            {billingSummary ? (
                              isAllPaused ? (
                                <div>
                                  <span className="inline-block px-1.5 py-0.5 rounded text-[9.5px] font-bold leading-tight bg-sky-100 text-sky-800">
                                    Pausada
                                  </span>
                                  <div className="text-[10px] font-medium text-sky-800 mt-0.5">
                                    Sem cobrança no período
                                  </div>
                                  <div className="text-[9.5px] font-mono text-zinc-400 mt-0.5">
                                    Base: R$ {billingSummary.discountedTotal.toFixed(2)}
                                  </div>
                                </div>
                              ) : isAllTrial ? (
                                <div>
                                  <span className="inline-block px-1.5 py-0.5 rounded text-[9.5px] font-bold leading-tight bg-violet-100 text-violet-900 border border-violet-200">
                                    Aula Experimental
                                  </span>
                                  <div className="text-[10px] font-semibold text-violet-800 mt-0.5">
                                    Sem custos
                                  </div>
                                  <div className="text-[9.5px] font-mono text-zinc-400 mt-0.5">
                                    R$ 0,00
                                  </div>
                                </div>
                              ) : (
                                <div>
                                  <span className={`inline-block px-1.5 py-0.5 rounded text-[9.5px] font-bold leading-tight ${
                                    isOverdue
                                      ? 'bg-rose-100 text-rose-800'
                                      : isUpcoming
                                      ? 'bg-amber-100 text-amber-800'
                                      : 'bg-emerald-100 text-emerald-800'
                                  }`}>
                                    {billingSummary.isPartiallyPaid
                                      ? `Parcial (${billingSummary.paidCount}/${billingSummary.billableCount})`
                                      : isOverdue
                                      ? 'Vencida'
                                      : isUpcoming && billingSummary.billableCount === 1
                                      ? `Dia ${billingSummary.evaluations.find(e => !e.isPaused && !e.isTrial)?.enrollment.dueDay ?? studentEnrollments[0].dueDay}`
                                      : isUpcoming
                                      ? 'A Vencer'
                                      : 'Em Dia'}
                                  </span>
                                  {billingSummary.originalTotal > billingSummary.discountedTotal ? (
                                    <div className="mt-0.5 space-y-0.5">
                                      <div className="text-[10.5px] font-mono font-bold text-teal-800">
                                        R$ {billingSummary.discountedTotal.toFixed(2)}
                                      </div>
                                      <div className="flex items-center justify-center flex-wrap gap-0.5 text-[9.5px]">
                                        <span className="line-through font-mono text-zinc-400">
                                          R$ {billingSummary.originalTotal.toFixed(2)}
                                        </span>
                                        {billingSummary.billableCount === 1 && (
                                          <span className="px-1 rounded bg-amber-100 text-amber-800 font-bold">
                                            -{getEnrollmentRecurringDiscountPercent(
                                              billingSummary.evaluations.find(e => !e.isPaused && !e.isTrial)?.enrollment ?? studentEnrollments[0]
                                            )}%
                                          </span>
                                        )}
                                      </div>
                                    </div>
                                  ) : (
                                    <div className="text-[10.5px] font-mono font-bold text-zinc-800 mt-0.5">
                                      R$ {billingSummary.discountedTotal.toFixed(2)}
                                    </div>
                                  )}
                                  {billingSummary.pausedCount > 0 && (
                                    <div className="text-[9px] text-sky-700 font-semibold mt-0.5 leading-tight">
                                      +{billingSummary.pausedCount} pausada
                                    </div>
                                  )}
                                  {billingSummary.trialCount > 0 && (
                                    <div className="text-[9px] text-violet-700 font-semibold mt-0.5 leading-tight">
                                      +{billingSummary.trialCount} experimental
                                    </div>
                                  )}
                                  {studentEnrollments.length > 1 && billingSummary.pausedCount === 0 && billingSummary.trialCount === 0 && (
                                    <div className="text-[9px] text-zinc-500 font-mono mt-0.5 leading-tight">
                                      ({studentEnrollments.map(e => `R$${getEnrollmentDiscountedFee(e).toFixed(0)}`).join(' + ')})
                                    </div>
                                  )}
                                </div>
                              )
                            ) : (
                              <span className="text-zinc-400 text-[10.5px] italic">Sem plano</span>
                            )}
                          </td>
                        )}

                        {/* Contract Button + Actions */}
                        <td className="px-2.5 xl:px-3 py-3 text-right">
                          <div className="flex flex-col items-end gap-1.5">
                            {/* Linha 1: Ações principais da matrícula e contrato */}
                            <div className="flex flex-wrap items-center justify-end gap-1">
                              {student.status === 'ativo' ? (
                                <>
                                  <button
                                    onClick={() => onToggleStudentStatus?.(student.id)}
                                    className="inline-flex items-center gap-1 px-1.5 xl:px-2 py-1 rounded-md border border-amber-300 bg-amber-50 hover:bg-amber-100 text-amber-800 font-semibold text-[10px] transition-colors shadow-2xs"
                                    title="Inativar aluno caso ele pare de fazer as aulas"
                                  >
                                    <UserX className="w-3 h-3 text-amber-700 shrink-0" />
                                    <span>Inativar</span>
                                  </button>
                                  {studentEnrollments.length > 0 && (
                                    <button
                                      onClick={() => handleOpenPauseModal(student)}
                                      className={`inline-flex items-center gap-1 px-1.5 xl:px-2 py-1 rounded-md border font-semibold text-[10px] transition-colors shadow-2xs ${
                                        hasAnyPause
                                          ? 'border-sky-400 bg-sky-100 hover:bg-sky-200 text-sky-900'
                                          : 'border-sky-300 bg-sky-50 hover:bg-sky-100 text-sky-800'
                                      }`}
                                      title="Pausar matrícula por um período definido (mantém aluno ativo, oculta de agendas e relatórios financeiros)"
                                    >
                                      <PauseCircle className="w-3 h-3 text-sky-700 shrink-0" />
                                      <span>{hasAnyPause ? 'Pausa' : 'Pausar'}</span>
                                    </button>
                                  )}
                                </>
                              ) : (
                                <button
                                  onClick={() => onToggleStudentStatus?.(student.id)}
                                  className="inline-flex items-center gap-1 px-1.5 xl:px-2 py-1 rounded-md border border-teal-300 bg-teal-50 hover:bg-teal-100 text-teal-800 font-semibold text-[10px] transition-colors shadow-2xs"
                                  title="Reativar aluno na plataforma"
                                >
                                  <UserCheck className="w-3 h-3 text-teal-700 shrink-0" />
                                  <span>Reativar</span>
                                </button>
                              )}

                              {canViewFinancialInfo && (
                                <button
                                  onClick={() => setStudentToContract(student)}
                                  className="inline-flex items-center gap-1 px-1.5 xl:px-2 py-1 rounded-md bg-teal-50 hover:bg-teal-100 text-teal-800 font-semibold text-[10px] transition-colors border border-teal-200/60 shadow-2xs"
                                  title="Emitir Contrato com base no modelo padrão"
                                >
                                  <FileCheck className="w-3 h-3 text-teal-700 shrink-0" />
                                  <span>Contrato</span>
                                </button>
                              )}

                              <button
                                onClick={() => handleOpenAddEnrollmentModal(student)}
                                className="inline-flex items-center gap-1 px-1.5 xl:px-2 py-1 rounded-md bg-indigo-50 hover:bg-indigo-100 text-indigo-800 font-semibold text-[10px] transition-colors border border-indigo-200/70 shadow-2xs"
                                title="Incluir nova matrícula/modalidade neste mesmo cadastro"
                              >
                                <Plus className="w-3 h-3 text-indigo-700 shrink-0" />
                                <span>Matrícula</span>
                              </button>
                            </div>

                            {/* Linha 2: Editar, Prontuário, Excluir e WhatsApp */}
                            <div className="flex flex-wrap items-center justify-end gap-1">
                              <button
                                onClick={() => handleOpenEdit(student)}
                                className="inline-flex items-center gap-1 px-1.5 py-1 rounded-md border border-zinc-200 bg-white text-zinc-700 hover:bg-zinc-100 hover:text-zinc-900 font-medium text-[10px] transition-colors"
                                title="Editar Dados, Fotos e Matrículas"
                              >
                                <Edit3 className="w-3 h-3 text-zinc-700 shrink-0" />
                                <span>Editar</span>
                              </button>

                              <button
                                onClick={() => onSelectStudentDetail(student)}
                                className="inline-flex items-center gap-1 px-1.5 py-1 rounded-md border border-zinc-200 bg-white text-teal-800 hover:bg-teal-50 font-medium text-[10px] transition-colors"
                                title="Ver Prontuário & Observações"
                              >
                                <FileText className="w-3 h-3 text-teal-700 shrink-0" />
                                <span>Prontuário</span>
                              </button>

                              <a
                                href={`https://wa.me/55${student.phone.replace(/\D/g, '')}?text=${encodeURIComponent(
                                  canViewFinancialInfo && isOverdue && billingSummary
                                    ? `Olá ${student.name.split(' ')[0]}! Aqui é do Studio Ana Paula Rodrigues. Passando para lembrar da sua mensalidade deste mês no valor de R$ ${billingSummary.discountedTotal.toFixed(2)}.`
                                    : `Olá ${student.name.split(' ')[0]}! Tudo bem? Aqui é do Studio Ana Paula Rodrigues Pilates e Fisioterapia.`
                                )}`}
                                target="_blank"
                                rel="noreferrer"
                                className={`inline-flex items-center justify-center p-1 rounded-md border transition-colors ${
                                  canViewFinancialInfo && isOverdue
                                    ? 'bg-rose-50 text-rose-700 border-rose-200 hover:bg-rose-100'
                                    : 'bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100'
                                }`}
                                title="Enviar WhatsApp"
                              >
                                <MessageSquare className="w-3.5 h-3.5" />
                              </a>

                              <button
                                onClick={() => onDeleteStudent(student.id)}
                                className="inline-flex items-center justify-center p-1 rounded-md border border-zinc-200 bg-white text-rose-600 hover:bg-rose-50 hover:border-rose-200 transition-colors"
                                title="Excluir cadastro permanentemente"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>
                        </td>

                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* MODAL: Cadastrar Aluno com Endereço, E-mail, Fotos e Matrícula */}
      {isAddStudentOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl border border-zinc-200 shadow-2xl max-w-2xl w-full p-6 animate-in fade-in zoom-in-95 duration-150 my-auto text-xs max-h-[92vh] flex flex-col overflow-hidden">
            
            <div className="flex items-center justify-between pb-3 border-b border-zinc-100 mb-4">
              <div className="flex items-center gap-2">
                <div className="p-2 rounded-xl bg-zinc-950 text-teal-400">
                  <UserPlus className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-zinc-900">
                    {editingStudent
                      ? `Editar Aluno - ${editingStudent.name}`
                      : 'Cadastrar Aluno & Inclusão de Matrícula(s)'}
                  </h3>
                  <p className="text-[11px] text-zinc-500">
                    {editingStudent
                      ? 'Atualize dados pessoais, foto, consentimentos contratuais e matrículas do aluno'
                      : 'Preencha os dados do aluno, anexe fotos e vincule uma ou mais modalidades'}
                  </p>
                </div>
              </div>

              <button
                onClick={() => {
                  setIsAddStudentOpen(false);
                }}
                className="p-1 rounded-lg text-zinc-400 hover:text-zinc-700"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="overflow-y-auto space-y-5 pr-1 flex-1">
              
              {/* Seção 1: Dados do Aluno */}
              <div className="space-y-3">
                <h4 className="font-bold text-zinc-900 pb-1 border-b border-zinc-100 flex items-center gap-1.5">
                  <span className="w-4 h-4 rounded-full bg-teal-100 text-teal-800 text-[10px] flex items-center justify-center font-bold">1</span>
                  <span>Dados Cadastrais & Foto</span>
                </h4>

                {/* BOTÃO PARA ANEXAR FOTOS (Requested by user) */}
                <div className="p-3.5 rounded-xl bg-zinc-50 border border-zinc-200 flex flex-col sm:flex-row items-center gap-4">
                  <div className="relative">
                    {photoUrl ? (
                      <img
                        src={photoUrl}
                        alt="Foto do Aluno"
                        className="w-16 h-16 rounded-full object-cover ring-2 ring-teal-500 shadow-sm"
                      />
                    ) : (
                      <div className="w-16 h-16 rounded-full bg-zinc-200 text-zinc-500 flex flex-col items-center justify-center">
                        <Camera className="w-6 h-6 text-zinc-400" />
                        <span className="text-[9px] mt-0.5">Sem foto</span>
                      </div>
                    )}
                  </div>

                  <div className="space-y-1.5 text-center sm:text-left">
                    <label className="text-zinc-800 font-semibold block">
                      Foto de Perfil ou Avaliação Postural
                    </label>
                    <p className="text-[11px] text-zinc-500">
                      Anexe uma foto do aluno ou registro fotográfico postural (PNG ou JPG)
                    </p>
                    <div className="flex items-center justify-center sm:justify-start gap-2 pt-1">
                      <label className="cursor-pointer px-3 py-1.5 rounded-lg bg-teal-600 hover:bg-teal-500 text-white font-semibold text-xs flex items-center gap-1.5 transition-colors shadow-2xs">
                        <Upload className="w-3.5 h-3.5" />
                        <span>{photoUrl ? 'Alterar Foto' : 'Anexar Foto'}</span>
                        <input
                          type="file"
                          accept="image/*"
                          onChange={handlePhotoUpload}
                          className="hidden"
                        />
                      </label>
                      {photoUrl && (
                        <button
                          type="button"
                          onClick={() => setPhotoUrl('')}
                          className="px-2.5 py-1.5 rounded-lg border border-zinc-300 text-zinc-600 hover:bg-zinc-100 text-xs"
                        >
                          Remover
                        </button>
                      )}
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="text-zinc-700 font-semibold block mb-1">Nome Completo *</label>
                    <input
                      type="text"
                      required
                      placeholder="Ex: Mariana Duarte Silveira"
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      className="w-full bg-zinc-50 border border-zinc-200 rounded-lg p-2 text-zinc-900 focus:bg-white focus:outline-none focus:ring-1 focus:ring-teal-600 font-medium"
                    />
                  </div>

                  <div>
                    <label className="text-zinc-700 font-semibold block mb-1">Telefone / WhatsApp *</label>
                    <input
                      type="text"
                      required
                      placeholder="(11) 98123-4567"
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      className="w-full bg-zinc-50 border border-zinc-200 rounded-lg p-2 text-zinc-900 focus:bg-white focus:outline-none focus:ring-1 focus:ring-teal-600 font-mono"
                    />
                  </div>

                  <div>
                    <label className="text-zinc-700 font-semibold block mb-1">E-mail *</label>
                    <input
                      type="email"
                      required
                      placeholder="aluno@email.com"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      className="w-full bg-zinc-50 border border-zinc-200 rounded-lg p-2 text-zinc-900 focus:bg-white focus:outline-none focus:ring-1 focus:ring-teal-600"
                    />
                  </div>

                  <div>
                    <label className="text-zinc-700 font-semibold block mb-1">Data de Nascimento *</label>
                    <input
                      type="date"
                      required
                      value={birthDate}
                      onChange={(e) => setBirthDate(e.target.value)}
                      className="w-full bg-zinc-50 border border-zinc-200 rounded-lg p-2 text-zinc-900 focus:bg-white focus:outline-none focus:ring-1 focus:ring-teal-600 font-mono"
                    />
                  </div>

                  <div>
                    <label className="text-zinc-700 font-semibold block mb-1">CPF</label>
                    <input
                      type="text"
                      placeholder="123.456.789-00"
                      value={cpf}
                      onChange={(e) => setCpf(e.target.value)}
                      className="w-full bg-zinc-50 border border-zinc-200 rounded-lg p-2 text-zinc-900 focus:bg-white focus:outline-none focus:ring-1 focus:ring-teal-600 font-mono"
                    />
                  </div>

                  <div>
                    <label className="text-zinc-700 font-semibold block mb-1">Profissão</label>
                    <input
                      type="text"
                      placeholder="Ex: Arquiteta, Advogado, Aposentada..."
                      value={profession}
                      onChange={(e) => setProfession(e.target.value)}
                      className="w-full bg-zinc-50 border border-zinc-200 rounded-lg p-2 text-zinc-900 focus:bg-white focus:outline-none focus:ring-1 focus:ring-teal-600"
                    />
                  </div>

                  <div>
                    <label className="text-zinc-700 font-semibold block mb-1">
                      Situação do Aluno na Plataforma *
                    </label>
                    <div className="flex items-center gap-1.5 bg-zinc-100 p-1 rounded-lg">
                      <button
                        type="button"
                        onClick={() => setStatus('ativo')}
                        className={`flex-1 py-1.5 px-2 rounded-md font-semibold text-xs flex items-center justify-center gap-1 transition-all ${
                          status === 'ativo'
                            ? 'bg-teal-600 text-white shadow-2xs font-bold'
                            : 'text-zinc-600 hover:text-zinc-900'
                        }`}
                      >
                        <UserCheck className="w-3.5 h-3.5" />
                        <span>Ativo</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setStatus('inativo')}
                        className={`flex-1 py-1.5 px-2 rounded-md font-semibold text-xs flex items-center justify-center gap-1 transition-all ${
                          status === 'inativo'
                            ? 'bg-amber-600 text-white shadow-2xs font-bold'
                            : 'text-zinc-600 hover:text-zinc-900'
                        }`}
                        title="Inativar caso o aluno pare de frequentar as aulas"
                      >
                        <UserX className="w-3.5 h-3.5" />
                        <span>Inativo</span>
                      </button>
                    </div>
                  </div>

                  {/* ENDEREÇO (Requested by user) */}
                  <div className="sm:col-span-2">
                    <label className="text-zinc-700 font-semibold block mb-1">Endereço Completo *</label>
                    <input
                      type="text"
                      required
                      placeholder="Rua, número, complemento, bairro, cidade - SP, CEP"
                      value={address}
                      onChange={(e) => setAddress(e.target.value)}
                      className="w-full bg-zinc-50 border border-zinc-200 rounded-lg p-2 text-zinc-900 focus:bg-white focus:outline-none focus:ring-1 focus:ring-teal-600"
                    />
                  </div>

                  <div>
                    <label className="text-zinc-700 font-semibold block mb-1">Contato de Emergência (Nome e Parentesco)</label>
                    <input
                      type="text"
                      placeholder="Ex: Carlos (Cônjuge)"
                      value={emergencyContact}
                      onChange={(e) => setEmergencyContact(e.target.value)}
                      className="w-full bg-zinc-50 border border-zinc-200 rounded-lg p-2 text-zinc-900 focus:bg-white focus:outline-none focus:ring-1 focus:ring-teal-600"
                    />
                  </div>

                  <div>
                    <label className="text-zinc-700 font-semibold block mb-1">Telefone de Emergência</label>
                    <input
                      type="text"
                      placeholder="(11) 98888-7777"
                      value={emergencyPhone}
                      onChange={(e) => setEmergencyPhone(e.target.value)}
                      className="w-full bg-zinc-50 border border-zinc-200 rounded-lg p-2 text-zinc-900 focus:bg-white focus:outline-none focus:ring-1 focus:ring-teal-600 font-mono"
                    />
                  </div>
                </div>

                <div>
                  <label className="text-zinc-700 font-semibold block mb-1">
                    Caixa de Texto para Observações Clínicas & Patologias
                  </label>
                  <textarea
                    rows={2}
                    placeholder="Ex: Queixa de dor lombar L5-S1, irradiação ciática, escoliose, gestante 20 semanas..."
                    value={observations}
                    onChange={(e) => setObservations(e.target.value)}
                    className="w-full bg-zinc-50 border border-zinc-200 rounded-lg p-2 text-zinc-900 focus:bg-white focus:outline-none focus:ring-1 focus:ring-teal-600"
                  />
                </div>
              </div>

              {/* Bloco Independente: Aula Experimental (Antes de ativar a matrícula) */}
              <div
                className={`p-4 rounded-xl border transition-colors space-y-3 ${
                  includeTrialClass
                    ? 'bg-violet-50/70 border-violet-300'
                    : 'bg-zinc-50/70 border-zinc-200'
                }`}
              >
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <label className="flex items-center gap-2.5 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={includeTrialClass}
                      onChange={(e) => handleToggleStandaloneTrial(e.target.checked)}
                      className="w-4 h-4 accent-violet-600 rounded"
                    />
                    <span className="font-bold text-zinc-900 flex items-center gap-1.5">
                      <Sparkles className="w-4 h-4 text-violet-600" />
                      <span>Aula Experimental (Sem custos)</span>
                    </span>
                  </label>
                  <span
                    className={`text-[10px] font-semibold px-2 py-0.5 rounded border self-start sm:self-center ${
                      includeTrialClass
                        ? 'bg-violet-600 text-white border-violet-600'
                        : 'bg-white text-zinc-600 border-zinc-200'
                    }`}
                  >
                    {includeTrialClass
                      ? 'Sem cobrança · R$ 0,00'
                      : 'Antes da matrícula (caso ainda não tenha escolhido o plano)'}
                  </span>
                </div>

                {includeTrialClass && (() => {
                  const effTrialInstId =
                    trialInstructorId ||
                    instructors.find(i => i.status === 'Ativo')?.id ||
                    instructors[0]?.id ||
                    '';
                  const effTrialDate = trialDate || toLocalIsoDate(new Date());
                  const trialOpts = getTrialScheduleOptions(effTrialDate, effTrialInstId);
                  const effTrialTime = trialTime || trialOpts.slots[0] || '08:00';

                  return (
                    <div className="p-3.5 rounded-xl bg-white border border-violet-200 space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-bold text-violet-950 flex items-center gap-1.5 text-xs">
                          <Calendar className="w-4 h-4 text-violet-600" />
                          <span>Agendamento da Aula Experimental</span>
                        </span>
                        <span className="text-[10.5px] font-semibold text-violet-800 bg-violet-50 border border-violet-200 px-2 py-0.5 rounded">
                          {trialOpts.dayName} · Sem custos (R$ 0,00)
                        </span>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                        <div>
                          <label className="text-zinc-700 font-semibold block mb-1">
                            Data da Aula Experimental *
                          </label>
                          <input
                            type="date"
                            required
                            value={effTrialDate}
                            onChange={(e) => {
                              const nextDate = e.target.value;
                              const nextOpts = getTrialScheduleOptions(nextDate, effTrialInstId);
                              setTrialDate(nextDate);
                              if (!nextOpts.slots.includes(trialTime)) {
                                setTrialTime(nextOpts.slots[0] || trialTime || '08:00');
                              }
                            }}
                            className="w-full bg-zinc-50 border border-zinc-200 rounded-lg p-2 text-zinc-900 font-mono focus:bg-white focus:outline-none focus:ring-1 focus:ring-violet-600"
                          />
                        </div>

                        <div>
                          <label className="text-zinc-700 font-semibold block mb-1">
                            Horário *
                          </label>
                          <select
                            value={effTrialTime}
                            onChange={(e) => setTrialTime(e.target.value)}
                            className="w-full bg-zinc-50 border border-zinc-200 rounded-lg p-2 text-zinc-900 font-mono focus:bg-white focus:outline-none focus:ring-1 focus:ring-violet-600"
                          >
                            {effTrialTime && !trialOpts.slots.includes(effTrialTime) && (
                              <option value={effTrialTime}>{effTrialTime}</option>
                            )}
                            {trialOpts.slots.map((t) => (
                              <option key={t} value={t}>{t}</option>
                            ))}
                          </select>
                          <span className="text-[10px] text-violet-700 block mt-1 leading-tight">
                            {trialOpts.windowSummary}
                          </span>
                        </div>

                        <div>
                          <label className="text-zinc-700 font-semibold block mb-1">
                            Professor da Aula Experimental *
                          </label>
                          <select
                            value={effTrialInstId}
                            onChange={(e) => {
                              const nextInstId = e.target.value;
                              const nextOpts = getTrialScheduleOptions(effTrialDate, nextInstId);
                              setTrialInstructorId(nextInstId);
                              if (!nextOpts.slots.includes(trialTime)) {
                                setTrialTime(nextOpts.slots[0] || trialTime || '08:00');
                              }
                            }}
                            className="w-full bg-zinc-50 border border-zinc-200 rounded-lg p-2 text-zinc-900 font-medium focus:bg-white focus:outline-none focus:ring-1 focus:ring-violet-600"
                          >
                            {instructors.map((inst) => (
                              <option key={inst.id} value={inst.id}>
                                {inst.name} ({inst.councilNumber})
                              </option>
                            ))}
                          </select>
                        </div>
                      </div>

                      <div>
                        <label className="text-zinc-700 font-semibold block mb-1">
                          Modalidade de Interesse (Opcional)
                        </label>
                        <select
                          value={trialModalityId}
                          onChange={(e) => setTrialModalityId(e.target.value)}
                          className="w-full bg-zinc-50 border border-zinc-200 rounded-lg p-2 text-zinc-900 font-medium focus:bg-white focus:outline-none focus:ring-1 focus:ring-violet-600"
                        >
                          <option value="">
                            A definir (Aluno ainda não escolheu a modalidade)
                          </option>
                          {sortModalities(modalities, 'type_alpha').map((mod) => (
                            <option key={mod.id} value={mod.id}>
                              {mod.name}
                              {getModalityPlanBadgeSuffix(mod)} (Aula Experimental · Sem custos)
                            </option>
                          ))}
                        </select>
                      </div>

                      <p className="text-[10.5px] text-violet-900 bg-violet-50/70 border border-violet-200/70 rounded-lg px-2.5 py-2 leading-relaxed">
                        Agendamento pontual em <strong>3. Agenda</strong> para{' '}
                        <strong>{formatIsoDateBr(effTrialDate)}</strong> às{' '}
                        <strong>{effTrialTime}</strong>, sem custos financeiros (Contas a Receber, DRE e Comissões = R$ 0,00). Caso o aluno ainda não tenha escolhido um plano, mantenha &ldquo;Ativar matrícula agora&rdquo; desmarcado abaixo.
                      </p>
                    </div>
                  );
                })()}
              </div>

              {/* Seção 2: Inclusão de Uma ou Mais Matrículas */}
              <div className="space-y-3 pt-3 border-t border-zinc-200">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h4 className="font-bold text-zinc-900 flex items-center gap-1.5">
                    <span className="w-4 h-4 rounded-full bg-teal-100 text-teal-800 text-[10px] flex items-center justify-center font-bold">2</span>
                    <span>Matrículas & Modalidades no Mesmo Cadastro</span>
                  </h4>
                  <div className="flex items-center gap-3">
                    <label className="flex items-center gap-1.5 text-xs text-teal-800 font-medium cursor-pointer">
                      <input
                        type="checkbox"
                        checked={includeEnrollment}
                        onChange={(e) => {
                          const checked = e.target.checked;
                          setEnrollmentTouchedByUser(true);
                          setIncludeEnrollment(checked);
                          if (checked && enrollmentDrafts.length === 0) {
                            setEnrollmentDrafts([createDefaultDraft()]);
                            setActiveDraftIndex(0);
                          }
                        }}
                        className="accent-teal-600 rounded"
                      />
                      <span>Ativar matrícula agora</span>
                    </label>
                    {includeEnrollment && (
                      <button
                        type="button"
                        onClick={handleAddDraftTab}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white font-semibold text-[11px] transition-colors shadow-2xs"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>Adicionar Outra Modalidade</span>
                      </button>
                    )}
                  </div>
                </div>

                {includeEnrollment && (() => {
                  const {
                    effectiveSchedule: activeEffectiveSchedule,
                    info: activeScheduleInfo,
                    weekDaysList: activeWeekDays,
                  } = getDraftComputedSchedule(activeDraft);

                  const consolidatedOriginalTotal = roundCurrency(
                    enrollmentDrafts.reduce((acc, d) => acc + getDraftMonthlyFee(d), 0)
                  );
                  const consolidatedDiscountedTotal = roundCurrency(
                    enrollmentDrafts.reduce((acc, d) => {
                      const base = getDraftMonthlyFee(d);
                      const pct = d.hasRecurringDiscount
                        ? Math.min(100, Math.max(0, parseFloat(d.recurringDiscountPercent.replace(',', '.')) || 0))
                        : 0;
                      return acc + computeDiscountedValue(base, pct).discountedFee;
                    }, 0)
                  );

                  return (
                    <div className="space-y-3">
                      {/* Seletor em abas para múltiplas matrículas */}
                      <div className="flex flex-wrap items-center gap-1.5">
                        {enrollmentDrafts.map((draft, idx) => {
                          const mod = modalities.find(m => m.id === draft.modalityId);
                          const isSelectedTab = idx === safeActiveIndex;
                          const draftBaseFee = getDraftMonthlyFee(draft);
                          const draftPct = draft.hasRecurringDiscount
                            ? Math.min(100, Math.max(0, parseFloat(draft.recurringDiscountPercent.replace(',', '.')) || 0))
                            : 0;
                          const draftFinalFee = computeDiscountedValue(draftBaseFee, draftPct).discountedFee;

                          return (
                            <div
                              key={draft.id || idx}
                              onClick={() => setActiveDraftIndex(idx)}
                              role="button"
                              tabIndex={0}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter' || e.key === ' ') {
                                  e.preventDefault();
                                  setActiveDraftIndex(idx);
                                }
                              }}
                              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-[11px] font-semibold cursor-pointer transition-colors ${
                                isSelectedTab
                                  ? 'bg-teal-700 text-white border-teal-700 shadow-2xs'
                                  : 'bg-white text-zinc-700 border-zinc-200 hover:bg-zinc-50'
                              }`}
                            >
                              <Layers className="w-3 h-3 shrink-0" />
                              <span>
                                #{idx + 1} {mod?.name || 'Modalidade'}
                              </span>
                              {canViewFinancialInfo && (
                                <span
                                  className={`font-mono text-[10px] px-1 rounded ${
                                    isSelectedTab ? 'bg-teal-800 text-teal-100' : 'bg-zinc-100 text-zinc-700'
                                  }`}
                                >
                                  R$ {draftFinalFee.toFixed(0)}
                                </span>
                              )}
                              {enrollmentDrafts.length > 1 && (
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    handleRemoveDraftTab(idx);
                                  }}
                                  className={`ml-0.5 p-0.5 rounded hover:bg-rose-500 hover:text-white transition-colors ${
                                    isSelectedTab ? 'text-teal-200' : 'text-zinc-400'
                                  }`}
                                  title="Remover esta modalidade do cadastro"
                                >
                                  <X className="w-3 h-3" />
                                </button>
                              )}
                            </div>
                          );
                        })}
                      </div>

                      {/* Resumo consolidado quando houver 2 ou mais modalidades */}
                      {canViewFinancialInfo && enrollmentDrafts.length > 1 && (
                        <div className="p-3 rounded-xl bg-indigo-50/80 border border-indigo-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                          <div>
                            <span className="font-bold text-indigo-950 block">
                              Recebível Consolidado ({enrollmentDrafts.length} modalidades no mesmo aluno)
                            </span>
                            <span className="text-[10px] text-indigo-800 block mt-0.5">
                              {enrollmentDrafts
                                .map((d) => {
                                  const m = modalities.find(mod => mod.id === d.modalityId);
                                  const base = getDraftMonthlyFee(d);
                                  const pct = d.hasRecurringDiscount
                                    ? Math.min(100, Math.max(0, parseFloat(d.recurringDiscountPercent.replace(',', '.')) || 0))
                                    : 0;
                                  const net = computeDiscountedValue(base, pct).discountedFee;
                                  return `${m?.name || 'Modalidade'}: R$ ${net.toFixed(2)}`;
                                })
                                .join(' + ')}
                            </span>
                          </div>
                          <div className="text-right shrink-0">
                            {consolidatedOriginalTotal > consolidatedDiscountedTotal && (
                              <span className="text-[10px] line-through font-mono text-indigo-500 block">
                                Orig.: R$ {consolidatedOriginalTotal.toFixed(2)}
                              </span>
                            )}
                            <span className="text-sm font-mono font-extrabold text-indigo-950">
                              Total: R$ {consolidatedDiscountedTotal.toFixed(2)} / mês
                            </span>
                          </div>
                        </div>
                      )}

                      <div className="p-4 rounded-xl bg-teal-50/40 border border-teal-200/60 space-y-3">
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <div>
                            <label className="text-zinc-700 font-semibold block mb-1">
                              Tipo de Modalidade Cadastrada *
                            </label>
                            <select
                              value={activeDraft.modalityId}
                              onChange={(e) => {
                                const modId = e.target.value;
                                const mod = modalities.find(m => m.id === modId);
                                const availPlans = getAvailableModalityPlanOptions(mod);
                                updateActiveDraft((prev) => {
                                  const keepPlan = availPlans.some((p) => p.key === prev.planPeriod)
                                    ? prev.planPeriod
                                    : availPlans[0]?.key || 'mensal';
                                  const nextFee = getModalityPriceForPlan(mod, keepPlan);
                                  return {
                                    ...prev,
                                    modalityId: modId,
                                    daysPerWeek:
                                      mod && mod.daysPerWeek > 0 ? mod.daysPerWeek : prev.daysPerWeek,
                                    planPeriod: keepPlan,
                                    customMonthlyFee: nextFee,
                                    customFeeInput: nextFee.toFixed(2),
                                  };
                                });
                              }}
                              className="w-full bg-white border border-zinc-200 rounded-lg p-2 text-zinc-900 font-medium focus:outline-none focus:ring-1 focus:ring-teal-600"
                            >
                              {sortModalities(modalities, 'type_alpha').map((mod) => (
                                <option key={mod.id} value={mod.id}>
                                  {mod.name}
                                  {getModalityPlanBadgeSuffix(mod)}
                                  {canViewFinancialInfo ? ` - R$ ${mod.price.toFixed(2)}` : ''}{' '}
                                  {mod.billingType === 'pacote' ? `(Pacote: ${mod.packageClasses || 10} aulas)` : mod.billingType === 'reposicao' ? '(Reposição)' : ''}
                                </option>
                              ))}
                            </select>
                          </div>

                          <div>
                            <label className="text-zinc-700 font-semibold block mb-1">
                              Professor Padrão *
                            </label>
                            <select
                              value={activeDraft.instructorId}
                              onChange={(e) =>
                                changeDraftDefaultInstructor(updateActiveDraft, e.target.value)
                              }
                              className="w-full bg-white border border-zinc-200 rounded-lg p-2 text-zinc-900 font-medium focus:outline-none focus:ring-1 focus:ring-teal-600"
                            >
                              {instructors.map((inst) => (
                                <option key={inst.id} value={inst.id}>
                                  {inst.name} ({inst.councilNumber})
                                  {canViewFinancialInfo ? ` - Com.: ${inst.commissionPercentage}%` : ''}
                                </option>
                              ))}
                            </select>
                          </div>
                        </div>

                        {/* Escolha de Plano (Mensal, Trimestral, Semestral, Anual) + Edição de Valor */}
                        {(() => {
                          const selectedMod = modalities.find((m) => m.id === activeDraft.modalityId);
                          if (!selectedMod || selectedMod.billingType !== 'mensalidade') return null;
                          const planOptions = getAvailableModalityPlanOptions(
                            selectedMod,
                            activeDraft.planPeriod
                          );
                          const currentPlan = activeDraft.planPeriod || 'mensal';
                          const currentMonths = getPlanPeriodMonths(currentPlan);
                          const currentFee = getDraftMonthlyFee(activeDraft);
                          const tablePriceForPlan = getModalityPriceForPlan(selectedMod, currentPlan);

                          return (
                            <div className="p-3 rounded-xl bg-white border border-teal-200/80 space-y-2.5">
                              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1">
                                <label className="text-zinc-800 font-bold text-[11px]">
                                  Plano Contratado pelo Aluno (Periodicidade)
                                </label>
                                {canViewFinancialInfo && currentMonths > 1 && (
                                  <span className="text-[10.5px] font-semibold text-teal-800">
                                    Ciclo de {currentMonths} meses · Total: R$ {(currentFee * currentMonths).toFixed(2)}
                                  </span>
                                )}
                              </div>

                              <div className={`grid grid-cols-1 ${canViewFinancialInfo ? 'sm:grid-cols-12' : ''} gap-3 items-start`}>
                                <div className={canViewFinancialInfo ? 'sm:col-span-8' : ''}>
                                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                                    {planOptions.map((opt) => {
                                      const isSelectedPlan = currentPlan === opt.key;
                                      const pTheme = getPlanColorTheme(opt.key);
                                      return (
                                        <button
                                          key={opt.key}
                                          type="button"
                                          onClick={() =>
                                            updateActiveDraft((prev) => ({
                                              ...prev,
                                              planPeriod: opt.key,
                                              customMonthlyFee: opt.monthlyPrice,
                                              customFeeInput: opt.monthlyPrice.toFixed(2),
                                            }))
                                          }
                                          className={`p-2 rounded-lg border text-left transition-all ${
                                            isSelectedPlan
                                              ? pTheme.activeButtonClass
                                              : pTheme.inactiveButtonClass
                                          }`}
                                        >
                                          <span className="font-bold text-[11px] block leading-tight">
                                            {opt.label}
                                          </span>
                                          {canViewFinancialInfo && (
                                            <span
                                              className={`font-mono text-[10px] block mt-0.5 ${
                                                isSelectedPlan ? pTheme.subtextOnActiveClass : 'text-zinc-600'
                                              }`}
                                            >
                                              R$ {opt.monthlyPrice.toFixed(2)}/mês
                                            </span>
                                          )}
                                        </button>
                                      );
                                    })}
                                  </div>
                                </div>

                                {canViewFinancialInfo && (
                                  <div className="sm:col-span-4">
                                    <label className="text-zinc-700 font-semibold block mb-1 text-[11px]">
                                      Valor do Plano {getPlanPeriodLabel(currentPlan)} (R$/mês)
                                    </label>
                                    <div className="flex items-center gap-1">
                                      <input
                                        type="number"
                                        step="0.01"
                                        min="0"
                                        value={
                                          activeDraft.customFeeInput !== undefined
                                            ? activeDraft.customFeeInput
                                            : currentFee.toFixed(2)
                                        }
                                        onChange={(e) => {
                                          const raw = e.target.value;
                                          const parsed = parseFloat(raw.replace(',', '.'));
                                          updateActiveDraft((prev) => ({
                                            ...prev,
                                            customFeeInput: raw,
                                            customMonthlyFee:
                                              !Number.isNaN(parsed) && parsed >= 0
                                                ? roundCurrency(parsed)
                                                : 0,
                                          }));
                                        }}
                                        onBlur={() => {
                                          const fee = getDraftMonthlyFee(activeDraft);
                                          updateActiveDraft((prev) => ({
                                            ...prev,
                                            customMonthlyFee: fee,
                                            customFeeInput: fee.toFixed(2),
                                          }));
                                        }}
                                        className="w-full bg-zinc-50 border border-zinc-200 rounded-lg px-2.5 py-1.5 text-zinc-900 font-mono font-bold focus:bg-white focus:outline-none focus:ring-1 focus:ring-teal-600"
                                      />
                                      {Math.abs(currentFee - tablePriceForPlan) > 0.01 && (
                                        <button
                                          type="button"
                                          onClick={() =>
                                            updateActiveDraft((prev) => ({
                                              ...prev,
                                              customMonthlyFee: tablePriceForPlan,
                                              customFeeInput: tablePriceForPlan.toFixed(2),
                                            }))
                                          }
                                          title={`Restaurar valor padrão (R$ ${tablePriceForPlan.toFixed(2)})`}
                                          className="px-2 py-1.5 rounded-lg bg-zinc-100 hover:bg-zinc-200 text-zinc-700 text-[10px] font-semibold shrink-0"
                                        >
                                          Padrão
                                        </button>
                                      )}
                                    </div>
                                  </div>
                                )}
                              </div>
                            </div>
                          );
                        })()}

                        {/* Dias na semana */}
                        <div>
                          <label className="text-zinc-700 font-semibold block mb-1">
                            Dias na Semana Escolhidos ({activeDraft.selectedDays.length} selecionados)
                          </label>
                          <div className="grid grid-cols-3 sm:grid-cols-6 gap-1.5">
                            {activeWeekDays.map((day) => {
                              const isSelected = activeDraft.selectedDays.includes(day);
                              const dayNum = DAY_NAME_TO_NUMBER[day];
                              const dayCfg = activeEffectiveSchedule.find(d => d.dayOfWeek === dayNum);
                              const isDayOpen = dayCfg?.enabled ?? true;
                              return (
                                <button
                                  key={day}
                                  type="button"
                                  disabled={!isDayOpen && !isSelected}
                                  onClick={() => toggleDraftDay(activeDraft, updateActiveDraft, day)}
                                  title={
                                    isDayOpen && dayCfg
                                      ? `${day}: ${dayCfg.startTime} às ${dayCfg.endTime}`
                                      : `${day}: Fechado em 3. Agenda`
                                  }
                                  className={`py-1.5 text-center rounded-lg border font-medium text-[11px] transition-colors ${
                                    isSelected
                                      ? 'bg-teal-700 text-white border-teal-700 font-bold'
                                      : !isDayOpen
                                      ? 'bg-zinc-100 border-zinc-200 text-zinc-400 cursor-not-allowed line-through'
                                      : 'bg-white border-zinc-200 text-zinc-700 hover:bg-zinc-50'
                                  }`}
                                >
                                  {day.slice(0, 3)}
                                </button>
                              );
                            })}
                          </div>
                          {activeScheduleInfo.disabledSelectedDays.length > 0 && (
                            <p className="text-[10px] text-amber-700 font-medium mt-1">
                              Atenção: {activeScheduleInfo.disabledSelectedDays.join(', ')} está desabilitado(a) em 3. Agenda para o professor padrão.
                            </p>
                          )}
                        </div>

                        <div className={`grid grid-cols-1 sm:grid-cols-2 ${canViewFinancialInfo ? 'lg:grid-cols-4' : 'lg:grid-cols-2'} gap-3`}>
                          <div>
                            <label className="text-zinc-700 font-semibold block mb-1">
                              Data de Início *
                            </label>
                            <input
                              type="date"
                              required
                              value={activeDraft.startDate}
                              onChange={(e) =>
                                updateActiveDraft(prev => ({ ...prev, startDate: e.target.value }))
                              }
                              className="w-full bg-white border border-zinc-200 rounded-lg p-2 text-zinc-900 font-mono focus:outline-none focus:ring-1 focus:ring-teal-600"
                            />
                            <span className="text-[10px] text-teal-800 block mt-1 leading-tight">
                              Corte para entrada na 3. Agenda
                            </span>
                          </div>

                          <div>
                            <label className="text-zinc-700 font-semibold block mb-1">
                              Horário Padrão *
                            </label>
                            <select
                              value={activeDraft.scheduleTime}
                              onChange={(e) => changeDraftDefaultTime(updateActiveDraft, e.target.value)}
                              disabled={activeScheduleInfo.slots.length === 0 && !activeDraft.scheduleTime}
                              className="w-full bg-white border border-zinc-200 rounded-lg p-2 text-zinc-900 font-mono focus:outline-none focus:ring-1 focus:ring-teal-600"
                            >
                              {activeScheduleInfo.slots.length === 0 ? (
                                <option value={activeDraft.scheduleTime || ''}>
                                  {activeDraft.scheduleTime ? `${activeDraft.scheduleTime} (sem grade ativa)` : 'Sem horários em 3. Agenda'}
                                </option>
                              ) : (
                                <>
                                  {activeDraft.scheduleTime && !activeScheduleInfo.slots.includes(activeDraft.scheduleTime) && (
                                    <option value={activeDraft.scheduleTime}>
                                      {activeDraft.scheduleTime} (fora da grade atual)
                                    </option>
                                  )}
                                  {activeScheduleInfo.slots.map(t => (
                                    <option key={t} value={t}>{t}</option>
                                  ))}
                                </>
                              )}
                            </select>
                            <span className="text-[10px] text-teal-800 block mt-1 leading-tight">
                              {activeScheduleInfo.isInstructorCustom ? 'Grade do professor: ' : 'Grade 3. Agenda: '}
                              {activeScheduleInfo.windowSummary}
                            </span>
                          </div>

                          {canViewFinancialInfo && (
                            <>
                              <div>
                                <label className="text-zinc-700 font-semibold block mb-1">
                                  Dia de Vencimento *
                                </label>
                                <input
                                  type="number"
                                  min={1}
                                  max={31}
                                  required
                                  value={activeDraft.dueDayInput}
                                  onChange={(e) =>
                                    updateActiveDraft(prev => ({ ...prev, dueDayInput: e.target.value }))
                                  }
                                  onBlur={() => {
                                    const parsed = parseInt(activeDraft.dueDayInput, 10);
                                    const clamped = isNaN(parsed) || parsed < 1 ? '1' : parsed > 31 ? '31' : String(parsed);
                                    updateActiveDraft(prev => ({ ...prev, dueDayInput: clamped }));
                                  }}
                                  placeholder="Ex: 10"
                                  className="w-full bg-white border border-zinc-200 rounded-lg p-2 text-zinc-900 font-mono font-bold focus:outline-none focus:ring-1 focus:ring-teal-600"
                                />
                                <span className="text-[10px] text-zinc-500 block mt-1">
                                  Edição manual livre (dia 1 a 31)
                                </span>
                              </div>

                              <div>
                                <label className="text-zinc-700 font-semibold block mb-1">
                                  Status Financeiro
                                </label>
                                <select
                                  value={activeDraft.paymentStatus}
                                  onChange={(e) =>
                                    updateActiveDraft(prev => ({
                                      ...prev,
                                      paymentStatus: e.target.value as 'em_dia' | 'pendente' | 'atrasado',
                                    }))
                                  }
                                  className="w-full bg-white border border-zinc-200 rounded-lg p-2 text-zinc-900 focus:outline-none focus:ring-1 focus:ring-teal-600 font-medium"
                                >
                                  <option value="pendente">A Vencer / Aguardando Pagamento</option>
                                  <option value="em_dia">Em Dia (Já Pago)</option>
                                  <option value="atrasado">Em Atraso / Vencido</option>
                                </select>
                                {(() => {
                                  const previewDueIso = getCycleDueDateIso(
                                    parseDraftDueDay(activeDraft.dueDayInput),
                                    activeDraft.startDate
                                  );
                                  const todayIso = toLocalIsoDate(new Date());
                                  const dueFormatted = previewDueIso.split('-').reverse().join('/');
                                  if (activeDraft.paymentStatus === 'em_dia') {
                                    return (
                                      <span className="text-[10px] text-emerald-700 block mt-1 leading-tight">
                                        Esta modalidade será marcada como <strong>Paga</strong>.
                                      </span>
                                    );
                                  }
                                  if (todayIso > previewDueIso) {
                                    return (
                                      <span className="text-[10px] text-rose-700 block mt-1 leading-tight">
                                        Venc. {dueFormatted} já passou de Hoje — entrará como <strong>Vencido</strong> em 4.2 Contas a Receber.
                                      </span>
                                    );
                                  }
                                  return (
                                    <span className="text-[10px] text-amber-800 block mt-1 leading-tight">
                                      Venc. {dueFormatted} (&ge; Hoje) — ficará como <strong>A Vencer</strong> em 4.2 Contas a Receber até passar a data.
                                    </span>
                                  );
                                })()}
                              </div>
                            </>
                          )}
                        </div>

                        {/* Desconto Recorrente na Matrícula */}
                        {canViewFinancialInfo && (() => {
                          const originalModalFee = getDraftMonthlyFee(activeDraft);
                          const parsedPct = activeDraft.hasRecurringDiscount
                            ? Math.min(
                                100,
                                Math.max(0, parseFloat(activeDraft.recurringDiscountPercent.replace(',', '.')) || 0)
                              )
                            : 0;
                          const pricing = computeDiscountedValue(originalModalFee, parsedPct);

                          return (
                            <div className="p-3 rounded-xl bg-white border border-amber-200/90 space-y-2.5">
                              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                                <label className="flex items-center gap-2 cursor-pointer select-none">
                                  <input
                                    type="checkbox"
                                    checked={activeDraft.hasRecurringDiscount}
                                    onChange={(e) => {
                                      const checked = e.target.checked;
                                      updateActiveDraft((prev) => {
                                        const currentVal = parseFloat(
                                          prev.recurringDiscountPercent.replace(',', '.')
                                        );
                                        return {
                                          ...prev,
                                          hasRecurringDiscount: checked,
                                          recurringDiscountPercent:
                                            checked && (isNaN(currentVal) || currentVal <= 0)
                                              ? '5'
                                              : prev.recurringDiscountPercent,
                                          recurringDiscountReason:
                                            checked && !prev.recurringDiscountReason.trim()
                                              ? 'Indicação / Matrícula em Família'
                                              : prev.recurringDiscountReason,
                                        };
                                      });
                                    }}
                                    className="w-4 h-4 accent-amber-600 rounded"
                                  />
                                  <span className="font-bold text-zinc-900 flex items-center gap-1.5">
                                    <Percent className="w-3.5 h-3.5 text-amber-600" />
                                    <span>Aplicar Desconto Recorrente nesta Modalidade</span>
                                  </span>
                                </label>
                                <span className="text-[10px] font-semibold px-2 py-0.5 rounded bg-amber-50 text-amber-800 border border-amber-200/80 self-start sm:self-center">
                                  Indicação / Matrícula em Família (Padrão 5%)
                                </span>
                              </div>

                              {activeDraft.hasRecurringDiscount && (
                                <div className="space-y-2.5 pt-2 border-t border-amber-100">
                                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-start">
                                    <div className="sm:col-span-4">
                                      <label className="text-zinc-700 font-semibold block mb-1">
                                        Percentual de Desconto (%) *
                                      </label>
                                      <div className="relative">
                                        <input
                                          type="number"
                                          min={0}
                                          max={100}
                                          step="0.5"
                                          value={activeDraft.recurringDiscountPercent}
                                          onChange={(e) =>
                                            updateActiveDraft(prev => ({
                                              ...prev,
                                              recurringDiscountPercent: e.target.value,
                                            }))
                                          }
                                          onBlur={() => {
                                            const parsed = parseFloat(
                                              activeDraft.recurringDiscountPercent.replace(',', '.')
                                            );
                                            const clamped =
                                              isNaN(parsed) || parsed < 0
                                                ? '0'
                                                : parsed > 100
                                                ? '100'
                                                : String(parsed);
                                            updateActiveDraft(prev => ({
                                              ...prev,
                                              recurringDiscountPercent: clamped,
                                            }));
                                          }}
                                          className="w-full bg-amber-50/50 border border-amber-300 rounded-lg p-2 pr-7 text-zinc-900 font-mono font-bold focus:bg-white focus:outline-none focus:ring-1 focus:ring-amber-600"
                                          placeholder="5"
                                        />
                                        <span className="absolute right-2.5 top-2 text-amber-700 font-bold">%</span>
                                      </div>
                                      <div className="flex flex-wrap gap-1 mt-1.5">
                                        {[5, 10, 15, 20].map((pctOption) => (
                                          <button
                                            key={pctOption}
                                            type="button"
                                            onClick={() =>
                                              updateActiveDraft(prev => ({
                                                ...prev,
                                                recurringDiscountPercent: String(pctOption),
                                              }))
                                            }
                                            className={`px-1.5 py-0.5 rounded text-[10px] font-semibold border transition-colors ${
                                              parsedPct === pctOption
                                                ? 'bg-amber-600 text-white border-amber-600'
                                                : 'bg-zinc-50 text-zinc-700 border-zinc-200 hover:bg-amber-50'
                                            }`}
                                          >
                                            {pctOption}%
                                          </button>
                                        ))}
                                      </div>
                                    </div>

                                    <div className="sm:col-span-8">
                                      <label className="text-zinc-700 font-semibold block mb-1">
                                        Motivo / Origem do Desconto
                                      </label>
                                      <input
                                        type="text"
                                        value={activeDraft.recurringDiscountReason}
                                        onChange={(e) =>
                                          updateActiveDraft(prev => ({
                                            ...prev,
                                            recurringDiscountReason: e.target.value,
                                          }))
                                        }
                                        placeholder="Ex: Indicação de aluno, Matrícula em Família, Convênio..."
                                        className="w-full bg-zinc-50 border border-zinc-200 rounded-lg p-2 text-zinc-900 focus:bg-white focus:outline-none focus:ring-1 focus:ring-amber-600"
                                      />
                                      <div className="flex flex-wrap gap-1 mt-1.5">
                                        {['Indicação', 'Matrícula em Família', 'Plano Anual / Fidelidade'].map((tag) => (
                                          <button
                                            key={tag}
                                            type="button"
                                            onClick={() =>
                                              updateActiveDraft(prev => ({
                                                ...prev,
                                                recurringDiscountReason: tag,
                                              }))
                                            }
                                            className={`px-2 py-0.5 rounded text-[10px] border transition-colors ${
                                              activeDraft.recurringDiscountReason === tag
                                                ? 'bg-zinc-900 text-white border-zinc-900 font-semibold'
                                                : 'bg-zinc-50 text-zinc-600 border-zinc-200 hover:bg-zinc-100'
                                            }`}
                                          >
                                            {tag}
                                          </button>
                                        ))}
                                      </div>
                                    </div>
                                  </div>

                                  <div className="p-2.5 rounded-lg bg-amber-50/70 border border-amber-200 grid grid-cols-1 sm:grid-cols-3 gap-2 items-center">
                                    <div>
                                      <span className="text-[10px] text-zinc-500 block">Valor Original da Modalidade</span>
                                      <span className="font-mono font-bold text-zinc-700 line-through">
                                        R$ {pricing.originalFee.toFixed(2)}
                                      </span>
                                    </div>
                                    <div>
                                      <span className="text-[10px] text-amber-800 block">
                                        Desconto Recorrente ({pricing.discountPercent}%)
                                      </span>
                                      <span className="font-mono font-bold text-amber-800">
                                        - R$ {pricing.discountAmount.toFixed(2)} / mês
                                      </span>
                                    </div>
                                    <div>
                                      <span className="text-[10px] text-teal-800 font-semibold block">
                                        Mensalidade c/ Desconto (4.2 Receber)
                                      </span>
                                      <span className="font-mono font-extrabold text-sm text-teal-900">
                                        R$ {pricing.discountedFee.toFixed(2)}
                                      </span>
                                    </div>
                                  </div>

                                  <p className="text-[10px] text-teal-900 leading-tight">
                                    <strong>Importante:</strong> Este desconto vale para todas as cobranças futuras em <strong>4.2 Contas a Receber</strong>. Para a comissão do(s) professor(es), o sistema sempre calcula sobre o valor integral da modalidade (<strong>R$ {pricing.originalFee.toFixed(2)}</strong>).
                                  </p>
                                </div>
                              )}
                            </div>
                          );
                        })()}

                        {/* Personalização por Dia: Horários e Professores distintos */}
                        {activeDraft.scheduleSlots.length > 0 && (
                          <div className="p-3 rounded-xl bg-white border border-teal-200/80 space-y-2.5">
                            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-1.5 border-b border-zinc-100">
                              <div>
                                <span className="text-[11px] font-bold text-zinc-900 flex items-center gap-1.5">
                                  <Clock className="w-3.5 h-3.5 text-teal-700" />
                                  <span>Horário e Professor por Dia da Semana</span>
                                </span>
                                <span className="text-[10px] text-zinc-500 block">
                                  Ajuste cada dia individualmente se o aluno fizer aulas em horários ou com professores diferentes
                                </span>
                              </div>
                              <button
                                type="button"
                                onClick={() => applyDraftDefaultToAllDays(updateActiveDraft)}
                                className="px-2.5 py-1 rounded-lg bg-zinc-100 hover:bg-zinc-200 text-zinc-700 font-semibold text-[10px] shrink-0 self-start sm:self-center transition-colors"
                              >
                                Aplicar padrão a todos
                              </button>
                            </div>

                            <div className="space-y-2">
                              {activeDraft.scheduleSlots.map((slot) => {
                                const dayNum = DAY_NAME_TO_NUMBER[slot.day];
                                const slotInstSchedule = getEffectiveScheduleForInstructor(
                                  operatingConfig,
                                  slot.instructorId
                                );
                                const dayCfg = slotInstSchedule.find(d => d.dayOfWeek === dayNum);
                                const dayAvailableSlots =
                                  dayNum !== undefined ? getSlotsForDay(slotInstSchedule, dayNum) : [];
                                const isClosedForSlotInst = dayCfg && !dayCfg.enabled;

                                return (
                                  <div
                                    key={slot.day}
                                    className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center p-2 rounded-lg bg-zinc-50/80 border border-zinc-200/70"
                                  >
                                    <div className="sm:col-span-3 flex items-center justify-between sm:block">
                                      <span className="inline-block px-2 py-0.5 rounded bg-teal-100 text-teal-900 font-bold text-[11px]">
                                        {slot.day}
                                      </span>
                                      {isClosedForSlotInst ? (
                                        <span className="text-[10px] text-amber-700 font-medium block mt-0.5">
                                          Fechado para este prof.
                                        </span>
                                      ) : dayCfg ? (
                                        <span className="text-[10px] text-zinc-400 font-mono block mt-0.5">
                                          {dayCfg.startTime}–{dayCfg.endTime}
                                        </span>
                                      ) : null}
                                    </div>

                                    <div className="sm:col-span-3">
                                      <label className="text-[10px] text-zinc-500 font-medium block mb-0.5">
                                        Horário
                                      </label>
                                      <select
                                        value={slot.time}
                                        onChange={(e) =>
                                          changeDraftSlotTime(updateActiveDraft, slot.day, e.target.value)
                                        }
                                        className="w-full bg-white border border-zinc-200 rounded-lg px-2 py-1.5 text-zinc-900 font-mono text-[11px] focus:outline-none focus:ring-1 focus:ring-teal-600"
                                      >
                                        {dayAvailableSlots.length === 0 ? (
                                          <option value={slot.time || '08:00'}>
                                            {slot.time || '08:00'}
                                          </option>
                                        ) : (
                                          <>
                                            {slot.time && !dayAvailableSlots.includes(slot.time) && (
                                              <option value={slot.time}>{slot.time}</option>
                                            )}
                                            {dayAvailableSlots.map((t) => (
                                              <option key={t} value={t}>{t}</option>
                                            ))}
                                          </>
                                        )}
                                      </select>
                                    </div>

                                    <div className="sm:col-span-6">
                                      <label className="text-[10px] text-zinc-500 font-medium block mb-0.5">
                                        Professor neste dia
                                      </label>
                                      <select
                                        value={slot.instructorId}
                                        onChange={(e) =>
                                          changeDraftSlotInstructor(
                                            updateActiveDraft,
                                            slot.day,
                                            e.target.value
                                          )
                                        }
                                        className="w-full bg-white border border-zinc-200 rounded-lg px-2 py-1.5 text-zinc-900 font-medium text-[11px] focus:outline-none focus:ring-1 focus:ring-teal-600"
                                      >
                                        {instructors.map((inst) => (
                                          <option key={inst.id} value={inst.id}>
                                            {inst.name}
                                            {canViewFinancialInfo ? ` (${inst.commissionPercentage}%)` : ''}
                                          </option>
                                        ))}
                                      </select>
                                    </div>
                                  </div>
                                );
                              })}
                            </div>

                            {(() => {
                              const shares = getEnrollmentInstructorShares({
                                scheduleSlots: activeDraft.scheduleSlots,
                              } as Enrollment);
                              if (shares.length <= 1) return null;
                              const baseFee = getDraftMonthlyFee(activeDraft);
                              return (
                                <div className="p-2.5 rounded-lg bg-purple-50/80 border border-purple-200 space-y-1.5">
                                  <div className="flex items-center justify-between text-[11px] font-bold text-purple-950">
                                    <span>Rateio Automático entre Professores ({shares.length} vinculados)</span>
                                    {canViewFinancialInfo && (
                                      <span className="font-mono text-purple-800">
                                        Base integral: R$ {baseFee.toFixed(2)}
                                      </span>
                                    )}
                                  </div>
                                  <div className="space-y-1">
                                    {shares.map((sh) => {
                                      const instObj = instructors.find(i => i.id === sh.instructorId);
                                      const commPct = instObj?.commissionPercentage ?? 40;
                                      const propFee = Math.round(baseFee * sh.share * 100) / 100;
                                      const propComm = Math.round(((propFee * commPct) / 100) * 100) / 100;
                                      const daysDesc = sh.slots.map(s => `${s.day.slice(0, 3)} ${s.time}`).join(', ');
                                      return (
                                        <div
                                          key={sh.instructorId || sh.instructorName}
                                          className="flex flex-wrap items-center justify-between gap-2 text-[10px] text-purple-900 bg-white/80 px-2 py-1 rounded border border-purple-200/70"
                                        >
                                          <span>
                                            <strong>{sh.instructorName}</strong> · {daysDesc} ({sh.slotCount}/{sh.totalSlots} aulas)
                                          </span>
                                          {canViewFinancialInfo && (
                                            <span className="font-mono font-bold text-purple-950">
                                              {Math.round(sh.share * 100)}% (R$ {propFee.toFixed(2)}) × {commPct}% = R$ {propComm.toFixed(2)}
                                            </span>
                                          )}
                                        </div>
                                      );
                                    })}
                                  </div>
                                </div>
                              );
                            })()}
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })()}
              </div>

              {/* Seção 3: Consentimentos & Termos Contratuais (Perguntas com Sim ou Não) */}
              <div className="space-y-3 pt-3 border-t border-zinc-200">
                <div>
                  <h4 className="font-bold text-zinc-900 flex items-center gap-1.5">
                    <span className="w-4 h-4 rounded-full bg-teal-100 text-teal-800 text-[10px] flex items-center justify-center font-bold">3</span>
                    <span>Termos de Consentimento & Obrigações Contratuais</span>
                  </h4>
                  <p className="text-[11px] text-zinc-500 mt-0.5">
                    Perguntas obrigatórias que constam no contrato padrão com as opções Sim ou Não
                  </p>
                </div>

                {/* Pergunta 1: Utilização de imagem em redes sociais */}
                <div className="p-3.5 rounded-xl border border-zinc-200 bg-zinc-50/80 space-y-2.5">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="space-y-0.5">
                      <label className="text-zinc-900 font-bold block text-xs">
                        Autoriza a utilização da imagem em postagens nas redes sociais? *
                      </label>
                      <p className="text-[11px] text-zinc-500">
                        Divulgação de evolução postural, fotos ou vídeos de treinos no Instagram e redes do Studio
                      </p>
                    </div>

                    {/* Botões Sim / Não */}
                    <div className="flex items-center gap-1.5 bg-white p-1 rounded-xl border border-zinc-200 shrink-0 shadow-2xs">
                      <button
                        type="button"
                        onClick={() => setConsentImageUse(true)}
                        className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg font-semibold text-xs transition-all ${
                          consentImageUse
                            ? 'bg-teal-600 text-white shadow-2xs font-bold'
                            : 'text-zinc-600 hover:text-zinc-900'
                        }`}
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>SIM</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => setConsentImageUse(false)}
                        className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg font-semibold text-xs transition-all ${
                          !consentImageUse
                            ? 'bg-rose-600 text-white shadow-2xs font-bold'
                            : 'text-zinc-600 hover:text-zinc-900'
                        }`}
                      >
                        <X className="w-3.5 h-3.5" />
                        <span>NÃO</span>
                      </button>
                    </div>
                  </div>

                  <div className="text-[10px] bg-white p-2 rounded-lg border border-zinc-100 font-mono text-zinc-600 flex items-center justify-between">
                    <span>No Contrato: {consentImageUse ? '[ X ] SIM   [   ] NÃO' : '[   ] SIM   [ X ] NÃO'}</span>
                    <span className="text-[10px] text-zinc-400">
                      {consentImageUse ? 'Autorizado expressamente' : 'Não autorizado (Imagem preservada)'}
                    </span>
                  </div>
                </div>

                {/* Pergunta 2: Atestado anual de aptidão física */}
                <div className="p-3.5 rounded-xl border border-zinc-200 bg-zinc-50/80 space-y-2.5">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="space-y-0.5">
                      <label className="text-zinc-900 font-bold block text-xs">
                        Ciente de que deve apresentar anualmente atestado de aptidão física? *
                      </label>
                      <p className="text-[11px] text-zinc-500">
                        Obrigatoriedade médico-legal renovável a cada 12 meses para prática segura de Pilates e Fisioterapia
                      </p>
                    </div>

                    {/* Botões Sim / Não */}
                    <div className="flex items-center gap-1.5 bg-white p-1 rounded-xl border border-zinc-200 shrink-0 shadow-2xs">
                      <button
                        type="button"
                        onClick={() => setConsentMedicalCertificate(true)}
                        className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg font-semibold text-xs transition-all ${
                          consentMedicalCertificate
                            ? 'bg-teal-600 text-white shadow-2xs font-bold'
                            : 'text-zinc-600 hover:text-zinc-900'
                        }`}
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>SIM</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => setConsentMedicalCertificate(false)}
                        className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg font-semibold text-xs transition-all ${
                          !consentMedicalCertificate
                            ? 'bg-amber-600 text-white shadow-2xs font-bold'
                            : 'text-zinc-600 hover:text-zinc-900'
                        }`}
                      >
                        <AlertCircle className="w-3.5 h-3.5" />
                        <span>NÃO</span>
                      </button>
                    </div>
                  </div>

                  <div className="text-[10px] bg-white p-2 rounded-lg border border-zinc-100 font-mono text-zinc-600 flex items-center justify-between">
                    <span>No Contrato: {consentMedicalCertificate ? '[ X ] SIM   [   ] NÃO' : '[   ] SIM   [ X ] NÃO'}</span>
                    <span className="text-[10px] text-zinc-400">
                      {consentMedicalCertificate ? 'Ciente da apresentação anual' : 'Pendente de comprovação médica'}
                    </span>
                  </div>
                </div>

              </div>

              {/* Botões do Modal */}
              <div className="pt-3 border-t border-zinc-100 flex items-center justify-between">
                <span className="text-[11px] text-zinc-500">
                  {canViewFinancialInfo
                    ? 'O contrato consolidará todas as matrículas vinculadas.'
                    : 'Os horários de todas as matrículas serão sincronizados com 3. Agenda.'}
                </span>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setIsAddStudentOpen(false);
                    }}
                    className="px-4 py-2 text-zinc-600 hover:bg-zinc-100 rounded-lg font-medium"
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    className="px-5 py-2 bg-teal-600 hover:bg-teal-500 text-white rounded-lg font-semibold transition-colors shadow-2xs"
                  >
                    {editingStudent
                      ? 'Salvar Alterações'
                      : includeTrialClass && !includeEnrollment
                      ? 'Salvar Cadastro & Aula Experimental'
                      : includeTrialClass && includeEnrollment
                      ? 'Salvar Cadastro, Experimental & Matrícula'
                      : includeEnrollment && enrollmentDrafts.length > 1
                      ? `Salvar Cadastro & ${enrollmentDrafts.length} Matrículas`
                      : includeEnrollment
                      ? 'Salvar Cadastro & Matrícula'
                      : 'Salvar Cadastro'}
                  </button>
                </div>
              </div>

            </form>
          </div>
        </div>
      )}

      {/* MODAL: Incluir Nova Matrícula/Modalidade no Mesmo Aluno Existente */}
      {matriculaModalStudent && (() => {
        const existingEnrollments = getStudentEnrollments(matriculaModalStudent);
        const {
          effectiveSchedule: quickEffectiveSchedule,
          info: quickScheduleInfo,
          weekDaysList: quickWeekDays,
        } = getDraftComputedSchedule(quickDraft);
        const quickBaseFee = getDraftMonthlyFee(quickDraft);
        const quickParsedPct = quickDraft.hasRecurringDiscount
          ? Math.min(
              100,
              Math.max(0, parseFloat(quickDraft.recurringDiscountPercent.replace(',', '.')) || 0)
            )
          : 0;
        const quickPricing = computeDiscountedValue(quickBaseFee, quickParsedPct);
        const currentExistingTotal = roundCurrency(
          existingEnrollments.reduce((acc, e) => acc + getEnrollmentDiscountedFee(e), 0)
        );
        const combinedAfterAdd = roundCurrency(currentExistingTotal + quickPricing.discountedFee);

        return (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4 overflow-y-auto">
            <div className="bg-white rounded-2xl border border-zinc-200 shadow-2xl max-w-lg w-full p-6 text-xs animate-in fade-in zoom-in-95 duration-150 my-auto max-h-[92vh] overflow-y-auto">
              <div className="flex items-start justify-between gap-2 mb-3">
                <div>
                  <h3 className="text-base font-bold text-zinc-900">
                    Incluir Matrícula para {matriculaModalStudent.name}
                  </h3>
                  <p className="text-zinc-500 mt-0.5">
                    {existingEnrollments.length > 0
                      ? 'Adicione outra modalidade neste mesmo cadastro somando os recebíveis.'
                      : canViewFinancialInfo
                      ? 'Selecione a modalidade, dias, horários, professores e dia de vencimento'
                      : 'Selecione a modalidade, dias, horários e professores'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setMatriculaModalStudent(null)}
                  className="p-1 rounded-lg text-zinc-400 hover:text-zinc-700"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {existingEnrollments.length > 0 && (
                <div className="mb-3 p-3 rounded-xl bg-indigo-50/70 border border-indigo-200 space-y-1.5">
                  <span className="font-bold text-indigo-950 block">
                    Matrículas já ativas neste cadastro ({existingEnrollments.length}):
                  </span>
                  <div className="space-y-1">
                    {existingEnrollments.map((enr, idx) => (
                      <div
                        key={enr.id || idx}
                        className="flex items-center justify-between gap-2 text-[11px] bg-white/80 px-2.5 py-1.5 rounded-lg border border-indigo-200/70"
                      >
                        <div>
                          <span className="font-semibold text-zinc-900">{enr.modalityName}</span>
                          <span className="text-zinc-500 block text-[10px]">
                            {formatEnrollmentScheduleSummary(enr)} · {formatEnrollmentInstructorsSummary(enr)}
                          </span>
                        </div>
                        {canViewFinancialInfo && (
                          <span className="font-mono font-bold text-teal-800 shrink-0">
                            R$ {getEnrollmentDiscountedFee(enr).toFixed(2)}
                          </span>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div className="space-y-3">
                {/* Flag de Aula Experimental */}
                <div className={`p-3 rounded-xl border transition-colors ${
                  quickDraft.isTrialClass
                    ? 'bg-violet-50 border-violet-300'
                    : 'bg-zinc-50 border-zinc-200'
                }`}>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label className="flex items-center gap-2 cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={quickDraft.isTrialClass}
                        onChange={(e) => toggleDraftTrialMode(setQuickDraft, e.target.checked)}
                        className="w-4 h-4 accent-violet-600 rounded"
                      />
                      <span className="font-bold text-zinc-900 flex items-center gap-1.5">
                        <Sparkles className="w-4 h-4 text-violet-600" />
                        <span>Aula Experimental (Sem custos)</span>
                      </span>
                    </label>
                    <span className={`text-[10px] font-semibold px-2 py-0.5 rounded border ${
                      quickDraft.isTrialClass
                        ? 'bg-violet-600 text-white border-violet-600'
                        : 'bg-white text-zinc-600 border-zinc-200'
                    }`}>
                      {quickDraft.isTrialClass ? 'R$ 0,00' : 'Opcional'}
                    </span>
                  </div>
                </div>

                <div>
                  <label className="text-zinc-700 font-semibold block mb-1">
                    {quickDraft.isTrialClass
                      ? 'Modalidade da Aula Experimental (Opcional)'
                      : 'Nova Modalidade'}
                  </label>
                  <select
                    value={quickDraft.modalityId}
                    onChange={(e) => {
                      const modId = e.target.value;
                      const mod = modalities.find(m => m.id === modId);
                      const availPlans = getAvailableModalityPlanOptions(mod);
                      setQuickDraft(prev => {
                        const keepPlan = availPlans.some((p) => p.key === prev.planPeriod)
                          ? prev.planPeriod
                          : availPlans[0]?.key || 'mensal';
                        const nextFee = prev.isTrialClass ? 0 : getModalityPriceForPlan(mod, keepPlan);
                        return {
                          ...prev,
                          modalityId: modId,
                          daysPerWeek:
                            mod && mod.daysPerWeek > 0 ? mod.daysPerWeek : prev.daysPerWeek,
                          planPeriod: keepPlan,
                          customMonthlyFee: nextFee,
                          customFeeInput: nextFee.toFixed(2),
                        };
                      });
                    }}
                    className="w-full bg-zinc-50 border border-zinc-200 rounded-lg p-2 text-zinc-900"
                  >
                    {quickDraft.isTrialClass && (
                      <option value="">
                        A definir (Aluno ainda não escolheu a modalidade)
                      </option>
                    )}
                    {sortModalities(modalities, 'type_alpha').map(m => (
                      <option key={m.id} value={m.id}>
                        {m.name}
                        {getModalityPlanBadgeSuffix(m)}
                        {quickDraft.isTrialClass
                          ? ' (Aula Experimental · Sem custos)'
                          : canViewFinancialInfo
                          ? ` - R$ ${m.price.toFixed(2)}`
                          : ''}{' '}
                        {!quickDraft.isTrialClass && m.billingType === 'pacote'
                          ? `(Pacote: ${m.packageClasses || 10} aulas)`
                          : ''}
                      </option>
                    ))}
                  </select>
                </div>

                {quickDraft.isTrialClass ? (() => {
                  const quickTrialInstId =
                    quickDraft.trialInstructorId || quickDraft.instructorId || instructors[0]?.id || '';
                  const quickTrialDateVal = quickDraft.trialDate || toLocalIsoDate(new Date());
                  const quickTrialOpts = getTrialScheduleOptions(quickTrialDateVal, quickTrialInstId);
                  const quickEffectiveTrialTime =
                    quickDraft.trialTime || quickTrialOpts.slots[0] || '08:00';

                  return (
                    <div className="p-3.5 rounded-xl bg-violet-50/70 border border-violet-200 space-y-3">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-bold text-violet-950 flex items-center gap-1.5 text-[11px]">
                          <Calendar className="w-3.5 h-3.5 text-violet-600" />
                          <span>Agenda da Aula Experimental ({quickTrialOpts.dayName})</span>
                        </span>
                        <span className="text-[10px] font-bold text-violet-800 bg-white border border-violet-200 px-2 py-0.5 rounded">
                          Sem custos · R$ 0,00
                        </span>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                          <label className="text-zinc-700 font-semibold block mb-1">
                            Data da Aula Experimental *
                          </label>
                          <input
                            type="date"
                            required
                            value={quickTrialDateVal}
                            onChange={(e) => {
                              const nextDate = e.target.value;
                              const nextOpts = getTrialScheduleOptions(nextDate, quickTrialInstId);
                              setQuickDraft((prev) => ({
                                ...prev,
                                trialDate: nextDate,
                                trialTime: nextOpts.slots.includes(prev.trialTime)
                                  ? prev.trialTime
                                  : nextOpts.slots[0] || prev.trialTime || '08:00',
                              }));
                            }}
                            className="w-full bg-white border border-zinc-200 rounded-lg p-2 text-zinc-900 font-mono"
                          />
                        </div>

                        <div>
                          <label className="text-zinc-700 font-semibold block mb-1">
                            Horário *
                          </label>
                          <select
                            value={quickEffectiveTrialTime}
                            onChange={(e) =>
                              setQuickDraft((prev) => ({
                                ...prev,
                                trialTime: e.target.value,
                              }))
                            }
                            className="w-full bg-white border border-zinc-200 rounded-lg p-2 text-zinc-900 font-mono"
                          >
                            {quickEffectiveTrialTime && !quickTrialOpts.slots.includes(quickEffectiveTrialTime) && (
                              <option value={quickEffectiveTrialTime}>{quickEffectiveTrialTime}</option>
                            )}
                            {quickTrialOpts.slots.map((t) => (
                              <option key={t} value={t}>{t}</option>
                            ))}
                          </select>
                          <span className="text-[10px] text-violet-800 block mt-0.5 leading-tight">
                            {quickTrialOpts.windowSummary}
                          </span>
                        </div>
                      </div>

                      <div>
                        <label className="text-zinc-700 font-semibold block mb-1">
                          Professor da Aula Experimental *
                        </label>
                        <select
                          value={quickTrialInstId}
                          onChange={(e) => {
                            const nextInstId = e.target.value;
                            const nextOpts = getTrialScheduleOptions(quickTrialDateVal, nextInstId);
                            setQuickDraft((prev) => ({
                              ...prev,
                              trialInstructorId: nextInstId,
                              trialTime: nextOpts.slots.includes(prev.trialTime)
                                ? prev.trialTime
                                : nextOpts.slots[0] || prev.trialTime || '08:00',
                            }));
                          }}
                          className="w-full bg-white border border-zinc-200 rounded-lg p-2 text-zinc-900 font-medium"
                        >
                          {instructors.map((i) => (
                            <option key={i.id} value={i.id}>
                              {i.name} ({i.councilNumber})
                            </option>
                          ))}
                        </select>
                      </div>

                      <p className="text-[10px] text-violet-900 leading-relaxed">
                        Será agendada pontualmente em <strong>3. Agenda</strong> para <strong>{formatIsoDateBr(quickTrialDateVal)}</strong> às <strong>{quickEffectiveTrialTime}</strong>, sem gerar cobrança financeira.
                      </p>
                    </div>
                  );
                })() : (
                <>
                {/* Plano & Edição de Valor (Modal Rápido + Matrícula) */}
                {(() => {
                  const selectedMod = modalities.find((m) => m.id === quickDraft.modalityId);
                  if (!selectedMod || selectedMod.billingType !== 'mensalidade') return null;
                  const planOptions = getAvailableModalityPlanOptions(
                    selectedMod,
                    quickDraft.planPeriod
                  );
                  const currentPlan = quickDraft.planPeriod || 'mensal';
                  const currentMonths = getPlanPeriodMonths(currentPlan);
                  const currentFee = getDraftMonthlyFee(quickDraft);

                  return (
                    <div className="p-3 rounded-xl bg-teal-50/50 border border-teal-200/80 space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <label className="text-zinc-800 font-bold text-[11px]">
                          Plano Escolhido
                        </label>
                        {canViewFinancialInfo && currentMonths > 1 && (
                          <span className="text-[10px] font-semibold text-teal-800">
                            {currentMonths} meses · Total R$ {(currentFee * currentMonths).toFixed(2)}
                          </span>
                        )}
                      </div>
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                        {planOptions.map((opt) => {
                          const isSelectedPlan = currentPlan === opt.key;
                          const pTheme = getPlanColorTheme(opt.key);
                          return (
                            <button
                              key={opt.key}
                              type="button"
                              onClick={() =>
                                setQuickDraft((prev) => ({
                                  ...prev,
                                  planPeriod: opt.key,
                                  customMonthlyFee: opt.monthlyPrice,
                                  customFeeInput: opt.monthlyPrice.toFixed(2),
                                }))
                              }
                              className={`p-1.5 rounded-lg border text-left transition-all ${
                                isSelectedPlan
                                  ? pTheme.activeButtonClass
                                  : pTheme.inactiveButtonClass
                              }`}
                            >
                              <span className="font-bold text-[10.5px] block">{opt.label}</span>
                              {canViewFinancialInfo && (
                                <span
                                  className={`font-mono text-[9.5px] block ${
                                    isSelectedPlan ? pTheme.subtextOnActiveClass : 'text-zinc-600'
                                  }`}
                                >
                                  R$ {opt.monthlyPrice.toFixed(2)}
                                </span>
                              )}
                            </button>
                          );
                        })}
                      </div>
                      {canViewFinancialInfo && (
                        <div>
                          <label className="text-zinc-700 font-semibold block mb-1 text-[10.5px]">
                            Valor do Plano {getPlanPeriodLabel(currentPlan)} (R$/mês)
                          </label>
                          <input
                            type="number"
                            step="0.01"
                            min="0"
                            value={
                              quickDraft.customFeeInput !== undefined
                                ? quickDraft.customFeeInput
                                : currentFee.toFixed(2)
                            }
                            onChange={(e) => {
                              const raw = e.target.value;
                              const parsed = parseFloat(raw.replace(',', '.'));
                              setQuickDraft((prev) => ({
                                ...prev,
                                customFeeInput: raw,
                                customMonthlyFee:
                                  !Number.isNaN(parsed) && parsed >= 0
                                    ? roundCurrency(parsed)
                                    : 0,
                              }));
                            }}
                            onBlur={() => {
                              const fee = getDraftMonthlyFee(quickDraft);
                              setQuickDraft((prev) => ({
                                ...prev,
                                customMonthlyFee: fee,
                                customFeeInput: fee.toFixed(2),
                              }));
                            }}
                            className="w-full bg-white border border-zinc-200 rounded-lg px-2.5 py-1.5 text-zinc-900 font-mono font-bold focus:outline-none focus:ring-1 focus:ring-teal-600"
                          />
                        </div>
                      )}
                    </div>
                  );
                })()}

                <div>
                  <label className="text-zinc-700 font-semibold block mb-1">Professor Padrão</label>
                  <select
                    value={quickDraft.instructorId}
                    onChange={(e) => changeDraftDefaultInstructor(setQuickDraft, e.target.value)}
                    className="w-full bg-zinc-50 border border-zinc-200 rounded-lg p-2 text-zinc-900"
                  >
                    {instructors.map(i => (
                      <option key={i.id} value={i.id}>
                        {i.name} ({i.councilNumber})
                        {canViewFinancialInfo ? ` - Com.: ${i.commissionPercentage}%` : ''}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="text-zinc-700 font-semibold block mb-1">
                    Dias na Semana ({quickDraft.selectedDays.length} selecionados)
                  </label>
                  <div className="grid grid-cols-3 sm:grid-cols-6 gap-1.5">
                    {quickWeekDays.map((day) => {
                      const isSelected = quickDraft.selectedDays.includes(day);
                      const dayNum = DAY_NAME_TO_NUMBER[day];
                      const dayCfg = quickEffectiveSchedule.find(d => d.dayOfWeek === dayNum);
                      const isDayOpen = dayCfg?.enabled ?? true;
                      return (
                        <button
                          key={day}
                          type="button"
                          disabled={!isDayOpen && !isSelected}
                          onClick={() => toggleDraftDay(quickDraft, setQuickDraft, day)}
                          className={`py-1.5 text-center rounded-lg border font-medium text-[11px] transition-colors ${
                            isSelected
                              ? 'bg-teal-700 text-white border-teal-700 font-bold'
                              : !isDayOpen
                              ? 'bg-zinc-100 border-zinc-200 text-zinc-400 cursor-not-allowed line-through'
                              : 'bg-white border-zinc-200 text-zinc-700 hover:bg-zinc-50'
                          }`}
                        >
                          {day.slice(0, 3)}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className={`grid grid-cols-1 ${canViewFinancialInfo ? 'sm:grid-cols-3' : 'sm:grid-cols-2'} gap-3`}>
                  <div>
                    <label className="text-zinc-700 font-semibold block mb-1">Data de Início *</label>
                    <input
                      type="date"
                      required
                      value={quickDraft.startDate}
                      onChange={(e) => setQuickDraft(prev => ({ ...prev, startDate: e.target.value }))}
                      className="w-full bg-zinc-50 border border-zinc-200 rounded-lg p-2 text-zinc-900 font-mono"
                    />
                    <span className="text-[10px] text-teal-800 block mt-0.5 leading-tight">
                      Corte na agenda
                    </span>
                  </div>
                  <div>
                    <label className="text-zinc-700 font-semibold block mb-1">Horário Padrão</label>
                    <select
                      value={quickDraft.scheduleTime}
                      onChange={(e) => changeDraftDefaultTime(setQuickDraft, e.target.value)}
                      disabled={quickScheduleInfo.slots.length === 0}
                      className="w-full bg-zinc-50 border border-zinc-200 rounded-lg p-2 text-zinc-900 font-mono"
                    >
                      {quickScheduleInfo.slots.length === 0 ? (
                        <option value="">Sem horários ativos</option>
                      ) : (
                        quickScheduleInfo.slots.map(t => (
                          <option key={t} value={t}>{t}</option>
                        ))
                      )}
                    </select>
                    <span className="text-[10px] text-teal-800 block mt-0.5 leading-tight">
                      {quickScheduleInfo.windowSummary}
                    </span>
                  </div>
                  {canViewFinancialInfo && (
                    <div>
                      <label className="text-zinc-700 font-semibold block mb-1">Vencimento (1 a 31)</label>
                      <input
                        type="number"
                        min={1}
                        max={31}
                        value={quickDraft.dueDayInput}
                        onChange={(e) =>
                          setQuickDraft(prev => ({ ...prev, dueDayInput: e.target.value }))
                        }
                        onBlur={() => {
                          const parsed = parseInt(quickDraft.dueDayInput, 10);
                          const clamped =
                            isNaN(parsed) || parsed < 1
                              ? '1'
                              : parsed > 31
                              ? '31'
                              : String(parsed);
                          setQuickDraft(prev => ({ ...prev, dueDayInput: clamped }));
                        }}
                        placeholder="Ex: 10"
                        className="w-full bg-zinc-50 border border-zinc-200 rounded-lg p-2 text-zinc-900 font-mono font-bold"
                      />
                    </div>
                  )}
                </div>

                {canViewFinancialInfo && (
                  <div className="p-3 rounded-xl bg-amber-50/40 border border-amber-200 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <label className="flex items-center gap-2 cursor-pointer select-none">
                        <input
                          type="checkbox"
                          checked={quickDraft.hasRecurringDiscount}
                          onChange={(e) => {
                            const checked = e.target.checked;
                            setQuickDraft((prev) => {
                              const currentVal = parseFloat(
                                prev.recurringDiscountPercent.replace(',', '.')
                              );
                              return {
                                ...prev,
                                hasRecurringDiscount: checked,
                                recurringDiscountPercent:
                                  checked && (isNaN(currentVal) || currentVal <= 0)
                                    ? '5'
                                    : prev.recurringDiscountPercent,
                              };
                            });
                          }}
                          className="w-4 h-4 accent-amber-600 rounded"
                        />
                        <span className="font-bold text-zinc-900">
                          Aplicar Desconto Recorrente (Indicação / Família)
                        </span>
                      </label>
                      <span className="text-[10px] text-amber-800 font-semibold">Padrão 5%</span>
                    </div>

                    {quickDraft.hasRecurringDiscount && (
                      <div className="space-y-2 pt-1.5 border-t border-amber-200/70">
                        <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
                          <div className="sm:col-span-4">
                            <label className="text-[10px] font-semibold text-zinc-700 block mb-0.5">
                              Desconto (%)
                            </label>
                            <input
                              type="number"
                              min={0}
                              max={100}
                              step="0.5"
                              value={quickDraft.recurringDiscountPercent}
                              onChange={(e) =>
                                setQuickDraft(prev => ({
                                  ...prev,
                                  recurringDiscountPercent: e.target.value,
                                }))
                              }
                              className="w-full bg-white border border-amber-300 rounded-lg px-2 py-1.5 font-mono font-bold text-zinc-900"
                            />
                          </div>
                          <div className="sm:col-span-8">
                            <label className="text-[10px] font-semibold text-zinc-700 block mb-0.5">
                              Motivo
                            </label>
                            <input
                              type="text"
                              value={quickDraft.recurringDiscountReason}
                              onChange={(e) =>
                                setQuickDraft(prev => ({
                                  ...prev,
                                  recurringDiscountReason: e.target.value,
                                }))
                              }
                              placeholder="Indicação / Matrícula em Família"
                              className="w-full bg-white border border-zinc-200 rounded-lg px-2 py-1.5 text-zinc-900"
                            />
                          </div>
                        </div>
                        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] bg-white p-2 rounded-lg border border-amber-200/80">
                          <span>
                            Orig.: <strong className="line-through font-mono text-zinc-500">R$ {quickPricing.originalFee.toFixed(2)}</strong>
                          </span>
                          <span>
                            c/ Desconto ({quickPricing.discountPercent}%): <strong className="font-mono text-teal-900">R$ {quickPricing.discountedFee.toFixed(2)}</strong>
                          </span>
                        </div>
                        <p className="text-[10px] text-teal-800">
                          Comissão do professor permanece sobre o valor integral (R$ {quickPricing.originalFee.toFixed(2)}).
                        </p>
                      </div>
                    )}
                  </div>
                )}

                {quickDraft.scheduleSlots.length > 0 && (
                  <div className="p-3 rounded-xl bg-teal-50/40 border border-teal-200/80 space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-bold text-zinc-900">
                        Horário e Professor por Dia
                      </span>
                      <button
                        type="button"
                        onClick={() => applyDraftDefaultToAllDays(setQuickDraft)}
                        className="px-2 py-0.5 rounded bg-white border border-zinc-200 text-zinc-700 font-semibold text-[10px] hover:bg-zinc-100"
                      >
                        Aplicar padrão a todos
                      </button>
                    </div>
                    <div className="space-y-1.5">
                      {quickDraft.scheduleSlots.map((slot) => {
                        const dayNum = DAY_NAME_TO_NUMBER[slot.day];
                        const slotInstSched = getEffectiveScheduleForInstructor(
                          operatingConfig,
                          slot.instructorId
                        );
                        const dayAvailableSlots =
                          dayNum !== undefined ? getSlotsForDay(slotInstSched, dayNum) : [];
                        return (
                          <div key={slot.day} className="grid grid-cols-12 gap-2 items-center bg-white p-1.5 rounded-lg border border-zinc-200">
                            <span className="col-span-3 font-bold text-teal-900 text-[11px]">
                              {slot.day}
                            </span>
                            <select
                              value={slot.time}
                              onChange={(e) =>
                                changeDraftSlotTime(setQuickDraft, slot.day, e.target.value)
                              }
                              className="col-span-3 bg-zinc-50 border border-zinc-200 rounded px-1.5 py-1 font-mono text-[11px]"
                            >
                              {dayAvailableSlots.length === 0 ? (
                                <option value={slot.time || '08:00'}>{slot.time || '08:00'}</option>
                              ) : (
                                <>
                                  {slot.time && !dayAvailableSlots.includes(slot.time) && (
                                    <option value={slot.time}>{slot.time}</option>
                                  )}
                                  {dayAvailableSlots.map((t) => (
                                    <option key={t} value={t}>{t}</option>
                                  ))}
                                </>
                              )}
                            </select>
                            <select
                              value={slot.instructorId}
                              onChange={(e) =>
                                changeDraftSlotInstructor(setQuickDraft, slot.day, e.target.value)
                              }
                              className="col-span-6 bg-zinc-50 border border-zinc-200 rounded px-1.5 py-1 text-[11px] font-medium"
                            >
                              {instructors.map((inst) => (
                                <option key={inst.id} value={inst.id}>
                                  {inst.name}
                                  {canViewFinancialInfo ? ` (${inst.commissionPercentage}%)` : ''}
                                </option>
                              ))}
                            </select>
                          </div>
                        );
                      })}
                    </div>
                    {(() => {
                      const shares = getEnrollmentInstructorShares({
                        scheduleSlots: quickDraft.scheduleSlots,
                      } as Enrollment);
                      if (shares.length <= 1) return null;
                      return (
                        <div className="p-2 rounded-lg bg-purple-50 border border-purple-200 text-[10px] text-purple-900 space-y-1">
                          <strong className="block text-purple-950">
                            Comissão dividida automaticamente entre {shares.length} professores:
                          </strong>
                          {shares.map((sh) => {
                            const instObj = instructors.find(i => i.id === sh.instructorId);
                            const commPct = instObj?.commissionPercentage ?? 40;
                            const propFee = Math.round(quickBaseFee * sh.share * 100) / 100;
                            const propComm = Math.round(((propFee * commPct) / 100) * 100) / 100;
                            return (
                              <div key={sh.instructorId || sh.instructorName} className="flex justify-between">
                                <span>{sh.instructorName} ({sh.slotCount}/{sh.totalSlots} aulas)</span>
                                {canViewFinancialInfo && (
                                  <span className="font-mono font-bold">
                                    {Math.round(sh.share * 100)}% → R$ {propComm.toFixed(2)}
                                  </span>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      );
                    })()}
                  </div>
                )}
                </>
                )}

                {canViewFinancialInfo && existingEnrollments.length > 0 && !quickDraft.isTrialClass && (
                  <div className="p-2.5 rounded-xl bg-teal-50 border border-teal-200 flex items-center justify-between text-[11px]">
                    <span className="font-semibold text-teal-950">
                      Novo total mensal do aluno ({existingEnrollments.length + 1} matrículas):
                    </span>
                    <span className="font-mono font-extrabold text-teal-900 text-sm">
                      R$ {combinedAfterAdd.toFixed(2)}
                    </span>
                  </div>
                )}

                <div className="pt-3 border-t border-zinc-100 flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setMatriculaModalStudent(null)}
                    className="px-4 py-2 text-zinc-600 hover:bg-zinc-100 rounded-lg"
                  >
                    Cancelar
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const newEnrollment = draftToEnrollment(quickDraft);
                      const updated = withSyncedEnrollments(
                        { ...matriculaModalStudent, status: 'ativo' },
                        [...existingEnrollments, newEnrollment]
                      );
                      onUpdateStudent(updated);
                      setMatriculaModalStudent(null);
                    }}
                    className="px-5 py-2 bg-teal-600 hover:bg-teal-500 text-white rounded-lg font-semibold"
                  >
                    {quickDraft.isTrialClass
                      ? 'Agendar Aula Experimental'
                      : existingEnrollments.length > 0
                      ? 'Incluir Nova Matrícula'
                      : 'Concluir Matrícula'}
                  </button>
                </div>
              </div>
            </div>
          </div>
        );
      })()}

      {/* MODAL: PAUSAR MATRÍCULA POR PERÍODO */}
      {pauseModalStudent && (() => {
        const modalEnrollments = getStudentEnrollments(pauseModalStudent);
        const existingPausedCount = modalEnrollments.filter((enr) =>
          hasScheduledOrActivePause(enr, todayIso)
        ).length;

        const applyQuickDuration = (mode: '15d' | '30d' | 'end_month' | 'next_month') => {
          setPauseFormError('');
          if (mode === '15d') {
            const start = pauseStartInput || todayIso;
            setPauseStartInput(start);
            setPauseEndInput(addDaysIso(start, 14));
          } else if (mode === '30d') {
            const start = pauseStartInput || todayIso;
            setPauseStartInput(start);
            setPauseEndInput(addDaysIso(start, 29));
          } else if (mode === 'end_month') {
            const base = pauseStartInput
              ? new Date(pauseStartInput + 'T12:00:00')
              : new Date();
            const lastDay = new Date(base.getFullYear(), base.getMonth() + 1, 0, 12, 0, 0);
            setPauseStartInput(pauseStartInput || todayIso);
            setPauseEndInput(toLocalIsoDate(lastDay));
          } else if (mode === 'next_month') {
            const now = new Date();
            const firstNext = new Date(now.getFullYear(), now.getMonth() + 1, 1, 12, 0, 0);
            const lastNext = new Date(now.getFullYear(), now.getMonth() + 2, 0, 12, 0, 0);
            setPauseStartInput(toLocalIsoDate(firstNext));
            setPauseEndInput(toLocalIsoDate(lastNext));
          }
        };

        return (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4 overflow-y-auto">
            <div className="bg-white rounded-2xl border border-zinc-200 shadow-2xl max-w-lg w-full p-6 my-auto text-xs space-y-4">
              <div className="flex items-start justify-between pb-3 border-b border-zinc-100 gap-3">
                <div className="flex items-center gap-2.5">
                  <div className="w-9 h-9 rounded-xl bg-sky-100 text-sky-800 flex items-center justify-center shrink-0">
                    <PauseCircle className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="text-base font-bold text-zinc-900">
                      Pausar Matrícula por Período
                    </h3>
                    <p className="text-[11px] text-zinc-500">
                      {pauseModalStudent.name}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setPauseModalStudent(null)}
                  className="p-1 rounded-lg text-zinc-400 hover:text-zinc-700"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="p-3 rounded-xl bg-sky-50 border border-sky-200 text-sky-900 text-[11px] leading-relaxed">
                O aluno continuará <strong>Ativo</strong> no cadastro, mas durante o período definido de pausa não aparecerá nas <strong>Agendas</strong> nem nos relatórios de <strong>Contas a Receber, DRE e Comissões</strong>.
              </div>

              <form onSubmit={handleSavePause} className="space-y-4">
                {modalEnrollments.length > 1 ? (
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <label className="text-[11px] font-bold text-zinc-800">
                        Selecione as matrículas a pausar *
                      </label>
                      <button
                        type="button"
                        onClick={() => {
                          if (pauseTargetEnrollmentIds.length === modalEnrollments.length) {
                            setPauseTargetEnrollmentIds([]);
                          } else {
                            setPauseTargetEnrollmentIds(
                              modalEnrollments.map((e) => e.id!).filter(Boolean)
                            );
                          }
                        }}
                        className="text-[11px] font-semibold text-sky-700 hover:underline"
                      >
                        {pauseTargetEnrollmentIds.length === modalEnrollments.length
                          ? 'Desmarcar todas'
                          : 'Selecionar todas'}
                      </button>
                    </div>
                    <div className="space-y-1.5 max-h-40 overflow-y-auto pr-1">
                      {modalEnrollments.map((enr) => {
                        const enrId = enr.id || '';
                        const checked = pauseTargetEnrollmentIds.includes(enrId);
                        const hasPauseEnr = hasScheduledOrActivePause(enr, todayIso);
                        return (
                          <label
                            key={enrId}
                            className={`flex items-center justify-between gap-2 p-2.5 rounded-xl border cursor-pointer transition-colors ${
                              checked
                                ? 'bg-sky-50/70 border-sky-300'
                                : 'bg-zinc-50 border-zinc-200 hover:bg-zinc-100/70'
                            }`}
                          >
                            <div className="flex items-center gap-2 min-w-0">
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={(ev) => {
                                  setPauseTargetEnrollmentIds((prev) =>
                                    ev.target.checked
                                      ? [...prev, enrId]
                                      : prev.filter((id) => id !== enrId)
                                  );
                                }}
                                className="accent-sky-600 w-4 h-4 rounded shrink-0"
                              />
                              <div className="min-w-0">
                                <span className="font-bold text-zinc-900 block truncate">
                                  {enr.modalityName}
                                </span>
                                <span className="text-[10px] text-zinc-500 block truncate">
                                  {formatEnrollmentScheduleSummary(enr)} · Prof. {formatEnrollmentInstructorsSummary(enr)}
                                </span>
                              </div>
                            </div>
                            {hasPauseEnr && (
                              <span className="px-1.5 py-0.5 rounded bg-sky-100 text-sky-800 text-[9.5px] font-bold shrink-0">
                                {formatIsoDateBr(enr.pauseStartDate)} → {formatIsoDateBr(enr.pauseEndDate)}
                              </span>
                            )}
                          </label>
                        );
                      })}
                    </div>
                  </div>
                ) : modalEnrollments[0] ? (
                  <div className="p-2.5 rounded-xl bg-zinc-50 border border-zinc-200 flex items-center justify-between">
                    <div>
                      <span className="text-[10px] font-semibold text-zinc-500 uppercase block">
                        Matrícula Selecionada
                      </span>
                      <span className="font-bold text-zinc-900">
                        {modalEnrollments[0].modalityName}
                      </span>
                      <span className="text-[10.5px] text-zinc-500 block">
                        {formatEnrollmentScheduleSummary(modalEnrollments[0])} · Prof. {formatEnrollmentInstructorsSummary(modalEnrollments[0])}
                      </span>
                    </div>
                  </div>
                ) : null}

                {/* Atalhos rápidos de duração */}
                <div className="space-y-1.5">
                  <span className="text-[11px] font-semibold text-zinc-600 block">
                    Atalhos de período:
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    <button
                      type="button"
                      onClick={() => applyQuickDuration('15d')}
                      className="px-2.5 py-1 rounded-lg bg-zinc-100 hover:bg-sky-100 text-zinc-700 hover:text-sky-900 font-semibold text-[11px] transition-colors"
                    >
                      15 dias
                    </button>
                    <button
                      type="button"
                      onClick={() => applyQuickDuration('30d')}
                      className="px-2.5 py-1 rounded-lg bg-zinc-100 hover:bg-sky-100 text-zinc-700 hover:text-sky-900 font-semibold text-[11px] transition-colors"
                    >
                      30 dias
                    </button>
                    <button
                      type="button"
                      onClick={() => applyQuickDuration('end_month')}
                      className="px-2.5 py-1 rounded-lg bg-zinc-100 hover:bg-sky-100 text-zinc-700 hover:text-sky-900 font-semibold text-[11px] transition-colors"
                    >
                      Até fim deste mês
                    </button>
                    <button
                      type="button"
                      onClick={() => applyQuickDuration('next_month')}
                      className="px-2.5 py-1 rounded-lg bg-zinc-100 hover:bg-sky-100 text-zinc-700 hover:text-sky-900 font-semibold text-[11px] transition-colors"
                    >
                      Próximo mês completo
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="text-[11px] font-bold text-zinc-700 block mb-1">
                      Início da Pausa *
                    </label>
                    <input
                      type="date"
                      required
                      value={pauseStartInput}
                      onChange={(ev) => {
                        setPauseStartInput(ev.target.value);
                        setPauseFormError('');
                      }}
                      className="w-full bg-zinc-50 border border-zinc-200 rounded-xl px-3 py-2 font-mono text-zinc-900 focus:bg-white focus:outline-none focus:ring-1 focus:ring-sky-600"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] font-bold text-zinc-700 block mb-1">
                      Término da Pausa *
                    </label>
                    <input
                      type="date"
                      required
                      min={pauseStartInput || undefined}
                      value={pauseEndInput}
                      onChange={(ev) => {
                        setPauseEndInput(ev.target.value);
                        setPauseFormError('');
                      }}
                      className="w-full bg-zinc-50 border border-zinc-200 rounded-xl px-3 py-2 font-mono text-zinc-900 focus:bg-white focus:outline-none focus:ring-1 focus:ring-sky-600"
                    />
                  </div>
                </div>

                <div>
                  <label className="text-[11px] font-semibold text-zinc-700 block mb-1">
                    Motivo da Pausa (opcional)
                  </label>
                  <input
                    type="text"
                    value={pauseReasonInput}
                    onChange={(ev) => setPauseReasonInput(ev.target.value)}
                    placeholder="Ex: Viagem, Férias, Recuperação médica..."
                    className="w-full bg-zinc-50 border border-zinc-200 rounded-xl px-3 py-2 text-zinc-900 focus:bg-white focus:outline-none focus:ring-1 focus:ring-sky-600"
                  />
                </div>

                {pauseFormError && (
                  <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 font-semibold text-[11px]">
                    {pauseFormError}
                  </div>
                )}

                <div className="pt-3 border-t border-zinc-100 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    {existingPausedCount > 0 && (
                      <button
                        type="button"
                        onClick={() => handleResumeEnrollments(false)}
                        className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-emerald-300 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 font-semibold transition-colors"
                      >
                        <PlayCircle className="w-4 h-4 text-emerald-700" />
                        <span>Retomar Matrícula</span>
                      </button>
                    )}
                  </div>

                  <div className="flex items-center gap-2 ml-auto">
                    <button
                      type="button"
                      onClick={() => setPauseModalStudent(null)}
                      className="px-4 py-2 text-zinc-600 hover:bg-zinc-100 rounded-xl font-medium"
                    >
                      Cancelar
                    </button>
                    <button
                      type="submit"
                      className="inline-flex items-center gap-1.5 px-5 py-2 bg-sky-700 hover:bg-sky-600 text-white rounded-xl font-semibold shadow-2xs transition-colors"
                    >
                      <PauseCircle className="w-4 h-4" />
                      <span>Confirmar Pausa</span>
                    </button>
                  </div>
                </div>
              </form>
            </div>
          </div>
        );
      })()}

      {/* MODAL: EMISSÃO DE CONTRATO (Requested by user) */}
      {studentToContract && (
        <ContratoModal
          student={studentToContract}
          companyData={companyData}
          onClose={() => setStudentToContract(null)}
        />
      )}

    </div>
  );
};
