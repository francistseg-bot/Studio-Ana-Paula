import React, { useState } from 'react';
import { 
  X, 
  User, 
  Calendar, 
  Phone, 
  MessageSquare, 
  CheckCircle2, 
  AlertCircle, 
  FileText, 
  BookmarkCheck,
  Briefcase,
  Activity,
  MapPin,
  Mail,
  FileCheck,
  UserX,
  UserCheck,
  Clock,
  PauseCircle,
  PlayCircle,
  Plus,
  Trash2,
  ClipboardList
} from 'lucide-react';
import { Student } from '../../types/studio';
import {
  formatIsoDateBr,
  getEffectiveBillingStatus,
  hasScheduledOrActivePause,
  isEnrollmentPausedOnDate,
} from '../../utils/billingStatus';
import { toLocalIsoDate } from '../../utils/agendaProjection';
import {
  formatEnrollmentInstructorsSummary,
  getEnrollmentInstructorShares,
  getEnrollmentSlots,
  hasDistinctSlotTimesOrInstructors,
} from '../../utils/enrollmentSchedule';
import {
  getEnrollmentDiscountedFee,
  getEnrollmentOriginalFee,
  getEnrollmentRecurringDiscountPercent,
  hasEnrollmentRecurringDiscount,
} from '../../utils/enrollmentPricing';
import { calculateStudioTenure } from '../../utils/studentTenure';
import {
  getEarliestEnrollmentStartDate,
  getStudentEffectiveBillingStatus,
  getStudentEnrollments,
  withSyncedEnrollments,
} from '../../utils/studentEnrollments';
import {
  CreateEvolutionInput,
  getSortedStudentEvolutions,
} from '../../utils/studentEvolutions';
import { getPlanColorTheme, getPlanPeriodLabel } from '../../utils/modalityPlans';

interface StudentDetailViewProps {
  student: Student;
  onClose: () => void;
  onTogglePaymentStatus: (
    studentId: string,
    paidAmount?: number,
    paymentDate?: string,
    paymentMethod?: undefined,
    targetPeriod?: undefined,
    targetEnrollmentId?: string
  ) => void;
  onToggleStudentStatus?: (studentId: string) => void;
  onUpdateStudent?: (student: Student) => void;
  onAddStudentEvolution?: (studentId: string, evolution: CreateEvolutionInput) => void;
  onDeleteStudentEvolution?: (studentId: string, evolutionId: string) => void;
  onEmitContract?: (student: Student) => void;
  canManagePayments?: boolean;
  canViewFinancialInfo?: boolean;
}

export const StudentDetailView: React.FC<StudentDetailViewProps> = ({
  student,
  onClose,
  onTogglePaymentStatus,
  onToggleStudentStatus,
  onUpdateStudent,
  onAddStudentEvolution,
  onDeleteStudentEvolution,
  onEmitContract,
  canManagePayments = true,
  canViewFinancialInfo = true,
}) => {
  const todayIso = toLocalIsoDate(new Date());
  const enrollments = getStudentEnrollments(student);
  const evolutions = getSortedStudentEvolutions(student);
  const cycleSummary = getStudentEffectiveBillingStatus(student);
  const earliestStartDate = getEarliestEnrollmentStartDate(student);
  const overallTenure = calculateStudioTenure(earliestStartDate);

  const [isAddingEvolution, setIsAddingEvolution] = useState(false);
  const [newEvolutionNote, setNewEvolutionNote] = useState('');

  const formatRecordedTime = (recordedAt?: string): string => {
    if (!recordedAt) return '';
    const d = new Date(recordedAt);
    if (Number.isNaN(d.getTime())) return '';
    return d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
  };

  const handleSaveManualEvolution = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = newEvolutionNote.trim();
    if (!clean || !onAddStudentEvolution) return;
    onAddStudentEvolution(student.id, {
      date: todayIso,
      note: clean,
    });
    setNewEvolutionNote('');
    setIsAddingEvolution(false);
  };

  const handleResumeSingleEnrollment = (targetId: string) => {
    if (!onUpdateStudent) return;
    const nextEnrollments = enrollments.map((enr, index) => {
      const enrId = enr.id || `${student.id}__enr_${index}`;
      if (enrId !== targetId) return enr;
      const next = { ...enr };
      delete next.pauseStartDate;
      delete next.pauseEndDate;
      delete next.pauseReason;
      return next;
    });
    onUpdateStudent(withSyncedEnrollments(student, nextEnrollments));
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4 overflow-y-auto">
      <div className="bg-white rounded-2xl border border-zinc-200 shadow-2xl max-w-xl w-full p-6 animate-in fade-in zoom-in-95 duration-150 my-auto text-xs space-y-5">
        
        {/* Header */}
        <div className="flex items-start justify-between pb-3 border-b border-zinc-100">
          <div className="flex items-center gap-3">
            {student.photoUrl ? (
              <img
                src={student.photoUrl}
                alt={student.name}
                className="w-14 h-14 rounded-2xl object-cover ring-2 ring-teal-500/40 shrink-0"
              />
            ) : (
              <div className="w-12 h-12 rounded-2xl bg-teal-100 text-teal-900 flex items-center justify-center font-bold text-base shrink-0">
                {student.name.split(' ').map(n => n[0]).slice(0, 2).join('')}
              </div>
            )}
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h3 className="text-base font-bold text-zinc-900">
                  {student.name}
                </h3>
                <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                  student.status === 'ativo' ? 'bg-teal-50 text-teal-800 border border-teal-200/60' : 'bg-zinc-100 text-zinc-600 border border-zinc-200'
                }`}>
                  {student.status === 'ativo' ? '● Aluno Ativo' : '○ Aluno Inativo'}
                </span>

                {/* BOTÃO INATIVAR / REATIVAR NO HEADER */}
                {onToggleStudentStatus && (
                  <button
                    onClick={() => onToggleStudentStatus(student.id)}
                    className={`flex items-center gap-1 px-2.5 py-0.5 rounded-lg text-[11px] font-semibold border transition-all shadow-2xs ${
                      student.status === 'ativo'
                        ? 'bg-amber-50 hover:bg-amber-100 text-amber-800 border-amber-300'
                        : 'bg-teal-50 hover:bg-teal-100 text-teal-800 border-teal-300'
                    }`}
                    title={
                      student.status === 'ativo'
                        ? 'Inativar aluno caso pare de fazer as aulas'
                        : 'Reativar aluno na plataforma'
                    }
                  >
                    {student.status === 'ativo' ? (
                      <>
                        <UserX className="w-3.5 h-3.5 text-amber-700" />
                        <span>Inativar Aluno</span>
                      </>
                    ) : (
                      <>
                        <UserCheck className="w-3.5 h-3.5 text-teal-700" />
                        <span>Reativar Aluno</span>
                      </>
                    )}
                  </button>
                )}
              </div>
              <p className="text-[11px] text-zinc-500 mt-0.5">
                CPF: {student.cpf || 'Não cadastrado'} · Nasc: {student.birthDate}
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

        {/* Contact, Email and Address Details */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3.5 rounded-xl bg-zinc-50 border border-zinc-100 text-xs">
          <div>
            <span className="text-[10px] font-bold text-zinc-400 uppercase tracking-wider block mb-0.5">
              Telefone / WhatsApp
            </span>
            <div className="font-mono text-zinc-800 font-semibold flex items-center gap-1.5">
              <Phone className="w-3.5 h-3.5 text-teal-600" />
              <span>{student.phone}</span>
            </div>
          </div>

          <div>
            <span className="text-[10px] font-bold text-zinc-400 uppercase tracking-wider block mb-0.5">
              E-mail
            </span>
            <div className="text-zinc-800 flex items-center gap-1.5 truncate">
              <Mail className="w-3.5 h-3.5 text-zinc-500" />
              <span className="truncate">{student.email || 'Não informado'}</span>
            </div>
          </div>

          <div className="sm:col-span-2">
            <span className="text-[10px] font-bold text-zinc-400 uppercase tracking-wider block mb-0.5">
              Endereço Residencial
            </span>
            <div className="text-zinc-800 flex items-center gap-1.5">
              <MapPin className="w-3.5 h-3.5 text-zinc-500 shrink-0" />
              <span>{student.address || 'Endereço não cadastrado'}</span>
            </div>
          </div>

          <div>
            <span className="text-[10px] font-bold text-zinc-400 uppercase tracking-wider block mb-0.5">
              Profissão
            </span>
            <div className="text-zinc-800 flex items-center gap-1.5">
              <Briefcase className="w-3.5 h-3.5 text-zinc-500" />
              <span>{student.profession || 'Não informada'}</span>
            </div>
          </div>

          <div>
            <span className="text-[10px] font-bold text-zinc-400 uppercase tracking-wider block mb-0.5">
              Contato de Emergência
            </span>
            <div className="text-zinc-700 flex items-center justify-between">
              <span>{student.emergencyContact || 'Não informado'}</span>
              <span className="font-mono text-zinc-500">{student.emergencyPhone}</span>
            </div>
          </div>
        </div>

        {/* Observations / Queixas Clínicas */}
        <div className="p-3.5 rounded-xl border border-zinc-200 space-y-1">
          <div className="flex items-center gap-1.5 text-zinc-900 font-bold">
            <Activity className="w-3.5 h-3.5 text-teal-700" />
            <span>Observações Clínicas & Histórico:</span>
          </div>
          <p className="text-zinc-700 leading-relaxed pt-1">
            {student.observations || 'Nenhuma observação clínica registrada.'}
          </p>
        </div>

        {/* Evolução do Aluno / Paciente (Histórico de Atendimentos) */}
        <div className="p-3.5 rounded-xl border border-teal-200/80 bg-teal-50/30 space-y-3">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div className="flex items-center gap-1.5 text-zinc-900 font-bold">
              <ClipboardList className="w-4 h-4 text-teal-700" />
              <span>Evolução do Aluno / Paciente</span>
              <span className="px-1.5 py-0.5 rounded bg-teal-100 text-teal-900 font-mono text-[10px] font-bold">
                {evolutions.length}
              </span>
            </div>

            {onAddStudentEvolution && (
              <button
                type="button"
                onClick={() => setIsAddingEvolution((prev) => !prev)}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white hover:bg-teal-50 text-teal-800 border border-teal-300 font-semibold text-[11px] transition-colors"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{isAddingEvolution ? 'Fechar' : 'Nova Evolução'}</span>
              </button>
            )}
          </div>

          {isAddingEvolution && onAddStudentEvolution && (
            <form onSubmit={handleSaveManualEvolution} className="p-3 rounded-xl bg-white border border-teal-200 space-y-2">
              <div className="flex items-center justify-between text-[10.5px]">
                <span className="font-bold text-zinc-700">Novo registro de evolução</span>
                <span className="font-mono text-teal-800 font-semibold">
                  Data: {formatIsoDateBr(todayIso)}
                </span>
              </div>
              <textarea
                rows={3}
                autoFocus
                value={newEvolutionNote}
                onChange={(e) => setNewEvolutionNote(e.target.value)}
                placeholder="Descreva a evolução, evolução postural, carga ou observação do atendimento..."
                className="w-full bg-zinc-50 border border-zinc-200 rounded-lg p-2.5 text-zinc-900 text-xs focus:bg-white focus:outline-none focus:ring-1 focus:ring-teal-600"
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setIsAddingEvolution(false);
                    setNewEvolutionNote('');
                  }}
                  className="px-3 py-1.5 rounded-lg text-zinc-600 hover:bg-zinc-100 font-medium text-[11px]"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={!newEvolutionNote.trim()}
                  className="px-3.5 py-1.5 rounded-lg bg-teal-600 hover:bg-teal-500 disabled:opacity-40 text-white font-semibold text-[11px]"
                >
                  Gravar Evolução
                </button>
              </div>
            </form>
          )}

          {evolutions.length === 0 ? (
            <p className="text-[11px] text-zinc-500 italic bg-white/80 p-3 rounded-lg border border-zinc-200/70">
              Nenhuma evolução registrada até o momento. Ao marcar presença na Agenda e optar por adicionar observação, o registro aparecerá aqui com a data de inclusão.
            </p>
          ) : (
            <div className="max-h-60 overflow-y-auto space-y-2 pr-1">
              {evolutions.map((evo) => {
                const timeStr = formatRecordedTime(evo.recordedAt);
                return (
                  <div
                    key={evo.id}
                    className="p-3 rounded-xl bg-white border border-zinc-200/90 shadow-2xs space-y-1.5"
                  >
                    <div className="flex items-start justify-between gap-2 flex-wrap">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-teal-50 text-teal-900 border border-teal-200 font-mono font-bold text-[10px]">
                          <Calendar className="w-3 h-3 text-teal-700" />
                          <span>
                            {formatIsoDateBr(evo.date)}
                            {timeStr ? ` às ${timeStr}` : ''}
                          </span>
                        </span>

                        {evo.modalityName && (
                          <span className="px-1.5 py-0.5 rounded bg-zinc-100 text-zinc-700 font-semibold text-[10px]">
                            {evo.modalityName}
                          </span>
                        )}

                        {evo.sessionDate && evo.sessionTime && (
                          <span className="text-[10px] text-zinc-500">
                            Aula: {formatIsoDateBr(evo.sessionDate)} {evo.sessionTime}
                          </span>
                        )}
                      </div>

                      {onDeleteStudentEvolution && (
                        <button
                          type="button"
                          onClick={() => onDeleteStudentEvolution(student.id, evo.id)}
                          className="text-zinc-400 hover:text-rose-600 p-0.5 transition-colors"
                          title="Excluir registro de evolução"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>

                    <p className="text-xs text-zinc-800 leading-relaxed whitespace-pre-wrap">
                      {evo.note}
                    </p>

                    {(evo.instructorName || evo.recordedBy) && (
                      <div className="text-[10px] text-zinc-500 pt-0.5 border-t border-zinc-100 flex items-center justify-between gap-2 flex-wrap">
                        {evo.instructorName && <span>Prof.: {evo.instructorName}</span>}
                        {evo.recordedBy && <span>Registrado por: {evo.recordedBy}</span>}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Termos de Consentimento Contratuais (Sim / Não) */}
        <div className="p-3.5 rounded-xl bg-zinc-50 border border-zinc-200 space-y-2">
          <span className="text-[10px] font-bold text-zinc-500 uppercase tracking-wider block">
            Consentimentos & Obrigações Contratuais
          </span>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
            <div className={`p-2.5 rounded-lg border flex items-start gap-2 ${
              student.consentImageUse 
                ? 'bg-teal-50/70 border-teal-200 text-teal-900' 
                : 'bg-zinc-100 border-zinc-200 text-zinc-700'
            }`}>
              {student.consentImageUse ? (
                <CheckCircle2 className="w-4 h-4 text-teal-600 shrink-0 mt-0.5" />
              ) : (
                <AlertCircle className="w-4 h-4 text-zinc-400 shrink-0 mt-0.5" />
              )}
              <div>
                <span className="font-bold block">Uso de Imagem nas Redes:</span>
                <span className="text-[11px]">
                  {student.consentImageUse ? 'SIM — Autorizado expressamente' : 'NÃO — Imagem não autorizada'}
                </span>
              </div>
            </div>

            <div className={`p-2.5 rounded-lg border flex items-start gap-2 ${
              student.consentMedicalCertificate 
                ? 'bg-emerald-50/70 border-emerald-200 text-emerald-900' 
                : 'bg-amber-50 border-amber-200 text-amber-900'
            }`}>
              {student.consentMedicalCertificate ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
              ) : (
                <AlertCircle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
              )}
              <div>
                <span className="font-bold block">Atestado Médico Anual:</span>
                <span className="text-[11px]">
                  {student.consentMedicalCertificate ? 'SIM — Ciente da apresentação anual' : 'NÃO — Pendente de comprovação'}
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* Enrollments Cards */}
        {enrollments.length > 0 ? (
          <div className="space-y-3">
            {enrollments.length > 1 && canViewFinancialInfo && cycleSummary.billableCount > 0 && (
              <div className="p-3.5 rounded-xl bg-zinc-900 text-white flex items-center justify-between gap-3">
                <div>
                  <span className="text-[10px] font-bold uppercase tracking-wider text-teal-400 block">
                    Resumo Consolidado ({enrollments.length} Modalidades)
                  </span>
                  <div className="font-mono font-extrabold text-base text-white mt-0.5">
                    Total Mensal: R$ {cycleSummary.discountedTotal.toFixed(2)}
                  </div>
                  {overallTenure && (
                    <span className="text-[10px] text-zinc-400 flex items-center gap-1 mt-0.5">
                      <Clock className="w-3 h-3 text-teal-400" />
                      Tempo no Studio: {overallTenure.label} (desde {overallTenure.startFormatted})
                    </span>
                  )}
                </div>

                {canManagePayments && (
                  <button
                    onClick={() => onTogglePaymentStatus(student.id)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors shrink-0 ${
                      cycleSummary.status !== 'pago'
                        ? 'bg-emerald-600 hover:bg-emerald-500 text-white'
                        : 'bg-zinc-700 hover:bg-zinc-600 text-white'
                    }`}
                  >
                    {cycleSummary.status !== 'pago' ? 'Quitar Todas' : 'Estornar Todas'}
                  </button>
                )}
              </div>
            )}

            {enrollments.map((enr, index) => {
              const enrId = enr.id || `${student.id}__enr_${index}`;
              const billing = getEffectiveBillingStatus(enr, student.createdAt);
              const isTrial = Boolean(enr.isTrialClass);
              const isPausedToday = isEnrollmentPausedOnDate(enr, todayIso);
              const hasScheduledPause = hasScheduledOrActivePause(enr, todayIso);
              const isPaid = billing.status === 'pago';
              const isUpcoming = billing.status === 'a_vencer';
              const isOverdue = billing.status === 'vencido';
              const tenure = calculateStudioTenure(enr.startDate);

              const isNonMonthlyPlan =
                !isTrial && Boolean(enr.planPeriod && enr.planPeriod !== 'mensal');
              const planTheme = getPlanColorTheme(enr.planPeriod);

              return (
                <div
                  key={enrId}
                  className={`p-4 rounded-xl border space-y-2.5 ${
                    isTrial
                      ? 'bg-violet-50/50 border-violet-200'
                      : isPausedToday
                      ? 'bg-sky-50/60 border-sky-200'
                      : isNonMonthlyPlan
                      ? planTheme.cardSurfaceClass
                      : 'bg-teal-50/50 border-teal-200/60'
                  }`}
                >
                  <div className="flex items-center justify-between border-b border-zinc-200/60 pb-2">
                    <div>
                      <span className="text-[10px] font-bold uppercase text-teal-800 tracking-wider block">
                        {isTrial
                          ? 'Aula Experimental (Sem custos)'
                          : enrollments.length > 1
                          ? `Matrícula ${index + 1} de ${enrollments.length}`
                          : 'Matrícula Vinculada'}
                      </span>
                      <div className="flex items-center gap-2 flex-wrap">
                        <h4 className="text-sm font-bold text-zinc-900">
                          {enr.modalityName}
                        </h4>
                        {isTrial ? (
                          <span className="px-2 py-0.5 rounded-md bg-violet-100 text-violet-900 border border-violet-200 text-[10px] font-bold">
                            Experimental · Gratuita
                          </span>
                        ) : (
                          enr.planPeriod &&
                          enr.planPeriod !== 'mensal' && (
                            <span
                              className={`px-2 py-0.5 rounded-md border text-[10px] font-bold ${planTheme.badgeClass}`}
                            >
                              Plano {getPlanPeriodLabel(enr.planPeriod)}
                            </span>
                          )
                        )}
                      </div>
                    </div>

                    {canViewFinancialInfo && (
                      <div className="text-right">
                        {isTrial ? (
                          <span className="inline-block px-2.5 py-0.5 rounded text-[10px] font-bold bg-violet-100 text-violet-800">
                            Sem custos (R$ 0,00)
                          </span>
                        ) : isPausedToday ? (
                          <span className="inline-block px-2.5 py-0.5 rounded text-[10px] font-bold bg-sky-100 text-sky-800">
                            Matrícula Pausada no Período
                          </span>
                        ) : (
                          <span className={`inline-block px-2.5 py-0.5 rounded text-[10px] font-bold ${
                            isOverdue
                              ? 'bg-rose-100 text-rose-800'
                              : isUpcoming
                              ? 'bg-amber-100 text-amber-800'
                              : 'bg-emerald-100 text-emerald-800'
                          }`}>
                            {isOverdue
                              ? 'Mensalidade Vencida / Em Atraso'
                              : isUpcoming
                              ? `A Vencer (Dia ${enr.dueDay})`
                              : 'Mensalidade Em Dia / Paga'}
                          </span>
                        )}
                      </div>
                    )}
                  </div>

                  {hasScheduledPause && (
                    <div className="p-2.5 rounded-lg bg-sky-100/80 border border-sky-200 flex items-center justify-between gap-2 flex-wrap text-[11px] text-sky-950">
                      <div className="flex items-center gap-2">
                        <PauseCircle className="w-4 h-4 text-sky-700 shrink-0" />
                        <div>
                          <span className="font-bold">
                            {isPausedToday ? 'Em Pausa:' : 'Pausa Agendada:'}{' '}
                            {formatIsoDateBr(enr.pauseStartDate)} até {formatIsoDateBr(enr.pauseEndDate)}
                          </span>
                          {enr.pauseReason && (
                            <span className="block text-[10px] text-sky-800">
                              Motivo: {enr.pauseReason}
                            </span>
                          )}
                        </div>
                      </div>
                      {onUpdateStudent && (
                        <button
                          type="button"
                          onClick={() => handleResumeSingleEnrollment(enrId)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white hover:bg-emerald-50 text-emerald-800 border border-emerald-300 font-semibold text-[10.5px]"
                        >
                          <PlayCircle className="w-3.5 h-3.5 text-emerald-700" />
                          <span>Retomar Matrícula</span>
                        </button>
                      )}
                    </div>
                  )}

                  {isTrial ? (
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-[11px] text-zinc-700">
                      <div>
                        <span className="text-zinc-500 block">Data da Aula Experimental:</span>
                        <strong className="font-mono text-violet-900">
                          {formatIsoDateBr(enr.trialDate || enr.startDate)}
                        </strong>
                      </div>
                      <div>
                        <span className="text-zinc-500 block">Horário:</span>
                        <strong className="font-mono text-violet-900">
                          {enr.trialTime || enr.scheduleTime || '08:00'}
                        </strong>
                      </div>
                      <div>
                        <span className="text-zinc-500 block">Professor Responsável:</span>
                        <strong>{formatEnrollmentInstructorsSummary(enr)}</strong>
                      </div>
                    </div>
                  ) : (
                    <div className="grid grid-cols-2 gap-2 text-[11px] text-zinc-700">
                      <div>
                        <span className="text-zinc-500 block">Frequência Semanal:</span>
                        <strong>{enr.daysPerWeek}x na semana</strong> ({enr.scheduleDays.join(', ')})
                      </div>
                      <div>
                        <span className="text-zinc-500 block">Horário da Aula:</span>
                        {hasDistinctSlotTimesOrInstructors(enr) ? (
                          <div className="flex flex-wrap gap-1 mt-0.5">
                            {getEnrollmentSlots(enr).map((sl) => (
                              <span
                                key={sl.day}
                                className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-white border border-teal-200/80 text-[10px] font-mono text-zinc-800"
                              >
                                <strong>{sl.day.slice(0, 3)}</strong> {sl.time}
                              </span>
                            ))}
                          </div>
                        ) : (
                          <strong className="font-mono">{enr.scheduleTime}</strong>
                        )}
                      </div>
                      <div>
                        <span className="text-zinc-500 block">Professor Responsável:</span>
                        <strong>{formatEnrollmentInstructorsSummary(enr)}</strong>
                        {(() => {
                          const shares = getEnrollmentInstructorShares(enr);
                          if (shares.length <= 1) return null;
                          return (
                            <div className="mt-1 space-y-0.5">
                              {shares.map((sh) => (
                                <span
                                  key={sh.instructorId || sh.instructorName}
                                  className="block text-[10px] text-teal-800 font-medium"
                                >
                                  {sh.instructorName}: {sh.slots.map((sl) => `${sl.day.slice(0, 3)} ${sl.time}`).join(', ')}
                                  {canViewFinancialInfo ? ` (${Math.round(sh.share * 100)}% da matrícula)` : ''}
                                </span>
                              ))}
                            </div>
                          );
                        })()}
                      </div>
                      {canViewFinancialInfo ? (
                        <div>
                          <span className="text-zinc-500 block">Valor da Mensalidade:</span>
                          {hasEnrollmentRecurringDiscount(enr) ? (
                            <div>
                              <div className="flex items-center gap-1.5 flex-wrap">
                                <strong className="font-mono font-bold text-teal-900">
                                  R$ {getEnrollmentDiscountedFee(enr).toFixed(2)}
                                </strong>
                                <span className="line-through text-[10px] font-mono text-zinc-400">
                                  R$ {getEnrollmentOriginalFee(enr).toFixed(2)}
                                </span>
                                <span className="text-[10px] font-bold bg-amber-100 text-amber-800 px-1.5 py-0.2 rounded">
                                  -{getEnrollmentRecurringDiscountPercent(enr)}%
                                  {enr.recurringDiscountReason ? ` (${enr.recurringDiscountReason})` : ''}
                                </span>
                              </div>
                              <span className="text-[10px] text-zinc-600 block">
                                Venc. todo dia {enr.dueDay}
                              </span>
                            </div>
                          ) : (
                            <strong className="font-mono font-bold text-teal-900">
                              R$ {getEnrollmentOriginalFee(enr).toFixed(2)} (Venc. todo dia {enr.dueDay})
                            </strong>
                          )}
                          {isPaid &&
                            billing.effectivePaidAmount !== undefined &&
                            billing.effectivePaidAmount < getEnrollmentDiscountedFee(enr) && (
                              <span className="block text-[10px] text-emerald-800 font-semibold mt-0.5">
                                Quitado com desconto adicional: R$ {billing.effectivePaidAmount.toFixed(2)} (-R$ {(getEnrollmentOriginalFee(enr) - billing.effectivePaidAmount).toFixed(2)} total)
                              </span>
                            )}
                          {isPaid && billing.paymentMethod && (
                            <span className="inline-block text-[10px] text-teal-800 bg-white border border-teal-200 px-1.5 py-0.5 rounded font-semibold mt-1">
                              Forma de pgto: {billing.paymentMethod}
                            </span>
                          )}
                        </div>
                      ) : (
                        <div>
                          <span className="text-zinc-500 block">Início na Agenda:</span>
                          <strong className="font-mono text-zinc-800">
                            {enr.startDate
                              ? enr.startDate.split('-').reverse().join('/')
                              : 'Ativa na grade'}
                          </strong>
                        </div>
                      )}

                      {tenure && (
                        <div className="col-span-2 pt-1 border-t border-teal-200/50 flex items-center justify-between flex-wrap gap-2">
                          <div>
                            <span className="text-zinc-500 block">Tempo nesta Matrícula:</span>
                            <span className="inline-flex items-center gap-1 font-bold text-teal-900 mt-0.5">
                              <Clock className="w-3 h-3 text-teal-700" />
                              <span>{tenure.label}</span>
                            </span>
                          </div>
                          <div className="text-right">
                            <span className="text-zinc-500 block">Início da Matrícula:</span>
                            <strong className="font-mono text-zinc-800">{tenure.startFormatted}</strong>
                          </div>
                        </div>
                      )}
                    </div>
                  )}

                  {/* Toggle Payment Action */}
                  {!isTrial && canViewFinancialInfo && canManagePayments && (
                    <div className="pt-2 border-t border-teal-200/60 flex items-center justify-between">
                      <span className="text-[11px] text-zinc-600">
                        Status financeiro deste mês:
                      </span>
                      <button
                        onClick={() =>
                          onTogglePaymentStatus(
                            student.id,
                            undefined,
                            undefined,
                            undefined,
                            undefined,
                            enrId
                          )
                        }
                        className={`px-3 py-1 rounded-lg text-xs font-semibold transition-colors ${
                          !isPaid
                            ? 'bg-emerald-700 hover:bg-emerald-600 text-white'
                            : 'bg-zinc-200 hover:bg-zinc-300 text-zinc-800'
                        }`}
                      >
                        {!isPaid ? 'Dar Baixa / Marcar Pago' : 'Estornar Baixa'}
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        ) : (
          <div className="p-4 rounded-xl bg-zinc-50 border border-zinc-200 text-center text-zinc-500">
            Este aluno não possui matrícula vinculada no momento.
          </div>
        )}

        {/* Footer Actions */}
        <div className="pt-3 border-t border-zinc-100 flex items-center justify-between flex-wrap gap-2">
          <div className="flex items-center gap-2">
            {canViewFinancialInfo && onEmitContract && (
              <button
                onClick={() => onEmitContract(student)}
                className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-teal-600 hover:bg-teal-500 text-white font-semibold transition-colors text-xs shadow-2xs"
              >
                <FileCheck className="w-3.5 h-3.5" />
                <span>Emitir Contrato</span>
              </button>
            )}

            <a
              href={`https://wa.me/55${student.phone.replace(/\D/g, '')}?text=${encodeURIComponent(
                `Olá ${student.name.split(' ')[0]}! Tudo bem? Aqui é do Studio Ana Paula Rodrigues Pilates e Fisioterapia.`
              )}`}
              target="_blank"
              rel="noreferrer"
              className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-semibold transition-colors text-xs"
            >
              <MessageSquare className="w-3.5 h-3.5" />
              <span>WhatsApp</span>
            </a>

            {onToggleStudentStatus && (
              <button
                onClick={() => onToggleStudentStatus(student.id)}
                className={`flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold border transition-all ${
                  student.status === 'ativo'
                    ? 'border-amber-300 bg-amber-50 hover:bg-amber-100 text-amber-800'
                    : 'border-teal-300 bg-teal-50 hover:bg-teal-100 text-teal-800'
                }`}
                title={
                  student.status === 'ativo'
                    ? 'Inativar aluno caso ele pare de fazer as aulas'
                    : 'Reativar aluno na plataforma'
                }
              >
                {student.status === 'ativo' ? (
                  <>
                    <UserX className="w-3.5 h-3.5 text-amber-700" />
                    <span>Inativar Aluno</span>
                  </>
                ) : (
                  <>
                    <UserCheck className="w-3.5 h-3.5 text-teal-700" />
                    <span>Reativar Aluno</span>
                  </>
                )}
              </button>
            )}
          </div>

          <button
            onClick={onClose}
            className="px-4 py-2 text-zinc-700 bg-zinc-100 hover:bg-zinc-200 rounded-xl font-medium"
          >
            Fechar
          </button>
        </div>

      </div>
    </div>
  );
};
