import {
  AgendaClassSession,
  CommissionOverridesMap,
  Enrollment,
  Student,
  StudentCommissionOverride,
} from '../types/studio';
import { getStudentEnrollments, withSyncedEnrollments } from './studentEnrollments';

function normalizePersonNameStrict(value?: string): string {
  return (value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');
}

function digitsOnly(value?: string): string {
  return (value || '').replace(/\D/g, '');
}

function isValidRealCpf(cpfDigits: string): boolean {
  if (cpfDigits.length !== 11) return false;
  if (/^(\d)\1{10}$/.test(cpfDigits)) return false;
  return true;
}

function isValidBirthDate(dateStr?: string): boolean {
  return Boolean(dateStr && /^\d{4}-\d{2}-\d{2}$/.test(dateStr));
}

function normalizedPhoneKey(phone?: string): string {
  const digits = digitsOnly(phone);
  if (digits.length < 8) return '';
  return digits.slice(-9);
}

/**
 * Determina se dois cadastros pertencem ao mesmo aluno (duplicata criada anteriormente).
 */
export function areStudentsSamePerson(a: Student, b: Student): boolean {
  const nameA = normalizePersonNameStrict(a.name);
  const nameB = normalizePersonNameStrict(b.name);
  if (!nameA || nameA !== nameB) return false;

  const cpfA = digitsOnly(a.cpf);
  const cpfB = digitsOnly(b.cpf);
  const realCpfA = isValidRealCpf(cpfA);
  const realCpfB = isValidRealCpf(cpfB);

  // Se ambos possuem CPF válido distinto, trata-se de homônimos diferentes
  if (realCpfA && realCpfB && cpfA !== cpfB) {
    return false;
  }

  const phoneA = normalizedPhoneKey(a.phone);
  const phoneB = normalizedPhoneKey(b.phone);
  if (phoneA && phoneB && phoneA !== phoneB) {
    return false;
  }

  const birthA = isValidBirthDate(a.birthDate) ? a.birthDate : '';
  const birthB = isValidBirthDate(b.birthDate) ? b.birthDate : '';
  if (birthA && birthB && birthA !== birthB) {
    return false;
  }

  // Corroboração positiva ou duplicata direta sem campos conflitantes
  if (realCpfA && realCpfB && cpfA === cpfB) return true;
  if (phoneA && phoneB && phoneA === phoneB) return true;
  if (birthA && birthB && birthA === birthB) return true;

  const emailA = (a.email || '').trim().toLowerCase();
  const emailB = (b.email || '').trim().toLowerCase();
  if (emailA && emailB && emailA === emailB) return true;
  if (emailA && emailB && emailA !== emailB) return false;

  return true;
}

function scorePrimaryCandidate(student: Student): number {
  let score = 0;
  if (student.status === 'ativo') score += 1000;
  if (student.signature) score += 200;
  if (student.photoUrl) score += 100;
  if (isValidRealCpf(digitsOnly(student.cpf))) score += 50;
  if (getStudentEnrollments(student).length > 0) score += 25;
  if (student.observations?.trim()) score += 10;
  return score;
}

function getEnrollmentSignature(enr: Enrollment): string {
  const sortedDays = [...(enr.scheduleDays || [])].sort().join(',');
  return [
    enr.modalityId || enr.modalityName || '',
    sortedDays,
    enr.scheduleTime || '',
    enr.instructorId || '',
    enr.startDate || '',
  ]
    .join('|')
    .toLowerCase();
}

function mergeObservations(list: Student[]): string {
  const seen = new Set<string>();
  const parts: string[] = [];
  list.forEach((s) => {
    const obs = (s.observations || '').trim();
    if (!obs) return;
    const norm = obs.toLowerCase();
    if (!seen.has(norm)) {
      seen.add(norm);
      parts.push(obs);
    }
  });
  return parts.join(' | ');
}

export interface ConsolidationResult {
  hasChanges: boolean;
  consolidatedStudents: Student[];
  updatedPrimaryStudents: Student[];
  duplicateStudentIdsToDelete: string[];
  updatedSessions: AgendaClassSession[];
  changedSessions: AgendaClassSession[];
  updatedCommissionOverrides: CommissionOverridesMap;
  overridesChanged: boolean;
  mergedGroupsCount: number;
}

/**
 * Agrupa cadastros duplicados de um mesmo aluno em um único Student,
 * preservando cada matrícula/modalidade separada no array `enrollments`,
 * remapeando sessões da agenda e ajustes manuais de comissão.
 */
export function consolidateDuplicateStudents(
  students: Student[],
  agendaSessions: AgendaClassSession[],
  commissionOverrides: CommissionOverridesMap
): ConsolidationResult {
  // Agrupamento com Union-Find / componentes conectados sobre arestas de identidade
  const groups: Student[][] = [];

  students.forEach((st) => {
    const matchingGroupIndices: number[] = [];
    groups.forEach((group, gIdx) => {
      if (group.some((member) => areStudentsSamePerson(member, st))) {
        matchingGroupIndices.push(gIdx);
      }
    });

    if (matchingGroupIndices.length === 0) {
      groups.push([st]);
    } else {
      const firstIdx = matchingGroupIndices[0];
      groups[firstIdx].push(st);
      for (let i = matchingGroupIndices.length - 1; i >= 1; i--) {
        const mergeIdx = matchingGroupIndices[i];
        groups[firstIdx].push(...groups[mergeIdx]);
        groups.splice(mergeIdx, 1);
      }
    }
  });

  const duplicateGroups = groups.filter((g) => g.length > 1);
  if (duplicateGroups.length === 0) {
    return {
      hasChanges: false,
      consolidatedStudents: students,
      updatedPrimaryStudents: [],
      duplicateStudentIdsToDelete: [],
      updatedSessions: agendaSessions,
      changedSessions: [],
      updatedCommissionOverrides: commissionOverrides,
      overridesChanged: false,
      mergedGroupsCount: 0,
    };
  }

  const dupToPrimaryInfo = new Map<
    string,
    {
      primaryStudent: Student;
      enrollmentByOldEnrId: Map<string, Enrollment>;
      defaultEnrollment?: Enrollment;
    }
  >();
  const primaryLegacyDefaultEnrId = new Map<string, string>();
  const duplicateStudentIdsToDelete: string[] = [];
  const updatedPrimaryStudents: Student[] = [];
  const consolidatedStudents: Student[] = [];

  groups.forEach((group) => {
    if (group.length === 1) {
      consolidatedStudents.push(group[0]);
      return;
    }

    // Seleciona o cadastro principal
    const sorted = [...group].sort((a, b) => {
      const diff = scorePrimaryCandidate(b) - scorePrimaryCandidate(a);
      if (diff !== 0) return diff;
      const dateA = a.createdAt || '9999-99-99';
      const dateB = b.createdAt || '9999-99-99';
      if (dateA !== dateB) return dateA.localeCompare(dateB);
      return a.id.localeCompare(b.id);
    });

    const primary = sorted[0];
    const duplicates = sorted.slice(1);

    // Coleta matrículas (ativos primeiro, principal primeiro dentro do mesmo status)
    const recordsOrderedForEnrollments = [
      ...sorted.filter((s) => s.status === 'ativo'),
      ...sorted.filter((s) => s.status !== 'ativo'),
    ];

    const mergedEnrollments: Enrollment[] = [];
    const signatureToEnr = new Map<string, Enrollment>();
    const perSourceMapping = new Map<string, Map<string, Enrollment>>();

    let enrCounter = 1;
    recordsOrderedForEnrollments.forEach((rec) => {
      const recEnrollments = getStudentEnrollments(rec);
      const sourceMap = new Map<string, Enrollment>();
      perSourceMapping.set(rec.id, sourceMap);

      recEnrollments.forEach((enr, idx) => {
        const oldId = enr.id || `${rec.id}__enr_${idx}`;
        const sig = getEnrollmentSignature(enr);
        const existingSame = signatureToEnr.get(sig);

        if (existingSame) {
          // Mescla eventual histórico mensal faltante no existente
          const mergedHistory = {
            ...(enr.monthlyPayments || {}),
            ...(existingSame.monthlyPayments || {}),
          };
          if (Object.keys(mergedHistory).length > 0) {
            existingSame.monthlyPayments = mergedHistory;
          }
          sourceMap.set(oldId, existingSame);
          return;
        }

        const assignedId =
          enr.id && !mergedEnrollments.some((m) => m.id === enr.id)
            ? enr.id
            : `${primary.id}__enr_${enrCounter++}`;

        const normalizedEnr: Enrollment = {
          ...enr,
          id: assignedId,
        };
        mergedEnrollments.push(normalizedEnr);
        signatureToEnr.set(sig, normalizedEnr);
        sourceMap.set(oldId, normalizedEnr);
      });
    });

    const earliestCreatedAt =
      sorted
        .map((s) => s.createdAt)
        .filter((d): d is string => Boolean(d))
        .sort()[0] || primary.createdAt;

    const pickFirstNonEmpty = (getter: (s: Student) => string | undefined): string => {
      for (const s of sorted) {
        const val = (getter(s) || '').trim();
        if (val) return val;
      }
      return '';
    };

    const pickValidCpf = (): string => {
      for (const s of sorted) {
        if (isValidRealCpf(digitsOnly(s.cpf))) return s.cpf;
      }
      return pickFirstNonEmpty((s) => s.cpf);
    };

    const mergedBase: Student = {
      ...primary,
      birthDate: pickFirstNonEmpty((s) => s.birthDate),
      cpf: pickValidCpf(),
      phone: pickFirstNonEmpty((s) => s.phone),
      email: pickFirstNonEmpty((s) => s.email),
      address: pickFirstNonEmpty((s) => s.address),
      photoUrl: pickFirstNonEmpty((s) => s.photoUrl) || undefined,
      emergencyContact: pickFirstNonEmpty((s) => s.emergencyContact),
      emergencyPhone: pickFirstNonEmpty((s) => s.emergencyPhone),
      profession: pickFirstNonEmpty((s) => s.profession),
      observations: mergeObservations(sorted),
      consentImageUse: sorted.some((s) => s.consentImageUse),
      consentMedicalCertificate: sorted.some((s) => s.consentMedicalCertificate),
      status: sorted.some((s) => s.status === 'ativo') ? 'ativo' : 'inativo',
      signature: pickFirstNonEmpty((s) => s.signature) || undefined,
      createdAt: earliestCreatedAt,
    };

    const syncedPrimary = withSyncedEnrollments(mergedBase, mergedEnrollments);
    updatedPrimaryStudents.push(syncedPrimary);
    consolidatedStudents.push(syncedPrimary);

    const primaryMap = perSourceMapping.get(primary.id);
    if (primaryMap && syncedPrimary.enrollment?.id) {
      const firstMapped = Array.from(primaryMap.values())[0];
      primaryLegacyDefaultEnrId.set(
        primary.id,
        firstMapped?.id || syncedPrimary.enrollment.id
      );
    }

    duplicates.forEach((dup) => {
      duplicateStudentIdsToDelete.push(dup.id);
      const dupMap = perSourceMapping.get(dup.id) || new Map<string, Enrollment>();
      const defaultEnr =
        Array.from(dupMap.values())[0] || syncedPrimary.enrollment;
      dupToPrimaryInfo.set(dup.id, {
        primaryStudent: syncedPrimary,
        enrollmentByOldEnrId: dupMap,
        defaultEnrollment: defaultEnr,
      });
    });
  });

  // Remapeia sessões da Agenda vinculadas aos IDs duplicados removidos
  const changedSessionIds = new Set<string>();
  const updatedSessions = agendaSessions.map((sess) => {
    let sessionModified = false;

    const nextRemovedIds = (sess.removedStudentIds || []).map((id) => {
      const target = dupToPrimaryInfo.get(id);
      if (target) {
        sessionModified = true;
        return target.primaryStudent.id;
      }
      return id;
    });
    const dedupedRemovedIds = Array.from(new Set(nextRemovedIds));

    const nextStudents: typeof sess.students = [];
    const seenSlotSignatures = new Set<string>();

    sess.students.forEach((slot) => {
      const target = dupToPrimaryInfo.get(slot.studentId);
      if (!target) {
        const sig = `${slot.studentId}::${slot.modalityId || slot.enrollmentId || ''}::${Boolean(
          slot.isReplacement
        )}`;
        if (!seenSlotSignatures.has(sig)) {
          seenSlotSignatures.add(sig);
          nextStudents.push(slot);
        }
        return;
      }

      sessionModified = true;
      const mappedEnr =
        (slot.enrollmentId && target.enrollmentByOldEnrId.get(slot.enrollmentId)) ||
        target.defaultEnrollment;

      const nextSlot = {
        ...slot,
        id: slot.id.startsWith(`slot-${slot.studentId}-`)
          ? slot.id.replace(`slot-${slot.studentId}-`, `slot-${target.primaryStudent.id}-`) +
            (mappedEnr?.id ? `-${mappedEnr.id.slice(-6)}` : '')
          : slot.id,
        studentId: target.primaryStudent.id,
        studentName: target.primaryStudent.name,
        studentPhone: target.primaryStudent.phone,
        studentPhoto: target.primaryStudent.photoUrl,
        enrollmentId: mappedEnr?.id || slot.enrollmentId,
        modalityId: mappedEnr?.modalityId || slot.modalityId,
        modalityName: mappedEnr?.modalityName || slot.modalityName,
        notes:
          slot.notes ||
          (mappedEnr?.modalityName
            ? `Matrícula: ${mappedEnr.modalityName}`
            : undefined),
      };

      const sig = `${nextSlot.studentId}::${nextSlot.modalityId || nextSlot.enrollmentId || ''}::${Boolean(
        nextSlot.isReplacement
      )}`;
      if (!seenSlotSignatures.has(sig)) {
        seenSlotSignatures.add(sig);
        nextStudents.push(nextSlot);
      }
    });

    if (!sessionModified) return sess;
    changedSessionIds.add(sess.id);

    const result: AgendaClassSession = {
      ...sess,
      students: nextStudents,
    };
    if (dedupedRemovedIds.length > 0) {
      result.removedStudentIds = dedupedRemovedIds;
    } else {
      delete result.removedStudentIds;
    }
    return result;
  });

  const changedSessions = updatedSessions.filter((s) => changedSessionIds.has(s.id));

  // Remapeia overrides manuais de comissão
  let overridesChanged = false;
  const updatedCommissionOverrides: CommissionOverridesMap = {};

  Object.entries(commissionOverrides || {}).forEach(([periodKey, entries]) => {
    const nextEntries: Record<string, StudentCommissionOverride> = {};

    Object.entries(entries || {}).forEach(([rawKey, ov]) => {
      const dupTarget = dupToPrimaryInfo.get(ov.studentId);

      // Caso o próprio aluno principal tenha mais de uma matrícula agora e possua override legado `mensalidade__id`
      if (!dupTarget) {
        const primaryDefaultEnrId = primaryLegacyDefaultEnrId.get(ov.studentId);
        if (rawKey === `mensalidade__${ov.studentId}` && primaryDefaultEnrId) {
          const newKey = `mensalidade__${ov.studentId}__${primaryDefaultEnrId}`;
          nextEntries[newKey] = {
            ...ov,
            itemKey: newKey,
          };
          overridesChanged = true;
        } else {
          nextEntries[rawKey] = ov;
        }
        return;
      }

      overridesChanged = true;
      const primary = dupTarget.primaryStudent;
      let nextKey = rawKey;

      if (rawKey.startsWith(`manual__${ov.studentId}`)) {
        nextKey = `manual__${primary.id}`;
      } else if (rawKey === `mensalidade__${ov.studentId}`) {
        const mappedEnr = dupTarget.defaultEnrollment;
        nextKey = mappedEnr?.id
          ? `mensalidade__${primary.id}__${mappedEnr.id}`
          : `mensalidade__${primary.id}`;
      } else if (rawKey.startsWith(`mensalidade__${ov.studentId}__`)) {
        const oldEnrId = rawKey.slice(`mensalidade__${ov.studentId}__`.length);
        const mappedEnr =
          dupTarget.enrollmentByOldEnrId.get(oldEnrId) || dupTarget.defaultEnrollment;
        nextKey = mappedEnr?.id
          ? `mensalidade__${primary.id}__${mappedEnr.id}`
          : `mensalidade__${primary.id}`;
      } else {
        nextKey = rawKey.replace(ov.studentId, primary.id);
      }

      const existingOverride = nextEntries[nextKey];
      if (!existingOverride) {
        nextEntries[nextKey] = {
          ...ov,
          itemKey: nextKey,
          studentId: primary.id,
          studentName: primary.name,
        };
      } else {
        nextEntries[nextKey] = {
          ...existingOverride,
          customAmount: existingOverride.customAmount + ov.customAmount,
          notes: [existingOverride.notes, ov.notes].filter(Boolean).join(' | ') || undefined,
        };
      }
    });

    updatedCommissionOverrides[periodKey] = nextEntries;
  });

  return {
    hasChanges: true,
    consolidatedStudents,
    updatedPrimaryStudents,
    duplicateStudentIdsToDelete,
    updatedSessions,
    changedSessions,
    updatedCommissionOverrides,
    overridesChanged,
    mergedGroupsCount: duplicateGroups.length,
  };
}
