import test from 'node:test';
import assert from 'node:assert/strict';
import { createTableWatcher } from '../js/services/realtime.js';

function setup(tables) {
 const badge = {textContent:'',classList:{toggle(){}}};
 const document = Object.assign(new EventTarget(), {visibilityState:'visible',getElementById:()=>badge});
 const window = new EventTarget();
 window.setTimeout = setTimeout;window.clearTimeout = clearTimeout;
 window.setInterval = setInterval;window.clearInterval = clearInterval;
 const handlers = new Map();
 let state, removed = false;
 const channel = {
  on(_event,filter,callback){handlers.set(filter.table,callback);return this;},
  subscribe(callback){state=callback;return this;},
 };
 const client = {channel:()=>channel,removeChannel:()=>{removed=true;}};
 const watch = createTableWatcher({client,document,window,crypto:{randomUUID:()=> 'test'}});
 let refreshed = 0;
 const dispose = watch(tables,async()=>{refreshed++;});
 return {handlers,state,dispose,badge,document,get refreshed(){return refreshed;},get removed(){return removed;}};
}

test('cambios consecutivos en tablas distintas producen una sola actualización en vivo',async()=>{
 const instance=setup(['inventario','movimientos','inventario']);
 try {
  assert.equal(instance.handlers.size,2);
  instance.state('SUBSCRIBED');
  assert.equal(instance.badge.textContent,'En vivo');
  instance.handlers.get('inventario')();
  instance.handlers.get('movimientos')();
  await new Promise(resolve=>setTimeout(resolve,270));
  assert.equal(instance.refreshed,1);
 } finally {instance.dispose();}
 assert.equal(instance.removed,true);
});

test('recupera cambios al volver a la pestaña y libera el canal al salir',async()=>{
 const instance=setup(['auditoria']);
 try {
  instance.document.visibilityState='hidden';
  instance.handlers.get('auditoria')();
  await new Promise(resolve=>setTimeout(resolve,250));
  assert.equal(instance.refreshed,0);
  instance.document.visibilityState='visible';
  instance.document.dispatchEvent(new Event('visibilitychange'));
  await new Promise(resolve=>setTimeout(resolve,250));
  assert.equal(instance.refreshed,1);
  instance.state('CHANNEL_ERROR');
  assert.match(instance.badge.textContent,/consulta periódica/);
 } finally {instance.dispose();}
 instance.handlers.get('auditoria')();
 await new Promise(resolve=>setTimeout(resolve,250));
 assert.equal(instance.refreshed,1);
});
