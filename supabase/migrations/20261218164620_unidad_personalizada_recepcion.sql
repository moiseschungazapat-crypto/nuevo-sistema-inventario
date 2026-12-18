-- La primera recepción puede fijar la unidad libre del producto.
-- Un historial existente impide cambiar su significado sin una conversión explícita.
begin;

alter table public.productos add constraint app_unidad_medida_valida
 check (length(btrim(unidad_medida)) between 1 and 30);

create or replace function public.app_registrar_recepcion_con_costo(p_recepcion jsonb) returns uuid
language plpgsql security definer set search_path='' as $$
declare d jsonb; costo numeric; recibida numeric; unidad text; prod public.productos%rowtype;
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
  if recibida>0 and (costo is null or costo<=0 or costo>999999999999.99
   or costo<>round(costo,4) or round(recibida*costo,2)<=0
   or round(recibida*costo,2)>999999999999.99) then
   raise exception 'Cada producto recibido necesita un costo unitario válido en soles.';
  end if;
  if unidad is null or length(unidad)>30 then
   raise exception 'Escribe una unidad de hasta 30 caracteres para cada producto.';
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
 end loop;
 return public.app_registrar_recepcion_simple(p_recepcion);
end $$;
revoke all on function public.app_registrar_recepcion_con_costo(jsonb) from public,anon,authenticated;
grant execute on function public.app_registrar_recepcion_con_costo(jsonb) to authenticated;
commit;
