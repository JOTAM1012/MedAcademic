-- MedAcademic — assinatura (Asaas) e teste grátis. Rode depois do schema.sql, admin.sql e save_state.sql.
--
-- Regras:
-- - Conta nova ganha 7 dias de teste grátis (começa a contar no cadastro).
-- - Assinante (mensal ou anual) tem acesso até o fim do período pago, mais 3 dias de folga.
-- - Dono, Moderador e acesso vitalício têm acesso sempre.
-- - Sem acesso, a conta fica "só leitura": vê tudo, mas o servidor não grava mudanças (RLS de app_state).
-- - Só o servidor (funções do Supabase com a chave de serviço) muda a assinatura. O aparelho só lê.

-- ---------- Colunas da assinatura ----------
alter table public.entitlements
  add column if not exists trial_ends_at timestamptz,
  add column if not exists status text not null default 'trialing',
  add column if not exists billing_cycle text,
  add column if not exists current_period_end timestamptz,
  add column if not exists provider text,
  add column if not exists provider_customer_id text,
  add column if not exists provider_subscription_id text;

alter table public.entitlements drop constraint if exists entitlements_status_check;
alter table public.entitlements add constraint entitlements_status_check
  check (status in ('trialing', 'pending', 'active', 'past_due', 'canceled', 'expired'));
alter table public.entitlements drop constraint if exists entitlements_cycle_check;
alter table public.entitlements add constraint entitlements_cycle_check
  check (billing_cycle is null or billing_cycle in ('monthly', 'yearly'));

create index if not exists entitlements_provider_sub_idx on public.entitlements (provider_subscription_id);

-- ---------- Avisos de pagamento recebidos (um registro por aviso, para não processar duas vezes) ----------
create table if not exists public.billing_events (
  event_id text primary key,
  provider text not null,
  event_type text not null,
  user_id uuid references auth.users (id) on delete set null,
  payload jsonb not null,
  received_at timestamptz not null default now()
);
alter table public.billing_events enable row level security;
revoke all on public.billing_events from anon, authenticated;
-- Sem políticas: só a chave de serviço (funções do servidor) lê e grava.

-- ---------- Quem tem acesso completo ----------
-- Sem parâmetro: cada um só consegue saber do próprio acesso
create or replace function public.has_premium()
returns boolean language sql stable security definer set search_path = ''
as $$
  select
    exists (select 1 from public.app_admins a where a.user_id = (select auth.uid()))
    or exists (
      select 1 from public.entitlements e
      where e.user_id = (select auth.uid())
        and (
          e.lifetime
          or (e.expires_at is not null and e.expires_at > now())                       -- acesso dado à mão
          or (e.trial_ends_at is not null and e.trial_ends_at > now())                 -- teste grátis
          or (e.status in ('active', 'past_due', 'canceled')
              and e.current_period_end is not null
              and e.current_period_end + interval '3 days' > now())                    -- período pago + folga
        )
    )
$$;
revoke execute on function public.has_premium() from public, anon;
grant execute on function public.has_premium() to authenticated;

-- ---------- Teste grátis automático no cadastro ----------
create or replace function public.start_trial_for_new_user()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  insert into public.entitlements (user_id, plan, status, trial_ends_at)
  values (new.id, 'trial', 'trialing', now() + interval '7 days')
  on conflict (user_id) do nothing;
  return new;
end $;
revoke execute on function public.start_trial_for_new_user() from public, anon, authenticated;

drop trigger if exists on_auth_user_created_trial on auth.users;
create trigger on_auth_user_created_trial
  after insert on auth.users
  for each row execute function public.start_trial_for_new_user();

-- Contas que já existiam: ganham os mesmos 7 dias, contando a partir de agora
insert into public.entitlements (user_id, plan, status, trial_ends_at)
select u.id, 'trial', 'trialing', now() + interval '7 days'
from auth.users u
where not exists (select 1 from public.entitlements e where e.user_id = u.id);

-- ---------- my_access: devolve também a assinatura ----------
create or replace function public.my_access()
returns json language sql stable security definer set search_path = ''
as $$
  select json_build_object(
    'role', (select a.role from public.app_admins a where a.user_id = (select auth.uid())),
    'blocked', public.is_blocked(),
    'block_reason', (select s.reason from public.account_status s where s.user_id = (select auth.uid()) and s.blocked),
    'plan', coalesce(e.plan, 'free'),
    'lifetime', coalesce(e.lifetime, false),
    'is_premium', public.has_premium(),
    'status', e.status,
    'trial_ends_at', e.trial_ends_at,
    'billing_cycle', e.billing_cycle,
    'current_period_end', e.current_period_end,
    'has_subscription', e.provider_subscription_id is not null,
    'maintenance', (select st.maintenance from public.site_settings st where st.id = 1),
    'maintenance_message', (select st.maintenance_message from public.site_settings st where st.id = 1)
  )
  from (select 1) one
  left join public.entitlements e on e.user_id = (select auth.uid())
$$;

-- ---------- Só leitura sem acesso: o servidor recusa gravar o estudo ----------
drop policy if exists "app_state_insert_own" on public.app_state;
create policy "app_state_insert_own" on public.app_state
  for insert to authenticated
  with check ((select auth.uid()) = user_id and not public.is_blocked() and public.has_premium());

drop policy if exists "app_state_update_own" on public.app_state;
create policy "app_state_update_own" on public.app_state
  for update to authenticated
  using ((select auth.uid()) = user_id and not public.is_blocked())
  with check ((select auth.uid()) = user_id and not public.is_blocked() and public.has_premium());

-- As funções de cobrança (Edge Functions) usam a chave de serviço: precisam ler e gravar aqui
grant select, insert, update on public.entitlements to service_role;
grant select, insert on public.billing_events to service_role;

-- Até o lançamento da cobrança real, todo teste grátis vai pelo menos até 31/01/2027
create or replace function public.start_trial_for_new_user()
returns trigger language plpgsql security definer set search_path to ''
as $function$
begin
  insert into public.entitlements (user_id, plan, status, trial_ends_at)
  values (new.id, 'trial', 'trialing', greatest(now() + interval '7 days', timestamptz '2027-02-01 02:59:59+00'))
  on conflict (user_id) do nothing;
  return new;
end $function$;
revoke execute on function public.start_trial_for_new_user() from public, anon, authenticated;

-- ---------- Plano semestral e preço de fundador (dez/2026) ----------
-- billing_price: valor que a assinatura cobra (o de fundador fica guardado enquanto não cancelar)
alter table public.entitlements add column if not exists billing_price numeric(10, 2);
alter table public.entitlements drop constraint if exists entitlements_cycle_check;
alter table public.entitlements add constraint entitlements_cycle_check
  check (billing_cycle is null or billing_cycle in ('monthly', 'semiannual', 'yearly'));

create or replace function public.my_access()
returns json language sql stable security definer set search_path = ''
as $$
  select json_build_object(
    'role', (select a.role from public.app_admins a where a.user_id = (select auth.uid())),
    'blocked', public.is_blocked(),
    'block_reason', (select s.reason from public.account_status s where s.user_id = (select auth.uid()) and s.blocked),
    'plan', coalesce(e.plan, 'free'),
    'lifetime', coalesce(e.lifetime, false),
    'is_premium', public.has_premium(),
    'status', e.status,
    'trial_ends_at', e.trial_ends_at,
    'billing_cycle', e.billing_cycle,
    'billing_price', e.billing_price,
    'current_period_end', e.current_period_end,
    'has_subscription', e.provider_subscription_id is not null,
    'maintenance', (select st.maintenance from public.site_settings st where st.id = 1),
    'maintenance_message', (select st.maintenance_message from public.site_settings st where st.id = 1)
  )
  from (select 1) one
  left join public.entitlements e on e.user_id = (select auth.uid())
$$;
