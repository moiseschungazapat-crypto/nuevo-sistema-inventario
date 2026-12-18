-- El peso de cada presentación permite comparar compras de un mismo producto por kg.
-- No se supone un peso para los ingresos históricos en sacos, bolsas o cajas.
begin;

alter table public.gastos add column kg_por_unidad numeric(18,6)
 check (kg_por_unidad > 0 and kg_por_unidad <= 999999);

create or replace function public.app_registrar_recepcion_con_costo(p_recepcion jsonb) returns uuid
language plpgsql security definer set search_path='' as $$
declare d jsonb; costo numeric; recibida numeric; unidad text; prod public.productos%rowtype;
 peso numeric; pesos jsonb := '{}'::jsonb; clave text; rid uuid;
begin
 if coalesce(public.app_rol(),'') not in ('administrador','operador') then
  raise exception 'No tienes permiso para registrar entradas.' using errcode='42501';
 end if;
 if jsonb_typeof(p_recepcion->'detalles') is distinct from 'array' then
  raise exception 'Agrega los productos de la entrada.';
 end if;
 if coalesce(p_recepcion->>'moneda','PEN')<>'PEN' then
  raise exception 'Registra el costo de la entrada en soles.';
 end if;
 for d in select value from jsonb_array_elements(p_recepcion->'detalles') loop
  recibida:=nullif(d->>'cantidad_recibida','')::numeric;
  costo:=nullif(d->>'precio_unitario','')::numeric;
  unidad:=nullif(btrim(d->>'unidad'),'');
  peso:=nullif(d->>'kg_por_unidad','')::numeric;
  if recibida>0 and (costo is null or costo<=0 or costo>999999999999.99
   or costo<>round(costo,4) or round(recibida*costo,2)<=0
   or round(recibida*costo,2)>999999999999.99) then
   raise exception 'Cada producto recibido necesita un costo unitario válido en soles.';
  end if;
  if unidad is null or length(unidad)>30 then
   raise exception 'Escribe una unidad de hasta 30 caracteres para cada producto.';
  end if;
  if peso is not null and (peso<=0 or peso>999999 or peso<>round(peso,6)) then
   raise exception 'El contenido en kg por unidad debe ser positivo y tener hasta seis decimales.';
  end if;
  if lower(unidad) in ('kg','kilogramo','kilogramos') then
   if peso is not null and peso<>1 then raise exception 'Un kg equivale a 1 kg.'; end if;
   peso:=1;
  elsif lower(unidad) in ('g','gr','gramo','gramos') then
   if peso is not null and peso<>0.001 then raise exception 'Un gramo equivale a 0.001 kg.'; end if;
   peso:=0.001;
  end if;
  select * into prod from public.productos where id::text=d->>'producto_id' and estado for update;
  if not found then raise exception 'Producto inexistente o inactivo.'; end if;
  if unidad is distinct from prod.unidad_medida then
   if exists(select 1 from public.movimientos where producto_id=prod.id)
    or exists(select 1 from public.inventario where producto_id=prod.id and cantidad<>0)
    or exists(select 1 from public.recepcion_detalles where producto_id=prod.id) then
    raise exception 'La unidad de % ya tiene historial. Mantén % o crea otro producto con la nueva unidad.',prod.nombre,prod.unidad_medida;
   end if;
   update public.productos set unidad_medida=unidad where id=prod.id;
  end if;
  clave:=prod.id::text;
  if pesos ? clave and (pesos->>clave)::numeric is distinct from peso then
   raise exception 'Para % usa el mismo peso por unidad en esta recepción o registra presentaciones distintas por separado.',prod.nombre;
  end if;
  pesos:=pesos||jsonb_build_object(clave,peso);
 end loop;
 rid:=public.app_registrar_recepcion_simple(p_recepcion);
 update public.gastos g set kg_por_unidad=(pesos->>d.producto_id::text)::numeric
 from public.recepcion_detalles d
 where d.recepcion_id=rid and g.origen='recepcion' and g.origen_id=d.id::text
  and pesos ? d.producto_id::text
  and g.kg_por_unidad is distinct from (pesos->>d.producto_id::text)::numeric;
 return rid;
end $$;
revoke all on function public.app_registrar_recepcion_con_costo(jsonb) from public,anon,authenticated;
grant execute on function public.app_registrar_recepcion_con_costo(jsonb) to authenticated;

create or replace function public.app_costos_productos() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
 if coalesce(public.app_rol(),'') not in ('administrador','operador') then
  raise exception 'No tienes permiso para consultar costos.' using errcode='42501';
 end if;
 return coalesce((
  with entradas as (
   select coalesce(d.producto_id,m.producto_id) producto_id,
    g.cantidad,g.costo_unitario,g.fecha,g.created_at,g.id,
    coalesce(g.kg_por_unidad,case lower(btrim(g.unidad))
     when 'kg' then 1 when 'kilogramo' then 1 when 'kilogramos' then 1
     when 'g' then 0.001 when 'gr' then 0.001 when 'gramo' then 0.001 when 'gramos' then 0.001
     else null end) kg_por_unidad
   from public.gastos g
   left join public.recepcion_detalles d on g.origen='recepcion' and g.origen_id=d.id::text
   left join public.movimientos m on g.origen='entrada' and g.origen_id=m.id::text
   where g.origen in ('recepcion','entrada') and not coalesce(g.anulado,false)
    and g.cantidad>0 and g.costo_unitario>0
    and coalesce(d.producto_id,m.producto_id) is not null
  ), resumen as (
   select producto_id,count(*) ingresos,sum(cantidad) cantidad,
    round(sum(cantidad*costo_unitario)/sum(cantidad),4) costo_promedio,
    (array_agg(costo_unitario order by fecha desc,created_at desc,id desc))[1] ultimo_costo,
    max(fecha) ultima_fecha,
    sum(cantidad*kg_por_unidad) kg_comparables,
    sum(cantidad*costo_unitario) filter(where kg_por_unidad is not null) costo_comparable,
    count(*) filter(where kg_por_unidad is not null) ingresos_comparables,
    (array_agg(round(costo_unitario/kg_por_unidad,4) order by fecha desc,created_at desc,id desc)
     filter(where kg_por_unidad is not null))[1] ultimo_costo_kg
   from entradas group by producto_id
  )
  select jsonb_agg(jsonb_build_object('producto_id',producto_id,'ingresos',ingresos,
   'cantidad',cantidad,'costo_promedio',costo_promedio,'ultimo_costo',ultimo_costo,
   'ultima_fecha',ultima_fecha,'kg_comparables',kg_comparables,
   'costo_comparable',costo_comparable,'ingresos_comparables',ingresos_comparables,
   'costo_promedio_kg',round(costo_comparable/nullif(kg_comparables,0),4),
   'ultimo_costo_kg',ultimo_costo_kg)) from resumen
 ),'[]'::jsonb);
end $$;

create or replace function public.app_historial_costos_producto(p_producto text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
 if coalesce(public.app_rol(),'') not in ('administrador','operador') then
  raise exception 'No tienes permiso para consultar costos.' using errcode='42501';
 end if;
 if not exists(select 1 from public.productos where id::text=p_producto) then
  raise exception 'Selecciona un producto válido.';
 end if;
 return coalesce((
  select jsonb_agg(jsonb_build_object('fecha',x.fecha,'origen',x.origen,
   'cantidad',x.cantidad,'unidad',x.unidad,'costo_unitario',x.costo_unitario,
   'total',x.monto,'proveedor',x.proveedor,'referencia',x.origen_id,
   'kg_por_unidad',x.kg_por_unidad,'kg_totales',x.cantidad*x.kg_por_unidad,
   'costo_kg',round(x.costo_unitario/nullif(x.kg_por_unidad,0),4))
   order by x.fecha desc,x.created_at desc,x.id desc)
  from (
   select g.id,g.fecha,g.created_at,g.origen,g.origen_id,g.cantidad,g.unidad,
    g.costo_unitario,g.monto,g.proveedor,
    coalesce(g.kg_por_unidad,case lower(btrim(g.unidad))
     when 'kg' then 1 when 'kilogramo' then 1 when 'kilogramos' then 1
     when 'g' then 0.001 when 'gr' then 0.001 when 'gramo' then 0.001 when 'gramos' then 0.001
     else null end) kg_por_unidad
   from public.gastos g
   left join public.recepcion_detalles d on g.origen='recepcion' and g.origen_id=d.id::text
   left join public.movimientos m on g.origen='entrada' and g.origen_id=m.id::text
   where g.origen in ('recepcion','entrada') and not coalesce(g.anulado,false)
    and g.cantidad>0 and g.costo_unitario>0
    and coalesce(d.producto_id,m.producto_id)::text=p_producto
  ) x
 ),'[]'::jsonb);
end $$;
revoke all on function public.app_costos_productos() from public,anon,authenticated;
revoke all on function public.app_historial_costos_producto(text) from public,anon,authenticated;
grant execute on function public.app_costos_productos() to authenticated;
grant execute on function public.app_historial_costos_producto(text) to authenticated;
commit;
