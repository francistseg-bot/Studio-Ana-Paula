import React, { useEffect, useMemo, useState } from 'react';
import { 
  X, 
  Calendar, 
  Clock, 
  User, 
  AlertCircle, 
  CheckCircle2, 
  Sparkles,
  ArrowRight,
  DollarSign,
  Users
} from 'lucide-react';
import { 
  ClassStudentSlot, 
  AgendaClassSession, 
  Instructor, 
  Modality,
  Student,
  StudioOperatingConfig
} from '../../types/studio';
import { getEffectiveScheduleForInstructor, getSlotsForDay } from '../../utils/scheduleSlots';
import { getProjectedSessionFor, toLocalIsoDate } from '../../utils/agendaProjection';
import { formatIsoDateBr } from '../../utils/billingStatus';

interface RemarcarHorarioModalProps {
  slot: ClassStudentSlot;
  sourceSession: AgendaClassSession;
  sessions: AgendaClassSession[];
  students: Student[];
  instructors: Instructor[];
  canSeeAllCounts?: boolean;
  permittedInstructorId?: string;
  modalities: Modality[];
  operatingConfig: StudioOperatingConfig;
  onConfirmReschedule: (
    sourceSessionId: string,
    slotId: string,
    targetDate: string,
    targetTime: string,
    targetInstructorId: string,
    additionalCommission: number
  ) => void;
  onClose: () => void;
}

function getNextEnabledDateIso(
  config: StudioOperatingConfig,
  instructorId: string,
  baseDate: Date = new Date()
): string {
  const schedule = getEffectiveScheduleForInstructor(config, instructorId);
  for (let offset = 1; offset <= 14; offset++) {
    const candidate = new Date(baseDate.getFullYear(), baseDate.getMonth(), baseDate.getDate() + offset, 12, 0, 0);
    const daySlots = getSlotsForDay(schedule, candidate.getDay());
    if (daySlots.length > 0) {
      return toLocalIsoDate(candidate);
    }
  }
  const fallback = new Date(baseDate.getFullYear(), baseDate.getMonth(), baseDate.getDate() + 1, 12, 0, 0);
  return toLocalIsoDate(fallback);
}

export const RemarcarHorarioModal: React.FC<RemarcarHorarioModalProps> = ({
  slot,
  sourceSession,
  sessions,
  students,
  instructors,
  canSeeAllCounts = true,
  permittedInstructorId,
  modalities,
  operatingConfig,
  onConfirmReschedule,
  onClose,
}) => {
  const initialDateIso = useMemo(
    () => getNextEnabledDateIso(operatingConfig, sourceSession.instructorId),
    [operatingConfig, sourceSession.instructorId]
  );

  const initialDaySlots = useMemo(() => {
    const d = new Date(initialDateIso + 'T12:00:00');
    return getSlotsForDay(
      getEffectiveScheduleForInstructor(operatingConfig, sourceSession.instructorId),
      d.getDay()
    );
  }, [initialDateIso, operatingConfig, sourceSession.instructorId]);

  const [targetDate, setTargetDate] = useState<string>(initialDateIso);
  const [targetInstructorId, setTargetInstructorId] = useState<string>(sourceSession.instructorId);
  const [targetTime, setTargetTime] = useState<string>(
    initialDaySlots.includes(sourceSession.time)
      ? sourceSession.time
      : initialDaySlots[0] || ''
  );
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Find modality "reposicao" to get configured additional fee
  const reposicaoModality =
    modalities.find(m => m.billingType === 'reposicao' && m.active) ||
    modalities.find(m => m.billingType === 'reposicao');
  const configuredAdditionalFee =
    typeof reposicaoModality?.additionalTeacherFee === 'number' && reposicaoModality.additionalTeacherFee >= 0
      ? reposicaoModality.additionalTeacherFee
      : 15.00;

  const isDifferentInstructor = targetInstructorId !== sourceSession.instructorId;
  const additionalCommission = isDifferentInstructor ? configuredAdditionalFee : 0;

  const selectedInstructor = instructors.find(i => i.id === targetInstructorId) || instructors[0];
  const originalInstructor = instructors.find(i => i.id === sourceSession.instructorId) || {
    id: sourceSession.instructorId,
    name: sourceSession.instructorName,
  };

  // Horários dinâmicos conforme janela cadastrada em 3. Agenda
  const TIME_SLOTS = useMemo(() => {
    if (!targetDate || !/^\d{4}-\d{2}-\d{2}$/.test(targetDate)) return [];
    const targetDayOfWeek = new Date(targetDate + 'T12:00:00').getDay();
    if (Number.isNaN(targetDayOfWeek)) return [];
    return getSlotsForDay(
      getEffectiveScheduleForInstructor(operatingConfig, targetInstructorId),
      targetDayOfWeek
    );
  }, [targetDate, targetInstructorId, operatingConfig]);

  // Mantém o horário selecionado sempre válido ao trocar data ou professor
  useEffect(() => {
    if (TIME_SLOTS.length === 0) {
      if (targetTime !== '') setTargetTime('');
      return;
    }
    if (!TIME_SLOTS.includes(targetTime)) {
      setTargetTime(TIME_SLOTS[0]);
    }
  }, [TIME_SLOTS, targetTime]);

  const canInspectTargetCount =
    canSeeAllCounts || (permittedInstructorId && targetInstructorId === permittedInstructorId);

  // Helper to get current student count of a slot on the target date (capacidade livre)
  const getSlotInfo = (time: string) => {
    if (!canInspectTargetCount || !time) return { count: null as number | null };
    const instObj = instructors.find(i => i.id === targetInstructorId);
    if (!instObj) return { count: null as number | null };
    const projected = getProjectedSessionFor({
      date: targetDate,
      time,
      instructor: instObj,
      sessions,
      students,
      operatingConfig,
    });
    return { count: projected.students.length };
  };

  const currentSlotInfo = getSlotInfo(targetTime);
  const canConfirm = Boolean(
    !isSubmitting &&
      targetDate &&
      /^\d{4}-\d{2}-\d{2}$/.test(targetDate) &&
      targetInstructorId &&
      targetTime &&
      TIME_SLOTS.includes(targetTime)
  );

  const handleConfirm = () => {
    if (!canConfirm) return;
    setIsSubmitting(true);
    onConfirmReschedule(
      sourceSession.id,
      slot.id,
      targetDate,
      targetTime,
      targetInstructorId,
      additionalCommission
    );
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4 overflow-y-auto">
      <div className="bg-white rounded-2xl border border-zinc-200 shadow-2xl max-w-xl w-full p-5 sm:p-6 animate-in fade-in zoom-in-95 duration-150 my-auto text-xs flex flex-col space-y-4">
        
        {/* Header */}
        <div className="flex items-center justify-between pb-3 border-b border-zinc-100">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-xl bg-purple-100 text-purple-900">
              <Calendar className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-zinc-900">
                Remarcar Horário de Reposição
              </h3>
              <p className="text-[11px] text-zinc-500">
                Aluno com falta pré-avisada tem direito a agendamento de reposição
              </p>
            </div>
          </div>

          <button
            onClick={onClose}
            className="p-1 rounded-lg text-zinc-400 hover:text-zinc-700"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Student & Origin Session Info Box */}
        <div className="p-3.5 rounded-xl bg-zinc-50 border border-zinc-200 space-y-2">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <div className="w-8 h-8 rounded-full bg-teal-100 text-teal-900 flex items-center justify-center font-bold text-xs">
                {slot.studentName.split(' ').map(n => n[0]).slice(0, 2).join('')}
              </div>
              <div>
                <h4 className="font-bold text-zinc-900 text-xs">{slot.studentName}</h4>
                <span className="text-[11px] text-zinc-500">{slot.studentPhone}</span>
              </div>
            </div>

            <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-amber-100 text-amber-800 border border-amber-200">
              Falta c/ Aviso Prévio
            </span>
          </div>

          <div className="pt-2 border-t border-zinc-200/60 flex items-center justify-between text-[11px] text-zinc-600 gap-2 flex-wrap">
            <span>Aula original perdida:</span>
            <strong>{formatIsoDateBr(sourceSession.date)} às {sourceSession.time} com {originalInstructor.name}</strong>
          </div>
        </div>

        {/* Form: Escolha do Novo Horário */}
        <div className="space-y-3">
          
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {/* 1. Data da Reposição */}
            <div>
              <label className="text-zinc-700 font-semibold block mb-1">
                Data da Reposição *
              </label>
              <input
                type="date"
                required
                value={targetDate}
                onChange={(e) => setTargetDate(e.target.value)}
                className="w-full min-h-[40px] bg-zinc-50 border border-zinc-200 rounded-lg p-2 font-mono text-zinc-900 focus:outline-none focus:ring-1 focus:ring-teal-600"
              />
            </div>

            {/* 2. Professor da Reposição */}
            <div>
              <label className="text-zinc-700 font-semibold block mb-1">
                Professor Escolhido *
              </label>
              <select
                value={targetInstructorId}
                onChange={(e) => setTargetInstructorId(e.target.value)}
                className="w-full min-h-[40px] bg-zinc-50 border border-zinc-200 rounded-lg p-2 text-zinc-900 font-semibold focus:outline-none focus:ring-1 focus:ring-teal-600"
              >
                {instructors.map((inst) => (
                  <option key={inst.id} value={inst.id}>
                    {inst.name} {inst.id === sourceSession.instructorId ? '(Mesmo Professor)' : '(Outro Professor)'}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* 3. Horários Disponíveis para a Data e Professor Selecionados */}
          <div>
            <div className="flex items-center justify-between gap-2 mb-1.5 flex-wrap">
              <label className="text-zinc-700 font-semibold block">
                Selecione o Horário para Reposição (Capacidade livre) *
              </label>
              {currentSlotInfo.count !== null && (
                <span className="text-[11px] text-zinc-500">
                  Alocados no horário: {currentSlotInfo.count} {currentSlotInfo.count === 1 ? 'aluno' : 'alunos'}
                </span>
              )}
            </div>

            {TIME_SLOTS.length === 0 ? (
              <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-center text-amber-900 font-medium">
                Não há horários de atendimento configurados para este dia/professor. Escolha outra data ou professor.
              </div>
            ) : (
              <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
                {TIME_SLOTS.map((t) => {
                  const info = getSlotInfo(t);
                  const isSelected = targetTime === t;

                  return (
                    <button
                      key={t}
                      type="button"
                      onClick={() => setTargetTime(t)}
                      className={`min-h-[44px] py-2 px-1 rounded-xl border text-center transition-all flex flex-col items-center justify-center ${
                        isSelected
                          ? 'bg-purple-600 text-white border-purple-600 font-bold shadow-2xs'
                          : 'bg-white border-zinc-200 text-zinc-800 hover:border-purple-300 hover:bg-purple-50/40'
                      }`}
                    >
                      <span className="font-mono text-xs">{t}</span>
                      {info.count !== null && (
                        <span className={`text-[9px] mt-0.5 ${isSelected ? 'text-purple-200' : 'text-zinc-400'}`}>
                          {info.count === 0 ? 'Livre' : `${info.count} al.`}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Banner de Comissão Adicional quando for outro professor */}
          {isDifferentInstructor ? (
            <div className="p-3.5 rounded-xl bg-purple-50 border border-purple-200 space-y-1.5 text-purple-950">
              <div className="flex items-center gap-2 font-bold text-xs">
                <Sparkles className="w-4 h-4 text-purple-600 shrink-0" />
                <span>Aula de Reposição com Professor Substituto (Rateio)!</span>
              </div>
              <p className="text-[11px] text-purple-800 leading-relaxed">
                O aluno terá sua aula com <strong>{selectedInstructor?.name}</strong> (diferente do professor original {originalInstructor.name}).
              </p>
              <div className="pt-1.5 border-t border-purple-200 space-y-1 text-xs font-bold">
                <div className="flex items-center justify-between text-purple-900">
                  <span>Crédito na Comissão do Substituto ({selectedInstructor?.name}):</span>
                  <span className="font-mono text-sm font-extrabold text-purple-950">
                    + R$ {configuredAdditionalFee.toFixed(2)}
                  </span>
                </div>
                <div className="flex items-center justify-between text-rose-800">
                  <span>Desconto na Comissão Original ({originalInstructor.name}):</span>
                  <span className="font-mono text-sm font-extrabold text-rose-700">
                    - R$ {configuredAdditionalFee.toFixed(2)}
                  </span>
                </div>
              </div>
            </div>
          ) : (
            <div className="p-3 rounded-xl bg-teal-50/70 border border-teal-200 text-teal-900 flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-teal-600 shrink-0" />
              <span className="text-[11px]">
                Reposição com o mesmo professor da matrícula ({originalInstructor.name}). Não incide adicional de substituição.
              </span>
            </div>
          )}

        </div>

        {/* Footer Actions */}
        <div className="pt-3 border-t border-zinc-100 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <span className="text-[11px] text-zinc-500">
            {canConfirm
              ? `Será agendada em ${formatIsoDateBr(targetDate)} às ${targetTime}.`
              : 'Selecione uma data e horário válidos para confirmar.'}
          </span>
          <div className="flex gap-2 justify-end">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[40px] px-4 py-2 text-zinc-600 hover:bg-zinc-100 rounded-lg font-medium"
            >
              Cancelar
            </button>
            <button
              type="button"
              disabled={!canConfirm}
              onClick={handleConfirm}
              className="min-h-[40px] flex items-center gap-1.5 px-5 py-2 bg-purple-600 hover:bg-purple-500 disabled:opacity-40 disabled:cursor-not-allowed text-white rounded-lg font-semibold transition-colors shadow-2xs"
            >
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>Confirmar Remarcação</span>
            </button>
          </div>
        </div>

      </div>
    </div>
  );
};
