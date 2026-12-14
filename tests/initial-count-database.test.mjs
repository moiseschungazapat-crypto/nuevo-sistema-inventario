import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';

test('conteo físico crea lotes internos, ajusta saldos y protege los reintentos',async()=>{
 const db=new PGlite(),admin='11111111-1111-4111-8111-111111111111',operator='22222222-2222-4222-8222-222222222222';
 try{
  await db.exec(`create role anon;create role authenticated;create schema auth;
   create table auth.users(id uuid primary key,email text);
   create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
   grant usage on schema auth to authenticated,anon;
   create table public.categorias(id bigserial primary key,nombre text);
   create table public.proveedores(id bigserial primary key,nombre text);
   create table public.sedes(id bigserial primary key,nombre text);
   create table public.productos(id bigserial primary key,nombre text,codigo text);
   create table public.inventario(id bigserial primary key,producto_id bigint,sede_id bigint,cantidad integer default 0,unique(producto_id,sede_id));
   create table public.movimientos(id bigserial primary key,tipo varchar(10));`);
  for(const name of ['202609150001_auth_access.sql','202609150002_inventory_modules.sql','202609150004_recepciones.sql','202609150006_catalogo_recepciones.sql','202610200014_recepcion_lotes_automaticos.sql','202612140001_conteo_inicial.sql','202612140002_tipo_movimiento_ajustes.sql']){
   await db.exec(await readFile(new URL('../supabase/migrations/'+name,import.meta.url),'utf8'));
  }
  await db.exec(`insert into auth.users values('${admin}','admin@test.local'),('${operator}','operator@test.local');
   insert into public.auth_perfiles(user_id,nombre,activo,rol) values('${admin}','Admin',true,'administrador'),('${operator}','Operador',true,'operador');
   insert into public.productos(id,nombre,codigo,unidad_medida,es_perecible) values(1,'Harina','HAR','kg',false),(2,'Leche','LEC','litro',true);
   insert into public.sedes(id,nombre) values(1,'Central');
   select set_config('request.jwt.claim.sub','${admin}',false);set role authenticated;`);
  const call=(operation,items,motivo='Conteo de apertura')=>db.query('select public.app_guardar_conteo_inicial($1,$2,$3,$4) as result',[operation,'1',JSON.stringify(items),motivo]);
  const first=crypto.randomUUID(),basic=[{producto_id:'1',cantidad:10,esperado:0}];
  assert.equal((await call(first,basic)).rows[0].result.length,1);
  assert.equal((await call(first,basic)).rows[0].result.length,1);
  assert.equal(Number((await db.query('select cantidad from public.inventario')).rows[0].cantidad),10);
  assert.match((await db.query('select codigo from public.lotes where producto_id=1')).rows[0].codigo,/^INICIAL-/);
  assert.equal((await db.query('select count(*)::integer as n from public.movimientos')).rows[0].n,1);
  await assert.rejects(call(first,[{producto_id:'1',cantidad:12,esperado:0}]),/otros datos/);
  await assert.rejects(call(crypto.randomUUID(),basic),/cambió/);
  await assert.rejects(call(crypto.randomUUID(),[{producto_id:'2',cantidad:3,esperado:0}]),/código y vencimiento/);
  assert.equal((await db.query('select count(*)::integer as n from public.lotes where producto_id=2')).rows[0].n,0);
  const expiry=(await db.query("select ((now() at time zone 'America/Lima')::date+30)::text as date")).rows[0].date;
  const perishable=[{producto_id:'2',cantidad:3,esperado:0,codigo_lote:'PROV-123',vencimiento:expiry}];
  await call(crypto.randomUUID(),perishable);
  const lot=(await db.query('select id from public.lotes where producto_id=1')).rows[0].id;
  await call(crypto.randomUUID(),[{producto_id:'1',lote_id:lot,cantidad:6,esperado:10}]);
  assert.equal(Number((await db.query('select cantidad from public.inventario where producto_id=1')).rows[0].cantidad),6);
  assert.equal((await db.query("select tipo from public.movimientos where producto_id=1 order by id desc limit 1")).rows[0].tipo,'ajuste_negativo');
  const before=(await db.query('select count(*)::integer as n from public.movimientos')).rows[0].n;
  await assert.rejects(call(crypto.randomUUID(),[{producto_id:'1',lote_id:lot,cantidad:0,esperado:6},{producto_id:'2',cantidad:4,esperado:0}]),/ya tiene lotes/);
  assert.equal((await db.query('select count(*)::integer as n from public.movimientos')).rows[0].n,before);
  await db.exec(`reset role;select set_config('request.jwt.claim.sub','${operator}',false);set role authenticated;`);
  await assert.rejects(call(crypto.randomUUID(),[{producto_id:'1',lote_id:lot,cantidad:7,esperado:6}]),/administrador/);
  assert.equal((await db.query('select * from public.conteos_inventario')).rows.length,0);
 }finally{await db.close();}
});
