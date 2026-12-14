-- La columna heredada era varchar(10), pero ajuste_positivo y ajuste_negativo
-- necesitan más caracteres. El check de tipos válidos continúa vigente.
begin;
drop view public.app_movimientos;
alter table public.movimientos alter column tipo type text using tipo::text;
create view public.app_movimientos with (security_invoker=true) as
 select m.id,m.fecha,m.tipo,m.producto_id,m.sede_id,m.destino_id,m.lote_id,m.cantidad,
  m.responsable,m.documento,m.motivo,m.saldo_origen,m.saldo_destino,
  p.nombre as producto,p.unidad_medida,l.codigo as lote,s.nombre as sede,d.nombre as destino
 from public.movimientos m
 join public.productos p on p.id=m.producto_id
 join public.lotes l on l.id=m.lote_id
 join public.sedes s on s.id=m.sede_id
 left join public.sedes d on d.id=m.destino_id;
revoke all on public.app_movimientos from public,anon,authenticated;
grant select on public.app_movimientos to authenticated;
commit;
