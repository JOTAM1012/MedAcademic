-- MedAcademic — salvamento com conferência de versão. Rode depois do schema.sql e do admin.sql.
--
-- O aparelho manda o estado junto com a versão da nuvem que ele conhece (updated_at).
-- Se a nuvem mudou desde então (outro aparelho salvou no meio), nada é gravado e a resposta
-- traz ok = false: o aparelho baixa a versão nova em vez de apagar a mudança do outro.
-- A hora gravada é a do servidor, não a do relógio do aparelho.
--
-- SECURITY INVOKER: valem as políticas de RLS de app_state (só a própria linha; conta bloqueada não grava).

create or replace function public.save_app_state(p_data jsonb, p_expected timestamptz default null)
returns json
language plpgsql
security invoker
set search_path = ''
as $$
declare
  uid uuid := (select auth.uid());
  current_stamp timestamptz;
  new_stamp timestamptz := clock_timestamp();
begin
  if uid is null then
    raise exception 'not allowed' using errcode = '42501';
  end if;

  select s.updated_at into current_stamp
  from public.app_state s
  where s.user_id = uid
  for update;

  if found then
    if p_expected is null or current_stamp is distinct from p_expected then
      return json_build_object('ok', false, 'updated_at', current_stamp);
    end if;
    update public.app_state set data = p_data, updated_at = new_stamp where user_id = uid;
  else
    insert into public.app_state (user_id, data, updated_at) values (uid, p_data, new_stamp);
  end if;

  return json_build_object('ok', true, 'updated_at', new_stamp);
end $$;

revoke execute on function public.save_app_state(jsonb, timestamptz) from public, anon;
grant execute on function public.save_app_state(jsonb, timestamptz) to authenticated;
