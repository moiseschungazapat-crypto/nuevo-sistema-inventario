-- Kardex físico por producto y sede, opcionalmente por lote y fechas.
-- El saldo inicial reconstruye cualquier existencia anterior al primer movimiento.
begin;

create function public.app_kardex(
 p_producto text, p_sede text, p_lote uuid default null,
 p_desde date default null, p_hasta date default null,
 p_limit integer default 50, p_offset integer default 0
) returns jsonb language plpgsql stable security invoker set search_path = ''
as $$
declare result jsonb;
begin
 if public.app_rol() is null then raise exception 'Acceso no habilitado.' using errcode='42501'; end if;
 if p_producto is null or p_sede is null or
    not exists(select 1 from public.productos where id::text=p_producto) or
    not exists(select 1 from public.sedes where id::text=p_sede) then
  raise exception 'Selecciona un producto y una sede válidos.';
 end if;
 if p_lote is not null and not exists(select 1 from public.lotes where id=p_lote and producto_id::text=p_producto) then
  raise exception 'El lote no pertenece al producto.';
 end if;
 if p_desde is not null and p_hasta is not null and p_desde > p_hasta then raise exception 'Rango de fechas no válido.'; end if;
 if p_limit not between 1 and 100 or p_offset < 0 then raise exception 'Paginación no válida.'; end if;

 with historial as materialized (
  select m.id,m.fecha,m.tipo,m.lote_id,l.codigo as lote,m.cantidad,
   m.responsable,m.documento,m.motivo,
   case when m.destino_id::text=p_sede then m.cantidad
        when m.tipo in ('entrada','ajuste_positivo') then m.cantidad
        else -m.cantidad end as delta
  from public.movimientos m join public.lotes l on l.id=m.lote_id
  where m.producto_id::text=p_producto
    and (m.sede_id::text=p_sede or m.destino_id::text=p_sede)
    and (p_lote is null or m.lote_id=p_lote)
 ),
 base as (
  select coalesce((select sum(i.cantidad) from public.inventario i
                   where i.producto_id::text=p_producto and i.sede_id::text=p_sede
                     and (p_lote is null or i.lote_id=p_lote)),0)
         - coalesce((select sum(delta) from historial),0)
         + coalesce((select sum(delta) from historial
                     where p_desde is not null and fecha < (p_desde::timestamp at time zone 'America/Lima')),0) as apertura
 ),
 filtrado as materialized (
  select * from historial
  where (p_desde is null or fecha >= (p_desde::timestamp at time zone 'America/Lima'))
    and (p_hasta is null or fecha < ((p_hasta+1)::timestamp at time zone 'America/Lima'))
 ),
 ordenado as (
  select f.*, b.apertura + sum(f.delta) over(order by f.fecha,f.id) as saldo
  from filtrado f cross join base b
 ),
 pagina as (
  select * from ordenado order by fecha,id limit p_limit offset p_offset
 )
 select jsonb_build_object(
  'apertura',b.apertura,
  'entradas',coalesce((select sum(greatest(delta,0)) from filtrado),0),
  'salidas',coalesce((select sum(greatest(-delta,0)) from filtrado),0),
  'cierre',b.apertura + coalesce((select sum(delta) from filtrado),0),
  'total',(select count(*) from filtrado),
  'filas',coalesce((select jsonb_agg(jsonb_build_object(
    'id',id,'fecha',fecha,'tipo',tipo,'lote',lote,'cantidad',cantidad,
    'entrada',greatest(delta,0),'salida',greatest(-delta,0),
    'saldo',saldo,'responsable',responsable,'documento',documento,'motivo',motivo
  ) order by fecha,id) from pagina),'[]'::jsonb)
 ) into result from base b;
 return result;
end $$;

revoke all on function public.app_kardex(text,text,uuid,date,date,integer,integer) from public,anon,authenticated;
grant execute on function public.app_kardex(text,text,uuid,date,date,integer,integer) to authenticated;

commit;
