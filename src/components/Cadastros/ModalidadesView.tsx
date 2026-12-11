import React, { useMemo, useState } from 'react';
import { 
  Layers, 
  Plus, 
  DollarSign, 
  Calendar, 
  Check, 
  Sparkles,
  ToggleLeft,
  ToggleRight,
  Edit3,
  Trash2,
  TrendingUp,
  Percent,
  X,
  Package,
  LayoutGrid,
  ArrowUpDown
} from 'lucide-react';
import { Modality, BillingType, ModalityPlanPeriod, ModalityPlanPrices } from '../../types/studio';
import {
  BILLING_TYPE_BLOCKS,
  ModalitySortMode,
  normalizeModalityNameForSort,
  sortModalities,
} from '../../utils/modalitySort';
import {
  getAvailableModalityPlanOptions,
  getModalityHighlightPlan,
  getPlanColorTheme,
  getPlanPeriodLabel,
  getPrimaryPriceFromPlanPrices,
  hasConfiguredPlanPrices,
  MODALITY_PLAN_OPTIONS,
} from '../../utils/modalityPlans';

interface ModalidadesViewProps {
  modalities: Modality[];
  onAddModality: (modality: Modality) => void;
  onUpdateModality: (modality: Modality) => void;
  onDeleteModality: (modalityId: string) => void;
  onApplyAdjustment: (type: 'percent' | 'fixed', value: number) => void;
  onToggleStatus: (modalityId: string) => void;
}

export const ModalidadesView: React.FC<ModalidadesViewProps> = ({
  modalities,
  onAddModality,
  onUpdateModality,
  onDeleteModality,
  onApplyAdjustment,
  onToggleStatus,
}) => {
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingModality, setEditingModality] = useState<Modality | null>(null);

  // Modal de Reajuste Geral (Valor ou %)
  const [isAdjustmentModalOpen, setIsAdjustmentModalOpen] = useState(false);
  const [adjustmentType, setAdjustmentType] = useState<'percent' | 'fixed'>('percent');
  const [adjustmentValue, setAdjustmentValue] = useState<string>('5');

  // Form state
  const [name, setName] = useState('');
  const [billingType, setBillingType] = useState<BillingType>('mensalidade');
  const [daysPerWeek, setDaysPerWeek] = useState<number>(2);
  const [packageClasses, setPackageClasses] = useState<string>('10');
  const [price, setPrice] = useState('');
  const [enabledPlans, setEnabledPlans] = useState<Record<ModalityPlanPeriod, boolean>>({
    mensal: true,
    trimestral: false,
    semestral: false,
    anual: false,
  });
  const [planPriceInputs, setPlanPriceInputs] = useState<Record<ModalityPlanPeriod, string>>({
    mensal: '',
    trimestral: '',
    semestral: '',
    anual: '',
  });
  const [additionalTeacherFee, setAdditionalTeacherFee] = useState('15.00');
  const [description, setDescription] = useState('');

  // Organização, Filtro por Tipo e Ordenação
  const [viewMode, setViewMode] = useState<'blocks' | 'grid'>('blocks');
  const [typeFilter, setTypeFilter] = useState<'all' | BillingType>('all');
  const [sortMode, setSortMode] = useState<ModalitySortMode>('alpha_asc');

  const countsByType = useMemo(() => {
    return {
      all: modalities.length,
      mensalidade: modalities.filter(m => m.billingType === 'mensalidade').length,
      pacote: modalities.filter(m => m.billingType === 'pacote').length,
      aula_avulsa: modalities.filter(m => m.billingType === 'aula_avulsa').length,
      reposicao: modalities.filter(m => m.billingType === 'reposicao').length,
    };
  }, [modalities]);

  const filteredAndSortedModalities = useMemo(() => {
    const filtered =
      typeFilter === 'all'
        ? modalities
        : modalities.filter(m => m.billingType === typeFilter);
    return sortModalities(filtered, sortMode);
  }, [modalities, typeFilter, sortMode]);

  const groupedBlocks = useMemo(() => {
    return BILLING_TYPE_BLOCKS.filter(
      block => typeFilter === 'all' || typeFilter === block.type
    )
      .map(block => {
        const items = sortModalities(
          modalities.filter(m => m.billingType === block.type),
          sortMode === 'type_alpha' ? 'alpha_asc' : sortMode
        );
        return {
          ...block,
          items,
        };
      })
      .filter(block => block.items.length > 0);
  }, [modalities, typeFilter, sortMode]);

  const handleOpenAdd = () => {
    setEditingModality(null);
    setName('');
    setBillingType('mensalidade');
    setDaysPerWeek(2);
    setPackageClasses('10');
    setPrice('');
    setEnabledPlans({
      mensal: true,
      trimestral: false,
      semestral: false,
      anual: false,
    });
    setPlanPriceInputs({
      mensal: '',
      trimestral: '',
      semestral: '',
      anual: '',
    });
    setAdditionalTeacherFee('15.00');
    setDescription('');
    setIsModalOpen(true);
  };

  const handleOpenEdit = (mod: Modality) => {
    setEditingModality(mod);
    setName(mod.name);
    setBillingType(mod.billingType);
    setDaysPerWeek(mod.daysPerWeek || 2);
    setPackageClasses(mod.packageClasses ? mod.packageClasses.toString() : '10');
    setPrice(mod.price.toString());

    const hasPlans = hasConfiguredPlanPrices(mod);
    const baseStr = mod.price.toString();
    if (hasPlans && mod.planPrices) {
      setEnabledPlans({
        mensal: typeof mod.planPrices.mensal === 'number',
        trimestral: typeof mod.planPrices.trimestral === 'number',
        semestral: typeof mod.planPrices.semestral === 'number',
        anual: typeof mod.planPrices.anual === 'number',
      });
      setPlanPriceInputs({
        mensal:
          typeof mod.planPrices.mensal === 'number'
            ? mod.planPrices.mensal.toString()
            : baseStr,
        trimestral:
          typeof mod.planPrices.trimestral === 'number'
            ? mod.planPrices.trimestral.toString()
            : baseStr,
        semestral:
          typeof mod.planPrices.semestral === 'number'
            ? mod.planPrices.semestral.toString()
            : baseStr,
        anual:
          typeof mod.planPrices.anual === 'number'
            ? mod.planPrices.anual.toString()
            : baseStr,
      });
    } else {
      setEnabledPlans({
        mensal: true,
        trimestral: false,
        semestral: false,
        anual: false,
      });
      setPlanPriceInputs({
        mensal: baseStr,
        trimestral: baseStr,
        semestral: baseStr,
        anual: baseStr,
      });
    }

    setAdditionalTeacherFee(typeof mod.additionalTeacherFee === 'number' ? mod.additionalTeacherFee.toString() : '15.00');
    setDescription(mod.description || '');
    setIsModalOpen(true);
  };

  const handleTogglePlanPeriod = (planKey: ModalityPlanPeriod) => {
    setEnabledPlans((prev) => {
      const nextVal = !prev[planKey];
      const activeCount = Object.values(prev).filter(Boolean).length;
      if (!nextVal && activeCount <= 1) {
        return prev; // Garante pelo menos 1 plano ativo
      }
      if (nextVal) {
        setPlanPriceInputs((currInputs) => {
          if (currInputs[planKey]?.trim()) return currInputs;
          const fallbackVal = currInputs.mensal || price || '0';
          return { ...currInputs, [planKey]: fallbackVal };
        });
      }
      return { ...prev, [planKey]: nextVal };
    });
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;

    const parsedPkg = billingType === 'pacote' ? (parseInt(packageClasses) || 10) : undefined;

    let resolvedPrice = parseFloat(price) || 0;
    let resolvedPlanPrices: ModalityPlanPrices | undefined;

    if (billingType === 'mensalidade') {
      const nextPlans: ModalityPlanPrices = {};
      MODALITY_PLAN_OPTIONS.forEach((opt) => {
        if (enabledPlans[opt.key]) {
          const parsedVal = parseFloat((planPriceInputs[opt.key] || '').replace(',', '.'));
          nextPlans[opt.key] =
            !Number.isNaN(parsedVal) && parsedVal >= 0
              ? Math.round(parsedVal * 100) / 100
              : 0;
        }
      });
      resolvedPlanPrices = nextPlans;
      resolvedPrice = getPrimaryPriceFromPlanPrices(nextPlans, resolvedPrice);
    }

    if (editingModality) {
      const normalizedName = normalizeModalityNameForSort(name);
      const updated: Modality = {
        ...editingModality,
        name: normalizedName,
        billingType,
        daysPerWeek: billingType === 'mensalidade' ? daysPerWeek : 0,
        packageClasses: parsedPkg,
        price: resolvedPrice,
        additionalTeacherFee: billingType === 'reposicao' ? (parseFloat(additionalTeacherFee) || 0) : undefined,
        description: description || 'Modalidade cadastrada no Studio.',
      };
      if (resolvedPlanPrices) {
        updated.planPrices = resolvedPlanPrices;
      } else {
        delete updated.planPrices;
      }
      onUpdateModality(updated);
    } else {
      const normalizedName = normalizeModalityNameForSort(name);
      const newMod: Modality = {
        id: `mod-${Date.now()}`,
        name: normalizedName,
        billingType,
        daysPerWeek: billingType === 'mensalidade' ? daysPerWeek : 0,
        packageClasses: parsedPkg,
        price: resolvedPrice,
        ...(resolvedPlanPrices ? { planPrices: resolvedPlanPrices } : {}),
        additionalTeacherFee: billingType === 'reposicao' ? (parseFloat(additionalTeacherFee) || 0) : undefined,
        description: description || (
          billingType === 'reposicao' 
            ? 'Aula de reposição atendida por outro professor.' 
            : billingType === 'pacote'
            ? `Pacote fechado com ${parsedPkg || 10} aulas/atendimentos.`
            : 'Modalidade cadastrada no Studio.'
        ),
        active: true,
      };
      onAddModality(newMod);
    }

    setIsModalOpen(false);
    setEditingModality(null);
  };

  const handleConfirmAdjustment = (e: React.FormEvent) => {
    e.preventDefault();
    const val = parseFloat(adjustmentValue);
    if (isNaN(val) || val === 0) return;

    onApplyAdjustment(adjustmentType, val);
    setIsAdjustmentModalOpen(false);
  };

  const renderModalityCard = (mod: Modality) => {
    const planHighlight = getModalityHighlightPlan(mod);
    const primaryPlanTheme = getPlanColorTheme(planHighlight.primaryPlan);
    const activeCardSurface =
      mod.billingType === 'mensalidade' && planHighlight.hasNonMonthly
        ? planHighlight.isNonMonthlyOnly
          ? primaryPlanTheme.cardSurfaceClass
          : `bg-white ${
              planHighlight.primaryPlan === 'anual'
                ? 'border-indigo-300/90 hover:border-indigo-500'
                : planHighlight.primaryPlan === 'semestral'
                ? 'border-amber-300/90 hover:border-amber-500'
                : 'border-sky-300/90 hover:border-sky-500'
            } shadow-2xs`
        : 'bg-white border-zinc-200 hover:border-teal-500/80 shadow-2xs';

    return (
    <div
      key={mod.id}
      className={`p-5 rounded-2xl border transition-all flex flex-col justify-between ${
        mod.active
          ? activeCardSurface
          : 'bg-zinc-50 border-zinc-200/60 opacity-60'
      }`}
    >
      <div>
        <div className="flex items-start justify-between gap-2 mb-2">
          <div className="flex items-center flex-wrap gap-1.5">
            <span className={`text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded flex items-center gap-1 ${
              mod.billingType === 'mensalidade'
                ? 'bg-teal-50 text-teal-800 border border-teal-200/50'
                : mod.billingType === 'reposicao'
                ? 'bg-purple-50 text-purple-800 border border-purple-200/50'
                : mod.billingType === 'pacote'
                ? 'bg-blue-50 text-blue-800 border border-blue-200/50'
                : 'bg-amber-50 text-amber-800 border border-amber-200/50'
            }`}>
              {mod.billingType === 'mensalidade'
                ? 'Mensalidade'
                : mod.billingType === 'reposicao'
                ? 'Reposição'
                : mod.billingType === 'pacote'
                ? `Pacote (${mod.packageClasses || 10} aulas)`
                : 'Aula Avulsa'}
            </span>
            {mod.billingType === 'mensalidade' &&
              planHighlight.nonMonthlyPlans.map((planKey) => {
                const badgeTheme = getPlanColorTheme(planKey);
                return (
                  <span
                    key={planKey}
                    className={`text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded border ${badgeTheme.badgeClass}`}
                  >
                    Plano {getPlanPeriodLabel(planKey)}
                  </span>
                );
              })}
          </div>

          <button
            onClick={() => onToggleStatus(mod.id)}
            className="text-xs text-zinc-400 hover:text-zinc-700"
            title="Ativar/Desativar"
          >
            {mod.active ? (
              <span className="text-[10px] font-semibold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded">Ativa</span>
            ) : (
              <span className="text-[10px] font-semibold text-zinc-500 bg-zinc-200 px-2 py-0.5 rounded">Inativa</span>
            )}
          </button>
        </div>

        <h3 className="text-base font-bold text-zinc-900 mb-1">
          {mod.name}
        </h3>

        <p className="text-xs text-zinc-600 line-clamp-2 mb-3 leading-relaxed">
          {mod.description}
        </p>

        {mod.billingType === 'reposicao' ? (
          <div className="p-2.5 rounded-xl bg-purple-50/70 border border-purple-200/60 my-2 text-xs">
            <span className="text-[10px] font-bold uppercase tracking-wider text-purple-700 block">
              Comissão do Professor Substituto
            </span>
            <div className="text-lg font-bold font-mono text-purple-950 mt-0.5">
              + R$ {(mod.additionalTeacherFee || 0).toFixed(2)}
            </div>
            <p className="text-[10px] text-purple-700/80 mt-0.5">
              Valor adicional creditado quando a reposição é em outro professor
            </p>
          </div>
        ) : mod.billingType === 'pacote' ? (
          <div className="my-2 p-2.5 rounded-xl bg-blue-50/50 border border-blue-100">
            <div className="flex items-baseline gap-1">
              <span className="text-2xl font-extrabold font-mono text-zinc-900 tabular-nums">
                R$ {mod.price.toFixed(2)}
              </span>
              <span className="text-xs text-zinc-500 font-medium">
                / pacote total
              </span>
            </div>
            <div className="flex items-center gap-2 mt-1 text-[11px] text-blue-900 font-semibold">
              <Package className="w-3.5 h-3.5 text-blue-600" />
              <span>{mod.packageClasses || 10} aulas / atendimentos</span>
              {mod.packageClasses && mod.packageClasses > 0 && (
                <span className="text-zinc-500 font-normal">
                  (R$ {(mod.price / mod.packageClasses).toFixed(2)}/aula)
                </span>
              )}
            </div>
          </div>
        ) : (
          <div className="my-2 space-y-2">
            <div className="flex items-baseline gap-1">
              <span
                className={`text-2xl font-extrabold font-mono tabular-nums ${
                  mod.billingType === 'mensalidade' && planHighlight.isNonMonthlyOnly
                    ? primaryPlanTheme.priceAccentClass
                    : 'text-zinc-900'
                }`}
              >
                R$ {mod.price.toFixed(2)}
              </span>
              <span className="text-xs text-zinc-500">
                {mod.billingType === 'mensalidade'
                  ? planHighlight.isNonMonthlyOnly
                    ? `/mês (${getPlanPeriodLabel(planHighlight.primaryPlan)})`
                    : '/mês (base)'
                  : '/sessão'}
              </span>
            </div>

            {mod.billingType === 'mensalidade' && hasConfiguredPlanPrices(mod) && (
              <div className="grid grid-cols-2 gap-1.5 pt-1">
                {getAvailableModalityPlanOptions(mod).map((plan) => {
                  const pTheme = getPlanColorTheme(plan.key);
                  return (
                    <div
                      key={plan.key}
                      className={`px-2 py-1.5 rounded-lg border flex items-center justify-between gap-1 text-[10.5px] ${pTheme.pillBoxClass}`}
                      title={
                        plan.months > 1
                          ? `${plan.label}: R$ ${plan.monthlyPrice.toFixed(2)}/mês (Total ${plan.months}m: R$ ${plan.totalCyclePrice.toFixed(2)})`
                          : `${plan.label}: R$ ${plan.monthlyPrice.toFixed(2)}/mês`
                      }
                    >
                      <span className="font-bold">{plan.label}</span>
                      <span className="font-mono font-bold text-zinc-900">
                        R$ {plan.monthlyPrice.toFixed(2)}
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Bottom Actions: Edit and Delete */}
      <div className="pt-3 border-t border-zinc-100 flex items-center justify-between text-xs text-zinc-500">
        <span className="flex items-center gap-1.5 text-[11px]">
          {mod.billingType === 'pacote' ? (
            <Package className="w-3.5 h-3.5 text-blue-600" />
          ) : (
            <Calendar className="w-3.5 h-3.5 text-teal-600" />
          )}
          <span>
            {mod.billingType === 'mensalidade'
              ? `${mod.daysPerWeek} dias/semana`
              : mod.billingType === 'reposicao'
              ? 'Reposição'
              : mod.billingType === 'pacote'
              ? `${mod.packageClasses || 10} aulas (Pacote Total)`
              : 'Aula Avulsa'}
          </span>
        </span>

        <div className="flex items-center gap-1">
          <button
            onClick={() => handleOpenEdit(mod)}
            className="p-1.5 rounded-lg text-zinc-500 hover:text-teal-700 hover:bg-teal-50 transition-colors"
            title="Editar Modalidade"
          >
            <Edit3 className="w-4 h-4" />
          </button>

          <button
            onClick={() => {
              if (confirm(`Deseja realmente excluir a modalidade "${mod.name}"?`)) {
                onDeleteModality(mod.id);
              }
            }}
            className="p-1.5 rounded-lg text-zinc-400 hover:text-rose-600 hover:bg-rose-50 transition-colors"
            title="Excluir Modalidade"
          >
            <Trash2 className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
    );
  };

  return (
    <div className="space-y-5">
      
      {/* Header */}
      <div className="bg-white rounded-2xl border border-zinc-200 p-5 shadow-2xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-xs font-semibold text-teal-700 mb-1">
            <Layers className="w-4 h-4" />
            <span>2.3 Cadastros / Serviços & Planos</span>
          </div>
          <h2 className="text-xl font-bold text-zinc-900">
            Modalidades de Serviços Ofertados
          </h2>
          <p className="text-xs text-zinc-500">
            Cadastre, edite, exclua ou aplique reajustes em lote (em valor ou %) nas mensalidades e aulas avulsas
          </p>
        </div>

        <div className="flex items-center gap-2.5 flex-wrap">
          <button
            onClick={() => setIsAdjustmentModalOpen(true)}
            className="flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl border border-teal-300 bg-teal-50 hover:bg-teal-100 text-teal-900 font-semibold text-xs transition-colors shadow-2xs"
            title="Aplicar reajuste em valor (R$) ou porcentagem (%) em todas as modalidades"
          >
            <TrendingUp className="w-4 h-4 text-teal-700" />
            <span>Aplicar Reajuste</span>
          </button>

          <button
            onClick={handleOpenAdd}
            className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-zinc-950 hover:bg-zinc-800 text-white font-semibold text-xs transition-colors shadow-2xs"
          >
            <Plus className="w-4 h-4 text-teal-400" />
            <span>Cadastrar Modalidade</span>
          </button>
        </div>
      </div>

      {/* Barra de Organização: Filtro por Tipo, Exibição (Blocos / Lista) e Ordenação */}
      <div className="bg-white rounded-2xl border border-zinc-200 p-3.5 shadow-2xs flex flex-col lg:flex-row lg:items-center justify-between gap-3 text-xs">
        <div className="flex flex-wrap items-center gap-1 bg-zinc-100 p-1 rounded-xl">
          {[
            { key: 'all', label: `Todos (${countsByType.all})` },
            { key: 'mensalidade', label: `Mensalidade (${countsByType.mensalidade})` },
            { key: 'pacote', label: `Pacote (${countsByType.pacote})` },
            { key: 'aula_avulsa', label: `Avulsa (${countsByType.aula_avulsa})` },
            { key: 'reposicao', label: `Reposição (${countsByType.reposicao})` },
          ].map((opt) => (
            <button
              key={opt.key}
              type="button"
              onClick={() => setTypeFilter(opt.key as 'all' | BillingType)}
              className={`px-2.5 py-1 rounded-lg font-medium transition-colors ${
                typeFilter === opt.key
                  ? 'bg-white text-zinc-900 shadow-2xs font-bold'
                  : 'text-zinc-600 hover:text-zinc-900'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 bg-zinc-100 p-1 rounded-xl">
            <button
              type="button"
              onClick={() => setViewMode('blocks')}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg font-medium transition-colors ${
                viewMode === 'blocks'
                  ? 'bg-white text-teal-900 shadow-2xs font-bold'
                  : 'text-zinc-600 hover:text-zinc-900'
              }`}
              title="Agrupar modalidades em blocos separados por tipo"
            >
              <Layers className="w-3.5 h-3.5 text-teal-700" />
              <span>Por Blocos</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode('grid')}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg font-medium transition-colors ${
                viewMode === 'grid'
                  ? 'bg-white text-teal-900 shadow-2xs font-bold'
                  : 'text-zinc-600 hover:text-zinc-900'
              }`}
              title="Exibir todas as modalidades juntas em grade única"
            >
              <LayoutGrid className="w-3.5 h-3.5 text-zinc-600" />
              <span>Lista Única</span>
            </button>
          </div>

          <div className="inline-flex items-center gap-1.5 bg-zinc-50 border border-zinc-200 rounded-xl px-2.5 py-1">
            <ArrowUpDown className="w-3.5 h-3.5 text-teal-700 shrink-0" />
            <span className="text-zinc-500 font-medium">Ordenar:</span>
            <select
              value={sortMode}
              onChange={(e) => setSortMode(e.target.value as ModalitySortMode)}
              className="bg-transparent text-zinc-900 font-semibold focus:outline-none cursor-pointer"
              aria-label="Ordenação das modalidades"
            >
              <option value="alpha_asc">Alfabética (A → Z)</option>
              <option value="alpha_desc">Alfabética (Z → A)</option>
              <option value="type_alpha">Tipo de Modalidade + A → Z</option>
              <option value="price_asc">Menor Valor (R$)</option>
              <option value="price_desc">Maior Valor (R$)</option>
            </select>
          </div>
        </div>
      </div>

      {/* Modalities Content */}
      {filteredAndSortedModalities.length === 0 ? (
        <div className="bg-white rounded-2xl border border-zinc-200 p-8 text-center text-xs text-zinc-500 italic">
          Nenhuma modalidade encontrada para o filtro selecionado.
        </div>
      ) : viewMode === 'blocks' ? (
        <div className="space-y-6">
          {groupedBlocks.map((block) => {
            const badgeColors =
              block.type === 'mensalidade'
                ? 'bg-teal-50 text-teal-800 border-teal-200'
                : block.type === 'pacote'
                ? 'bg-blue-50 text-blue-800 border-blue-200'
                : block.type === 'aula_avulsa'
                ? 'bg-amber-50 text-amber-800 border-amber-200'
                : 'bg-purple-50 text-purple-800 border-purple-200';

            return (
              <section key={block.type} className="space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-2 border-b border-zinc-200">
                  <div className="flex items-center gap-2.5">
                    <span className={`px-2.5 py-0.5 rounded-lg border text-xs font-bold ${badgeColors}`}>
                      {block.title}
                    </span>
                    <span className="text-xs text-zinc-500">{block.subtitle}</span>
                  </div>
                  <span className="text-[11px] font-semibold text-zinc-500">
                    {block.items.length} {block.items.length === 1 ? 'modalidade' : 'modalidades'}
                  </span>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                  {block.items.map(renderModalityCard)}
                </div>
              </section>
            );
          })}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filteredAndSortedModalities.map(renderModalityCard)}
        </div>
      )}

      {/* Modal: Cadastrar ou Editar Modalidade */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl border border-zinc-200 shadow-2xl max-w-lg w-full p-6 animate-in fade-in zoom-in-95 duration-150 my-auto text-xs max-h-[92vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-3 border-b border-zinc-100 mb-4">
              <div className="flex items-center gap-2">
                <div className="p-2 rounded-xl bg-zinc-950 text-teal-400">
                  {editingModality ? <Edit3 className="w-4 h-4" /> : <Layers className="w-4 h-4" />}
                </div>
                <div>
                  <h3 className="text-base font-bold text-zinc-900">
                    {editingModality ? 'Editar Modalidade' : 'Cadastrar Modalidade de Serviço'}
                  </h3>
                  <p className="text-[11px] text-zinc-500">
                    Defina o formato, frequência semanal e precificação
                  </p>
                </div>
              </div>

              <button
                onClick={() => setIsModalOpen(false)}
                className="p-1 text-zinc-400 hover:text-zinc-700 rounded-lg"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label className="text-zinc-700 font-semibold block mb-1">
                  Nome da Modalidade *
                </label>
                <input
                  type="text"
                  required
                  placeholder="Ex: Pilates em Aparelhos (2x na semana)"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full bg-zinc-50 border border-zinc-200 rounded-lg p-2 text-zinc-900 focus:bg-white focus:outline-none focus:ring-1 focus:ring-teal-600"
                />
              </div>

              <div>
                <label className="text-zinc-700 font-semibold block mb-1">
                  Tipo de Cobrança / Atendimento *
                </label>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                  <button
                    type="button"
                    onClick={() => setBillingType('mensalidade')}
                    className={`py-2 px-1 text-center rounded-lg border font-semibold text-[11px] transition-colors ${
                      billingType === 'mensalidade'
                        ? 'border-teal-600 bg-teal-50 text-teal-900 font-bold shadow-2xs'
                        : 'border-zinc-200 text-zinc-600 hover:bg-zinc-50'
                    }`}
                  >
                    Mensalidade
                  </button>
                  <button
                    type="button"
                    onClick={() => setBillingType('aula_avulsa')}
                    className={`py-2 px-1 text-center rounded-lg border font-semibold text-[11px] transition-colors ${
                      billingType === 'aula_avulsa'
                        ? 'border-teal-600 bg-teal-50 text-teal-900 font-bold shadow-2xs'
                        : 'border-zinc-200 text-zinc-600 hover:bg-zinc-50'
                    }`}
                  >
                    Aula Avulsa
                  </button>
                  <button
                    type="button"
                    onClick={() => setBillingType('pacote')}
                    className={`py-2 px-1 text-center rounded-lg border font-semibold text-[11px] transition-colors ${
                      billingType === 'pacote'
                        ? 'border-blue-600 bg-blue-50 text-blue-900 font-bold shadow-2xs'
                        : 'border-zinc-200 text-zinc-600 hover:bg-zinc-50'
                    }`}
                  >
                    Pacote
                  </button>
                  <button
                    type="button"
                    onClick={() => setBillingType('reposicao')}
                    className={`py-2 px-1 text-center rounded-lg border font-semibold text-[11px] transition-colors ${
                      billingType === 'reposicao'
                        ? 'border-purple-600 bg-purple-50 text-purple-900 font-bold shadow-2xs'
                        : 'border-zinc-200 text-zinc-600 hover:bg-zinc-50'
                    }`}
                  >
                    Reposição
                  </button>
                </div>
              </div>

              {billingType === 'pacote' && (
                <div className="p-3 rounded-xl bg-blue-50/70 border border-blue-200 space-y-2">
                  <div className="flex items-center justify-between">
                    <label className="text-blue-950 font-bold block text-xs">
                      Quantidade de Aulas / Atendimentos no Pacote *
                    </label>
                    <span className="text-[10px] text-blue-700 font-semibold bg-blue-100/70 px-2 py-0.5 rounded">
                      Pacote Fechado
                    </span>
                  </div>
                  <input
                    type="number"
                    min="1"
                    max="100"
                    required
                    placeholder="10"
                    value={packageClasses}
                    onChange={(e) => setPackageClasses(e.target.value)}
                    className="w-full bg-white border border-blue-300 rounded-lg p-2 text-zinc-900 focus:outline-none focus:ring-1 focus:ring-blue-600 font-mono font-bold text-sm"
                  />
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span className="text-[10px] text-blue-800 font-medium">Atalhos rápidos:</span>
                    {[5, 10, 12, 15, 20].map((num) => (
                      <button
                        key={num}
                        type="button"
                        onClick={() => setPackageClasses(num.toString())}
                        className={`px-2 py-0.5 rounded text-[10px] font-semibold transition-colors ${
                          packageClasses === num.toString()
                            ? 'bg-blue-600 text-white shadow-2xs'
                            : 'bg-white border border-blue-200 text-blue-800 hover:bg-blue-100'
                        }`}
                      >
                        {num} aulas
                      </button>
                    ))}
                  </div>
                  <p className="text-[11px] text-blue-800 leading-tight">
                    O aluno adquire este pacote fechado com a quantidade pré-determinada de sessões.
                  </p>
                </div>
              )}

              {billingType === 'mensalidade' && (
                <div>
                  <label className="text-zinc-700 font-semibold block mb-1">
                    Quantidade de Dias na Semana
                  </label>
                  <div className="grid grid-cols-5 gap-1.5">
                    {[1, 2, 3, 4, 5].map((d) => (
                      <button
                        key={d}
                        type="button"
                        onClick={() => setDaysPerWeek(d)}
                        className={`py-2 rounded-lg border text-center font-bold ${
                          daysPerWeek === d
                            ? 'bg-zinc-950 text-white border-zinc-950'
                            : 'border-zinc-200 text-zinc-700 hover:bg-zinc-100'
                        }`}
                      >
                        {d}x
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {billingType === 'reposicao' && (
                <div className="p-3 rounded-xl bg-purple-50/70 border border-purple-200 space-y-2">
                  <label className="text-purple-950 font-bold block text-xs">
                    Valor do Rateio na Reposição por Outro Professor (R$) *
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    required
                    placeholder="15.00"
                    value={additionalTeacherFee}
                    onChange={(e) => setAdditionalTeacherFee(e.target.value)}
                    className="w-full bg-white border border-purple-300 rounded-lg p-2 text-zinc-900 focus:outline-none focus:ring-1 focus:ring-purple-600 font-mono font-bold text-sm"
                  />
                  <p className="text-[11px] text-purple-800 leading-tight">
                    Este valor será creditado na comissão do professor substituto que executar a reposição e descontado da comissão do professor originalmente vinculado à matrícula (rateio sem duplicidade).
                  </p>
                </div>
              )}

              {billingType === 'mensalidade' ? (
                <div className="p-3.5 rounded-xl bg-zinc-50/90 border border-zinc-200 space-y-3">
                  <div>
                    <label className="text-zinc-900 font-bold block text-xs">
                      Planos Disponíveis para Escolha do Aluno *
                    </label>
                    <p className="text-[10.5px] text-zinc-600 mt-0.5">
                      Selecione os planos oferecidos (Mensal, Trimestral, Semestral, Anual) e edite o valor mensal de cada opção escolhida.
                    </p>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                    {MODALITY_PLAN_OPTIONS.map((opt) => {
                      const isActive = enabledPlans[opt.key];
                      const pTheme = getPlanColorTheme(opt.key);
                      return (
                        <button
                          key={opt.key}
                          type="button"
                          onClick={() => handleTogglePlanPeriod(opt.key)}
                          className={`py-1.5 px-2 rounded-lg border text-center font-semibold text-[11px] flex items-center justify-center gap-1 transition-all ${
                            isActive
                              ? `${pTheme.activeButtonClass} font-bold`
                              : pTheme.inactiveButtonClass
                          }`}
                        >
                          {isActive && <Check className="w-3 h-3 shrink-0" />}
                          <span>{opt.label}</span>
                        </button>
                      );
                    })}
                  </div>

                  <div className="space-y-2 pt-1">
                    {MODALITY_PLAN_OPTIONS.filter((opt) => enabledPlans[opt.key]).map((opt) => {
                      const rawVal = planPriceInputs[opt.key] ?? '';
                      const parsedVal = parseFloat(rawVal.replace(',', '.'));
                      const cycleTotal =
                        !Number.isNaN(parsedVal) && parsedVal > 0
                          ? parsedVal * opt.months
                          : 0;
                      const pTheme = getPlanColorTheme(opt.key);

                      return (
                        <div
                          key={opt.key}
                          className={`p-2.5 rounded-xl border flex flex-col sm:flex-row sm:items-center justify-between gap-2 ${pTheme.editorRowClass}`}
                        >
                          <div>
                            <div className="flex items-center gap-1.5">
                              <span
                                className={`px-2 py-0.5 rounded text-[10px] font-bold border ${pTheme.badgeClass}`}
                              >
                                {opt.label}
                              </span>
                              <span className="font-bold text-zinc-900 text-xs">
                                Plano {opt.label}
                              </span>
                            </div>
                            <span className="text-[10px] text-zinc-600 block mt-0.5">
                              {opt.months === 1
                                ? 'Cobrança mensal padrão (1 mês)'
                                : `Fidelidade de ${opt.months} meses${
                                    cycleTotal > 0
                                      ? ` · Total do ciclo: R$ ${cycleTotal.toFixed(2)}`
                                      : ''
                                  }`}
                            </span>
                          </div>

                          <div className="flex items-center gap-1.5 shrink-0">
                            <span className="text-[11px] font-semibold text-zinc-500">R$</span>
                            <input
                              type="number"
                              step="0.01"
                              min="0"
                              required
                              placeholder="380.00"
                              value={rawVal}
                              onChange={(e) => {
                                const val = e.target.value;
                                setPlanPriceInputs((prev) => ({ ...prev, [opt.key]: val }));
                                if (opt.key === 'mensal') {
                                  setPrice(val);
                                }
                              }}
                              className="w-28 bg-white border border-zinc-200 rounded-lg px-2.5 py-1.5 text-zinc-900 font-mono font-bold text-right focus:outline-none focus:ring-1 focus:ring-teal-600"
                            />
                            <span className="text-[10px] text-zinc-500">/mês</span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ) : (
                <div>
                  <label className="text-zinc-700 font-semibold block mb-1">
                    {billingType === 'reposicao' 
                      ? 'Valor Cobrado do Aluno (R$ - 0 se inclusa) *' 
                      : billingType === 'pacote'
                      ? 'Valor Total do Pacote (R$) *'
                      : 'Valor da Aula Avulsa (R$) *'}
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    required
                    placeholder={
                      billingType === 'reposicao' 
                        ? '0.00' 
                        : billingType === 'pacote'
                        ? '1100.00'
                        : '380.00'
                    }
                    value={price}
                    onChange={(e) => setPrice(e.target.value)}
                    className="w-full bg-zinc-50 border border-zinc-200 rounded-lg p-2 text-zinc-900 focus:bg-white focus:outline-none focus:ring-1 focus:ring-teal-600 font-mono"
                  />
                  {billingType === 'pacote' && parseFloat(price) > 0 && parseInt(packageClasses) > 0 && (
                    <p className="text-[11px] text-blue-700 font-medium mt-1.5 flex items-center gap-1">
                      <span>💡</span>
                      <span>
                        Equivalente a <strong className="font-bold">R$ {(parseFloat(price) / parseInt(packageClasses)).toFixed(2)}</strong> por aula / atendimento.
                      </span>
                    </p>
                  )}
                </div>
              )}

              <div>
                <label className="text-zinc-700 font-semibold block mb-1">
                  Descrição do Serviço / Aparelhos
                </label>
                <textarea
                  placeholder="Ex: Aulas personalizadas de Pilates nos aparelhos Reformer, Cadillac e Chair..."
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  rows={2}
                  className="w-full bg-zinc-50 border border-zinc-200 rounded-lg p-2 text-zinc-900 focus:bg-white focus:outline-none focus:ring-1 focus:ring-teal-600"
                />
              </div>

              <div className="pt-3 border-t border-zinc-100 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="px-4 py-2 text-zinc-600 hover:bg-zinc-100 rounded-lg font-medium"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 bg-teal-600 hover:bg-teal-500 text-white rounded-lg font-semibold transition-colors shadow-2xs"
                >
                  {editingModality ? 'Salvar Alterações' : 'Salvar Modalidade'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Aplicar Reajuste Geral (Valor ou %) */}
      {isAdjustmentModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4">
          <div className="bg-white rounded-2xl border border-zinc-200 shadow-2xl max-w-sm w-full p-6 animate-in fade-in zoom-in-95 duration-150 text-xs">
            <div className="flex items-center gap-3 pb-3 border-b border-zinc-100">
              <div className="w-10 h-10 rounded-xl bg-teal-100 text-teal-800 flex items-center justify-center font-bold">
                <TrendingUp className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-base font-bold text-zinc-900">
                  Reajuste de Valores
                </h3>
                <p className="text-xs text-zinc-500">
                  Aplicar reajuste em todas as modalidades ativas
                </p>
              </div>
            </div>

            <form onSubmit={handleConfirmAdjustment} className="py-4 space-y-4">
              <div>
                <label className="text-zinc-700 font-semibold block mb-1">
                  Forma do Reajuste *
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setAdjustmentType('percent')}
                    className={`py-2 px-3 rounded-xl border text-center font-semibold flex items-center justify-center gap-1.5 transition-colors ${
                      adjustmentType === 'percent'
                        ? 'bg-teal-600 text-white border-teal-600 font-bold'
                        : 'bg-zinc-50 border-zinc-200 text-zinc-700 hover:bg-zinc-100'
                    }`}
                  >
                    <Percent className="w-3.5 h-3.5" />
                    <span>Porcentagem (%)</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setAdjustmentType('fixed')}
                    className={`py-2 px-3 rounded-xl border text-center font-semibold flex items-center justify-center gap-1.5 transition-colors ${
                      adjustmentType === 'fixed'
                        ? 'bg-teal-600 text-white border-teal-600 font-bold'
                        : 'bg-zinc-50 border-zinc-200 text-zinc-700 hover:bg-zinc-100'
                    }`}
                  >
                    <DollarSign className="w-3.5 h-3.5" />
                    <span>Valor Fixo (R$)</span>
                  </button>
                </div>
              </div>

              <div>
                <label className="text-zinc-700 font-semibold block mb-1">
                  {adjustmentType === 'percent' ? 'Percentual de Reajuste (%) *' : 'Valor do Acréscimo (R$) *'}
                </label>
                <input
                  type="number"
                  step="0.01"
                  required
                  placeholder={adjustmentType === 'percent' ? 'Ex: 5 para +5%' : 'Ex: 20 para +R$ 20,00'}
                  value={adjustmentValue}
                  onChange={(e) => setAdjustmentValue(e.target.value)}
                  className="w-full bg-zinc-50 border border-zinc-200 rounded-xl px-3 py-2 text-zinc-900 font-bold font-mono focus:bg-white focus:outline-none focus:ring-1 focus:ring-teal-600"
                />
                <p className="text-[11px] text-zinc-500 mt-1">
                  {adjustmentType === 'percent'
                    ? `Exemplo: R$ 380,00 passará para R$ ${(380 * (1 + (parseFloat(adjustmentValue) || 0) / 100)).toFixed(2)}`
                    : `Exemplo: R$ 380,00 passará para R$ ${(380 + (parseFloat(adjustmentValue) || 0)).toFixed(2)}`}
                </p>
              </div>

              <div className="pt-3 border-t border-zinc-100 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setIsAdjustmentModalOpen(false)}
                  className="px-4 py-2 text-zinc-600 hover:bg-zinc-100 rounded-xl font-medium"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 bg-teal-600 hover:bg-teal-500 text-white rounded-xl font-semibold transition-colors shadow-2xs"
                >
                  Aplicar Reajuste
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

    </div>
  );
};
