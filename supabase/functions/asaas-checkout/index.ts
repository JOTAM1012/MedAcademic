// Cria (ou refaz) a assinatura do aluno no Asaas e devolve o link da primeira cobrança.
// O aluno escolhe Pix, boleto ou cartão na própria página do Asaas.
// Se ainda está no teste grátis, a primeira cobrança vence no fim do teste.
import { ASAAS_CYCLE, CORS, CYCLE_LABEL, admin, asaas, isCycle, isFounderWindow, json, priceFor, todayBR, userFromRequest } from '../_shared/asaas.ts';

const onlyDigits = (s: unknown) => String(s ?? '').replace(/\D/g, '');

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return json({ error: 'method' }, 405);

  const user = await userFromRequest(req);
  if (!user) return json({ error: 'not_signed_in' }, 401);

  const body = await req.json().catch(() => ({}));
  const cycle = body?.cycle;
  if (!isCycle(cycle)) return json({ error: 'invalid_cycle' }, 400);
  const name = String(body?.name ?? '').trim().slice(0, 120);
  const cpfCnpj = onlyDigits(body?.cpfCnpj);
  if (name.length < 3) return json({ error: 'invalid_name' }, 400);
  if (cpfCnpj.length !== 11 && cpfCnpj.length !== 14) return json({ error: 'invalid_cpf' }, 400);

  const db = admin();
  const { data: ent } = await db.from('entitlements').select('*').eq('user_id', user.id).maybeSingle();

  // Já assina e está em dia: não cria outra
  if (ent?.provider_subscription_id && ent.status === 'active' && ent.current_period_end && new Date(ent.current_period_end) > new Date()) {
    return json({ error: 'already_active' }, 409);
  }

  try {
    // Cliente no Asaas (reaproveita se já existe)
    let customerId: string | null = ent?.provider_customer_id ?? null;
    if (!customerId) {
      const customer = await asaas('/customers', {
        method: 'POST',
        body: { name, cpfCnpj, email: user.email, externalReference: user.id, notificationDisabled: false },
      });
      customerId = customer.id;
    } else {
      await asaas(`/customers/${customerId}`, { method: 'PUT', body: { name, cpfCnpj } });
    }

    // Assinatura antiga ainda não paga (ex.: trocou de mensal para anual): cancela antes de criar a nova
    if (ent?.provider_subscription_id && ent.status !== 'active') {
      await asaas(`/subscriptions/${ent.provider_subscription_id}`, { method: 'DELETE' }).catch(() => undefined);
    }

    // Primeira cobrança: hoje, ou o que vier depois entre o fim do teste grátis
    // e o fim do período já pago (quem cancelou e voltou não paga o mesmo mês duas vezes)
    const today = todayBR();
    const dayBR = (iso: string | null | undefined) =>
      iso ? new Date(iso).toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' }) : '';
    const nextDueDate = [today, dayBR(ent?.trial_ends_at), dayBR(ent?.current_period_end)].sort().pop()!;

    // O preço é decidido aqui no servidor (fundador até 28/02/2027), nunca pelo aparelho
    const founder = isFounderWindow();
    const value = priceFor(cycle);
    const sub = await asaas('/subscriptions', {
      method: 'POST',
      body: {
        customer: customerId,
        billingType: 'UNDEFINED',
        value,
        nextDueDate,
        cycle: ASAAS_CYCLE[cycle],
        description: `MedAcademic Pro (${CYCLE_LABEL[cycle]}${founder ? ', preço de fundador' : ''})`,
        externalReference: user.id,
      },
    });

    const payments = await asaas(`/subscriptions/${sub.id}/payments`);
    const first = Array.isArray(payments?.data) ? payments.data[0] : null;

    await db.from('entitlements').upsert({
      user_id: user.id,
      provider: 'asaas',
      provider_customer_id: customerId,
      provider_subscription_id: sub.id,
      billing_cycle: cycle,
      billing_price: value,
      // Período já pago ainda valendo (ex.: cancelou e voltou): segue ativa até a próxima cobrança
      status:
        ent?.status === 'active' || (ent?.current_period_end && new Date(ent.current_period_end) > new Date())
          ? 'active'
          : 'pending',
      updated_at: new Date().toISOString(),
    });

    return json({ invoiceUrl: first?.invoiceUrl ?? null, dueDate: nextDueDate });
  } catch (err) {
    console.error('[asaas-checkout]', err);
    return json({ error: 'provider_error' }, 502);
  }
});
