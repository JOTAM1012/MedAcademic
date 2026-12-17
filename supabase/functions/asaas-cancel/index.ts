// Cancela a assinatura do aluno no Asaas. O acesso continua até o fim do período já pago.
import { CORS, admin, asaas, json, userFromRequest } from '../_shared/asaas.ts';

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return json({ error: 'method' }, 405);

  const user = await userFromRequest(req);
  if (!user) return json({ error: 'not_signed_in' }, 401);

  const db = admin();
  const { data: ent } = await db.from('entitlements').select('*').eq('user_id', user.id).maybeSingle();
  if (!ent?.provider_subscription_id) return json({ error: 'no_subscription' }, 404);

  try {
    await asaas(`/subscriptions/${ent.provider_subscription_id}`, { method: 'DELETE' });
  } catch (err) {
    console.error('[asaas-cancel]', err);
    return json({ error: 'provider_error' }, 502);
  }

  const status = ent.current_period_end ? 'canceled' : 'expired';
  await db
    .from('entitlements')
    .update({ status, provider_subscription_id: null, updated_at: new Date().toISOString() })
    .eq('user_id', user.id);

  return json({ ok: true, accessUntil: ent.current_period_end ?? null });
});
