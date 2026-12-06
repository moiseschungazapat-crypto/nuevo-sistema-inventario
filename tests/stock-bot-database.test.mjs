import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';

test('la consulta del bot agrega stock real, incluye ceros y limita el acceso',async()=>{
 const db=new PGlite();
 try{
  await db.exec(`create role anon;create role authenticated;create role service_role;
   create table public.sedes(id uuid primary key,nombre text,direccion text,estado boolean);
   create table public.productos(id uuid primary key,codigo text,nombre text,unidad_medida text,estado boolean,controla_inventario boolean);
   create table public.inventario(producto_id uuid,sede_id uuid,cantidad numeric(18,3));
   create table public.inventario_minimos(producto_id uuid,sede_id uuid,minimo numeric(18,3));
   insert into public.sedes values
    ('11111111-1111-4111-8111-111111111111','La Liguria S.A.','Av. Arica 281',true),
    ('22222222-2222-4222-8222-222222222222','Otra','Calle 5',true);
   insert into public.productos values
    ('33333333-3333-4333-8333-333333333333','HAR','Harina','kg',true,true),
    ('44444444-4444-4444-8444-444444444444','SAL','Sal','kg',true,true),
    ('55555555-5555-4555-8555-555555555555','SERV','Servicio','unidad',true,false);
   insert into public.inventario values
    ('33333333-3333-4333-8333-333333333333','11111111-1111-4111-8111-111111111111',2),
    ('33333333-3333-4333-8333-333333333333','11111111-1111-4111-8111-111111111111',2),
    ('33333333-3333-4333-8333-333333333333','22222222-2222-4222-8222-222222222222',100);
   insert into public.inventario_minimos values
    ('33333333-3333-4333-8333-333333333333','11111111-1111-4111-8111-111111111111',5),
    ('44444444-4444-4444-8444-444444444444','11111111-1111-4111-8111-111111111111',3);`);
  const migration=await readFile(new URL('../supabase/migrations/202612030002_alertas_stock_telegram.sql',import.meta.url),'utf8');
  await db.exec(migration);
  const queries=await readFile(new URL('../supabase/migrations/202612030003_bot_consultas.sql',import.meta.url),'utf8');
  await db.exec(queries);
  const fresh=await readFile(new URL('../supabase/migrations/202612040001_bot_stock_actual.sql',import.meta.url),'utf8');
  await db.exec(fresh);
  const words=await readFile(new URL('../supabase/migrations/202612060001_bot_busqueda_palabras.sql',import.meta.url),'utf8');
  await db.exec(words);
  await db.exec('set role service_role');
  const result=(await db.query('select public.app_consultar_stock_telegram(null,false,12) as result')).rows[0].result;
  assert.equal(result.total,2);
  assert.equal(result.bajo,1);
  assert.equal(result.agotado,1);
  assert.deepEqual(result.productos.map(p=>Number(p.cantidad)),[4,0]);
  const filtered=(await db.query("select public.app_consultar_stock_telegram('SAL',true,12) as result")).rows[0].result;
  assert.equal(filtered.coincidencias,1);
  assert.equal(filtered.productos[0].codigo,'SAL');
  let live=(await db.query("select public.app_consultar_stock_bot('HAR','disponibles',12) as result")).rows[0].result;
  assert.equal(Number(live.productos[0].cantidad),4);
  const spaced=(await db.query("select public.app_consultar_stock_bot('harina HAR','todos',12) as result")).rows[0].result;
  assert.equal(spaced.coincidencias,1);
  await db.exec("reset role;update public.inventario set cantidad=7 where producto_id='33333333-3333-4333-8333-333333333333' and sede_id='11111111-1111-4111-8111-111111111111';set role service_role");
  live=(await db.query("select public.app_consultar_stock_bot('HAR','disponibles',12) as result")).rows[0].result;
  assert.equal(Number(live.productos[0].cantidad),14);
  const missing=(await db.query("select public.app_consultar_stock_bot(null,'sin_minimo',12) as result")).rows[0].result;
  assert.equal(missing.coincidencias,0);
  await db.exec('reset role;set role authenticated');
  await assert.rejects(db.query('select public.app_consultar_stock_telegram()'),/permission denied/);
 }finally{await db.close();}
});
