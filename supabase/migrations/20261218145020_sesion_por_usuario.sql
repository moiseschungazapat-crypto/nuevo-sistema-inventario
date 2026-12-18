-- One current inventory session per user. Distinct users have independent rows.
-- Existing sessions keep working until that user signs in with the updated app.
begin;

create table public.app_sesiones_usuario (
 user_id uuid primary key references auth.users(id) on delete cascade,
 session_id text not null check (length(session_id) between 1 and 200),
 actualizada_en timestamptz not null default now()
);
alter table public.app_sesiones_usuario enable row level security;
revoke all on public.app_sesiones_usuario from public, anon, authenticated;

create function public.app_sesion_activa() returns boolean
language sql stable security definer set search_path = ''
as $$
 select auth.uid() is not null and not exists (
  select 1 from public.app_sesiones_usuario s
  where s.user_id = auth.uid()
    and s.session_id is distinct from (auth.jwt()->>'session_id')
 )
$$;

create function public.app_registrar_sesion() returns void
language plpgsql security definer set search_path = ''
as $$
declare current_id text := auth.jwt()->>'session_id';
begin
 if auth.uid() is null or current_id is null or length(current_id) not between 1 and 200 then
  raise exception 'No se pudo verificar la sesión.' using errcode = '42501';
 end if;
 if not exists (select 1 from public.auth_perfiles where user_id = auth.uid() and activo) then
  raise exception 'Tu cuenta no tiene acceso habilitado.' using errcode = '42501';
 end if;
 insert into public.app_sesiones_usuario(user_id, session_id)
 values (auth.uid(), current_id)
 on conflict (user_id) do update
 set session_id = excluded.session_id, actualizada_en = now();
end $$;

create or replace function public.app_rol() returns text
language sql stable security definer set search_path = ''
as $$
 select rol from public.auth_perfiles
 where user_id = (select auth.uid()) and activo and public.app_sesion_activa()
$$;

create or replace function public.app_mi_acceso() returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare result jsonb;
begin
 if not public.app_sesion_activa() then
  raise exception 'Esta cuenta inició sesión en otro dispositivo.' using errcode = '42501';
 end if;
 select jsonb_build_object('user_id',user_id,'nombre',nombre,'rol',rol) into result
 from public.auth_perfiles where user_id=auth.uid() and activo;
 if result is null then raise exception 'Tu cuenta no tiene acceso habilitado.'; end if;
 return result;
end $$;

revoke all on function public.app_sesion_activa(), public.app_registrar_sesion() from public, anon, authenticated;
grant execute on function public.app_sesion_activa(), public.app_registrar_sesion() to authenticated;

commit;
