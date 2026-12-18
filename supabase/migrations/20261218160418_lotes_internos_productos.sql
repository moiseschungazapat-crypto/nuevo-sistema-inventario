-- Una referencia interna por producto de inventario, sin inventar vencimientos
-- ni modificar los lotes reales o las existencias ya registradas.
begin;

create function public.app_asegurar_lote_interno()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
 if new.controla_inventario then
  insert into public.lotes(producto_id, codigo, vencimiento)
  values (new.id, 'INTERNO-' || new.id::text, null)
  on conflict do nothing;
 end if;
 return new;
end $$;
revoke all on function public.app_asegurar_lote_interno() from public, anon, authenticated;

create trigger app_lote_interno_producto
after insert or update of controla_inventario on public.productos
for each row execute function public.app_asegurar_lote_interno();

insert into public.lotes(producto_id, codigo, vencimiento)
select p.id, 'INTERNO-' || p.id::text, null
from public.productos p
where p.controla_inventario
on conflict do nothing;

commit;
