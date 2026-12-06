-- Permite consultas naturales como "harina Benoti" aunque las palabras
-- no aparezcan contiguas en el nombre del producto.
begin;
create or replace function public.app_consultar_stock_bot(
 p_busqueda text default null,p_filtro text default 'todos',p_limite integer default 12
) returns jsonb language sql stable security definer set search_path='' as $$
 with sede as (
  select s.id,s.nombre from public.sedes s
  where s.estado and lower(btrim(coalesce(s.direccion,'')))=lower('Av. Arica 281')
  order by s.id limit 1
 ), saldos as (
  select i.producto_id,i.sede_id,sum(i.cantidad) as cantidad
  from public.inventario i join sede s on s.id=i.sede_id
  group by i.producto_id,i.sede_id
 ), existencias as (
  select p.codigo,p.nombre,p.unidad_medida,
   coalesce(i.cantidad,0) as cantidad,coalesce(m.minimo,0) as minimo,
   m.id is not null as minimo_configurado
  from sede s cross join public.productos p
  left join saldos i on i.producto_id=p.id and i.sede_id=s.id
  left join public.inventario_minimos m on m.producto_id=p.id and m.sede_id=s.id
  where p.estado and p.controla_inventario
 ), filtrado as (
  select * from existencias e
  where (nullif(btrim(p_busqueda),'') is null or not exists (
   select 1 from regexp_split_to_table(lower(btrim(p_busqueda)), '\s+') term
   where position(term in lower(coalesce(e.codigo,'')||' '||e.nombre))=0
  ))
   and (p_filtro not in ('bajo','agotado','reponer','disponibles','sin_minimo')
    or (p_filtro='bajo' and e.cantidad>0 and e.minimo>0 and e.cantidad<e.minimo)
    or (p_filtro='agotado' and e.cantidad<=0)
    or (p_filtro='reponer' and (e.cantidad<=0 or (e.minimo>0 and e.cantidad<e.minimo)))
    or (p_filtro='disponibles' and e.cantidad>0)
    or (p_filtro='sin_minimo' and (not e.minimo_configurado or e.minimo<=0)))
 )
 select jsonb_build_object(
  'sede',(select nombre from sede),
  'total',(select count(*) from existencias),
  'bajo',(select count(*) from existencias where cantidad>0 and minimo>0 and cantidad<minimo),
  'agotado',(select count(*) from existencias where cantidad<=0),
  'coincidencias',(select count(*) from filtrado),
  'productos',coalesce((select jsonb_agg(to_jsonb(t)) from (
   select codigo,nombre,unidad_medida,cantidad,minimo from filtrado
   order by case when p_filtro='reponer' then case when cantidad<=0 then 0 else 1 end
                 else case when cantidad>0 then 0 else 1 end end,
    case when p_filtro='reponer' then minimo-cantidad end desc nulls last,
    nombre,codigo
   limit least(greatest(coalesce(p_limite,12),1),20)
  ) t),'[]'::jsonb)
 );
$$;
revoke all on function public.app_consultar_stock_bot(text,text,integer) from public,anon,authenticated;
grant execute on function public.app_consultar_stock_bot(text,text,integer) to service_role;
commit;
