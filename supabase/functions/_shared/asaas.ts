// Peças comuns das funções de assinatura (Asaas). Roda no servidor do Supabase (Deno).
// Segredos ficam nas variáveis do Supabase (Edge Functions > Secrets), nunca no código:
//   ASAAS_API_KEY          chave da API do Asaas (comece pela do sandbox)
//   ASAAS_BASE_URL         https://api-sandbox.asaas.com/v3 (teste) ou https://api.asaas.com/v3 (produção)
//   ASAAS_WEBHOOK_TOKEN    o mesmo "token de autenticação" cadastrado no webhook do Asaas
import { createClient } from 'npm:@supabase/supabase-js@2';

export const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

export const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });

// Preços (mantenha iguais aos de src/data/pricing.ts, que só mostram na tela)
export const PRICES = { monthly: 19.9, semiannual: 99.9, yearly: 179.9 } as const;
// Preço de fundador: quem assinar até 28/02/2027 paga este valor enquanto não cancelar
// (o Asaas guarda o valor na assinatura; cancelou e voltou depois do prazo, paga o normal)
export const FOUNDER_PRICES = { monthly: 14.9, semiannual: 79.9, yearly: 149.9 } as const;
export const FOUNDER_UNTIL = '2027-03-01T02:59:59Z'; // 28/02/2027, 23:59 em Brasília

export type Cycle = keyof typeof PRICES;
export const CYCLES: Cycle[] = ['monthly', 'semiannual', 'yearly'];
export const isCycle = (c: unknown): c is Cycle => CYCLES.includes(c as Cycle);
export const isFounderWindow = (now = new Date()) => now.getTime() <= new Date(FOUNDER_UNTIL).getTime();
export const priceFor = (cycle: Cycle) => (isFounderWindow() ? FOUNDER_PRICES : PRICES)[cycle];
export const ASAAS_CYCLE: Record<Cycle, string> = { monthly: 'MONTHLY', semiannual: 'SEMIANNUALLY', yearly: 'YEARLY' };
export const CYCLE_LABEL: Record<Cycle, string> = { monthly: 'mensal', semiannual: 'semestral', yearly: 'anual' };
const CYCLE_MONTHS: Record<Cycle, number> = { monthly: 1, semiannual: 6, yearly: 12 };

/** Cliente com a chave de serviço (ignora RLS): só para uso aqui no servidor */
export const admin = () =>
  createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
    auth: { persistSession: false },
  });

/** Usuário dono do token enviado pelo app (ou null) */
export const userFromRequest = async (req: Request) => {
  const auth = req.headers.get('Authorization') || '';
  const token = auth.replace(/^Bearer\s+/i, '');
  if (!token) return null;
  const { data, error } = await admin().auth.getUser(token);
  if (error || !data?.user) return null;
  return data.user;
};

/** Chamada à API do Asaas */
export const asaas = async (path: string, init: { method?: string; body?: unknown } = {}) => {
  const base = Deno.env.get('ASAAS_BASE_URL') || 'https://api-sandbox.asaas.com/v3';
  const res = await fetch(`${base}${path}`, {
    method: init.method || 'GET',
    headers: {
      access_token: Deno.env.get('ASAAS_API_KEY') || '',
      'Content-Type': 'application/json',
      'User-Agent': 'MedAcademic',
    },
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const msg = Array.isArray(data?.errors) ? data.errors.map((e: { description?: string }) => e.description).join(' ') : res.statusText;
    throw new Error(`asaas ${res.status}: ${msg}`);
  }
  return data;
};

/** Data de hoje no fuso de Brasília (AAAA-MM-DD) */
export const todayBR = () => new Date().toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' });

/** Soma o período (1, 6 ou 12 meses) a uma data AAAA-MM-DD e devolve o fim do dia em Brasília (ISO) */
export const periodEndFrom = (dueDate: string, cycle: Cycle) => {
  const [y, m, d] = dueDate.split('-').map(Number);
  const end = new Date(Date.UTC(y, m - 1 + CYCLE_MONTHS[cycle], d, 23 + 3, 59, 59));
  return end.toISOString();
};

/** Comparação de texto em tempo constante (para conferir o token do webhook) */
export const safeEqual = (a: string, b: string) => {
  const ea = new TextEncoder().encode(a);
  const eb = new TextEncoder().encode(b);
  let diff = ea.length ^ eb.length;
  for (let i = 0; i < Math.max(ea.length, eb.length); i++) diff |= (ea[i] ?? 0) ^ (eb[i] ?? 0);
  return diff === 0;
};
