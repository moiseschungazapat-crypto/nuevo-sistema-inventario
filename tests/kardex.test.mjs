import test from 'node:test';
import assert from 'node:assert/strict';
import { collectKardex } from '../js/utils/kardex-export.js';
import { createKardexPdf } from '../js/utils/kardex-pdf.js';

test('exportación reúne cada página y rechaza un historial modificado durante la descarga', async () => {
 const rows=Array.from({length:105},(_,i)=>({id:String(i),saldo:i+1}));
 const load=async (_filters,page)=>({total:105,apertura:0,cierre:105,filas:rows.slice(page*100,(page+1)*100)});
 assert.equal((await collectKardex({producto:'p',sede:'s'},load)).filas.length,105);
 await assert.rejects(collectKardex({},async (_f,page)=>page?{total:106,cierre:106,filas:rows.slice(100)}:load({},0)),/cambió/);
});

test('PDF descargable contiene todas las filas y divide notas extensas en páginas', () => {
 const bytes=createKardexPdf({product:'CIN-01 · Cinta',site:'Almacén',lot:'Todos',range:'Inicio a hoy',unit:'unidad',
  apertura:6,cierre:12,total:2,rows:[
   {fecha:'2026-12-18T12:00:00Z',tipo:'Entrada',lote:'L-1',documento:'F001',responsable:'José',entrada:10,salida:0,saldo:16,motivo:'Ingreso de proveedor'},
   {fecha:'2026-12-18T13:00:00Z',tipo:'Salida',lote:'L-1',documento:'G001',responsable:'Ana',entrada:0,salida:4,saldo:12,motivo:'Entrega a obra '.repeat(140)},
  ]});
 const pdf=Buffer.from(bytes).toString('latin1');
 assert.ok(pdf.startsWith('%PDF-1.4'));
 assert.match(pdf,/\/Type \/Pages \/Count [2-9]/);
 assert.match(pdf,/F001/);
 assert.match(pdf,/G001/);
 assert.match(pdf,/%%EOF$/);
 const offset=Number(pdf.match(/startxref\n(\d+)\n%%EOF$/)[1]);
 assert.equal(pdf.slice(offset,offset+4),'xref');
});
