-- MedAcademic — o próprio usuário exclui a conta de verdade (LGPD). Rode depois do admin.sql.
--
-- Apaga o usuário do login (auth.users). Por "on delete cascade", somem junto os dados de estudo
-- (app_state), o plano (entitlements) e a situação da conta (account_status).
-- Dono/Moderador não se exclui por aqui (evita ficar sem administrador por engano).

create or replace function public.delete_my_account()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := (select auth.uid());
begin
  if uid is null then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  if exists (select 1 from public.app_admins a where a.user_id = uid) then
    raise exception 'Dono/Moderador não pode excluir a própria conta por aqui';
  end if;
  delete from auth.users where id = uid;
end $$;

revoke execute on function public.delete_my_account() from public, anon;
grant execute on function public.delete_my_account() to authenticated;
