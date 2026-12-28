import React, { useMemo, useState } from 'react';
import { 
  Calendar as CalendarIcon, 
  ChevronLeft, 
  ChevronRight, 
  Clock, 
  User, 
  Users, 
  CheckCircle2, 
  XCircle, 
  AlertCircle, 
  Plus, 
  Settings, 
  Filter, 
  Sparkles,
  ArrowRight,
  RefreshCw,
  UserPlus,
  Trash2,
  CalendarDays,
  CalendarRange,
  Lock,
  Palette,
  FileText,
  X,
  Activity
} from 'lucide-react';
import { 
  AgendaViewMode, 
  AgendaClassSession, 
  ClassStudentSlot, 
  Instructor, 
  Student, 
  Modality, 
  StudioOperatingConfig, 
  AttendanceStatus,
  UserAccount 
} from '../../types/studio';
import { AjusteHorariosModal } from './AjusteHorariosModal';
import { RemarcarHorarioModal } from './RemarcarHorarioModal';
import { AddStudentToSlotModal } from './AddStudentToSlotModal';
import {
  getEffectiveScheduleForInstructor,
  getSlotsForDay,
  getAllEnabledSlotsForWeek
} from '../../utils/scheduleSlots';
import { getEnrollmentSlots } from '../../utils/enrollmentSchedule';
import { getStudentEnrollments } from '../../utils/studentEnrollments';
import {
  enrollmentMatchesDayOfWeek,
  getProjectedSessionFor,
  getProjectedSessionsForDate,
  toLocalIsoDate
} from '../../utils/agendaProjection';
import { formatIsoDateBr, isEnrollmentPausedOnDate } from '../../utils/billingStatus';
import { CreateEvolutionInput } from '../../utils/studentEvolutions';
import {
  canViewMultipleAgendas,
  canViewRevenueAmounts,
  filterStudentsForUser,
  resolveUserInstructor
} from '../../utils/permissions';
import {
  buildAgendaLegendIndex,
  LegendColorTheme,
  resolveSlotLegendInfo,
} from '../../utils/agendaModalityLegend';

interface AgendaViewProps {
  sessions: AgendaClassSession[];
  instructors: Instructor[];
  students: Student[];
  modalities: Modality[];
  operatingConfig: StudioOperatingConfig;
  currentUser?: UserAccount | null;
  onUpdateSessions: (
    newSessions: AgendaClassSession[],
    changedSessions?: AgendaClassSession[]
  ) => void;
  onUpdateOperatingConfig: (newConfig: StudioOperatingConfig) => void;
  onSelectStudentDetail: (student: Student) => void;
  onAddStudentEvolution?: (studentId: string, evolution: CreateEvolutionInput) => void;
}

export const AgendaView: React.FC<AgendaViewProps> = ({
  sessions,
  instructors,
  students,
  modalities,
  operatingConfig,
  currentUser,
  onUpdateSessions,
  onUpdateOperatingConfig,
  onSelectStudentDetail,
  onAddStudentEvolution,
}) => {
  // Current view mode: 'dia', 'semana', 'mes' (Requested by Francis)
  const [viewMode, setViewMode] = useState<AgendaViewMode>('dia');

  // Selected date ISO (YYYY-MM-DD, local timezone)
  const todayIso = toLocalIsoDate(new Date());
  const [selectedDate, setSelectedDate] = useState<string>(todayIso);

  // Escopo de agenda do usuário (múltiplas agendas vs apenas própria agenda)
  const allowMultipleAgendas = !currentUser || canViewMultipleAgendas(currentUser);
  const canViewRevenue = !currentUser || canViewRevenueAmounts(currentUser);
  const ownInstructor = currentUser ? resolveUserInstructor(currentUser, instructors) : null;

  // Filter by instructor ('all' or specific instructorId) (Requested by Francis)
  const [instructorFilter, setInstructorFilter] = useState<string>('all');
  // Filter by legend title key ('all' or `${billingType}::${normBaseTitle}`)
  const [selectedLegendKey, setSelectedLegendKey] = useState<string>('all');

  // Modals state
  const [isAjusteHorariosOpen, setIsAjusteHorariosOpen] = useState(false);
  const [rescheduleData, setRescheduleData] = useState<{
    slot: ClassStudentSlot;
    session: AgendaClassSession;
  } | null>(null);
  const [addStudentSession, setAddStudentSession] = useState<AgendaClassSession | null>(null);
  const [absenceMenuSlotId, setAbsenceMenuSlotId] = useState<string | null>(null);
  const [presenceModalData, setPresenceModalData] = useState<{
    session: AgendaClassSession;
    slot: ClassStudentSlot;
    wantObservation: boolean;
    observationText: string;
    error: string;
  } | null>(null);
  const [agendaNotice, setAgendaNotice] = useState<{
    type: 'success' | 'error';
    message: string;
    targetDate?: string;
    targetInstructorId?: string;
  } | null>(null);

  const studentById = useMemo(
    () => new Map(students.map(s => [s.id, s])),
    [students]
  );

  const legendIndex = useMemo(
    () => buildAgendaLegendIndex(modalities),
    [modalities]
  );

  const getSlotLegendInfo = (slot: ClassStudentSlot, session?: AgendaClassSession) =>
    resolveSlotLegendInfo({
      slot,
      session,
      studentById,
      modalities,
      legendIndex,
    });

  const slotMatchesLegendFilter = (slot: ClassStudentSlot, session?: AgendaClassSession) => {
    if (selectedLegendKey === 'all') return true;
    return getSlotLegendInfo(slot, session).legendKey === selectedLegendKey;
  };

  // Time navigation helpers
  const handlePrev = () => {
    const d = new Date(selectedDate + 'T12:00:00');
    if (viewMode === 'dia') {
      d.setDate(d.getDate() - 1);
    } else if (viewMode === 'semana') {
      d.setDate(d.getDate() - 7);
    } else {
      d.setMonth(d.getMonth() - 1);
    }
    setSelectedDate(toLocalIsoDate(d));
  };

  const handleNext = () => {
    const d = new Date(selectedDate + 'T12:00:00');
    if (viewMode === 'dia') {
      d.setDate(d.getDate() + 1);
    } else if (viewMode === 'semana') {
      d.setDate(d.getDate() + 7);
    } else {
      d.setMonth(d.getMonth() + 1);
    }
    setSelectedDate(toLocalIsoDate(d));
  };

  const handleToday = () => {
    setSelectedDate(todayIso);
  };

  // Date titles
  const formattedDayTitle = new Intl.DateTimeFormat('pt-BR', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric'
  }).format(new Date(selectedDate + 'T12:00:00'));

  const formattedMonthTitle = new Intl.DateTimeFormat('pt-BR', {
    month: 'long',
    year: 'numeric'
  }).format(new Date(selectedDate + 'T12:00:00'));

  // Get start of the week (Monday) and end of the week (Saturday)
  const getWeekDates = (dateStr: string) => {
    const current = new Date(dateStr + 'T12:00:00');
    const day = current.getDay(); // 0 = Sun, 1 = Mon ...
    const diffToMonday = day === 0 ? -6 : 1 - day;
    const monday = new Date(current);
    monday.setDate(current.getDate() + diffToMonday);

    const weekDays: { date: string; name: string; dayNum: number }[] = [];
    for (let i = 0; i < 6; i++) { // Mon to Sat
      const nextD = new Date(monday);
      nextD.setDate(monday.getDate() + i);
      const iso = toLocalIsoDate(nextD);
      const names = ['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
      weekDays.push({
        date: iso,
        name: names[i],
        dayNum: nextD.getDate()
      });
    }
    return weekDays;
  };

  const weekDates = getWeekDates(selectedDate);
  const selectedDayOfWeek = new Date(selectedDate + 'T12:00:00').getDay();

  const activeInstructors = instructors.filter(i => i.status === 'Ativo');
  const permittedInstructors = allowMultipleAgendas
    ? activeInstructors
    : ownInstructor && ownInstructor.status === 'Ativo'
    ? [ownInstructor]
    : [];

  const effectiveInstructorFilter = allowMultipleAgendas
    ? instructorFilter
    : ownInstructor?.id || '__restricted__';

  const displayedInstructors = allowMultipleAgendas
    ? (instructorFilter === 'all'
        ? permittedInstructors
        : permittedInstructors.filter(i => i.id === instructorFilter))
    : permittedInstructors;

  const scopedStudents = allowMultipleAgendas
    ? students
    : filterStudentsForUser(students, currentUser, instructors);

  const scopedSessions = allowMultipleAgendas
    ? sessions
    : sessions.filter(s => ownInstructor && s.instructorId === ownInstructor.id);

  // Horários dinâmicos para a grade semanal baseados em operatingConfig + matrículas projetadas
  const weeklyTimeSlots = (() => {
    const configured = getAllEnabledSlotsForWeek(operatingConfig, effectiveInstructorFilter);
    const weekDateSet = new Set(weekDates.map(d => d.date));
    const sessionTimes = scopedSessions
      .filter(s => weekDateSet.has(s.date) && s.students.length > 0 && (effectiveInstructorFilter === 'all' || s.instructorId === effectiveInstructorFilter))
      .map(s => s.time);
    const enrolledTimes = scopedStudents
      .filter(st => st.status === 'ativo')
      .flatMap(st =>
        getStudentEnrollments(st).flatMap(enr => {
          if (enr.isTrialClass) {
            if (!enr.trialDate || !weekDateSet.has(enr.trialDate)) return [];
            const tInstId = enr.trialInstructorId || enr.instructorId;
            if (effectiveInstructorFilter !== 'all' && tInstId !== effectiveInstructorFilter) {
              return [];
            }
            if (isEnrollmentPausedOnDate(enr, enr.trialDate)) return [];
            return [enr.trialTime || enr.scheduleTime];
          }
          return getEnrollmentSlots(enr)
            .filter(sl => {
              if (effectiveInstructorFilter !== 'all' && sl.instructorId !== effectiveInstructorFilter) {
                return false;
              }
              const matchingWeekDays = weekDates.filter(wd =>
                enrollmentMatchesDayOfWeek([sl.day], new Date(wd.date + 'T12:00:00').getDay())
              );
              if (matchingWeekDays.length === 0) return true;
              return matchingWeekDays.some(wd => !isEnrollmentPausedOnDate(enr, wd.date));
            })
            .map(sl => sl.time);
        })
      );
    return Array.from(new Set([...configured, ...sessionTimes, ...enrolledTimes])).sort();
  })();

  // Helper to get saved + projected session
  const getSessionFor = (date: string, time: string, instructorId: string): AgendaClassSession => {
    const inst = instructors.find(i => i.id === instructorId) || instructors[0];
    if (!inst) {
      return {
        id: `sess-${date}-${time.replace(':', '')}-${instructorId}`,
        date,
        time,
        instructorId,
        instructorName: 'Professor',
        modalityName: 'Pilates em Aparelhos',
        maxCapacity: operatingConfig.defaultCapacity || 4,
        students: []
      };
    }
    return getProjectedSessionFor({
      date,
      time,
      instructor: inst,
      sessions,
      students,
      operatingConfig,
    });
  };

  // Helper: upsert a session cleanly in sessions array
  const upsertSession = (currentSessions: AgendaClassSession[], nextSession: AgendaClassSession): AgendaClassSession[] => {
    const exists = currentSessions.some(s => s.id === nextSession.id);
    if (exists) {
      return currentSessions.map(s => (s.id === nextSession.id ? nextSession : s));
    }
    return [...currentSessions, nextSession];
  };

  // Presence and Absence flag handlers (materializes projected session if needed & saves only changed session)
  const handleUpdateAttendance = (
    baseSession: AgendaClassSession,
    slotId: string,
    newStatus: AttendanceStatus,
    notes?: string,
    attendanceObservation?: string
  ) => {
    const freshBase = getSessionFor(baseSession.date, baseSession.time, baseSession.instructorId);
    const sessionSource = freshBase.students.some(s => s.id === slotId) ? freshBase : baseSession;

    const updatedSession: AgendaClassSession = {
      ...sessionSource,
      students: sessionSource.students.map(slot => {
        if (slot.id === slotId) {
          return {
            ...slot,
            attendanceStatus: newStatus,
            notes: notes !== undefined ? notes : slot.notes,
            ...(attendanceObservation !== undefined
              ? { attendanceObservation }
              : {}),
          };
        }
        return slot;
      })
    };

    onUpdateSessions(upsertSession(sessions, updatedSession), [updatedSession]);
    setAbsenceMenuSlotId(null);
    const statusLabel =
      newStatus === 'presente'
        ? 'Presença registrada'
        : newStatus === 'falta_com_aviso'
        ? 'Falta com aviso prévio registrada (reposição liberada)'
        : newStatus === 'falta_sem_aviso'
        ? 'Falta sem aviso prévio registrada'
        : 'Status atualizado';
    setAgendaNotice({
      type: 'success',
      message: `${statusLabel} (${formatIsoDateBr(updatedSession.date)} às ${updatedSession.time}).`,
    });
  };

  // Add student to session (preserves exact time, date and instructor of clicked slot & saves only changed session)
  const handleAddStudentToSlot = (sessionId: string, newSlot: ClassStudentSlot) => {
    const baseSession =
      (addStudentSession && addStudentSession.id === sessionId ? addStudentSession : undefined) ||
      sessions.find(s => s.id === sessionId);

    if (baseSession) {
      const freshTarget = getSessionFor(baseSession.date, baseSession.time, baseSession.instructorId);
      const nextRemoved = (freshTarget.removedStudentIds || []).filter(id => id !== newSlot.studentId);
      const alreadyExists = freshTarget.students.some(s => s.id === newSlot.id);
      const updatedSession: AgendaClassSession = {
        ...freshTarget,
        students: alreadyExists ? freshTarget.students : [...freshTarget.students, newSlot],
      };
      if (nextRemoved.length > 0) {
        updatedSession.removedStudentIds = nextRemoved;
      } else {
        delete updatedSession.removedStudentIds;
      }
      onUpdateSessions(upsertSession(sessions, updatedSession), [updatedSession]);
      setAgendaNotice({
        type: 'success',
        message: `${newSlot.studentName} incluído(a) em ${formatIsoDateBr(updatedSession.date)} às ${updatedSession.time}.`,
      });
      return;
    }

    const fallbackDate = addStudentSession?.date || selectedDate;
    const fallbackTime = addStudentSession?.time || '08:00';
    const fallbackInstId = addStudentSession?.instructorId || instructors[0]?.id || '';
    const fallbackInst = instructors.find(i => i.id === fallbackInstId) || instructors[0];
    if (!fallbackInst) return;
    const newSession: AgendaClassSession = {
      id: sessionId,
      date: fallbackDate,
      time: fallbackTime,
      instructorId: fallbackInst.id,
      instructorName: fallbackInst.name,
      modalityName: 'Pilates em Aparelhos',
      maxCapacity: operatingConfig.defaultCapacity || 4,
      students: [newSlot]
    };
    onUpdateSessions(upsertSession(sessions, newSession), [newSession]);
  };

  // Remove student from slot (tracks removedStudentIds so recurring projection stays removed for this date)
  const handleRemoveStudentFromSlot = (baseSession: AgendaClassSession, slot: ClassStudentSlot) => {
    if (!confirm('Deseja remover este aluno apenas deste horário?')) return;
    const nextRemoved = Array.from(new Set([...(baseSession.removedStudentIds || []), slot.studentId]));
    const updatedSession: AgendaClassSession = {
      ...baseSession,
      students: baseSession.students.filter(sl => sl.id !== slot.id),
      removedStudentIds: nextRemoved,
    };
    onUpdateSessions(upsertSession(sessions, updatedSession), [updatedSession]);
  };

  // Confirm Rescheduling (Remarcação de aula com aviso prévio)
  const handleConfirmReschedule = (
    sourceSessionId: string,
    slotId: string,
    targetDate: string,
    targetTime: string,
    targetInstructorId: string,
    additionalCommission: number
  ) => {
    const sourceSessBase =
      (rescheduleData?.session.id === sourceSessionId ? rescheduleData.session : undefined) ||
      sessions.find(s => s.id === sourceSessionId);
    const studentToMove = sourceSessBase?.students.find(sl => sl.id === slotId);

    if (!sourceSessBase || !studentToMove) {
      setAgendaNotice({
        type: 'error',
        message: 'Não foi possível localizar a aula original para remarcar. Recarregue a agenda e tente novamente.',
      });
      return;
    }

    const targetInst = instructors.find(i => i.id === targetInstructorId);
    if (!targetInst) {
      setAgendaNotice({
        type: 'error',
        message: 'Professor de destino não encontrado. Verifique o cadastro do professor.',
      });
      return;
    }

    const originalInst = instructors.find(i => i.id === sourceSessBase.instructorId);

    // Reprojeta a origem mais recente antes de marcar como remarcado
    const freshSource = originalInst
      ? getProjectedSessionFor({
          date: sourceSessBase.date,
          time: sourceSessBase.time,
          instructor: originalInst,
          sessions,
          students,
          operatingConfig,
        })
      : sourceSessBase;
    const sourceSess = freshSource.students.some(sl => sl.id === slotId) ? freshSource : sourceSessBase;

    // Create the replacement slot for the target session (ID único contra clique duplo)
    const isDifferentTeacher = targetInstructorId !== sourceSess.instructorId;
    const uniqueSuffix = Math.random().toString(36).slice(2, 6);
    const replacementSlot: ClassStudentSlot = {
      id: `slot-rep-${Date.now()}-${uniqueSuffix}`,
      studentId: studentToMove.studentId,
      studentName: studentToMove.studentName,
      studentPhone: studentToMove.studentPhone,
      ...(studentToMove.studentPhoto ? { studentPhoto: studentToMove.studentPhoto } : {}),
      ...(studentToMove.enrollmentId ? { enrollmentId: studentToMove.enrollmentId } : {}),
      ...(studentToMove.modalityId ? { modalityId: studentToMove.modalityId } : {}),
      ...(studentToMove.modalityName ? { modalityName: studentToMove.modalityName } : {}),
      attendanceStatus: 'agendado',
      isReplacement: true,
      originalInstructorId: sourceSess.instructorId,
      originalInstructorName: originalInst?.name || sourceSess.instructorName,
      additionalCommissionPaid: additionalCommission,
      notes: `Reposição de aula perdida em ${formatIsoDateBr(sourceSess.date)} às ${sourceSess.time}.${isDifferentTeacher ? ` Substituto: + R$ ${additionalCommission.toFixed(2)} / Desc. origem: - R$ ${additionalCommission.toFixed(2)}` : ''}`
    };

    const updatedSourceSession: AgendaClassSession = {
      ...sourceSess,
      students: sourceSess.students.map(sl =>
        sl.id === slotId
          ? {
              ...sl,
              attendanceStatus: 'remarcado',
              rescheduledToDate: targetDate,
              rescheduledToTime: targetTime,
              rescheduledToInstructorId: targetInstructorId,
              rescheduledToInstructorName: targetInst.name,
            }
          : sl
      )
    };

    let nextSessions = upsertSession(sessions, updatedSourceSession);

    // Projeta o destino usando nextSessions (evita perder o status 'remarcado' se for mesmo horário/data/professor)
    const projectedTarget = getProjectedSessionFor({
      date: targetDate,
      time: targetTime,
      instructor: targetInst,
      sessions: nextSessions,
      students,
      operatingConfig,
    });

    const nextTargetRemoved = (projectedTarget.removedStudentIds || []).filter(
      id => id !== studentToMove.studentId
    );
    const updatedTargetSession: AgendaClassSession = {
      ...projectedTarget,
      students: [...projectedTarget.students, replacementSlot],
    };
    if (nextTargetRemoved.length > 0) {
      updatedTargetSession.removedStudentIds = nextTargetRemoved;
    } else {
      delete updatedTargetSession.removedStudentIds;
    }

    nextSessions = upsertSession(nextSessions, updatedTargetSession);

    const changedOnly =
      updatedSourceSession.id === updatedTargetSession.id
        ? [updatedTargetSession]
        : [updatedSourceSession, updatedTargetSession];

    onUpdateSessions(nextSessions, changedOnly);
    setAgendaNotice({
      type: 'success',
      message: `Aula de reposição remarcada para ${formatIsoDateBr(targetDate)} às ${targetTime} com ${targetInst.name}.`,
      targetDate,
      targetInstructorId,
    });
  };

  // Instructors already resolved above for weeklyTimeSlots

  return (
    <div className="space-y-6">
      
      {/* Header Bar */}
      <div className="bg-white rounded-2xl border border-zinc-200 p-5 shadow-2xs flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-xs font-semibold text-teal-700 mb-1">
            <CalendarIcon className="w-4 h-4" />
            <span>3. Agenda & Atendimentos</span>
          </div>
          <h2 className="text-xl font-bold text-zinc-900">
            Agenda do Studio Ana Paula Rodrigues
          </h2>
          <p className="text-xs text-zinc-500">
            Controle de presenças, faltas com/sem aviso prévio, reposições e turmas com capacidade livre por horário
          </p>
        </div>

        {/* Action Button: Ajuste de Horário de Atendimento (Requested by Francis) */}
        <div className="flex items-center gap-2.5 flex-wrap">
          <button
            onClick={() => setIsAjusteHorariosOpen(true)}
            className="flex items-center gap-2 px-3.5 py-2 rounded-xl bg-zinc-950 hover:bg-zinc-800 text-white font-semibold text-xs transition-colors shadow-2xs"
            title="Ajustar horários de funcionamento do Studio e por professor"
          >
            <Clock className="w-4 h-4 text-teal-400" />
            <span>Ajustar Horário de Atendimento</span>
          </button>
        </div>
      </div>

      {/* Feedback inline (substitui alert() bloqueante no mobile) */}
      {agendaNotice && (
        <div
          className={`rounded-2xl border px-4 py-3 text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 shadow-2xs ${
            agendaNotice.type === 'error'
              ? 'bg-rose-50 border-rose-200 text-rose-900'
              : 'bg-emerald-50 border-emerald-200 text-emerald-950'
          }`}
        >
          <div className="flex items-center gap-2 font-semibold">
            {agendaNotice.type === 'error' ? (
              <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
            ) : (
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            )}
            <span>{agendaNotice.message}</span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {agendaNotice.targetDate &&
              (allowMultipleAgendas ||
                !agendaNotice.targetInstructorId ||
                agendaNotice.targetInstructorId === ownInstructor?.id) && (
                <button
                  type="button"
                  onClick={() => {
                    if (agendaNotice.targetDate) setSelectedDate(agendaNotice.targetDate);
                    if (allowMultipleAgendas && agendaNotice.targetInstructorId) {
                      setInstructorFilter(agendaNotice.targetInstructorId);
                    }
                    setViewMode('dia');
                    setAgendaNotice(null);
                  }}
                  className="px-3 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-600 text-white font-semibold text-[11px] transition-colors"
                >
                  Ver na agenda →
                </button>
              )}
            <button
              type="button"
              onClick={() => setAgendaNotice(null)}
              aria-label="Fechar aviso"
              className="p-1 rounded-lg hover:bg-black/5 text-current"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Control Bar: View Types (Dia, Semana, Mês), Instructor Selector & Date Navigator */}
      <div className="bg-white rounded-2xl border border-zinc-200 p-4 shadow-2xs flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3 text-xs">
        
        {/* 1. SELETOR DE 3 TIPOS DE AGENDA (Dia, Semana, Mês - Requested by Francis) */}
        <div className="flex items-center gap-1 bg-zinc-100 p-1 rounded-xl shrink-0">
          <button
            onClick={() => setViewMode('dia')}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg font-bold transition-all ${
              viewMode === 'dia'
                ? 'bg-white text-zinc-900 shadow-2xs'
                : 'text-zinc-600 hover:text-zinc-900'
            }`}
          >
            <Clock className="w-3.5 h-3.5 text-teal-600" />
            <span>Por Dia</span>
          </button>

          <button
            onClick={() => setViewMode('semana')}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg font-bold transition-all ${
              viewMode === 'semana'
                ? 'bg-white text-zinc-900 shadow-2xs'
                : 'text-zinc-600 hover:text-zinc-900'
            }`}
          >
            <CalendarDays className="w-3.5 h-3.5 text-teal-600" />
            <span>Por Semana</span>
          </button>

          <button
            onClick={() => setViewMode('mes')}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg font-bold transition-all ${
              viewMode === 'mes'
                ? 'bg-white text-zinc-900 shadow-2xs'
                : 'text-zinc-600 hover:text-zinc-900'
            }`}
          >
            <CalendarRange className="w-3.5 h-3.5 text-teal-600" />
            <span>Por Mês</span>
          </button>
        </div>

        {/* 2. BOTÃO SELECIONÁVEL DE AGENDA POR PROFESSOR (Restrito quando não possui Múltiplas Agendas) */}
        <div className="flex items-center gap-1.5 shrink-0">
          <User className="w-4 h-4 text-zinc-400" />
          <span className="font-semibold text-zinc-700 hidden sm:inline">Professor:</span>
          {allowMultipleAgendas ? (
            <select
              value={instructorFilter}
              onChange={(e) => setInstructorFilter(e.target.value)}
              className="bg-zinc-50 border border-zinc-200 rounded-xl px-3 py-1.5 font-bold text-zinc-800 text-xs focus:bg-white focus:outline-none focus:ring-1 focus:ring-teal-600"
            >
              <option value="all">Todos os Professores ({permittedInstructors.length})</option>
              {permittedInstructors.map((inst) => (
                <option key={inst.id} value={inst.id}>
                  {inst.name} ({inst.councilNumber})
                </option>
              ))}
            </select>
          ) : (
            <div className="inline-flex items-center gap-1.5 bg-amber-50 border border-amber-200 text-amber-900 rounded-xl px-3 py-1.5 font-bold text-xs">
              <Lock className="w-3.5 h-3.5 text-amber-700" />
              <span>
                {ownInstructor ? `${ownInstructor.name} (Apenas sua agenda)` : 'Agenda restrita (sem vínculo)'}
              </span>
            </div>
          )}
        </div>

        {/* 3. DATE NAVIGATOR */}
        <div className="flex items-center justify-between sm:justify-end gap-2">
          <div className="flex items-center gap-1">
            <button
              onClick={handlePrev}
              className="p-1.5 rounded-lg border border-zinc-200 hover:bg-zinc-50 text-zinc-700 transition-colors"
              title="Anterior"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>

            <button
              onClick={handleToday}
              className="px-2.5 py-1 font-semibold rounded-lg bg-zinc-100 hover:bg-zinc-200 text-zinc-800 text-xs transition-colors"
            >
              Hoje
            </button>

            <button
              onClick={handleNext}
              className="p-1.5 rounded-lg border border-zinc-200 hover:bg-zinc-50 text-zinc-700 transition-colors"
              title="Próximo"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>

          <div className="font-bold text-zinc-900 capitalize text-xs sm:text-sm pl-1 truncate">
            {viewMode === 'mes' ? formattedMonthTitle : formattedDayTitle}
          </div>
        </div>

      </div>

      {/* Legenda por Título e Separação por Blocos de Modalidades */}
      {legendIndex.blocks.length > 0 && (
        <div className="bg-white rounded-2xl border border-zinc-200 px-4 py-3 shadow-2xs space-y-2.5 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Palette className="w-3.5 h-3.5 text-teal-700 shrink-0" />
              <span className="font-bold text-zinc-900 text-[11px] uppercase tracking-wider">
                Legenda de Serviços na Agenda (Por Bloco e Título)
              </span>
            </div>
            <div className="flex items-center gap-2">
              {selectedLegendKey !== 'all' && (
                <button
                  type="button"
                  onClick={() => setSelectedLegendKey('all')}
                  className="px-2 py-0.5 rounded-md bg-zinc-900 text-white text-[10px] font-semibold hover:bg-zinc-700 transition-colors"
                >
                  Mostrar todos
                </button>
              )}
              <span className="text-[10px] text-zinc-500">
                Clique em um título para destacar na agenda
              </span>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-2.5">
            {legendIndex.blocks.map((block) => {
              const blockHeaderClass =
                block.type === 'mensalidade'
                  ? 'text-teal-800 bg-teal-50/70 border-teal-200'
                  : block.type === 'pacote'
                  ? 'text-blue-800 bg-blue-50/70 border-blue-200'
                  : block.type === 'aula_avulsa'
                  ? 'text-amber-800 bg-amber-50/70 border-amber-200'
                  : 'text-purple-800 bg-purple-50/70 border-purple-200';

              return (
                <div
                  key={block.type}
                  className="p-2.5 rounded-xl bg-zinc-50/70 border border-zinc-200/80 space-y-2"
                >
                  <div className="flex items-center justify-between gap-1.5">
                    <span
                      className={`px-2 py-0.5 rounded-md border text-[10px] font-bold uppercase tracking-wider ${blockHeaderClass}`}
                    >
                      {block.title}
                    </span>
                    <span className="text-[10px] text-zinc-400 font-medium">
                      {block.entries.length} {block.entries.length === 1 ? 'serviço' : 'serviços'}
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    {block.entries.map((entry) => {
                      const isSelected = selectedLegendKey === entry.key;
                      return (
                        <button
                          key={entry.key}
                          type="button"
                          onClick={() =>
                            setSelectedLegendKey(prev => (prev === entry.key ? 'all' : entry.key))
                          }
                          className={`inline-flex items-center gap-1.5 px-2 py-1 rounded-lg border text-[11px] transition-all cursor-pointer ${
                            isSelected
                              ? `${entry.theme.legendActiveClass} font-bold shadow-2xs`
                              : selectedLegendKey === 'all'
                              ? `${entry.theme.badgeClass} hover:opacity-90 font-semibold`
                              : 'bg-white border-zinc-200 text-zinc-400 hover:text-zinc-700'
                          }`}
                          title={`Filtrar por ${entry.baseTitle}`}
                        >
                          <span className={`w-2.5 h-2.5 rounded-full shrink-0 ${entry.theme.swatchBg}`} />
                          <span className="text-left leading-tight">{entry.baseTitle}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Aviso quando usuário restrito não possui professor vinculado em 2.5 Professores */}
      {!allowMultipleAgendas && !ownInstructor && (
        <div className="bg-amber-50 border border-amber-200 rounded-2xl p-5 text-xs text-amber-900 flex items-start gap-3">
          <Lock className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
          <div>
            <p className="font-bold">Visualização restrita apenas à sua própria agenda</p>
            <p className="text-amber-800 mt-0.5">
              Seu usuário não possui permissão para visualizar agendas de outros professores e ainda não está vinculado a um cadastro em <strong>2.5 Professores</strong>. Solicite à administração o vínculo em <strong>2.2 Usuários</strong>.
            </p>
          </div>
        </div>
      )}

      {/* ============================================================== */}
      {/* VISTA 1: AGENDA POR DIA (Timeline detalhada sem limite fixo)   */}
      {/* ============================================================== */}
      {viewMode === 'dia' && (
        <div className="space-y-4">
          
          {displayedInstructors.map((instructor) => {
            return (
              <div key={instructor.id} className="bg-white rounded-2xl border border-zinc-200 shadow-2xs">
                
                {/* Professor Header Banner */}
                <div className="bg-zinc-950 text-white p-3.5 sm:px-5 flex items-center justify-between rounded-t-2xl">
                  <div className="flex items-center gap-3">
                    <div className="w-8 h-8 rounded-full bg-teal-500/20 text-teal-300 border border-teal-500/40 flex items-center justify-center font-bold text-xs">
                      {instructor.name.split(' ').map(n => n[0]).slice(0, 2).join('')}
                    </div>
                    <div>
                      <h3 className="font-bold text-sm text-zinc-100">
                        {instructor.name}
                      </h3>
                      <span className="text-[10px] text-zinc-400 font-mono">
                        {instructor.councilNumber}
                        {canViewRevenue ? ` · Comiss.: ${instructor.commissionPercentage}%` : ''}
                      </span>
                    </div>
                  </div>

                  <span className="text-[11px] bg-zinc-800 text-teal-400 font-semibold px-2.5 py-1 rounded-lg border border-zinc-700">
                    Capacidade livre / horário
                  </span>
                </div>

                {/* Timeline Slots */}
                <div className="divide-y divide-zinc-100">
                  {(() => {
                    const instSchedule = getEffectiveScheduleForInstructor(operatingConfig, instructor.id);
                    const configuredSlots = getSlotsForDay(instSchedule, selectedDayOfWeek);
                    const projectedForInstructor = getProjectedSessionsForDate({
                      date: selectedDate,
                      instructors: [instructor],
                      sessions,
                      students,
                      operatingConfig,
                    });
                    const existingTimes = projectedForInstructor.map(s => s.time);
                    const daySlots = Array.from(new Set([...configuredSlots, ...existingTimes])).sort();

                    if (daySlots.length === 0) {
                      return (
                        <div className="p-6 text-center text-xs text-zinc-500 space-y-2.5">
                          <p>
                            Nenhum horário de atendimento configurado para este dia em <strong>Ajustar Horários</strong>.
                          </p>
                          <div className="flex items-center justify-center gap-2 flex-wrap">
                            <button
                              type="button"
                              onClick={() => setViewMode('semana')}
                              className="px-3 py-1.5 rounded-lg bg-teal-600 hover:bg-teal-500 text-white font-semibold text-xs transition-colors"
                            >
                              Ver Grade da Semana
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                const d = new Date(selectedDate + 'T12:00:00');
                                d.setDate(d.getDate() + 1);
                                setSelectedDate(toLocalIsoDate(d));
                              }}
                              className="px-3 py-1.5 rounded-lg border border-zinc-300 bg-white hover:bg-zinc-50 text-zinc-700 font-semibold text-xs transition-colors"
                            >
                              Ir para Próximo Dia →
                            </button>
                          </div>
                        </div>
                      );
                    }

                    return daySlots.map((time) => {
                      const session = getSessionFor(selectedDate, time, instructor.id);
                      const studentsInSlot = session.students;
                      const emptyPlaceholderCount = Math.max(1, 4 - studentsInSlot.length);

                      return (
                      <div key={time} className="p-4 hover:bg-zinc-50/50 transition-colors">
                        <div className="flex flex-col lg:flex-row lg:items-start gap-4">
                          
                          {/* Time & Slot summary column */}
                          <div className="w-32 shrink-0">
                            <div className="flex items-center gap-2">
                              <span className="font-mono text-sm font-extrabold text-zinc-900">
                                {time}
                              </span>
                              <span className={`text-[10px] font-bold px-1.5 py-0.2 rounded ${
                                studentsInSlot.length > 0 
                                  ? 'bg-teal-100 text-teal-900' 
                                  : 'bg-zinc-100 text-zinc-500'
                              }`}>
                                {studentsInSlot.length} {studentsInSlot.length === 1 ? 'aluno' : 'alunos'}
                              </span>
                            </div>
                            <span className="text-[10px] text-zinc-400 block mt-0.5">
                              {studentsInSlot.length === 0 ? 'Horário livre' : 'Sem limite de vagas'}
                            </span>
                          </div>

                          {/* Student Slots (Capacidade livre — permite 4+ alunos incluindo reposições) */}
                          <div className="flex-1 grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
                            
                            {/* Render ALL enrolled/scheduled students in this time slot */}
                            {studentsInSlot.map((slot, slotIdx) => {
                                const isPresente = slot.attendanceStatus === 'presente';
                                const isFaltaComAviso = slot.attendanceStatus === 'falta_com_aviso';
                                const isFaltaSemAviso = slot.attendanceStatus === 'falta_sem_aviso';
                                const isRemarcado = slot.attendanceStatus === 'remarcado';
                                const legendInfo = getSlotLegendInfo(slot, session);
                                const isDimmedByFilter = !slotMatchesLegendFilter(slot, session);

                                return (
                                  <div
                                    key={slot.id}
                                    className={`p-3 rounded-xl border ${legendInfo.theme.borderLeft} flex flex-col justify-between transition-all ${
                                      isDimmedByFilter ? 'opacity-35' : ''
                                    } ${
                                      isPresente
                                        ? 'bg-emerald-50/70 border-emerald-300'
                                        : isFaltaComAviso
                                        ? 'bg-amber-50/70 border-amber-300'
                                        : isFaltaSemAviso
                                        ? 'bg-rose-50/70 border-rose-300'
                                        : isRemarcado
                                        ? 'bg-purple-50/60 border-purple-200'
                                        : 'bg-white border-zinc-200 shadow-2xs'
                                    }`}
                                  >
                                    <div>
                                      {/* Top Row: Apparatus label + remove */}
                                      <div className="flex items-start justify-between gap-1 mb-1.5">
                                        <span className="text-[9px] font-bold uppercase tracking-wider text-zinc-400">
                                          Aparelho {slotIdx + 1}
                                        </span>

                                        <button
                                          onClick={() => handleRemoveStudentFromSlot(session, slot)}
                                          className="text-zinc-400 hover:text-rose-600 p-0.5"
                                          title="Remover deste horário"
                                        >
                                          <Trash2 className="w-3 h-3" />
                                        </button>
                                      </div>

                                      {/* Student Name + Título resumido da Modalidade (sem 1x/2x) */}
                                      <div className={`px-2 py-1.5 rounded-lg border ${legendInfo.theme.nameBannerClass} mb-1.5`}>
                                        <div className="flex items-center gap-1.5">
                                          <span className={`w-2.5 h-2.5 rounded-full shrink-0 ${legendInfo.theme.swatchBg}`} />
                                          <h4
                                            className={`font-bold text-xs truncate ${legendInfo.theme.nameTextClass}`}
                                            title={`${slot.studentName} · ${legendInfo.fullModalityName}`}
                                          >
                                            {slot.studentName}
                                          </h4>
                                        </div>
                                        <span
                                          className={`mt-1 inline-flex items-center px-1.5 py-0.2 rounded border text-[9.5px] font-bold max-w-full truncate bg-white/85 ${legendInfo.theme.badgeClass}`}
                                          title={legendInfo.fullModalityName}
                                        >
                                          <span className="truncate">{legendInfo.baseTitle}</span>
                                        </span>
                                      </div>

                                      <span className="text-[10px] text-zinc-500 font-mono block">
                                        {slot.studentPhone}
                                      </span>

                                      {/* Aula Experimental Badge */}
                                      {(slot.isTrial || slot.notes?.toLowerCase().includes('experimental')) && (
                                        <div className="mt-1.5 px-1.5 py-0.5 rounded bg-violet-100 text-violet-900 text-[9px] font-bold border border-violet-200 flex items-center justify-between">
                                          <span>Aula Experimental</span>
                                          <span>Sem custos</span>
                                        </div>
                                      )}

                                      {/* Reposição Badge */}
                                      {slot.isReplacement && (
                                        <div className="mt-1.5 p-1 rounded bg-purple-100 text-purple-900 text-[9px] font-semibold border border-purple-200 flex items-center justify-between">
                                          <span>Aula de Reposição</span>
                                          {slot.additionalCommissionPaid && slot.additionalCommissionPaid > 0 ? (
                                            <span className="font-bold text-purple-800">+ R$ {slot.additionalCommissionPaid.toFixed(2)}</span>
                                          ) : null}
                                        </div>
                                      )}

                                      {/* Status message */}
                                      {slot.notes && (
                                        <p className="text-[10px] text-zinc-600 mt-1 line-clamp-1 italic" title={slot.notes}>
                                          {slot.notes}
                                        </p>
                                      )}

                                      {/* Observação clínica / Evolução registrada */}
                                      {slot.attendanceObservation && (
                                        <div
                                          className="mt-1.5 p-1.5 rounded-lg bg-teal-50/90 border border-teal-200/80 text-[10px] text-teal-950 cursor-pointer hover:bg-teal-100/70 transition-colors"
                                          onClick={() => {
                                            const st = studentById.get(slot.studentId);
                                            if (st) onSelectStudentDetail(st);
                                          }}
                                          title="Clique para abrir o prontuário completo do aluno"
                                        >
                                          <div className="flex items-center gap-1 font-bold text-teal-800">
                                            <FileText className="w-3 h-3 shrink-0" />
                                            <span>Evolução registrada</span>
                                          </div>
                                          <p className="line-clamp-2 text-[9.5px] text-teal-900 mt-0.5 leading-snug">
                                            {slot.attendanceObservation}
                                          </p>
                                        </div>
                                      )}
                                    </div>

                                    {/* Attendance Flag Controls (Requested by Francis) */}
                                    <div className="pt-2 mt-2 border-t border-zinc-200/60 space-y-1.5">
                                      
                                      <div className="flex items-center justify-between gap-1">
                                        
                                        {/* Flag Presente (abre pergunta de observação para o prontuário) */}
                                        <button
                                          type="button"
                                          onClick={() =>
                                            setPresenceModalData({
                                              session,
                                              slot,
                                              wantObservation: false,
                                              observationText: slot.attendanceObservation || '',
                                              error: '',
                                            })
                                          }
                                          className={`flex-1 min-h-[38px] sm:min-h-[32px] py-1.5 sm:py-1 px-2 sm:px-1.5 rounded-lg text-[11px] sm:text-[10px] font-bold flex items-center justify-center gap-1 transition-all ${
                                            isPresente
                                              ? 'bg-emerald-600 text-white shadow-2xs'
                                              : 'bg-zinc-100 text-zinc-700 hover:bg-emerald-100 hover:text-emerald-900'
                                          }`}
                                          title="Marcar Presença e registrar observação opcional no prontuário"
                                        >
                                          <CheckCircle2 className="w-3.5 h-3.5 sm:w-3 sm:h-3" />
                                          <span>Presente</span>
                                        </button>

                                        {/* Flag Falta (Abre opções com ou sem aviso) */}
                                        <div className="relative flex-1">
                                          <button
                                            type="button"
                                            onClick={() => setAbsenceMenuSlotId(absenceMenuSlotId === slot.id ? null : slot.id)}
                                            className={`w-full min-h-[38px] sm:min-h-[32px] py-1.5 sm:py-1 px-2 sm:px-1.5 rounded-lg text-[11px] sm:text-[10px] font-bold flex items-center justify-center gap-1 transition-all ${
                                              isFaltaComAviso || isFaltaSemAviso
                                                ? 'bg-rose-600 text-white shadow-2xs'
                                                : 'bg-zinc-100 text-zinc-700 hover:bg-rose-100 hover:text-rose-900'
                                            }`}
                                            title="Registrar Falta / Ausência"
                                          >
                                            <XCircle className="w-3.5 h-3.5 sm:w-3 sm:h-3" />
                                            <span>Falta</span>
                                          </button>

                                          {/* Dropdown Com vs Sem Aviso (sem corte no mobile + fechamento ao tocar fora) */}
                                          {absenceMenuSlotId === slot.id && (
                                            <>
                                              <div
                                                className="fixed inset-0 z-20"
                                                onClick={() => setAbsenceMenuSlotId(null)}
                                                aria-hidden="true"
                                              />
                                              <div className="absolute right-0 top-full mt-1 z-30 bg-white border border-zinc-200 rounded-xl shadow-xl p-1.5 w-52 text-[11px] animate-in fade-in zoom-in-95">
                                                <span className="text-[10px] font-bold text-zinc-400 uppercase tracking-wider px-2 py-1 block">
                                                  Motivo da Ausência:
                                                </span>
                                                
                                                {/* COM AVISO PRÉVIO */}
                                                <button
                                                  type="button"
                                                  onClick={() => handleUpdateAttendance(session, slot.id, 'falta_com_aviso', 'Aviso prévio confirmado.')}
                                                  className="w-full min-h-[40px] text-left p-2 rounded-lg hover:bg-amber-50 text-amber-900 font-semibold flex items-center gap-1.5"
                                                >
                                                  <AlertCircle className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                                                  <div>
                                                    <span>Com Aviso Prévio</span>
                                                    <span className="block text-[9px] text-amber-700 font-normal">Gera direito à reposição</span>
                                                  </div>
                                                </button>

                                                {/* SEM AVISO PRÉVIO */}
                                                <button
                                                  type="button"
                                                  onClick={() => handleUpdateAttendance(session, slot.id, 'falta_sem_aviso', 'Não compareceu sem justificativa.')}
                                                  className="w-full min-h-[40px] text-left p-2 rounded-lg hover:bg-rose-50 text-rose-900 font-semibold flex items-center gap-1.5 mt-1"
                                                >
                                                  <XCircle className="w-3.5 h-3.5 text-rose-600 shrink-0" />
                                                  <div>
                                                    <span>Sem Aviso Prévio</span>
                                                    <span className="block text-[9px] text-rose-700 font-normal">Perde a aula conforme contrato</span>
                                                  </div>
                                                </button>
                                              </div>
                                            </>
                                          )}
                                        </div>

                                      </div>

                                      {/* BOTÃO REMARCAR HORÁRIO (Apenas se Falta COM Aviso Prévio - Requested by Francis) */}
                                      {isFaltaComAviso && (
                                        <button
                                          type="button"
                                          onClick={() => setRescheduleData({ slot, session })}
                                          className="w-full min-h-[38px] sm:min-h-[32px] py-1.5 px-2 rounded-lg bg-purple-600 hover:bg-purple-500 text-white font-bold text-[11px] sm:text-[10px] flex items-center justify-center gap-1.5 shadow-2xs transition-colors"
                                          title="Abrir agenda para remarcar horário"
                                        >
                                          <CalendarIcon className="w-3.5 h-3.5 sm:w-3 sm:h-3" />
                                          <span>Remarcar Horário (Reposição)</span>
                                        </button>
                                      )}

                                      {/* Informação se já foi remarcado */}
                                      {isRemarcado && slot.rescheduledToDate && (
                                        <div className="p-1.5 rounded bg-purple-100 text-purple-950 text-[10px] font-medium leading-tight">
                                          Remarcado para: <strong>{formatIsoDateBr(slot.rescheduledToDate)} às {slot.rescheduledToTime}</strong> ({slot.rescheduledToInstructorName})
                                        </div>
                                      )}

                                    </div>
                                  </div>
                                );
                            })}

                            {/* Vagas disponíveis / botão sempre ativo para incluir novos alunos ou reposições */}
                            {Array.from({ length: emptyPlaceholderCount }).map((_, emptyOffset) => {
                              const slotNumber = studentsInSlot.length + emptyOffset + 1;
                              return (
                                <button
                                  key={`empty-${emptyOffset}`}
                                  type="button"
                                  onClick={() => setAddStudentSession(session)}
                                  className="p-3 rounded-xl border border-dashed border-zinc-300 hover:border-teal-500 hover:bg-teal-50/30 text-zinc-400 hover:text-teal-700 transition-all flex flex-col items-center justify-center min-h-[130px] group"
                                >
                                  <div className="w-7 h-7 rounded-full bg-zinc-100 group-hover:bg-teal-100 flex items-center justify-center transition-colors mb-1.5">
                                    <Plus className="w-4 h-4 text-zinc-500 group-hover:text-teal-700" />
                                  </div>
                                  <span className="font-bold text-xs text-zinc-600 group-hover:text-teal-800">
                                    Vaga {slotNumber}
                                  </span>
                                  <span className="text-[10px] text-zinc-400 group-hover:text-teal-600">
                                    + Incluir Aluno
                                  </span>
                                </button>
                              );
                            })}

                          </div>

                        </div>
                      </div>
                      );
                    });
                  })()}
                </div>

              </div>
            );
          })}

        </div>
      )}

      {/* ============================================================== */}
      {/* VISTA 2: AGENDA POR SEMANA (Grade Segunda a Sábado)           */}
      {/* ============================================================== */}
      {viewMode === 'semana' && (
        <div className="bg-white rounded-2xl border border-zinc-200 shadow-2xs overflow-x-auto">
          <div className="min-w-[800px]">
            
            {/* Week Days Header */}
            <div className="grid grid-cols-7 border-b border-zinc-200 bg-zinc-50/80 text-xs">
              <div className="p-3 font-bold text-zinc-400 uppercase tracking-wider text-[11px] text-center border-r border-zinc-200">
                Horário
              </div>
              {weekDates.map((d) => (
                <div key={d.date} className="p-3 text-center border-r border-zinc-100 last:border-r-0">
                  <span className="font-bold text-zinc-900 block text-xs">
                    {d.name}
                  </span>
                  <span className={`inline-block px-2 py-0.5 rounded-full text-[11px] font-mono font-bold mt-0.5 ${
                    d.date === todayIso ? 'bg-teal-600 text-white' : 'text-zinc-500'
                  }`}>
                    {d.dayNum}
                  </span>
                </div>
              ))}
            </div>

            {/* Time Slot Rows */}
            <div className="divide-y divide-zinc-100 text-xs">
              {weeklyTimeSlots.map((time) => (
                <div key={time} className="grid grid-cols-7 min-h-[85px]">
                  
                  {/* Time label */}
                  <div className="p-3 font-mono font-bold text-zinc-700 flex items-center justify-center border-r border-zinc-200 bg-zinc-50/40">
                    {time}
                  </div>

                  {/* Day cells */}
                  {weekDates.map((d) => {
                    const matchingSessions = getProjectedSessionsForDate({
                      date: d.date,
                      instructors: displayedInstructors,
                      sessions,
                      students,
                      operatingConfig,
                    }).filter(s => s.time === time);

                    return (
                      <div
                        key={d.date}
                        onClick={() => {
                          setSelectedDate(d.date);
                          setViewMode('dia');
                        }}
                        className="p-2 border-r border-zinc-100 last:border-r-0 hover:bg-teal-50/20 cursor-pointer transition-colors flex flex-col justify-between"
                      >
                        {matchingSessions.length === 0 ? (
                          <div className="h-full flex items-center justify-center text-zinc-300 hover:text-teal-600 text-[10px]">
                            + Vago
                          </div>
                        ) : (
                          matchingSessions.map(sess => (
                            <div key={sess.id} className="p-1.5 rounded-lg bg-zinc-50 border border-zinc-200 space-y-1 mb-1">
                              <div className="flex items-center justify-between text-[10px]">
                                <span className="font-bold text-zinc-800 truncate">
                                  {sess.instructorName.split(' ')[0]}
                                </span>
                                <span className="px-1 rounded text-[9px] font-bold bg-teal-100 text-teal-800">
                                  {sess.students.length} al.
                                </span>
                              </div>

                              {/* Student name chips com cor por título */}
                              <div className="space-y-1">
                                {sess.students.map(slot => {
                                  const legendInfo = getSlotLegendInfo(slot, sess);
                                  const isDimmed = !slotMatchesLegendFilter(slot, sess);
                                  return (
                                    <div
                                      key={slot.id}
                                      title={`${slot.studentName} · ${legendInfo.baseTitle}${slot.isTrial ? ' (Aula Experimental - Sem custos)' : ''}`}
                                      className={`px-1.5 py-0.5 rounded border text-[10px] font-semibold truncate flex items-center justify-between gap-1 ${legendInfo.theme.weekChipClass} ${
                                        isDimmed ? 'opacity-30' : ''
                                      }`}
                                    >
                                      <div className="flex items-center gap-1 min-w-0">
                                        <span className={`w-2 h-2 rounded-full shrink-0 ${legendInfo.theme.swatchBg}`} />
                                        <span className="truncate">
                                          {slot.studentName.split(' ')[0]}
                                          {slot.isTrial ? ' · Exp.' : ''}
                                        </span>
                                      </div>
                                      <span
                                        className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                                          slot.attendanceStatus === 'presente' ? 'bg-emerald-500' :
                                          slot.attendanceStatus === 'falta_com_aviso' ? 'bg-amber-500' :
                                          slot.attendanceStatus === 'falta_sem_aviso' ? 'bg-rose-500' : 'bg-zinc-300'
                                        }`}
                                        title={`Status: ${slot.attendanceStatus}`}
                                      />
                                    </div>
                                  );
                                })}
                              </div>
                            </div>
                          ))
                        )}
                      </div>
                    );
                  })}

                </div>
              ))}
            </div>

          </div>
        </div>
      )}

      {/* ============================================================== */}
      {/* VISTA 3: AGENDA POR MÊS (Calendário Mensal Completo)          */}
      {/* ============================================================== */}
      {viewMode === 'mes' && (
        <div className="bg-white rounded-2xl border border-zinc-200 shadow-2xs p-4 sm:p-5">
          <div className="grid grid-cols-7 gap-2 mb-3 text-center text-xs font-bold text-zinc-400 uppercase tracking-wider">
            <span>Seg</span>
            <span>Ter</span>
            <span>Qua</span>
            <span>Qui</span>
            <span>Sex</span>
            <span>Sáb</span>
            <span>Dom</span>
          </div>

          {/* Month Day Grid (dynamic 35 or 42-day grid so no month end is clipped) */}
          <div className="grid grid-cols-7 gap-2 text-xs">
            {(() => {
              const currentMonthDate = new Date(selectedDate + 'T12:00:00');
              const firstDayOfMonth = new Date(currentMonthDate.getFullYear(), currentMonthDate.getMonth(), 1);
              const daysInMonth = new Date(currentMonthDate.getFullYear(), currentMonthDate.getMonth() + 1, 0).getDate();
              const startDayOffset = firstDayOfMonth.getDay() === 0 ? 6 : firstDayOfMonth.getDay() - 1; // 0=Mon
              const cellCount = startDayOffset + daysInMonth > 35 ? 42 : 35;
              return Array.from({ length: cellCount }).map((_, index) => {
                const dayDate = new Date(firstDayOfMonth);
                dayDate.setDate(1 - startDayOffset + index);

              const iso = toLocalIsoDate(dayDate);
              const isCurrentMonth = dayDate.getMonth() === currentMonthDate.getMonth();
              const isToday = iso === todayIso;
              const isSelected = iso === selectedDate;

              // Sessions on this day (saved + projected enrollments)
              const daySessions = getProjectedSessionsForDate({
                date: iso,
                instructors: displayedInstructors,
                sessions,
                students,
                operatingConfig,
              });

              const studentCount = daySessions.reduce((acc, s) => acc + s.students.length, 0);
              const presencas = daySessions.reduce(
                (acc, s) => acc + s.students.filter(sl => sl.attendanceStatus === 'presente').length, 0
              );
              const faltas = daySessions.reduce(
                (acc, s) => acc + s.students.filter(sl => sl.attendanceStatus.startsWith('falta')).length, 0
              );

              return (
                <div
                  key={iso}
                  onClick={() => {
                    setSelectedDate(iso);
                    setViewMode('dia');
                  }}
                  className={`min-h-[90px] p-2 rounded-xl border transition-all cursor-pointer flex flex-col justify-between ${
                    isSelected
                      ? 'bg-teal-50/70 border-teal-500 shadow-2xs'
                      : isCurrentMonth
                      ? 'bg-white border-zinc-200 hover:border-teal-300 hover:bg-zinc-50'
                      : 'bg-zinc-50/50 border-zinc-100 opacity-40'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className={`font-mono text-xs font-bold ${
                      isToday ? 'w-5 h-5 rounded-full bg-teal-600 text-white flex items-center justify-center text-[11px]' : 'text-zinc-800'
                    }`}>
                      {dayDate.getDate()}
                    </span>

                    {studentCount > 0 && (
                      <span className="text-[10px] font-bold font-mono text-teal-800 bg-teal-50 px-1 rounded">
                        {studentCount} al.
                      </span>
                    )}
                  </div>

                  <div className="space-y-1 my-1">
                    {(() => {
                      const counts = new Map<string, { theme: LegendColorTheme; baseTitle: string; count: number }>();
                      daySessions.forEach(s => {
                        s.students.forEach(sl => {
                          if (!slotMatchesLegendFilter(sl, s)) return;
                          const info = getSlotLegendInfo(sl, s);
                          const existing = counts.get(info.legendKey);
                          if (existing) {
                            existing.count += 1;
                          } else {
                            counts.set(info.legendKey, {
                              theme: info.theme,
                              baseTitle: info.baseTitle,
                              count: 1,
                            });
                          }
                        });
                      });
                      const entries = Array.from(counts.entries());
                      if (entries.length === 0) return null;
                      return (
                        <div className="flex flex-wrap items-center gap-1">
                          {entries.map(([key, item]) => (
                            <span
                              key={key}
                              title={`${item.baseTitle}: ${item.count} aluno(s)`}
                              className={`inline-flex items-center gap-0.5 px-1 py-0.2 rounded border text-[9px] font-bold ${item.theme.badgeClass}`}
                            >
                              <span className={`w-1.5 h-1.5 rounded-full ${item.theme.swatchBg}`} />
                              <span>{item.count}</span>
                            </span>
                          ))}
                        </div>
                      );
                    })()}
                    {presencas > 0 && (
                      <div className="text-[10px] font-medium text-emerald-800 bg-emerald-50 px-1.5 py-0.5 rounded flex items-center gap-1">
                        <CheckCircle2 className="w-3 h-3 text-emerald-600" />
                        <span>{presencas} presença(s)</span>
                      </div>
                    )}
                    {faltas > 0 && (
                      <div className="text-[10px] font-medium text-amber-800 bg-amber-50 px-1.5 py-0.5 rounded flex items-center gap-1">
                        <AlertCircle className="w-3 h-3 text-amber-600" />
                        <span>{faltas} falta(s)</span>
                      </div>
                    )}
                  </div>

                  <span className="text-[9px] text-zinc-400 block text-right">
                    Ver dia →
                  </span>
                </div>
              );
              });
            })()}
          </div>

        </div>
      )}

      {/* ============================================================== */}
      {/* MODALS: Ajuste de Horários, Remarcação e Inclusão de Aluno       */}
      {/* ============================================================== */}
      
      {/* Modal 1: Ajuste de Horários de Atendimento (Studio e Professores) */}
      {isAjusteHorariosOpen && (
        <AjusteHorariosModal
          config={operatingConfig}
          instructors={permittedInstructors}
          restrictedInstructorOnly={!allowMultipleAgendas}
          onSave={onUpdateOperatingConfig}
          onClose={() => setIsAjusteHorariosOpen(false)}
        />
      )}

      {/* Modal 2: Remarcar Horário (Para faltas com aviso prévio) */}
      {rescheduleData && (
        <RemarcarHorarioModal
          slot={rescheduleData.slot}
          sourceSession={rescheduleData.session}
          sessions={scopedSessions}
          students={scopedStudents}
          instructors={activeInstructors}
          canSeeAllCounts={allowMultipleAgendas}
          permittedInstructorId={ownInstructor?.id}
          modalities={modalities}
          operatingConfig={operatingConfig}
          onConfirmReschedule={handleConfirmReschedule}
          onClose={() => setRescheduleData(null)}
        />
      )}

      {/* Modal 3: Incluir Aluno no Horário (Capacidade livre) */}
      {addStudentSession && (
        <AddStudentToSlotModal
          session={addStudentSession}
          students={scopedStudents}
          instructors={permittedInstructors}
          modalities={modalities}
          onAddStudentToSlot={handleAddStudentToSlot}
          onClose={() => setAddStudentSession(null)}
        />
      )}

      {/* Modal 4: Confirmação de Presença com Pergunta de Observação (Evolução no Prontuário) */}
      {presenceModalData && (() => {
        const { session: pSession, slot: pSlot, wantObservation, observationText, error } = presenceModalData;
        const pLegend = getSlotLegendInfo(pSlot, pSession);

        const handleConfirmPresenceOnly = () => {
          handleUpdateAttendance(pSession, pSlot.id, 'presente');
          setPresenceModalData(null);
        };

        const handleSavePresenceWithEvolution = (e: React.FormEvent) => {
          e.preventDefault();
          const cleanText = observationText.trim();
          if (!cleanText) {
            setPresenceModalData(prev =>
              prev ? { ...prev, error: 'Digite a observação sobre o atendimento antes de gravar.' } : null
            );
            return;
          }

          handleUpdateAttendance(pSession, pSlot.id, 'presente', undefined, cleanText);
          onAddStudentEvolution?.(pSlot.studentId, {
            date: todayIso,
            sessionDate: pSession.date,
            sessionTime: pSession.time,
            instructorId: pSession.instructorId,
            instructorName: pSession.instructorName,
            modalityName: pLegend.fullModalityName,
            note: cleanText,
            recordedBy: currentUser?.name || pSession.instructorName,
          });
          setPresenceModalData(null);
        };

        return (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4 overflow-y-auto">
            <div className="bg-white rounded-2xl border border-zinc-200 shadow-2xl max-w-md w-full p-6 my-auto text-xs space-y-4 animate-in fade-in zoom-in-95 duration-150">
              {/* Header */}
              <div className="flex items-start justify-between pb-3 border-b border-zinc-100 gap-3">
                <div className="flex items-center gap-2.5">
                  <div className="w-9 h-9 rounded-xl bg-emerald-100 text-emerald-800 flex items-center justify-center shrink-0">
                    <CheckCircle2 className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="text-base font-bold text-zinc-900">
                      Confirmar Presença
                    </h3>
                    <p className="text-[11px] text-zinc-500">
                      {pSlot.studentName} · {pLegend.baseTitle}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setPresenceModalData(null)}
                  className="p-1 rounded-lg text-zinc-400 hover:text-zinc-700"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {/* Detalhes do atendimento */}
              <div className="p-3 rounded-xl bg-zinc-50 border border-zinc-200/80 flex flex-wrap items-center justify-between gap-2 text-[11px] text-zinc-700">
                <span>
                  Atendimento: <strong>{formatIsoDateBr(pSession.date)} às {pSession.time}</strong>
                </span>
                <span>
                  Prof.: <strong>{pSession.instructorName}</strong>
                </span>
              </div>

              {!wantObservation ? (
                <div className="space-y-4">
                  <div className="p-3.5 rounded-xl bg-teal-50/70 border border-teal-200 text-teal-950 space-y-1">
                    <div className="flex items-center gap-1.5 font-bold text-xs">
                      <Activity className="w-4 h-4 text-teal-700 shrink-0" />
                      <span>Deseja adicionar uma observação sobre este atendimento?</span>
                    </div>
                    <p className="text-[11px] text-teal-800 leading-relaxed">
                      Ao escolher <strong>Sim</strong>, você poderá registrar informações da aula diretamente no prontuário como histórico de evolução do aluno/paciente.
                    </p>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
                    <button
                      type="button"
                      onClick={handleConfirmPresenceOnly}
                      className="px-4 py-2.5 rounded-xl border border-zinc-300 bg-white hover:bg-zinc-100 text-zinc-800 font-semibold transition-colors"
                    >
                      Não, apenas marcar presença
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setPresenceModalData(prev =>
                          prev ? { ...prev, wantObservation: true, error: '' } : null
                        )
                      }
                      className="px-4 py-2.5 rounded-xl bg-teal-600 hover:bg-teal-500 text-white font-semibold shadow-2xs transition-colors flex items-center justify-center gap-1.5"
                    >
                      <FileText className="w-4 h-4" />
                      <span>Sim, adicionar observação</span>
                    </button>
                  </div>
                </div>
              ) : (
                <form onSubmit={handleSavePresenceWithEvolution} className="space-y-3">
                  <div className="flex items-center justify-between text-[11px]">
                    <label className="font-bold text-zinc-800">
                      Observação / Evolução do Atendimento *
                    </label>
                    <span className="px-2 py-0.5 rounded bg-teal-50 text-teal-800 border border-teal-200 font-mono font-semibold text-[10px]">
                      Data: {formatIsoDateBr(todayIso)}
                    </span>
                  </div>

                  <textarea
                    autoFocus
                    rows={4}
                    value={observationText}
                    onChange={(ev) => {
                      const val = ev.target.value;
                      setPresenceModalData(prev =>
                        prev ? { ...prev, observationText: val, error: '' } : null
                      );
                    }}
                    placeholder="Descreva a evolução do aluno/paciente neste atendimento (exercícios realizados, carga, postura, resposta física, restrições...)"
                    className="w-full bg-zinc-50 border border-zinc-200 rounded-xl p-3 text-zinc-900 placeholder-zinc-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-teal-600/30 focus:border-teal-600 leading-relaxed resize-y"
                  />

                  <p className="text-[10.5px] text-zinc-500">
                    Este registro será salvo no prontuário de <strong>{pSlot.studentName}</strong> na seção de <strong>Evolução</strong> com a data de inclusão.
                  </p>

                  {error && (
                    <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 font-semibold text-[11px]">
                      {error}
                    </div>
                  )}

                  <div className="pt-2 border-t border-zinc-100 flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        setPresenceModalData(prev =>
                          prev ? { ...prev, wantObservation: false, error: '' } : null
                        )
                      }
                      className="px-3 py-2 text-zinc-600 hover:bg-zinc-100 rounded-xl font-medium"
                    >
                      Voltar
                    </button>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setPresenceModalData(null)}
                        className="px-3 py-2 text-zinc-600 hover:bg-zinc-100 rounded-xl font-medium"
                      >
                        Cancelar
                      </button>
                      <button
                        type="submit"
                        className="px-4 py-2 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl font-semibold shadow-2xs transition-colors flex items-center gap-1.5"
                      >
                        <CheckCircle2 className="w-4 h-4" />
                        <span>Gravar Presença e Evolução</span>
                      </button>
                    </div>
                  </div>
                </form>
              )}
            </div>
          </div>
        );
      })()}

    </div>
  );
};
