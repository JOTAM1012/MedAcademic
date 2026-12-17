// Recebe os avisos do Asaas (pagamento confirmado, atrasado, estornado, assinatura cancelada)
// e atualiza o acesso do aluno. Publicar SEM exigir login (verify_jwt = false): quem chama é o Asaas.
// Segurança: o Asaas manda o cabeçalho "asaas-access-token", que precisa bater com ASAAS_WEBHOOK_TOKEN.
// Sempre responde 200 depois de conferir o token: se o Asaas receber erros seguidos, ele pausa a fila.
import { admin, isCycle, json, periodEndFrom, safeEqual, type Cycle } from '../_shared/asaas.ts';

Deno.serve(async (req) => {
  if (req.method !== 'POST') return json({ error: 'method' }, 405);

  const expected = Deno.env.get('ASAAS_WEBHOOK_TOKEN') || '';
  const got = req.headers.get('asaas-access-token') || '';
  if (!expected || !safeEqual(got, expected)) return json({ error: 'unauthorized' }, 401);

  const evt = await req.json().catch(() => null);
  if (!evt?.event) return json({ ok: true, ignored: 'no_event' });

  const db = admin();
  const payment = evt.payment ?? null;
  const subscription = evt.subscription ?? null;
  const subId: string | null = payment?.subscription ?? subscription?.id ?? null;

  // Acha o aluno pela assinatura (ou pela referência que mandamos ao criar)
  let ent: Record<string, any> | null = null;
  if (subId) {
    const { data } = await db.from('entitlements').select('*').eq('provider_subscription_id', subId).maybeSingle();
    ent = data;
  }
  const ref = payment?.externalReference ?? subscription?.externalReference ?? null;
  if (!ent && ref) {
    const { data } = await db.from('entitlements').select('*').eq('user_id', ref).maybeSingle();
    ent = data;
  }

  // Registra o aviso uma vez só (o Asaas pode mandar o mesmo aviso de novo)
  const eventId = String(evt.id ?? `${evt.event}:${payment?.id ?? subscription?.id ?? crypto.randomUUID()}`);
  const { error: dupError } = await db.from('billing_events').insert({
    event_id: eventId,
    provider: 'asaas',
    event_type: evt.event,
    user_id: ent?.user_id ?? null,
    payload: evt,
  });
  if (dupError) {
    if (dupError.code === '23505') return json({ ok: true, duplicate: true });
    console.error('[asaas-webhook] billing_events', dupError.message);
  }

  if (!ent) return json({ ok: true, ignored: 'unknown_customer' });

  // Aviso de uma assinatura antiga (já trocada por outra): registra, mas não mexe no acesso
  if (subId && ent.provider_subscription_id && subId !== ent.provider_subscription_id) {
    return json({ ok: true, ignored: 'old_subscription' });
  }

  const cycle: Cycle = isCycle(ent.billing_cycle) ? ent.billing_cycle : 'monthly';
  const now = new Date().toISOString();
  let patch: Record<string, unknown> | null = null;

  switch (evt.event) {
    case 'PAYMENT_CONFIRMED':
    case 'PAYMENT_RECEIVED': {
      // Paga: o acesso vai até um período depois do vencimento desta cobrança
      const due = String(payment?.dueDate || now.slice(0, 10));
      const end = periodEndFrom(due, cycle);
      const keep = ent.current_period_end && ent.current_period_end > end ? ent.current_period_end : end;
      patch = { status: 'active', plan: 'pro', current_period_end: keep };
      break;
    }
    case 'PAYMENT_OVERDUE':
      // Atrasou: continua com acesso até o fim do período (mais a folga); o Asaas segue cobrando
      if (ent.status === 'active') patch = { status: 'past_due' };
      break;
    case 'PAYMENT_REFUNDED':
    case 'PAYMENT_CHARGEBACK_REQUESTED':
      patch = { status: 'canceled', current_period_end: now };
      break;
    case 'SUBSCRIPTION_DELETED':
    case 'SUBSCRIPTION_INACTIVATED':
      // Cancelou: mantém o que já foi pago até o fim do período
      patch = { status: ent.current_period_end ? 'canceled' : 'expired' };
      break;
    default:
      break;
  }

  if (patch) {
    const { error } = await db.from('entitlements').update({ ...patch, updated_at: now }).eq('user_id', ent.user_id);
    if (error) console.error('[asaas-webhook] update', error.message);
  }
  return json({ ok: true });
});
