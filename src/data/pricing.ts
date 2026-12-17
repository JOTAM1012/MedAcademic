// Preços mostrados na tela de planos. O valor cobrado de verdade é decidido no servidor
// (supabase/functions/_shared/asaas.ts): mantenha os dois iguais.
export type Cycle = 'monthly' | 'semiannual' | 'yearly';
export const CYCLES: Cycle[] = ['monthly', 'semiannual', 'yearly'];

export const PRICES: Record<Cycle, number> = { monthly: 19.9, semiannual: 99.9, yearly: 179.9 };
/** Preço de fundador: quem assinar até 28/02/2027 paga este valor enquanto não cancelar */
export const FOUNDER_PRICES: Record<Cycle, number> = { monthly: 14.9, semiannual: 79.9, yearly: 149.9 };
export const FOUNDER_UNTIL = '2027-03-01T02:59:59Z'; // 28/02/2027, 23:59 em Brasília
export const isFounderWindow = (now = new Date()) => now.getTime() <= new Date(FOUNDER_UNTIL).getTime();

export const CYCLE_MONTHS: Record<Cycle, number> = { monthly: 1, semiannual: 6, yearly: 12 };
export const CYCLE_NAME: Record<Cycle, string> = { monthly: 'Mensal', semiannual: 'Semestral', yearly: 'Anual' };
export const CYCLE_ADJ: Record<Cycle, string> = { monthly: 'mensal', semiannual: 'semestral', yearly: 'anual' };
export const CYCLE_UNIT: Record<Cycle, string> = { monthly: 'mês', semiannual: 'semestre', yearly: 'ano' };

export const TRIAL_DAYS = 7;

export const brl = (value: number) => value.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

/** Quanto sai por mês no plano (arredondado para baixo) */
export const perMonth = (cycle: Cycle, prices = PRICES) => Math.floor((prices[cycle] / CYCLE_MONTHS[cycle]) * 100) / 100;

/** Economia do plano em relação a pagar o mensal todos os meses, em % */
export const savingPct = (cycle: Cycle, prices = PRICES) =>
  Math.round((1 - prices[cycle] / (prices.monthly * CYCLE_MONTHS[cycle])) * 100);
