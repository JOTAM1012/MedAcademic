// Aviso discreto do teste grátis / só leitura.
// - TrialSidebarCard: na barra lateral (computador), acima do cartão do semestre.
// - TrialBanner: linha fina no topo do conteúdo. No celular, durante o teste; em todo lugar, no "só leitura".
import React from 'react';
import { Lock } from 'lucide-react';
import { daysUntil, useAccess } from '../../context/AccessContext';
import { useApp } from '../../context/AppContext';
import { TRIAL_DAYS } from '../../data/pricing';

export const useTrialInfo = () => {
  const { loaded, isAdmin, lifetime, isPremium, subStatus, trialEndsAt } = useAccess();
  const left = daysUntil(trialEndsAt);
  const paying = subStatus === 'active' || subStatus === 'past_due' || subStatus === 'canceled';
  return {
    show: !isAdmin && !lifetime && (loaded || !isPremium),
    readOnly: !isPremium,
    inTrial: isPremium && left > 0 && !paying,
    left,
    pct: Math.min(100, Math.max(0, Math.round(((TRIAL_DAYS - left) / TRIAL_DAYS) * 100))),
  };
};

const leftLabel = (n: number) => (n === 1 ? 'falta 1 dia' : `faltam ${n} dias`);

export const TrialSidebarCard: React.FC<{ onNavigate?: () => void }> = ({ onNavigate }) => {
  const { setCurrentTab } = useApp();
  const t = useTrialInfo();
  if (!t.show || (!t.inTrial && !t.readOnly)) return null;
  return (
    <button
      id="sidebar-trial-card"
      type="button"
      onClick={() => {
        setCurrentTab('plans');
        onNavigate?.();
      }}
      className="mx-2.5 mb-2 p-3 text-left rounded-2xl border border-white/[0.08] hover:border-white/[0.16] transition-colors"
    >
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-semibold text-slate-200">{t.readOnly ? 'Teste grátis acabou' : 'Teste grátis'}</span>
        <span className="text-[11px] font-bold text-sky-300">Ver planos</span>
      </div>
      {t.inTrial && (
        <>
          <div className="mt-2 w-full bg-white/[0.07] h-1 rounded-full overflow-hidden">
            <div className="bg-slate-100 h-full rounded-full" style={{ width: `${t.pct}%` }} />
          </div>
          <div className="mt-1.5 text-[10px] text-slate-500">{leftLabel(t.left)}</div>
        </>
      )}
      {t.readOnly && <div className="mt-1 text-[10px] text-slate-400">Só leitura até assinar</div>}
    </button>
  );
};

export const TrialBanner: React.FC = () => {
  const { currentTab, setCurrentTab } = useApp();
  const t = useTrialInfo();
  if (!t.show || currentTab === 'plans' || (!t.inTrial && !t.readOnly)) return null;
  return (
    <div
      id="trial-banner"
      className={`mb-4 flex items-center justify-between gap-3 border-b border-slate-200/80 dark:border-slate-800 pb-2.5 text-xs ${t.readOnly ? '' : 'lg:hidden'}`}
    >
      <span className="min-w-0 text-slate-600 dark:text-slate-300 inline-flex items-center gap-1.5">
        {t.readOnly && <Lock className="h-3.5 w-3.5 shrink-0 text-amber-600 dark:text-amber-400" />}
        {t.readOnly ? 'Seu teste grátis acabou. Você pode ver tudo; para registrar, assine.' : `Teste grátis: ${leftLabel(t.left)}`}
      </span>
      <button
        id="trial-banner-btn"
        type="button"
        onClick={() => setCurrentTab('plans')}
        className="shrink-0 min-h-[32px] font-bold text-sky-700 dark:text-sky-300 underline underline-offset-4"
      >
        {t.readOnly ? 'Assinar' : 'Planos'}
      </button>
    </div>
  );
};
