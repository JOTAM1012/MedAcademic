// Tela "Planos": teste grátis, assinatura mensal/semestral/anual (Asaas), preço de fundador e gerenciar/cancelar.
import React, { useState } from 'react';
import { ArrowRight, CalendarClock, Check, Loader2, ShieldCheck, Sparkles } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { daysUntil, useAccess } from '../../context/AccessContext';
import { useApp } from '../../context/AppContext';
import {
  CYCLES,
  CYCLE_ADJ,
  CYCLE_NAME,
  CYCLE_UNIT,
  FOUNDER_PRICES,
  FOUNDER_UNTIL,
  PRICES,
  TRIAL_DAYS,
  brl,
  isFounderWindow,
  perMonth,
  savingPct,
  type Cycle,
} from '../../data/pricing';

const FEATURES = [
  'Plano do dia com o "Agora" e o passo a passo',
  'Revisões espaçadas e caderno de erros',
  'Disciplinas, provas, notas e semestre',
  'Pomodoro e checklist de hábitos',
  'Seus dados salvos na nuvem, em todos os aparelhos',
];

const ERRORS: Record<string, string> = {
  invalid_cpf: 'Confira o CPF: ele precisa ter 11 números.',
  invalid_name: 'Escreva o seu nome completo.',
  already_active: 'Sua assinatura já está ativa.',
  not_signed_in: 'Entre na sua conta de novo para assinar.',
  provider_error: 'Não deu para abrir o pagamento agora. Tente de novo em alguns minutos.',
};

const fmtDate = (iso: string | null) =>
  iso ? new Date(iso).toLocaleDateString('pt-BR', { day: '2-digit', month: 'long', year: 'numeric' }) : '';

const onlyDigits = (s: string) => s.replace(/\D/g, '');
const maskCpf = (s: string) =>
  onlyDigits(s)
    .slice(0, 11)
    .replace(/(\d{3})(\d)/, '$1.$2')
    .replace(/(\d{3})(\d)/, '$1.$2')
    .replace(/(\d{3})(\d{1,2})$/, '$1-$2');

/** Confere os dígitos verificadores do CPF */
const isValidCpf = (raw: string) => {
  const c = onlyDigits(raw);
  if (c.length !== 11 || /^(\d)\1{10}$/.test(c)) return false;
  const dv = (len: number) => {
    let sum = 0;
    for (let i = 0; i < len; i++) sum += Number(c[i]) * (len + 1 - i);
    const r = (sum * 10) % 11;
    return r === 10 ? 0 : r;
  };
  return dv(9) === Number(c[9]) && dv(10) === Number(c[10]);
};

export const PlansView: React.FC = () => {
  const access = useAccess();
  const { userProfile, showNotification } = useApp();
  const [cycle, setCycle] = useState<Cycle>('yearly');
  const [name, setName] = useState(userProfile.name || '');
  const [cpf, setCpf] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmCancel, setConfirmCancel] = useState(false);

  const { isAdmin, lifetime, isPremium, subStatus, trialEndsAt, periodEnd, billingCycle, hasSubscription } = access;
  const trialLeft = daysUntil(trialEndsAt);
  const paidActive = (subStatus === 'active' || subStatus === 'past_due') && hasSubscription;
  const canceledWithAccess = subStatus === 'canceled' && isPremium && !!periodEnd;
  const inTrial = trialLeft > 0 && !paidActive && !canceledWithAccess;
  const free = isAdmin || lifetime;
  const founder = isFounderWindow();
  const prices = founder ? FOUNDER_PRICES : PRICES;
  const { billingPrice } = access;
  const myCycle: Cycle = billingCycle ?? 'monthly';
  const myPrice = billingPrice ?? PRICES[myCycle];

  const startCheckout = async () => {
    setError(null);
    if (name.trim().length < 3) return setError(ERRORS.invalid_name);
    if (!onlyDigits(cpf)) return setError('Preencha o CPF.');
    if (!isValidCpf(cpf)) return setError('Confira o CPF: os números não batem.');
    if (!supabase) return setError('O pagamento só funciona no site publicado, com a sua conta.');
    setBusy(true);
    try {
      const { data, error: fnError } = await supabase.functions.invoke('asaas-checkout', {
        body: { cycle, name: name.trim(), cpfCnpj: onlyDigits(cpf) },
      });
      const code = (data as { error?: string } | null)?.error;
      if (fnError || code) {
        let ctxCode: string | undefined;
        try {
          ctxCode = (await (fnError as { context?: Response })?.context?.json?.())?.error;
        } catch {
          /* sem corpo */
        }
        setError(ERRORS[code || ctxCode || 'provider_error'] || ERRORS.provider_error);
        return;
      }
      const url = (data as { invoiceUrl?: string | null })?.invoiceUrl;
      await access.refresh();
      if (url) window.location.assign(url);
      else showNotification('Assinatura criada. A cobrança foi enviada para o seu e-mail.', 'success');
    } finally {
      setBusy(false);
    }
  };

  const cancel = async () => {
    if (!supabase) return;
    setBusy(true);
    try {
      const { error: fnError } = await supabase.functions.invoke('asaas-cancel', { body: {} });
      if (fnError) {
        showNotification('Não deu para cancelar agora. Tente de novo em alguns minutos.', 'warning');
        return;
      }
      await access.refresh();
      showNotification(periodEnd ? `Assinatura cancelada. Seu acesso continua até ${fmtDate(periodEnd)}.` : 'Assinatura cancelada.', 'info');
    } finally {
      setBusy(false);
      setConfirmCancel(false);
    }
  };

  // ---------- Situação atual ----------
  const statusLine = free
    ? 'Sua conta tem acesso completo, sem cobrança.'
    : paidActive
      ? `Assinatura ${CYCLE_ADJ[myCycle]} ativa${periodEnd ? `, renova em ${fmtDate(periodEnd)}` : ''}.`
      : canceledWithAccess
        ? `Assinatura cancelada. Seu acesso continua até ${fmtDate(periodEnd)}.`
        : inTrial
          ? `Teste grátis: ${trialLeft === 1 ? 'falta 1 dia' : `faltam ${trialLeft} dias`}. Seus dados ficam guardados.`
          : 'Seu teste grátis acabou. Seus dados estão guardados: assine para voltar a registrar.';

  return (
    <div id="plans-view" className="max-w-3xl mx-auto space-y-6 pb-12">
      <header>
        <h1 className="text-xl sm:text-2xl font-black text-slate-900 dark:text-white">
          {free || paidActive ? 'Sua assinatura' : 'Continue estudando com o MedAcademic'}
        </h1>
        <p id="plans-status" className="mt-1 text-sm text-slate-600 dark:text-slate-300 flex items-start gap-1.5">
          <CalendarClock className="h-4 w-4 mt-0.5 shrink-0 text-sky-600 dark:text-sky-400" />
          <span>{statusLine}</span>
        </p>
      </header>

      {!free && !paidActive && (
        <>
          {/* Mensal / Semestral / Anual */}
          <div role="radiogroup" aria-label="Forma de pagamento" className="inline-flex rounded-full border border-slate-200 dark:border-slate-800 p-1">
            {CYCLES.map((c) => (
              <button
                key={c}
                type="button"
                role="radio"
                aria-checked={cycle === c}
                id={`plans-cycle-${c}`}
                onClick={() => setCycle(c)}
                className={`min-h-[36px] px-3 sm:px-4 rounded-full text-xs font-bold transition-colors ${
                  cycle === c ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900' : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                {CYCLE_NAME[c]}
                {c !== 'monthly' && (
                  <span className={`ml-1 ${cycle === c ? 'opacity-80' : 'text-emerald-700 dark:text-emerald-400'}`}>−{savingPct(c, prices)}%</span>
                )}
              </button>
            ))}
          </div>

          <section id="plans-card" className="rounded-3xl border border-slate-200 dark:border-slate-800 p-5 sm:p-6 grid gap-6 sm:grid-cols-[1fr_1fr]">
            <div>
              <p className="text-[11px] font-black uppercase tracking-[0.14em] text-sky-600 dark:text-sky-400">MedAcademic Pro</p>
              {founder && (
                <p id="plans-founder-badge" className="mt-2 inline-flex items-center gap-1 rounded-full bg-amber-100 dark:bg-amber-400/15 px-2.5 py-1 text-[11px] font-black text-amber-800 dark:text-amber-300">
                  <Sparkles className="h-3 w-3" />
                  Preço de fundador
                </p>
              )}
              <p className="mt-2 text-3xl font-black tabular-nums text-slate-900 dark:text-white">
                {brl(prices[cycle])}
                <span className="text-sm font-bold text-slate-500 dark:text-slate-400"> /{CYCLE_UNIT[cycle]}</span>
              </p>
              {founder && (
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Preço normal: <span className="line-through">{brl(PRICES[cycle])}</span>
                </p>
              )}
              {cycle !== 'monthly' && (
                <p className="text-xs text-slate-500 dark:text-slate-400">Sai por {brl(perMonth(cycle, prices))} por mês.</p>
              )}
              {founder && (
                <p className="mt-2 text-xs font-bold text-amber-800 dark:text-amber-300">
                  Assine até {fmtDate(FOUNDER_UNTIL)} e pague esse valor enquanto não cancelar.
                </p>
              )}
              <ul className="mt-4 space-y-2">
                {FEATURES.map((f) => (
                  <li key={f} className="flex items-start gap-2 text-sm text-slate-700 dark:text-slate-200">
                    <Check className="h-4 w-4 mt-0.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
                    {f}
                  </li>
                ))}
              </ul>
            </div>

            <form
              id="plans-form"
              className="flex flex-col gap-3"
              onSubmit={(e) => {
                e.preventDefault();
                void startCheckout();
              }}
            >
              <label className="text-xs font-bold text-slate-600 dark:text-slate-300">
                Nome completo
                <input
                  id="plans-name"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  autoComplete="name"
                  className="mt-1 w-full min-h-[44px] rounded-xl border border-slate-300 dark:border-slate-700 bg-transparent px-3 text-sm text-slate-900 dark:text-white"
                />
              </label>
              <label className="text-xs font-bold text-slate-600 dark:text-slate-300">
                CPF <span className="font-normal text-slate-500">(pedido pelo Asaas para emitir a cobrança)</span>
                <input
                  id="plans-cpf"
                  value={cpf}
                  onChange={(e) => setCpf(maskCpf(e.target.value))}
                  inputMode="numeric"
                  placeholder="000.000.000-00"
                  className="mt-1 w-full min-h-[44px] rounded-xl border border-slate-300 dark:border-slate-700 bg-transparent px-3 text-sm text-slate-900 dark:text-white tabular-nums"
                />
              </label>
              {error && (
                <p id="plans-error" role="alert" className="text-xs font-bold text-rose-600 dark:text-rose-400">
                  {error}
                </p>
              )}
              <button
                id="plans-subscribe-btn"
                type="submit"
                disabled={busy}
                className="btn-cta mt-1 min-h-[48px] rounded-2xl font-black text-sm inline-flex items-center justify-center gap-2 disabled:opacity-60"
              >
                {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <ArrowRight className="h-4 w-4" />}
                {inTrial ? 'Assinar o Pro' : 'Ir para o pagamento'}
              </button>
              {inTrial && (
                <p className="-mt-1 text-[11px] text-center text-slate-500 dark:text-slate-400">
                  A primeira cobrança vence no fim do teste grátis.
                </p>
              )}
              {canceledWithAccess && periodEnd && (
                <p className="-mt-1 text-[11px] text-center text-slate-500 dark:text-slate-400">
                  A nova cobrança vence em {fmtDate(periodEnd)}, quando acaba o período já pago.
                </p>
              )}
              <p className="text-[11px] text-slate-500 dark:text-slate-400 flex items-start gap-1.5">
                <ShieldCheck className="h-3.5 w-3.5 mt-0.5 shrink-0" />
                Pagamento por Pix, boleto ou cartão, na página segura do Asaas. Cancele quando quiser, aqui mesmo.
              </p>
            </form>
          </section>

          {!inTrial && !canceledWithAccess && (
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Novas contas ganham {TRIAL_DAYS} dias grátis. Sem assinatura, você continua vendo tudo o que registrou.
            </p>
          )}
        </>
      )}

      {paidActive && (
        <section id="plans-manage" className="rounded-3xl border border-slate-200 dark:border-slate-800 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <p className="text-sm font-bold text-slate-900 dark:text-white">
              MedAcademic Pro · {brl(myPrice)}/{CYCLE_UNIT[myCycle]}
              {myPrice < PRICES[myCycle] && <span className="ml-1.5 text-[11px] font-black text-amber-700 dark:text-amber-300">preço de fundador</span>}
            </p>
            {subStatus === 'past_due' && (
              <p className="text-xs font-bold text-amber-700 dark:text-amber-300 mt-0.5">A última cobrança está em aberto. Confira o seu e-mail.</p>
            )}
          </div>
          {confirmCancel ? (
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs text-slate-600 dark:text-slate-300">Cancelar? O acesso continua até o fim do período pago.</span>
              <button id="plans-cancel-confirm" type="button" disabled={busy} onClick={() => void cancel()} className="min-h-[40px] px-3 rounded-xl border border-rose-400/60 text-rose-700 dark:text-rose-300 text-xs font-bold">
                Sim, cancelar
              </button>
              <button type="button" onClick={() => setConfirmCancel(false)} className="min-h-[40px] px-3 rounded-xl text-xs font-bold text-slate-600 dark:text-slate-300">
                Voltar
              </button>
            </div>
          ) : (
            <button id="plans-cancel-btn" type="button" onClick={() => setConfirmCancel(true)} className="min-h-[40px] px-4 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-bold text-slate-700 dark:text-slate-200">
              Cancelar assinatura
            </button>
          )}
        </section>
      )}
    </div>
  );
};
