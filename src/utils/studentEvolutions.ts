import { Student, StudentEvolutionRecord } from '../types/studio';
import { toLocalIsoDate } from './agendaProjection';

export interface CreateEvolutionInput {
  id?: string;
  date?: string;
  recordedAt?: string;
  sessionDate?: string;
  sessionTime?: string;
  instructorId?: string;
  instructorName?: string;
  modalityName?: string;
  note: string;
  recordedBy?: string;
}

export function getSortedStudentEvolutions(student?: Student | null): StudentEvolutionRecord[] {
  if (!student || !Array.isArray(student.evolutions)) return [];
  return [...student.evolutions].sort((a, b) => {
    const aKey = a.recordedAt || `${a.date}T00:00:00`;
    const bKey = b.recordedAt || `${b.date}T00:00:00`;
    return bKey.localeCompare(aKey);
  });
}

export function buildEvolutionRecord(
  input: CreateEvolutionInput,
  now: Date = new Date()
): StudentEvolutionRecord {
  const cleanNote = input.note.trim();
  const date = input.date || toLocalIsoDate(now);
  const recordedAt = input.recordedAt || now.toISOString();
  const id =
    input.id || `evo-${now.getTime()}-${Math.random().toString(36).slice(2, 6)}`;

  const record: StudentEvolutionRecord = {
    id,
    date,
    recordedAt,
    note: cleanNote,
  };

  if (input.sessionDate) record.sessionDate = input.sessionDate;
  if (input.sessionTime) record.sessionTime = input.sessionTime;
  if (input.instructorId) record.instructorId = input.instructorId;
  if (input.instructorName) record.instructorName = input.instructorName;
  if (input.modalityName) record.modalityName = input.modalityName;
  if (input.recordedBy?.trim()) record.recordedBy = input.recordedBy.trim();

  return record;
}

export function appendStudentEvolution(
  student: Student,
  input: CreateEvolutionInput,
  now: Date = new Date()
): Student {
  const cleanNote = input.note.trim();
  if (!cleanNote) return student;

  const newRecord = buildEvolutionRecord({ ...input, note: cleanNote }, now);
  const existing = Array.isArray(student.evolutions) ? student.evolutions : [];
  const nextEvolutions = [newRecord, ...existing].sort((a, b) => {
    const aKey = a.recordedAt || `${a.date}T00:00:00`;
    const bKey = b.recordedAt || `${b.date}T00:00:00`;
    return bKey.localeCompare(aKey);
  });

  return {
    ...student,
    evolutions: nextEvolutions,
  };
}

export function removeStudentEvolution(student: Student, evolutionId: string): Student {
  const existing = Array.isArray(student.evolutions) ? student.evolutions : [];
  const remaining = existing.filter((e) => e.id !== evolutionId);
  const next: Student = { ...student };
  if (remaining.length > 0) {
    next.evolutions = remaining;
  } else {
    delete next.evolutions;
  }
  return next;
}
