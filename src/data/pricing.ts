// Preços mostrados na tela de planos. O valor cobrado de verdade é o do servidor
// (supabase/functions/_shared/asaas.ts, PRICE_MONTHLY / PRICE_YEARLY): mantenha os dois iguais.
export const PRICES = {
  monthly: 19.9,
  yearly: 179.9,
} as const;

export const TRIAL_DAYS = 7;

export const brl = (value: number) => value.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

/** Quanto sai por mês no plano anual */
export const yearlyPerMonth = () => Math.floor((PRICES.yearly / 12) * 100) / 100;

/** Economia do anual em relação a 12 meses do mensal, em % */
export const yearlySavingPct = () => Math.round((1 - PRICES.yearly / (PRICES.monthly * 12)) * 100);
