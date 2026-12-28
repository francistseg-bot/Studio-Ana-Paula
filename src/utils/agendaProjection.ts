import {
  AgendaClassSession,
  ClassStudentSlot,
  Instructor,
  Student,
  StudioOperatingConfig,
} from '../types/studio';
import { DAY_NAME_TO_NUMBER } from './scheduleSlots';
import {
  getEnrollmentSlots,
  getInstructorShareForEnrollment,
  instructorMatchesSlot,
} from './enrollmentSchedule';
import { getStudentEnrollments } from './studentEnrollments';
import { isEnrollmentPausedOnDate } from './billingStatus';

export function toLocalIsoDate(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getMondayOfWeekIso(dateIso: string): string {
  const d = new Date(dateIso + 'T12:00:00');
  if (Number.isNaN(d.getTime())) return dateIso;
  const day = d.getDay();
  const diffToMonday = day === 0 ? -6 : 1 - day;
  d.setDate(d.getDate() + diffToMonday);
  return toLocalIsoDate(d);
}

function normalizeText(value: string | undefined): string {
  return (value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toLowerCase();
}

const DAY_ALIAS_TO_NUMBER: Record<string, number> = {
  ...Object.entries(DAY_NAME_TO_NUMBER).reduce<Record<string, number>>((acc, [name, num]) => {
    acc[normalizeText(name)] = num;
    acc[normalizeText(name).slice(0, 3)] = num;
    return acc;
  }, {}),
  'segunda-feira': 1,
  'terca-feira': 2,
  'quarta-feira': 3,
  'quinta-feira': 4,
  'sexta-feira': 5,
  sabado: 6,
  domingo: 0,
};

export function enrollmentMatchesDayOfWeek(scheduleDays: string[] | undefined, dayOfWeek: number): boolean {
  if (!scheduleDays || scheduleDays.length === 0) return false;
  return scheduleDays.some(day => DAY_ALIAS_TO_NUMBER[normalizeText(day)] === dayOfWeek);
}

export function studentMatchesInstructor(student: Student, instructor: Instructor): boolean {
  return getStudentEnrollments(student).some(
    enr => getInstructorShareForEnrollment(enr, instructor).share > 0
  );
}

function isDateOnOrAfterStartDate(dateIso: string, startDate?: string): boolean {
  if (!startDate) return true;
  return dateIso >= startDate;
}

/**
 * Retorna os alunos que devem constar na sessão (sessão salva + projeção automática das matrículas ativas).
 */
export function getProjectedSessionFor(params: {
  date: string;
  time: string;
  instructor: Instructor;
  sessions: AgendaClassSession[];
  students: Student[];
  operatingConfig: StudioOperatingConfig;
}): AgendaClassSession {
  const { date, time, instructor, sessions, students, operatingConfig } = params;

  const canonicalSessionId = `sess-${date}-${time.replace(':', '')}-${instructor.id}`;
  const matchingSessions = sessions.filter(
    s =>
      s.date === date &&
      s.time === time &&
      instructorMatchesSlot(
        { instructorId: s.instructorId || '', instructorName: s.instructorName || '' },
        instructor
      )
  );

  // Prioriza o ID canônico quando existir mais de um documento para a mesma data/horário/professor
  const existing =
    matchingSessions.find(s => s.id === canonicalSessionId) || matchingSessions[0];

  const mergedExistingStudents: ClassStudentSlot[] = [];
  if (matchingSessions.length > 0) {
    const slotById = new Map<string, ClassStudentSlot>();
    const rankStatus = (sl: ClassStudentSlot): number => {
      if (sl.attendanceStatus === 'remarcado') return 4;
      if (sl.attendanceStatus === 'presente') return 3;
      if (sl.attendanceStatus === 'falta_com_aviso' || sl.attendanceStatus === 'falta_sem_aviso') return 2;
      return 1;
    };

    matchingSessions.forEach(sess => {
      (sess.students || []).forEach(sl => {
        const prev = slotById.get(sl.id);
        if (!prev) {
          slotById.set(sl.id, sl);
          return;
        }
        // Mantém o registro mais informativo caso o mesmo ID de slot apareça em documentos duplicados
        if (rankStatus(sl) > rankStatus(prev) || (sl.attendanceObservation && !prev.attendanceObservation)) {
          slotById.set(sl.id, sl);
        }
      });
    });

    // Evita duplicar o mesmo aluno/modalidade/tipo se existir em dois documentos concorrentes
    const signatureIndex = new Map<string, number>();
    slotById.forEach(sl => {
      const sig = `${sl.studentId}::${sl.enrollmentId || sl.modalityId || ''}::${Boolean(sl.isReplacement)}`;
      const prevIdx = signatureIndex.get(sig);
      if (prevIdx === undefined) {
        signatureIndex.set(sig, mergedExistingStudents.length);
        mergedExistingStudents.push(sl);
      } else {
        const prev = mergedExistingStudents[prevIdx];
        if (rankStatus(sl) > rankStatus(prev) || (sl.attendanceObservation && !prev.attendanceObservation)) {
          mergedExistingStudents[prevIdx] = sl;
        }
      }
    });
  }

  const mergedRemovedStudentIds = Array.from(
    new Set(matchingSessions.flatMap(s => s.removedStudentIds || []))
  );

  const dayOfWeek = new Date(date + 'T12:00:00').getDay();
  const studentById = new Map(students.map(s => [s.id, s]));

  // Preserva presenças/faltas/reposições manuais, mas filtra slots automáticos pendentes anteriores à Data de Início
  const baseStudents: ClassStudentSlot[] = existing
    ? mergedExistingStudents.filter(sl => {
        const isAutoEnrollmentSlot =
          sl.id.startsWith(`slot-${sl.studentId}-`) &&
          sl.attendanceStatus === 'agendado' &&
          !sl.isReplacement;
        if (!isAutoEnrollmentSlot) return true;
        const st = studentById.get(sl.studentId);
        const enrollments = getStudentEnrollments(st);
        if (!st || st.status !== 'ativo' || enrollments.length === 0) return false;
        const matchedEnr =
          (sl.enrollmentId && enrollments.find(e => e.id === sl.enrollmentId)) ||
          (sl.modalityId && enrollments.find(e => e.modalityId === sl.modalityId)) ||
          enrollments.find(e => e.modalityName && sl.notes?.includes(e.modalityName)) ||
          enrollments[0];
        if (!matchedEnr) return false;
        if (matchedEnr.isTrialClass) {
          return (
            matchedEnr.trialDate === date &&
            (matchedEnr.trialTime || matchedEnr.scheduleTime) === time &&
            instructorMatchesSlot(
              {
                instructorId: matchedEnr.trialInstructorId || matchedEnr.instructorId,
                instructorName: matchedEnr.trialInstructorName || matchedEnr.instructorName,
              },
              instructor
            ) &&
            !isEnrollmentPausedOnDate(matchedEnr, date)
          );
        }
        return (
          isDateOnOrAfterStartDate(date, matchedEnr.startDate) &&
          !isEnrollmentPausedOnDate(matchedEnr, date)
        );
      })
    : [];

  const removedSet = new Set(mergedRemovedStudentIds);
  const presentEnrollmentKeys = new Set<string>();
  const presentModalityKeys = new Set<string>();
  const presentLegacyIds = new Set<string>();

  baseStudents.forEach(sl => {
    if (sl.enrollmentId) {
      presentEnrollmentKeys.add(`${sl.studentId}::${sl.enrollmentId}`);
    }
    if (sl.modalityId) {
      presentModalityKeys.add(`${sl.studentId}::${sl.modalityId}`);
    }
    if (!sl.enrollmentId && !sl.modalityId) {
      presentLegacyIds.add(sl.studentId);
    }
  });

  // Projeta todas as matrículas ativas cujos dias/horários/professor coincidam com esta sessão
  students.forEach(st => {
    if (st.status !== 'ativo') return;
    if (removedSet.has(st.id)) return;

    const enrollments = getStudentEnrollments(st);
    enrollments.forEach((enr, index) => {
      if (enr.isTrialClass) {
        if (!enr.trialDate || enr.trialDate !== date) return;
        if (isEnrollmentPausedOnDate(enr, date)) return;

        const enrId = enr.id || `${st.id}__enr_${index}`;
        if (
          presentEnrollmentKeys.has(`${st.id}::${enrId}`) ||
          (enr.modalityId && presentModalityKeys.has(`${st.id}::${enr.modalityId}`)) ||
          presentLegacyIds.has(st.id)
        ) {
          return;
        }

        const trialTime = enr.trialTime || enr.scheduleTime || '08:00';
        const trialInstructorSlot = {
          instructorId: enr.trialInstructorId || enr.instructorId || '',
          instructorName: enr.trialInstructorName || enr.instructorName || '',
        };
        if (trialTime !== time || !instructorMatchesSlot(trialInstructorSlot, instructor)) {
          return;
        }

        baseStudents.push({
          id: `slot-${st.id}-${date}-${time.replace(':', '')}-${enrId.slice(-6)}`,
          studentId: st.id,
          studentName: st.name,
          studentPhone: st.phone,
          studentPhoto: st.photoUrl,
          enrollmentId: enrId,
          modalityId: enr.modalityId,
          modalityName: enr.modalityName,
          attendanceStatus: 'agendado',
          isTrial: true,
          notes: `Aula Experimental (Sem custos): ${enr.modalityName}`,
        });

        presentEnrollmentKeys.add(`${st.id}::${enrId}`);
        if (enr.modalityId) {
          presentModalityKeys.add(`${st.id}::${enr.modalityId}`);
        }
        return;
      }

      if (!isDateOnOrAfterStartDate(date, enr.startDate)) return;
      if (isEnrollmentPausedOnDate(enr, date)) return;

      const enrId = enr.id || `${st.id}__enr_${index}`;
      if (
        presentEnrollmentKeys.has(`${st.id}::${enrId}`) ||
        (enr.modalityId && presentModalityKeys.has(`${st.id}::${enr.modalityId}`)) ||
        presentLegacyIds.has(st.id)
      ) {
        return;
      }

      const slots = getEnrollmentSlots(enr);
      const matchedSlot = slots.find(
        sl =>
          sl.time === time &&
          instructorMatchesSlot(sl, instructor) &&
          DAY_ALIAS_TO_NUMBER[normalizeText(sl.day)] === dayOfWeek
      );
      if (!matchedSlot) return;

      baseStudents.push({
        id: `slot-${st.id}-${date}-${time.replace(':', '')}-${enrId.slice(-6)}`,
        studentId: st.id,
        studentName: st.name,
        studentPhone: st.phone,
        studentPhoto: st.photoUrl,
        enrollmentId: enrId,
        modalityId: enr.modalityId,
        modalityName: enr.modalityName,
        attendanceStatus: 'agendado',
        notes: `Matrícula: ${enr.modalityName} (${matchedSlot.day} ${time})`,
      });

      presentEnrollmentKeys.add(`${st.id}::${enrId}`);
      if (enr.modalityId) {
        presentModalityKeys.add(`${st.id}::${enr.modalityId}`);
      }
    });
  });

  if (existing) {
    const out: AgendaClassSession = {
      ...existing,
      students: baseStudents,
    };
    if (mergedRemovedStudentIds.length > 0) {
      out.removedStudentIds = mergedRemovedStudentIds;
    } else {
      delete out.removedStudentIds;
    }
    return out;
  }

  return {
    id: canonicalSessionId,
    date,
    time,
    instructorId: instructor.id,
    instructorName: instructor.name,
    modalityName: 'Pilates em Aparelhos',
    maxCapacity: operatingConfig.defaultCapacity || 4,
    students: baseStudents,
  };
}

/**
 * Retorna todas as sessões efetivas (salvas + projetadas) para uma data específica e lista de professores.
 */
export function getProjectedSessionsForDate(params: {
  date: string;
  instructors: Instructor[];
  sessions: AgendaClassSession[];
  students: Student[];
  operatingConfig: StudioOperatingConfig;
}): AgendaClassSession[] {
  const { date, instructors, sessions, students, operatingConfig } = params;
  const dayOfWeek = new Date(date + 'T12:00:00').getDay();

  const result: AgendaClassSession[] = [];

  instructors.forEach(inst => {
    const timesSet = new Set<string>();

    sessions
      .filter(
        s =>
          s.date === date &&
          instructorMatchesSlot(
            { instructorId: s.instructorId || '', instructorName: s.instructorName || '' },
            inst
          ) &&
          (s.students || []).length > 0
      )
      .forEach(s => timesSet.add(s.time));

    students.forEach(st => {
      if (st.status !== 'ativo') return;
      getStudentEnrollments(st).forEach(enr => {
        if (enr.isTrialClass) {
          if (!enr.trialDate || enr.trialDate !== date) return;
          if (isEnrollmentPausedOnDate(enr, date)) return;
          const tTime = enr.trialTime || enr.scheduleTime;
          const tInstSlot = {
            instructorId: enr.trialInstructorId || enr.instructorId || '',
            instructorName: enr.trialInstructorName || enr.instructorName || '',
          };
          if (tTime && instructorMatchesSlot(tInstSlot, inst)) {
            timesSet.add(tTime);
          }
          return;
        }
        if (!isDateOnOrAfterStartDate(date, enr.startDate)) return;
        if (isEnrollmentPausedOnDate(enr, date)) return;
        const slots = getEnrollmentSlots(enr);
        slots.forEach(sl => {
          if (
            sl.time &&
            instructorMatchesSlot(sl, inst) &&
            DAY_ALIAS_TO_NUMBER[normalizeText(sl.day)] === dayOfWeek
          ) {
            timesSet.add(sl.time);
          }
        });
      });
    });

    timesSet.forEach(time => {
      const projected = getProjectedSessionFor({
        date,
        time,
        instructor: inst,
        sessions,
        students,
        operatingConfig,
      });
      if (projected.students.length > 0) {
        result.push(projected);
      }
    });
  });

  return result;
}
