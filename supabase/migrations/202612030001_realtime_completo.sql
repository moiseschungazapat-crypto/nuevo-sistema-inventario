-- Publica cambios de todas las tablas que usan las pantallas, incluso si una
-- instalación anterior no las agregó. Requiere Realtime habilitado en Supabase.
begin;
do $$
declare t text;
begin
 if not exists (select 1 from pg_publication where pubname='supabase_realtime') then
  raise exception 'No existe la publicación supabase_realtime. Activa Realtime en Supabase primero.';
 end if;
 foreach t in array array[
  'categorias','proveedores','sedes','productos','lotes','inventario',
  'inventario_minimos','movimientos','auth_perfiles','recepciones',
  'recepcion_detalles','gastos','gastos_presupuestos','auditoria',
  'entrada_correcciones'
 ] loop
  if to_regclass('public.'||t) is null then
   raise exception 'Falta la tabla public.%. Aplica primero las migraciones anteriores.', t;
  end if;
  if not exists (
   select 1 from pg_publication_tables
   where pubname='supabase_realtime' and schemaname='public' and tablename=t
  ) then
   execute format('alter publication supabase_realtime add table public.%I',t);
  end if;
 end loop;
end $$;
commit;
