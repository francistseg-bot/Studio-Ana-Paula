import React, { useEffect, useState } from 'react';
import { 
  LayoutDashboard, 
  FolderPlus, 
  Users, 
  Layers, 
  GraduationCap, 
  UserCheck, 
  ChevronDown, 
  ChevronRight,
  Menu,
  X,
  Calendar,
  DollarSign,
  XCircle,
  CheckCircle2,
  LogOut,
  Building2,
  Wallet
} from 'lucide-react';
import { MainNavigation, StudioUnitId, UserAccount } from '../types/studio';
import { canAccessTab } from '../utils/permissions';
import { STUDIO_UNITS, getUnitDefinition } from '../utils/units';

interface SidebarProps {
  currentTab: MainNavigation;
  onSelectTab: (tab: MainNavigation) => void;
  activeStudentsCount: number;
  inactiveStudentsCount: number;
  currentUser?: UserAccount | null;
  onLogout?: () => void;
  activeUnit: StudioUnitId;
  allowedUnits: StudioUnitId[];
  onSelectUnit: (unitId: StudioUnitId) => void;
  companyCnpj?: string;
}

interface SidebarRootVisibility {
  m1: boolean;
  m2: boolean;
  m3: boolean;
  m4: boolean;
}

const SIDEBAR_SECTIONS_STORAGE_KEY = 'studio_sidebar_root_sections_v1';

const DEFAULT_SIDEBAR_VISIBILITY: SidebarRootVisibility = {
  m1: true,
  m2: true,
  m3: true,
  m4: true,
};

export const Sidebar: React.FC<SidebarProps> = ({
  currentTab,
  onSelectTab,
  activeStudentsCount,
  currentUser,
  onLogout,
  activeUnit,
  allowedUnits,
  onSelectUnit,
  companyCnpj,
}) => {
  const [openMenus, setOpenMenus] = useState<SidebarRootVisibility>(() => {
    try {
      const raw = localStorage.getItem(SIDEBAR_SECTIONS_STORAGE_KEY);
      if (!raw) return DEFAULT_SIDEBAR_VISIBILITY;
      const parsed = JSON.parse(raw) as Partial<SidebarRootVisibility>;
      return {
        m1: parsed.m1 ?? true,
        m2: parsed.m2 ?? true,
        m3: parsed.m3 ?? true,
        m4: parsed.m4 ?? true,
      };
    } catch {
      return DEFAULT_SIDEBAR_VISIBILITY;
    }
  });
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  useEffect(() => {
    try {
      localStorage.setItem(SIDEBAR_SECTIONS_STORAGE_KEY, JSON.stringify(openMenus));
    } catch {
      // Ignora falha de armazenamento local
    }
  }, [openMenus]);

  const toggleRootMenu = (key: keyof SidebarRootVisibility) => {
    setOpenMenus((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const activeUnitDef = getUnitDefinition(activeUnit);
  const canSwitchUnits = allowedUnits.length > 1;

  const isCadastrosActive = currentTab.startsWith('cadastros-');
  const isFinanceiroActive = currentTab.startsWith('financeiro-');

  const canDashboard = canAccessTab(currentUser, 'dashboard');
  const canEmpresa = canAccessTab(currentUser, 'cadastros-empresa');
  const canUsuarios = canAccessTab(currentUser, 'cadastros-usuarios');
  const canModalidades = canAccessTab(currentUser, 'cadastros-modalidades');
  const canAlunos = canAccessTab(currentUser, 'cadastros-alunos');
  const canProfessores = canAccessTab(currentUser, 'cadastros-professores');
  const canDespesas = canAccessTab(currentUser, 'cadastros-despesas');
  const hasAnyCadastro =
    canEmpresa || canUsuarios || canModalidades || canAlunos || canProfessores || canDespesas;

  const canAgenda = canAccessTab(currentUser, 'agenda');

  const canPagar = canAccessTab(currentUser, 'financeiro-pagar');
  const canReceber = canAccessTab(currentUser, 'financeiro-receber');
  const canComissoes = canAccessTab(currentUser, 'financeiro-comissoes');
  const canDre = canAccessTab(currentUser, 'financeiro-dre');
  const hasAnyFinanceiro = canPagar || canReceber || canComissoes || canDre;

  const handleSelect = (tab: MainNavigation) => {
    onSelectTab(tab);
    setMobileMenuOpen(false);
  };

  return (
    <>
      {/* Mobile Header Bar */}
      <div className="lg:hidden bg-zinc-950 border-b border-zinc-800 text-white px-4 py-3 flex items-center justify-between sticky top-0 z-40">
        <div className="flex items-center gap-3">
          <img
            src="/assets/aistudio/46419_453e5190b728e5f80b8f1cbecbd7b75d-19_02_2026__16_16_41_d3f20382.jpg"
            alt="Logo Studio Ana Paula Rodrigues"
            className="w-9 h-9 rounded-full object-cover bg-white p-0.5"
          />
          <div>
            <h1 className="text-xs font-bold text-teal-400 uppercase tracking-wide">
              Ana Paula Rodrigues
            </h1>
            <p className="text-[10px] text-zinc-400">
              Pilates & Fisioterapia · {activeUnitDef.label}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {canSwitchUnits && (
            <button
              type="button"
              onClick={() =>
                onSelectUnit(activeUnit === 'unidade-1' ? 'unidade-2' : 'unidade-1')
              }
              className={`px-2 py-1 rounded-lg text-[10px] font-bold border transition-colors ${
                activeUnit === 'unidade-2'
                  ? 'bg-indigo-500/20 text-indigo-200 border-indigo-400/50'
                  : 'bg-teal-500/20 text-teal-300 border-teal-500/40'
              }`}
              title="Alternar Unidade / Operação"
            >
              {activeUnitDef.shortLabel}
            </button>
          )}
          <button
            onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
            className="p-1.5 rounded-lg bg-zinc-900 text-zinc-200 hover:text-white"
          >
            {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>
      </div>

      {/* Backdrop for Mobile */}
      {mobileMenuOpen && (
        <div 
          className="fixed inset-0 bg-black/60 z-40 lg:hidden backdrop-blur-xs"
          onClick={() => setMobileMenuOpen(false)}
        />
      )}

      {/* Desktop & Mobile Drawer Sidebar */}
      <aside className={`
        fixed top-0 bottom-0 left-0 z-50 w-72 bg-zinc-950 border-r border-zinc-800 flex flex-col overflow-hidden transition-transform duration-200 ease-in-out
        ${mobileMenuOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'}
      `}>
        
        {/* Top: Brand Logo & Title (Fixed) */}
        <div className="shrink-0">
          <div className="p-5 border-b border-zinc-800/80 flex items-center gap-3 bg-zinc-950">
            <div className="relative shrink-0">
              <img
                src="/assets/aistudio/46419_453e5190b728e5f80b8f1cbecbd7b75d-19_02_2026__16_16_41_d3f20382.jpg"
                alt="Logo Studio Ana Paula Rodrigues"
                className="w-12 h-12 rounded-full object-cover bg-white p-1 ring-2 ring-teal-500/30 shadow-md"
              />
              <span className="absolute -bottom-0.5 -right-0.5 w-3 h-3 bg-teal-500 border-2 border-zinc-950 rounded-full" />
            </div>

            <div className="min-w-0">
              <h2 className="text-sm font-bold text-white tracking-tight leading-tight truncate">
                Ana Paula Rodrigues
              </h2>
              <div className="flex items-center gap-1.5 mt-0.5">
                <span className="text-[11px] font-semibold text-teal-400 tracking-wide uppercase">
                  Pilates & Fisioterapia
                </span>
              </div>
              <p className="text-[10px] text-zinc-400 truncate">
                Gestão Clínica & Operacional
              </p>
            </div>
          </div>

          {/* Seletor de Unidade / Operação (Separado por CNPJ) */}
          <div className="px-4 py-3 border-b border-zinc-800/80 bg-zinc-900/50">
            <div className="flex items-center justify-between gap-2 mb-2">
              <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-zinc-400">
                <Building2 className="w-3.5 h-3.5 text-teal-400" />
                <span>Unidade / Operação</span>
              </div>
              {companyCnpj && (
                <span className="text-[9px] font-mono text-zinc-400 truncate max-w-[115px]" title={`CNPJ: ${companyCnpj}`}>
                  {companyCnpj}
                </span>
              )}
            </div>

            {canSwitchUnits ? (
              <div className="grid grid-cols-2 gap-1.5">
                {STUDIO_UNITS.filter((u) => allowedUnits.includes(u.id)).map((unit) => {
                  const isSelected = activeUnit === unit.id;
                  const isUnit2 = unit.id === 'unidade-2';
                  return (
                    <button
                      key={unit.id}
                      type="button"
                      onClick={() => {
                        onSelectUnit(unit.id);
                        setMobileMenuOpen(false);
                      }}
                      className={`px-2.5 py-2 rounded-xl border text-left transition-all cursor-pointer ${
                        isSelected
                          ? isUnit2
                            ? 'bg-indigo-500/20 border-indigo-400/60 text-indigo-100 shadow-2xs'
                            : 'bg-teal-500/20 border-teal-500/60 text-teal-100 shadow-2xs'
                          : 'bg-zinc-950/60 border-zinc-800 text-zinc-400 hover:text-zinc-200 hover:border-zinc-700'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span className="text-[11px] font-bold leading-tight">{unit.label}</span>
                        {isSelected && (
                          <span
                            className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                              isUnit2 ? 'bg-indigo-400' : 'bg-teal-400'
                            }`}
                          />
                        )}
                      </div>
                      <span className="text-[9px] text-zinc-400 block truncate mt-0.5">
                        {unit.id === 'unidade-1' ? 'Matriz' : '2º CNPJ'}
                      </span>
                    </button>
                  );
                })}
              </div>
            ) : (
              <div
                className={`px-3 py-2 rounded-xl border flex items-center justify-between ${
                  activeUnit === 'unidade-2'
                    ? 'bg-indigo-500/15 border-indigo-500/40 text-indigo-200'
                    : 'bg-teal-500/15 border-teal-500/40 text-teal-200'
                }`}
              >
                <div>
                  <span className="text-xs font-bold block leading-tight">
                    {activeUnitDef.label}
                  </span>
                  <span className="text-[10px] text-zinc-400 block">
                    {activeUnitDef.subtitle}
                  </span>
                </div>
                <span
                  className={`w-2 h-2 rounded-full shrink-0 ${
                    activeUnit === 'unidade-2' ? 'bg-indigo-400' : 'bg-teal-400'
                  }`}
                />
              </div>
            )}
          </div>
        </div>

        {/* Navigation Links (Scrollable area so all menus including 4.4 DRE remain reachable) */}
        <nav
          aria-label="Menu principal"
          className="flex-1 min-h-0 overflow-y-auto p-3.5 pb-6 space-y-1.5 text-xs [scrollbar-width:thin] [scrollbar-color:#3f3f46_transparent] [&::-webkit-scrollbar]:w-1.5 [&::-webkit-scrollbar-thumb]:rounded-full [&::-webkit-scrollbar-thumb]:bg-zinc-700 hover:[&::-webkit-scrollbar-thumb]:bg-zinc-500 [&::-webkit-scrollbar-track]:bg-transparent"
        >
          <div className="px-3 py-1 text-[10px] font-bold uppercase tracking-wider text-zinc-400">
            Navegação Principal
          </div>

          {/* 1. Visão Geral (Menu Raiz 1 com botão de esconder) */}
          {canDashboard && (
            <div>
              {openMenus.m1 ? (
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => handleSelect('dashboard')}
                    className={`flex-1 min-w-0 flex items-center justify-between px-3 py-2.5 rounded-xl font-medium transition-colors text-left ${
                      currentTab === 'dashboard'
                        ? 'bg-teal-500/15 text-teal-300 font-semibold border border-teal-500/30'
                        : 'text-zinc-300 hover:text-white hover:bg-zinc-900'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <LayoutDashboard className={`w-4 h-4 shrink-0 ${currentTab === 'dashboard' ? 'text-teal-400' : 'text-zinc-400'}`} />
                      <span className="truncate">1. Visão Geral</span>
                    </div>
                    <span className="text-[10px] text-teal-400 font-mono font-bold bg-teal-950/60 px-1.5 py-0.5 rounded border border-teal-800/40 shrink-0">
                      Hub
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => toggleRootMenu('m1')}
                    title="Esconder menu 1. Visão Geral"
                    aria-label="Esconder menu 1. Visão Geral"
                    className="p-2 rounded-xl text-zinc-400 hover:text-white hover:bg-zinc-900 transition-colors shrink-0 cursor-pointer"
                  >
                    <ChevronDown className="w-3.5 h-3.5" />
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => toggleRootMenu('m1')}
                  title="Mostrar menu 1. Visão Geral"
                  className={`w-full flex items-center justify-between px-3 py-1.5 rounded-xl text-[11px] font-medium transition-colors text-left cursor-pointer ${
                    currentTab === 'dashboard'
                      ? 'bg-zinc-900/90 text-teal-300 border border-teal-500/20'
                      : 'text-zinc-500 hover:text-zinc-200 hover:bg-zinc-900/60'
                  }`}
                >
                  <div className="flex items-center gap-2">
                    <LayoutDashboard className="w-3.5 h-3.5 shrink-0" />
                    <span>1. Visão Geral</span>
                  </div>
                  <div className="flex items-center gap-1 text-[10px]">
                    <span>Mostrar</span>
                    <ChevronRight className="w-3.5 h-3.5" />
                  </div>
                </button>
              )}
            </div>
          )}

          {/* 2. Cadastros (Menu Raiz 2 com botão de esconder) */}
          {hasAnyCadastro && (
            <div className="pt-1">
              <button
                type="button"
                onClick={() => toggleRootMenu('m2')}
                title={openMenus.m2 ? 'Esconder menu 2. Cadastros' : 'Mostrar menu 2. Cadastros'}
                className={`w-full flex items-center justify-between px-3 py-2.5 rounded-xl font-medium transition-colors text-left cursor-pointer ${
                  isCadastrosActive
                    ? 'text-white bg-zinc-900/80 font-semibold'
                    : openMenus.m2
                    ? 'text-zinc-300 hover:text-white hover:bg-zinc-900'
                    : 'text-zinc-500 hover:text-zinc-200 hover:bg-zinc-900/60'
                }`}
              >
                <div className="flex items-center gap-2.5">
                  <FolderPlus className={`w-4 h-4 ${isCadastrosActive ? 'text-teal-400' : 'text-zinc-400'}`} />
                  <span>2. Cadastros</span>
                </div>
                <div className="flex items-center gap-1">
                  {!openMenus.m2 && <span className="text-[10px]">Mostrar</span>}
                  {openMenus.m2 ? (
                    <ChevronDown className="w-3.5 h-3.5 text-zinc-400" />
                  ) : (
                    <ChevronRight className="w-3.5 h-3.5 text-zinc-400" />
                  )}
                </div>
              </button>

              {/* Cadastros Sub-items */}
              {openMenus.m2 && (
                <div className="ml-4 pl-3 border-l border-zinc-800 space-y-1 mt-1 py-1">
                  
                  {/* 2.1 Empresa */}
                  {canEmpresa && (
                    <button
                      type="button"
                      onClick={() => handleSelect('cadastros-empresa')}
                      className={`w-full flex items-center justify-between px-3 py-2 rounded-lg text-left transition-colors ${
                        currentTab === 'cadastros-empresa'
                          ? 'bg-teal-500/20 text-teal-300 font-semibold border-l-2 border-teal-400'
                          : 'text-zinc-400 hover:text-zinc-100 hover:bg-zinc-900/60'
                      }`}
                    >
                      <div className="flex items-center gap-2">
                        <span className="w-1.5 h-1.5 rounded-full bg-teal-400" />
                        <span>2.1 Empresa & Contrato</span>
                      </div>
                    </button>
                  )}

                  {/* 2.2 Usuários */}
                  {canUsuarios && (
                    <button
                      type="button"
                      onClick={() => handleSelect('cadastros-usuarios')}
                      className={`w-full flex items-center justify-between px-3 py-2 rounded-lg text-left transition-colors ${
                        currentTab === 'cadastros-usuarios'
                          ? 'bg-teal-500/20 text-teal-300 font-semibold border-l-2 border-teal-400'
                          : 'text-zinc-400 hover:text-zinc-100 hover:bg-zinc-900/60'
                      }`}
                    >
                      <div className="flex items-center gap-2">
                        <UserCheck className="w-3.5 h-3.5" />
                        <span>2.2 Usuários</span>
                      </div>
                    </button>
                  )}

                  {/* 2.3 Modalidades */}
                  {canModalidades && (
                    <button
                      type="button"
                      onClick={() => handleSelect('cadastros-modalidades')}
                      className={`w-full flex items-center justify-between px-3 py-2 rounded-lg text-left transition-colors ${
                        currentTab === 'cadastros-modalidades'
                          ? 'bg-teal-500/20 text-teal-300 font-semibold border-l-2 border-teal-400'
                          : 'text-zinc-400 hover:text-zinc-100 hover:bg-zinc-900/60'
                      }`}
                    >
                      <div className="flex items-center gap-2">
                        <Layers className="w-3.5 h-3.5" />
                        <span>2.3 Modalidades</span>
                      </div>
                    </button>
                  )}

                  {/* 2.4 Alunos & Matrícula */}
                  {canAlunos && (
                    <button
                      type="button"
                      onClick={() => handleSelect('cadastros-alunos')}
                      className={`w-full flex items-center justify-between px-3 py-2 rounded-lg text-left transition-colors ${
                        currentTab === 'cadastros-alunos'
                          ? 'bg-teal-500/20 text-teal-300 font-semibold border-l-2 border-teal-400'
                          : 'text-zinc-400 hover:text-zinc-100 hover:bg-zinc-900/60'
                      }`}
                    >
                      <div className="flex items-center gap-2">
                        <Users className="w-3.5 h-3.5" />
                        <span>2.4 Alunos</span>
                      </div>
                      <span className="text-[10px] font-mono text-zinc-400 tabular-nums">
                        {activeStudentsCount}
                      </span>
                    </button>
                  )}

                  {/* 2.5 Professor / Instrutor */}
                  {canProfessores && (
                    <button
                      type="button"
                      onClick={() => handleSelect('cadastros-professores')}
                      className={`w-full flex items-center justify-between px-3 py-2 rounded-lg text-left transition-colors ${
                        currentTab === 'cadastros-professores'
                          ? 'bg-teal-500/20 text-teal-300 font-semibold border-l-2 border-teal-400'
                          : 'text-zinc-400 hover:text-zinc-100 hover:bg-zinc-900/60'
                      }`}
                    >
                      <div className="flex items-center gap-2">
                        <GraduationCap className="w-3.5 h-3.5" />
                        <span>2.5 Professores</span>
                      </div>
                    </button>
                  )}

                  {/* 2.6 Despesas (Centros de Custo) */}
                  {canDespesas && (
                    <button
                      type="button"
                      onClick={() => handleSelect('cadastros-despesas')}
                      className={`w-full flex items-center justify-between px-3 py-2 rounded-lg text-left transition-colors ${
                        currentTab === 'cadastros-despesas'
                          ? 'bg-teal-500/20 text-teal-300 font-semibold border-l-2 border-teal-400'
                          : 'text-zinc-400 hover:text-zinc-100 hover:bg-zinc-900/60'
                      }`}
                    >
                      <div className="flex items-center gap-2">
                        <DollarSign className="w-3.5 h-3.5" />
                        <span>2.6 Despesas</span>
                      </div>
                    </button>
                  )}

                </div>
              )}
            </div>
          )}

          {/* 3. Agenda (Menu Raiz 3 com botão de esconder) */}
          {canAgenda && (
            <div className="pt-1">
              {openMenus.m3 ? (
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => handleSelect('agenda')}
                    className={`flex-1 min-w-0 flex items-center justify-between px-3 py-2.5 rounded-xl font-medium transition-colors text-left ${
                      currentTab === 'agenda'
                        ? 'bg-teal-500/15 text-teal-300 font-semibold border border-teal-500/30'
                        : 'text-zinc-300 hover:text-white hover:bg-zinc-900'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <Calendar className={`w-4 h-4 shrink-0 ${currentTab === 'agenda' ? 'text-teal-400' : 'text-zinc-400'}`} />
                      <span className="truncate">3. Agenda</span>
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => toggleRootMenu('m3')}
                    title="Esconder menu 3. Agenda"
                    aria-label="Esconder menu 3. Agenda"
                    className="p-2 rounded-xl text-zinc-400 hover:text-white hover:bg-zinc-900 transition-colors shrink-0 cursor-pointer"
                  >
                    <ChevronDown className="w-3.5 h-3.5" />
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => toggleRootMenu('m3')}
                  title="Mostrar menu 3. Agenda"
                  className={`w-full flex items-center justify-between px-3 py-1.5 rounded-xl text-[11px] font-medium transition-colors text-left cursor-pointer ${
                    currentTab === 'agenda'
                      ? 'bg-zinc-900/90 text-teal-300 border border-teal-500/20'
                      : 'text-zinc-500 hover:text-zinc-200 hover:bg-zinc-900/60'
                  }`}
                >
                  <div className="flex items-center gap-2">
                    <Calendar className="w-3.5 h-3.5 shrink-0" />
                    <span>3. Agenda</span>
                  </div>
                  <div className="flex items-center gap-1 text-[10px]">
                    <span>Mostrar</span>
                    <ChevronRight className="w-3.5 h-3.5" />
                  </div>
                </button>
              )}
            </div>
          )}

          {/* 4. Financeiro (Menu Raiz 4 com botão de esconder) */}
          {hasAnyFinanceiro && (
            <div className="pt-1">
              <button
                type="button"
                onClick={() => toggleRootMenu('m4')}
                title={openMenus.m4 ? 'Esconder menu 4. Financeiro' : 'Mostrar menu 4. Financeiro'}
                className={`w-full flex items-center justify-between px-3 py-2.5 rounded-xl font-medium transition-colors text-left cursor-pointer ${
                  isFinanceiroActive
                    ? 'text-white bg-zinc-900/80 font-semibold'
                    : openMenus.m4
                    ? 'text-zinc-300 hover:text-white hover:bg-zinc-900'
                    : 'text-zinc-500 hover:text-zinc-200 hover:bg-zinc-900/60'
                }`}
              >
                <div className="flex items-center gap-2.5">
                  <Wallet className={`w-4 h-4 ${isFinanceiroActive ? 'text-teal-400' : 'text-zinc-400'}`} />
                  <span>4. Financeiro</span>
                </div>
                <div className="flex items-center gap-1">
                  {!openMenus.m4 && <span className="text-[10px]">Mostrar</span>}
                  {openMenus.m4 ? (
                    <ChevronDown className="w-3.5 h-3.5 text-zinc-400" />
                  ) : (
                    <ChevronRight className="w-3.5 h-3.5 text-zinc-400" />
                  )}
                </div>
              </button>

              {openMenus.m4 && (
                <div className="ml-4 pl-3 border-l border-zinc-800 space-y-1 mt-1 py-1">
                  {canPagar && (
                    <button
                      type="button"
                      onClick={() => handleSelect('financeiro-pagar')}
                      className={`w-full flex items-center justify-between px-3 py-2 rounded-lg text-left transition-colors ${
                        currentTab === 'financeiro-pagar'
                          ? 'bg-teal-500/20 text-teal-300 font-semibold border-l-2 border-teal-400'
                          : 'text-zinc-400 hover:text-zinc-100 hover:bg-zinc-900/60'
                      }`}
                    >
                      <div className="flex items-center gap-2">
                        <XCircle className="w-3.5 h-3.5" />
                        <span>4.1 Contas a Pagar</span>
                      </div>
                    </button>
                  )}
                  {canReceber && (
                    <button
                      type="button"
                      onClick={() => handleSelect('financeiro-receber')}
                      className={`w-full flex items-center justify-between px-3 py-2 rounded-lg text-left transition-colors ${
                        currentTab === 'financeiro-receber'
                          ? 'bg-teal-500/20 text-teal-300 font-semibold border-l-2 border-teal-400'
                          : 'text-zinc-400 hover:text-zinc-100 hover:bg-zinc-900/60'
                      }`}
                    >
                      <div className="flex items-center gap-2">
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>4.2 Contas a Receber</span>
                      </div>
                    </button>
                  )}
                  {canComissoes && (
                    <button
                      type="button"
                      onClick={() => handleSelect('financeiro-comissoes')}
                      className={`w-full flex items-center justify-between px-3 py-2 rounded-lg text-left transition-colors ${
                        currentTab === 'financeiro-comissoes'
                          ? 'bg-teal-500/20 text-teal-300 font-semibold border-l-2 border-teal-400'
                          : 'text-zinc-400 hover:text-zinc-100 hover:bg-zinc-900/60'
                      }`}
                    >
                      <div className="flex items-center gap-2">
                        <GraduationCap className="w-3.5 h-3.5" />
                        <span>4.3 Comissões</span>
                      </div>
                    </button>
                  )}
                  {canDre && (
                    <button
                      type="button"
                      onClick={() => handleSelect('financeiro-dre')}
                      className={`w-full flex items-center justify-between px-3 py-2 rounded-lg text-left transition-colors ${
                        currentTab === 'financeiro-dre'
                          ? 'bg-teal-500/20 text-teal-300 font-semibold border-l-2 border-teal-400'
                          : 'text-zinc-400 hover:text-zinc-100 hover:bg-zinc-900/60'
                      }`}
                    >
                      <div className="flex items-center gap-2">
                        <Layers className="w-3.5 h-3.5" />
                        <span>4.4 DRE</span>
                      </div>
                    </button>
                  )}
                </div>
              )}
            </div>
          )}
        </nav>

        {/* Bottom Profile / Studio Info (Pinned) */}
        <div className="shrink-0 p-4 border-t border-zinc-800/80 bg-zinc-950/90">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-8 h-8 rounded-full bg-teal-900/60 border border-teal-700/50 flex items-center justify-center font-bold text-xs text-teal-300 shrink-0">
                {currentUser?.name 
                  ? currentUser.name.split(' ').map(n => n[0]).slice(0, 2).join('').toUpperCase()
                  : 'AP'}
              </div>
              <div className="text-left min-w-0 truncate">
                <span className="text-xs font-semibold text-zinc-200 block leading-tight truncate">
                  {currentUser?.name || 'Dra. Ana Paula'}
                </span>
                <span className="text-[10px] text-teal-400 block truncate">
                  {currentUser?.role || 'Administradora'}
                </span>
              </div>
            </div>
            
            {onLogout && (
              <button
                onClick={onLogout}
                title="Sair do Sistema / Trocar de Usuário"
                className="p-1.5 rounded-lg bg-zinc-900 hover:bg-zinc-800 text-zinc-400 hover:text-rose-400 transition-colors shrink-0"
              >
                <LogOut className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>

      </aside>
    </>
  );
};
