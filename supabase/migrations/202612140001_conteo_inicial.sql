-- Conteo físico administrativo: cantidades finales por lote, con historial de ajustes.
begin;

create table public.conteos_inventario (
 id uuid primary key,
 actor_id uuid not null,
 solicitud jsonb not null,
 resultado jsonb not null,
 created_at timestamptz not null default now()
);
alter table public.conteos_inventario enable row level security;
revoke all on public.conteos_inventario from public, anon, authenticated;
grant select on public.conteos_inventario to authenticated;
create policy conteos_admin on public.conteos_inventario for select to authenticated
 using (public.app_rol() = 'administrador');

create function public.app_guardar_conteo_inicial(
 p_operacion uuid, p_sede text, p_items jsonb, p_motivo text
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
 request jsonb; previous public.conteos_inventario%rowtype;
 item jsonb; prod public.productos%rowtype; lot public.lotes%rowtype;
 product_key text; lot_id uuid; target_quantity numeric; expected_quantity numeric;
 current_quantity numeric; delta numeric; code text; expiry date;
 seen text[] := array[]::text[]; item_key text; result jsonb := '[]'::jsonb;
 movement jsonb; reference text;
begin
 if public.app_rol() is distinct from 'administrador' then
  raise exception 'Solo un administrador puede registrar el conteo.' using errcode = '42501';
 end if;
 if p_operacion is null or length(btrim(coalesce(p_motivo,''))) not between 5 and 500 then
  raise exception 'Indica un motivo de al menos 5 caracteres para el conteo.';
 end if;
 if jsonb_typeof(p_items) is distinct from 'array' or jsonb_array_length(p_items) not between 1 and 300 then
  raise exception 'Selecciona entre 1 y 300 filas para registrar.';
 end if;
 if not exists(select 1 from public.sedes where id::text = p_sede and estado) then
  raise exception 'La sede de operación no está disponible.';
 end if;
 request := jsonb_build_object('sede',p_sede,'items',p_items,'motivo',btrim(p_motivo));
 perform pg_advisory_xact_lock(hashtextextended('conteo:' || p_operacion::text,0));
 select * into previous from public.conteos_inventario where id = p_operacion;
 if found then
  if previous.actor_id is distinct from auth.uid() or previous.solicitud is distinct from request then
   raise exception 'Este conteo ya se registró con otros datos.';
  end if;
  return previous.resultado;
 end if;
 reference := 'CONTEO-' || left(p_operacion::text,8);
 for item in select value from jsonb_array_elements(p_items) loop
  product_key := nullif(item->>'producto_id','');
  if product_key is null or item->>'cantidad' is null or item->>'esperado' is null then
   raise exception 'Cada fila debe indicar producto, cantidad real y saldo anterior.';
  end if;
  target_quantity := (item->>'cantidad')::numeric;
  expected_quantity := (item->>'esperado')::numeric;
  if target_quantity is null or expected_quantity is null or target_quantity < 0 or target_quantity > 999999999 or target_quantity <> round(target_quantity,3)
   or expected_quantity < 0 or expected_quantity > 999999999 or expected_quantity <> round(expected_quantity,3) then
   raise exception 'Usa cantidades no negativas con hasta tres decimales.';
  end if;
  item_key := product_key || ':' || coalesce(nullif(item->>'lote_id',''),'nuevo');
  if item_key = any(seen) then raise exception 'Hay un producto y lote repetido en el conteo.'; end if;
  seen := array_append(seen,item_key);

  -- El mismo bloqueo que usa app_registrar_movimiento protege la comparación.
  perform pg_advisory_xact_lock(hashtextextended('producto:' || product_key,0));
  select * into prod from public.productos where id::text = product_key and estado for share;
  if not found or prod.controla_inventario is false then
   raise exception 'El producto % no admite inventario.',product_key;
  end if;
  lot_id := nullif(item->>'lote_id','')::uuid;
  if lot_id is null then
   if expected_quantity <> 0 or exists(select 1 from public.lotes where producto_id = prod.id) then
    raise exception 'El producto % ya tiene lotes. Actualiza la pantalla y cuenta cada uno.',prod.nombre;
   end if;
   expiry := nullif(item->>'vencimiento','')::date;
   if coalesce(prod.es_perecible,false) then
    if target_quantity = 0 then continue; end if;
    code := nullif(btrim(item->>'codigo_lote'),'');
    if code is null or length(code) > 100 or expiry is null then
     raise exception 'Indica código y vencimiento reales para %.',prod.nombre;
    end if;
   else
    code := 'INICIAL-' || to_char((now() at time zone 'America/Lima')::date,'YYYYMMDD');
    if expiry is not null or nullif(btrim(item->>'codigo_lote'),'') is not null then
     raise exception 'El lote interno de % se crea automáticamente.',prod.nombre;
    end if;
   end if;
   if expiry < (now() at time zone 'America/Lima')::date then
    raise exception 'No se puede cargar un lote vencido de %. Revisa su disposición.',prod.nombre;
   end if;
   insert into public.lotes(producto_id,codigo,vencimiento)
   values(prod.id,code,expiry) returning id into lot_id;
  else
   select * into lot from public.lotes where id = lot_id and producto_id = prod.id for share;
   if not found then raise exception 'El lote seleccionado no pertenece a %.',prod.nombre; end if;
   code := lot.codigo;
   if item->>'codigo_lote' is not null or item->>'vencimiento' is not null then
    raise exception 'No se pueden cambiar los datos de un lote existente durante el conteo.';
   end if;
  end if;
  select coalesce((select cantidad from public.inventario
   where producto_id = prod.id and lote_id = lot_id and sede_id::text = p_sede),0) into current_quantity;
  if current_quantity <> expected_quantity then
   raise exception 'El saldo de % cambió de % a %. Actualiza la pantalla antes de guardar.',prod.nombre,expected_quantity,current_quantity;
  end if;
  delta := target_quantity - current_quantity;
  if delta <> 0 then
   movement := public.app_registrar_movimiento(gen_random_uuid(),
    case when delta > 0 then 'ajuste_positivo' else 'ajuste_negativo' end,
    product_key,lot_id,p_sede,null,abs(delta),reference,
    'Conteo físico: ' || btrim(p_motivo));
   result := result || jsonb_build_array(jsonb_build_object('producto',prod.nombre,'lote',code,'anterior',current_quantity,'contado',target_quantity,'movimiento',movement->>'id'));
  end if;
 end loop;
 insert into public.conteos_inventario(id,actor_id,solicitud,resultado)
 values(p_operacion,auth.uid(),request,result);
 return result;
end $$;
revoke all on function public.app_guardar_conteo_inicial(uuid,text,jsonb,text) from public,anon,authenticated;
grant execute on function public.app_guardar_conteo_inicial(uuid,text,jsonb,text) to authenticated;
commit;
