-- Ejecutar después de las migraciones de inventario. No envía mensajes por sí
-- sola: un webhook llama a enviar-alertas-stock al crearse una alerta.
begin;
create table public.stock_alert_state (
 producto_id text not null,
 sede_id text not null,
 estado text not null check (estado in ('normal','bajo','agotado')),
 cantidad numeric(18,3) not null,
 minimo numeric(18,3) not null,
 updated_at timestamptz not null default now(),
 primary key (producto_id,sede_id)
);
create table public.stock_alert_outbox (
 id uuid primary key default gen_random_uuid(),
 producto_id text not null,
 sede_id text not null,
 estado text not null check (estado in ('bajo','agotado')),
 codigo text not null,
 producto text not null,
 sede text not null,
 unidad text not null,
 cantidad numeric(18,3) not null,
 minimo numeric(18,3) not null,
 estado_envio text not null default 'pendiente' check (estado_envio in ('pendiente','enviando','enviado')),
 intentos integer not null default 0,
 reintentar_desde timestamptz not null default now(),
 reclamado_en timestamptz,
 enviado_en timestamptz,
 ultimo_error text,
 created_at timestamptz not null default now()
);
create index stock_alert_outbox_pendientes on public.stock_alert_outbox(reintentar_desde,created_at)
 where estado_envio <> 'enviado';
alter table public.stock_alert_state enable row level security;
alter table public.stock_alert_outbox enable row level security;
revoke all on public.stock_alert_state,public.stock_alert_outbox from public,anon,authenticated;

create function public.app_revisar_alerta_stock(p_producto text,p_sede text)
returns void language plpgsql security definer set search_path='' as $$
declare stock numeric; minimum numeric; previous text; current_status text;
 product public.productos%rowtype; site public.sedes%rowtype;
begin
 -- Serializar cambios del mismo producto/sede, incluidos los cambios de mínimo.
 perform pg_advisory_xact_lock(hashtextextended('alerta-stock:'||p_producto||':'||p_sede,0));
 select * into product from public.productos where id::text=p_producto;
 select * into site from public.sedes where id::text=p_sede;
 if product.id is null or site.id is null then return; end if;
 select coalesce(sum(cantidad),0) into stock from public.inventario
  where producto_id::text=p_producto and sede_id::text=p_sede;
 select coalesce(minimo,0) into minimum from public.inventario_minimos
  where producto_id::text=p_producto and sede_id::text=p_sede;
 minimum:=coalesce(minimum,0);
 current_status:=case
  when minimum<=0 or product.estado is false or product.controla_inventario is false then 'normal'
  when stock<=0 then 'agotado'
  when stock<minimum then 'bajo'
  else 'normal' end;
 select estado into previous from public.stock_alert_state
  where producto_id=p_producto and sede_id=p_sede for update;
 insert into public.stock_alert_state(producto_id,sede_id,estado,cantidad,minimo)
 values(p_producto,p_sede,current_status,stock,minimum)
 on conflict(producto_id,sede_id) do update
  set estado=excluded.estado,cantidad=excluded.cantidad,minimo=excluded.minimo,updated_at=now();
 if current_status in ('bajo','agotado') and current_status is distinct from previous then
  insert into public.stock_alert_outbox(producto_id,sede_id,estado,codigo,producto,sede,unidad,cantidad,minimo)
  values(p_producto,p_sede,current_status,product.codigo,product.nombre,site.nombre,product.unidad_medida,stock,minimum);
 end if;
end $$;

create function public.app_alerta_stock_trigger()
returns trigger language plpgsql security definer set search_path='' as $$
begin
 if tg_op='UPDATE' and (old.producto_id is distinct from new.producto_id or old.sede_id is distinct from new.sede_id) then
  perform public.app_revisar_alerta_stock(old.producto_id::text,old.sede_id::text);
 end if;
 if tg_op='DELETE' then
  perform public.app_revisar_alerta_stock(old.producto_id::text,old.sede_id::text);
 else
  perform public.app_revisar_alerta_stock(new.producto_id::text,new.sede_id::text);
 end if;
 return null;
end $$;
-- Diferidos: una recepción puede insertar un lote con saldo cero y actualizarlo
-- en la misma transacción; solo se evalúa el saldo final confirmado.
create constraint trigger alerta_stock_inventario after insert or update or delete on public.inventario
 deferrable initially deferred for each row execute function public.app_alerta_stock_trigger();
create constraint trigger alerta_stock_minimos after insert or update or delete on public.inventario_minimos
 deferrable initially deferred for each row execute function public.app_alerta_stock_trigger();

create function public.app_reclamar_alertas_stock(p_limite integer default 20)
returns setof public.stock_alert_outbox language sql security definer set search_path='' as $$
 with claim as (
  select id from public.stock_alert_outbox
  where (estado_envio='pendiente' and reintentar_desde<=now())
     or (estado_envio='enviando' and reclamado_en<now()-interval '2 minutes')
  order by created_at,id for update skip locked limit least(greatest(coalesce(p_limite,1),1),20)
 )
 update public.stock_alert_outbox a set estado_envio='enviando',reclamado_en=now(),intentos=intentos+1
 from claim where a.id=claim.id returning a.*;
$$;
create function public.app_finalizar_alerta_stock(p_id uuid,p_enviado boolean,p_error text default null)
returns void language plpgsql security definer set search_path='' as $$
begin
 update public.stock_alert_outbox set
  estado_envio=case when p_enviado then 'enviado' else 'pendiente' end,
  enviado_en=case when p_enviado then now() else null end,
  reintentar_desde=case when p_enviado then now() else now()+make_interval(secs=>least(3600,30*power(2,least(intentos,7))::integer)) end,
  reclamado_en=null,ultimo_error=case when p_enviado then null else left(coalesce(p_error,'Fallo de envío'),300) end
 where id=p_id and estado_envio='enviando';
end $$;
revoke all on function public.app_revisar_alerta_stock(text,text),public.app_alerta_stock_trigger(),
 public.app_reclamar_alertas_stock(integer),public.app_finalizar_alerta_stock(uuid,boolean,text)
 from public,anon,authenticated;
grant execute on function public.app_reclamar_alertas_stock(integer),public.app_finalizar_alerta_stock(uuid,boolean,text) to service_role;

-- Consulta del bot: resume el inventario de la sede operativa, incluidos
-- los productos que todavía no tienen lotes ni mínimo configurado.
create function public.app_consultar_stock_telegram(
 p_busqueda text default null,p_solo_alertas boolean default false,p_limite integer default 12
) returns jsonb language sql stable security definer set search_path='' as $$
 with sede as (
  select s.id,s.nombre from public.sedes s
  where s.estado and lower(btrim(coalesce(s.direccion,'')))=lower('Av. Arica 281')
  order by s.id limit 1
 ), existencias as (
  select p.codigo,p.nombre,p.unidad_medida,
   coalesce(sum(i.cantidad),0) as cantidad,coalesce(m.minimo,0) as minimo
  from sede s cross join public.productos p
  left join public.inventario i on i.producto_id=p.id and i.sede_id=s.id
  left join public.inventario_minimos m on m.producto_id=p.id and m.sede_id=s.id
  where p.estado and p.controla_inventario
  group by p.id,p.codigo,p.nombre,p.unidad_medida,m.minimo
 ), filtrado as (
  select * from existencias e
  where (nullif(btrim(p_busqueda),'') is null or
   position(lower(btrim(p_busqueda)) in lower(coalesce(e.codigo,'')||' '||e.nombre))>0)
   and (not p_solo_alertas or e.cantidad<=0 or (e.minimo>0 and e.cantidad<e.minimo))
 )
 select jsonb_build_object(
  'sede',(select nombre from sede),
  'total',(select count(*) from existencias),
  'bajo',(select count(*) from existencias where cantidad>0 and minimo>0 and cantidad<minimo),
  'agotado',(select count(*) from existencias where cantidad<=0),
  'coincidencias',(select count(*) from filtrado),
  'productos',coalesce((select jsonb_agg(to_jsonb(t)) from (
   select codigo,nombre,unidad_medida,cantidad,minimo from filtrado
   order by nombre,codigo limit least(greatest(coalesce(p_limite,12),1),20)
  ) t),'[]'::jsonb)
 );
$$;
revoke all on function public.app_consultar_stock_telegram(text,boolean,integer) from public,anon,authenticated;
grant execute on function public.app_consultar_stock_telegram(text,boolean,integer) to service_role;
commit;
