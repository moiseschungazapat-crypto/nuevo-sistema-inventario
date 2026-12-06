-- Contexto de consulta por chat autorizado. Guarda filtros y códigos, no mensajes
-- ni saldos, para que cada respuesta lea el inventario actualizado.
begin;
create table if not exists public.app_bot_chat_context (
 chat_id text primary key,
 kind text not null check (kind in ('resumen','stock','producto','bajo','agotados','reponer','disponibles','minimos','buscar')),
 query text not null default '',
 items jsonb not null default '[]'::jsonb check (jsonb_typeof(items)='array'),
 last_message_id bigint not null,
 updated_at timestamptz not null default now()
);
alter table public.app_bot_chat_context enable row level security;
revoke all on public.app_bot_chat_context from public,anon,authenticated;
grant select,insert,update on public.app_bot_chat_context to service_role;
commit;
