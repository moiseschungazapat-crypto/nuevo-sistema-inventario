-- Historial de costos de entradas confirmadas, incluyendo correcciones.
-- El promedio pondera las cantidades recibidas; no asigna valor al stock sin costo conocido.
begin;

create function public.app_costos_productos() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
 if coalesce(public.app_rol(),'') not in ('administrador','operador') then
  raise exception 'No tienes permiso para consultar costos.' using errcode = '42501';
 end if;
 return coalesce((
  with entradas as (
   select coalesce(d.producto_id,m.producto_id) producto_id,
    g.cantidad, g.costo_unitario, g.fecha, g.created_at, g.id
   from public.gastos g
   left join public.recepcion_detalles d on g.origen = 'recepcion' and g.origen_id = d.id::text
   left join public.movimientos m on g.origen = 'entrada' and g.origen_id = m.id::text
   where g.origen in ('recepcion','entrada') and not coalesce(g.anulado,false)
    and g.cantidad > 0 and g.costo_unitario > 0
    and coalesce(d.producto_id,m.producto_id) is not null
  ), resumen as (
   select producto_id, count(*) ingresos, sum(cantidad) cantidad,
    round(sum(cantidad*costo_unitario)/sum(cantidad),4) costo_promedio,
    (array_agg(costo_unitario order by fecha desc,created_at desc,id desc))[1] ultimo_costo,
    max(fecha) ultima_fecha
   from entradas group by producto_id
  )
  select jsonb_agg(jsonb_build_object('producto_id',producto_id,'ingresos',ingresos,
   'cantidad',cantidad,'costo_promedio',costo_promedio,'ultimo_costo',ultimo_costo,
   'ultima_fecha',ultima_fecha)) from resumen
 ), '[]'::jsonb);
end $$;

create function public.app_historial_costos_producto(p_producto text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
 if coalesce(public.app_rol(),'') not in ('administrador','operador') then
  raise exception 'No tienes permiso para consultar costos.' using errcode = '42501';
 end if;
 if not exists(select 1 from public.productos where id::text = p_producto) then
  raise exception 'Selecciona un producto válido.';
 end if;
 return coalesce((
  select jsonb_agg(jsonb_build_object('fecha',x.fecha,'origen',x.origen,
   'cantidad',x.cantidad,'unidad',x.unidad,'costo_unitario',x.costo_unitario,
   'total',x.monto,'proveedor',x.proveedor,'referencia',x.origen_id)
   order by x.fecha desc,x.created_at desc,x.id desc)
  from (
   select g.id,g.fecha,g.created_at,g.origen,g.origen_id,g.cantidad,g.unidad,
    g.costo_unitario,g.monto,g.proveedor
   from public.gastos g
   left join public.recepcion_detalles d on g.origen = 'recepcion' and g.origen_id = d.id::text
   left join public.movimientos m on g.origen = 'entrada' and g.origen_id = m.id::text
   where g.origen in ('recepcion','entrada') and not coalesce(g.anulado,false)
    and g.cantidad > 0 and g.costo_unitario > 0
    and coalesce(d.producto_id,m.producto_id)::text = p_producto
  ) x
 ),'[]'::jsonb);
end $$;

revoke all on function public.app_costos_productos() from public,anon,authenticated;
revoke all on function public.app_historial_costos_producto(text) from public,anon,authenticated;
grant execute on function public.app_costos_productos() to authenticated;
grant execute on function public.app_historial_costos_producto(text) to authenticated;
commit;
