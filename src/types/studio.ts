export type StudioUnitId = 'unidade-1' | 'unidade-2';

export type UserRole = 'Administrador' | 'Recepcionista' | 'Fisioterapeuta / Instrutor' | 'Financeiro';

export interface UserAccount {
  id: string;
  name: string;
  email: string;
  password?: string;
  passwordMasked?: string;
  role: UserRole;
  permissions: string[];
  allowedUnits?: StudioUnitId[]; // Unidades / Operações autorizadas ('unidade-1', 'unidade-2')
  instructorId?: string;
  status: 'Ativo' | 'Inativo';
  createdAt: string;
}

export type BillingType = 'mensalidade' | 'aula_avulsa' | 'pacote' | 'reposicao';

export type ModalityPlanPeriod = 'mensal' | 'trimestral' | 'semestral' | 'anual';

export interface ModalityPlanPrices {
  mensal?: number;
  trimestral?: number;
  semestral?: number;
  anual?: number;
}

export interface Modality {
  id: string;
  name: string;
  billingType: BillingType;
  daysPerWeek: number; // 1, 2, 3, 4, 5 ou 0 para avulsa/pacote/reposicao
  packageClasses?: number; // Quantidade de aulas/atendimentos quando for pacote
  price: number;
  planPrices?: ModalityPlanPrices; // Valores editáveis por plano (Mensal, Trimestral, Semestral, Anual)
  additionalTeacherFee?: number; // Valor adicional na comissão do professor quando for aula de reposição de outro professor
  description: string;
  active: boolean;
}

export type PaymentMethod = 'Pix' | 'Dinheiro' | 'Débito' | 'Crédito';

export type CommissionCalculationBasis = 'matricula' | 'valor_pago';

export interface EnrollmentScheduleSlot {
  day: string;            // ex: 'Segunda', 'Quarta'
  time: string;           // ex: '08:00', '10:00'
  instructorId: string;   // ex: 'inst-1'
  instructorName: string; // ex: 'Dra. Ana Paula Rodrigues'
}

export interface MonthlyEnrollmentPaymentRecord {
  periodKey: string; // 'YYYY-MM'
  status: 'em_dia' | 'pendente' | 'atrasado';
  originalFee?: number;
  discountedFee?: number;
  effectivePaidAmount?: number;
  discountAmount?: number;
  paymentDate?: string; // YYYY-MM-DD
  paymentMethod?: PaymentMethod;
  commissionBasis?: CommissionCalculationBasis; // 'matricula' (padrão) ou 'valor_pago' (ex: meses proporcionais)
}

export interface Enrollment {
  id?: string; // Identificador estável da matrícula (suporta múltiplas matrículas no mesmo aluno)
  modalityId: string;
  modalityName: string;
  daysPerWeek: number;
  scheduleDays: string[]; // ex: ['Segunda', 'Quarta']
  scheduleTime: string;   // ex: '09:00'
  instructorId: string;
  instructorName: string;
  scheduleSlots?: EnrollmentScheduleSlot[]; // Grade detalhada por dia (horários e professores distintos)
  planPeriod?: ModalityPlanPeriod; // Plano escolhido pelo aluno (Mensal, Trimestral, Semestral, Anual)
  monthlyFee: number; // Valor original integral da modalidade/plano escolhido (base padrão para comissão do professor)
  hasRecurringDiscount?: boolean; // Flag de desconto recorrente na matrícula (ex: indicação / família)
  recurringDiscountPercent?: number; // Percentual de desconto recorrente (padrão 5%)
  recurringDiscountReason?: string; // Motivo do desconto recorrente (ex: Indicação, Plano Família)
  dueDay: number; // 1 a 31
  paymentStatus: 'em_dia' | 'pendente' | 'atrasado';
  startDate: string;
  effectivePaidAmount?: number; // Valor efetivamente recebido após eventual desconto
  paymentDate?: string;         // Data efetiva da baixa do pagamento
  discountAmount?: number;      // Valor do desconto concedido (monthlyFee - effectivePaidAmount)
  paymentMethod?: PaymentMethod; // Forma de pagamento registrada na baixa
  commissionBasis?: CommissionCalculationBasis; // Critério de comissão da competência vigente ('matricula' | 'valor_pago')
  monthlyPayments?: Record<string, MonthlyEnrollmentPaymentRecord>; // Histórico e baixas por competência (YYYY-MM)
  pauseStartDate?: string; // YYYY-MM-DD: início do período de pausa da matrícula
  pauseEndDate?: string;   // YYYY-MM-DD: término do período de pausa da matrícula
  pauseReason?: string;    // Motivo opcional da pausa
  isTrialClass?: boolean; // Aula Experimental (sem custos, agendamento pontual)
  trialDate?: string; // YYYY-MM-DD da aula experimental
  trialTime?: string; // HH:MM da aula experimental
  trialInstructorId?: string; // Professor responsável pela aula experimental
  trialInstructorName?: string; // Nome do professor responsável pela aula experimental
}

export interface CompanyData {
  corporateName: string; // Razão Social
  tradeName: string;     // Nome Fantasia
  cnpj: string;
  address: string;
  phone: string;
  email: string;
  businessHours: string; // Horários de atendimento
  contractTemplate: string; // Modelo padrão de contrato com tags
}

export interface StudentEvolutionRecord {
  id: string;
  date: string;           // YYYY-MM-DD (data da inclusão no prontuário)
  recordedAt: string;     // ISO timestamp da gravação
  sessionDate?: string;   // YYYY-MM-DD da aula na agenda
  sessionTime?: string;   // HH:MM da aula
  instructorId?: string;
  instructorName?: string;
  modalityName?: string;
  note: string;           // Texto da observação / evolução do atendimento
  recordedBy?: string;    // Usuário/profissional que registrou
}

export interface Student {
  id: string;
  name: string;
  birthDate: string; // YYYY-MM-DD
  cpf: string;
  phone: string;
  email: string;
  address: string;
  photoUrl?: string;
  emergencyContact: string;
  emergencyPhone: string;
  profession: string;
  observations: string;
  evolutions?: StudentEvolutionRecord[]; // Histórico de evolução do aluno/paciente no prontuário
  consentImageUse: boolean; // Autoriza uso de imagem em redes sociais
  consentMedicalCertificate: boolean; // Ciente de apresentar anualmente atestado de aptidão física
  status: 'ativo' | 'inativo';
  enrollment?: Enrollment; // Matrícula principal (mantida sincronizada para compatibilidade)
  enrollments?: Enrollment[]; // Lista completa de matrículas/modalidades vinculadas ao mesmo aluno
  signature?: string; // Base64 image
  createdAt: string;
}

export interface Instructor {
  id: string;
  name: string;
  email: string;
  phone: string;
  councilNumber: string; // Ex: CREFITO 123456-F
  commissionPercentage: number; // Percentual sobre a matrícula
  status: 'Ativo' | 'Inativo';
  specialties: string[];
}

// --- FINANCE TYPES ---
export type ExpenseType = 'fixa' | 'eventual';

export interface ExpenseCategory {
  id: string;
  name: string; // Centro de custo
}

export interface MonthlyExpensePaymentRecord {
  periodKey: string; // 'YYYY-MM'
  isPaid: boolean;
  paymentDate?: string; // YYYY-MM-DD
}

export interface Expense {
  id: string;
  description: string;
  categoryId: string;
  categoryName?: string;
  amount: number;
  dueDate: string; // YYYY-MM-DD
  paymentDate?: string;
  isPaid: boolean;
  type: ExpenseType;
  isRecurring: boolean;
  monthlyPayments?: Record<string, MonthlyExpensePaymentRecord>; // Controle mensal para despesas recorrentes (YYYY-MM)
  sourceType?: 'manual' | 'commission_closing';
  commissionClosingId?: string;
  commissionPeriodKey?: string; // 'YYYY-MM'
  commissionInstructorId?: string;
}

export interface MonthlyPayment {
  id: string;
  studentId: string;
  studentName: string;
  studentPhone?: string;
  instructorId: string;
  instructorName: string;
  modalityName: string;
  originalAmount: number;
  paidAmount?: number; // pode ser menor com desconto
  dueDate: string; // YYYY-MM-DD
  paymentDate?: string; // Data efetiva
  status: 'em_dia' | 'atrasado' | 'pago';
  notes?: string;
}

export type MainNavigation = 
  | 'dashboard'
  | 'cadastros-empresa'
  | 'cadastros-usuarios'
  | 'cadastros-modalidades'
  | 'cadastros-alunos'
  | 'cadastros-professores'
  | 'cadastros-despesas'
  | 'agenda'
  | 'financeiro-pagar'
  | 'financeiro-receber'
  | 'financeiro-comissoes'
  | 'financeiro-dre';

// --- AGENDA & ATENDIMENTO TYPES ---
export type AgendaViewMode = 'dia' | 'semana' | 'mes';

export type AttendanceStatus = 
  | 'agendado' 
  | 'presente' 
  | 'falta_com_aviso' 
  | 'falta_sem_aviso' 
  | 'remarcado';

export interface ClassStudentSlot {
  id: string;
  studentId: string;
  studentName: string;
  studentPhone: string;
  studentPhoto?: string;
  enrollmentId?: string;
  modalityId?: string;
  modalityName?: string;
  attendanceStatus: AttendanceStatus;
  isReplacement?: boolean; // Se é aula de reposição
  isTrial?: boolean; // Aula Experimental (sem custos)
  originalInstructorId?: string; // Professor de origem do aluno
  originalInstructorName?: string;
  additionalCommissionPaid?: number; // Valor adicional na comissão caso seja outro professor
  rescheduledToDate?: string;
  rescheduledToTime?: string;
  rescheduledToInstructorId?: string;
  rescheduledToInstructorName?: string;
  notes?: string;
  attendanceObservation?: string; // Observação clínica registrada ao marcar presença
}

export interface AgendaClassSession {
  id: string;
  date: string; // YYYY-MM-DD
  time: string; // '07:00', '08:00', etc.
  instructorId: string;
  instructorName: string;
  modalityName?: string;
  maxCapacity: number; // default: 4 alunos por horário com o mesmo professor
  students: ClassStudentSlot[]; // até 4 alunos
  removedStudentIds?: string[]; // alunos removidos pontualmente apenas desta data
}

export interface DayScheduleHours {
  dayOfWeek: number; // 1=Seg, 2=Ter, 3=Qua, 4=Qui, 5=Sex, 6=Sáb
  dayName: string;
  enabled: boolean;
  startTime: string; // '07:00'
  endTime: string;   // '20:00'
}

export interface StudioOperatingConfig {
  defaultCapacity: number; // 4 alunos por horário
  studioHours: DayScheduleHours[];
  instructorCustomHours: Record<string, DayScheduleHours[]>; // instructorId -> custom schedule
}

// Fechamento Mensal de Comissões dos Professores
export interface AttendedStudentCommissionItem {
  studentId: string;
  studentName: string;
  type: 'mensalidade' | 'aula_avulsa' | 'reposicao' | 'reposicao_desconto';
  modalityName: string;
  commissionAmount: number; // APENAS o valor da comissão devida ao professor (ou desconto negativo de rateio em reposição)
  details: string; // Ex: 'Comissão 40% sobre atendimento regular', 'Reposição (+R$ 15,00)' / 'Desconto Reposição (-R$ 15,00)'
  date?: string;
}

export interface MonthlyCommissionClosing {
  id: string;
  instructorId: string;
  instructorName: string;
  instructorCouncil: string;
  month: number;
  year: number;
  closedAt: string;
  status: 'fechado' | 'pago';
  commissionPercentage: number;
  totalMonthlyCommission: number;
  totalSingleClassesCommission: number;
  totalReplacementCommission: number;
  totalFinalCommission: number;
  attendedStudents: AttendedStudentCommissionItem[];
  notes?: string;
}

export interface StudentCommissionOverride {
  itemKey: string;
  studentId: string;
  studentName: string;
  customAmount: number;
  isManualAddition?: boolean;
  notes?: string;
}

// Keyed by `${year}-${month}__${instructorId}` -> Record<itemKey, StudentCommissionOverride>
export type CommissionOverridesMap = Record<string, Record<string, StudentCommissionOverride>>;

