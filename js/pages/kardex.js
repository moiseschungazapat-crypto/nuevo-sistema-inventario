import { allRows } from '../services/data.js';
import { kardexPage, fullKardex } from '../services/kardex.js';
import { heading,e,table,pager,options,notice,loadError } from '../components/ui.js';
import { quantity } from '../utils/domain.js';
import { operationalSite,operationalSiteError,operationalSiteLabel } from '../utils/single-site.js';
import { downloadExcelReport } from '../utils/excel-report.js';
import { downloadKardexPdf } from '../utils/kardex-pdf.js';

const labels={entrada:'Entrada',salida:'Salida',traslado:'Traslado',ajuste_positivo:'Ajuste (+)',ajuste_negativo:'Ajuste (−)'};
const localDate=value=>new Date(value).toLocaleString('es-PE',{timeZone:'America/Lima'});
const headers=['Fecha (Lima)','Movimiento','Lote','Documento','Responsable','Entrada','Salida','Saldo','Motivo'];
const excelRow=r=>[r.fecha,labels[r.tipo]||r.tipo,r.lote,r.documento||'',r.responsable||'',Number(r.entrada),Number(r.salida),Number(r.saldo),r.motivo||''];

export async function kardexPageView(root) {
 let products=[],lots=[],site=null,page=0,request=0,current=null;
 root.innerHTML=heading('Kardex','Historial completo de entradas, salidas y saldo de cada producto. Los conteos y correcciones se reflejan como ajustes.',
  '<button class="button" id="kardex-excel">Exportar Excel</button><button class="button primary" id="kardex-pdf">Descargar PDF</button>')+
  '<section class="panel"><div class="toolbar filters"><label>Producto<select id="k-product"></select></label><label>Sede<select id="k-site" disabled></select></label><label>Lote<select id="k-lot"></select></label><label>Desde<input id="k-from" type="date"></label><label>Hasta<input id="k-to" type="date"></label><button id="k-refresh" class="button">Actualizar</button></div><div id="k-summary" class="kpi-grid"></div><div id="k-results"></div><div id="k-pager" class="pagination"></div></section>';
 try{
  const [ps,ls,ss]=await Promise.all([allRows('productos'),allRows('lotes'),allRows('sedes')]);
  products=ps;lots=ls;site=operationalSite(ss);
  if(!site)throw new Error(operationalSiteError(ss));
  root.querySelector('#k-product').innerHTML=options(products,'','Selecciona un producto',p=>p.codigo+' · '+p.nombre);
  root.querySelector('#k-site').innerHTML=options([site],String(site.id),operationalSiteLabel(site),operationalSiteLabel);
  root.querySelector('#k-site').value=String(site.id);
 }catch(error){loadError(error);}
 function fillLots(){
  const node=root.querySelector('#k-lot'),selected=node.value;
  node.innerHTML=options(lots.filter(l=>String(l.producto_id)===root.querySelector('#k-product').value),selected,'Todos los lotes',l=>l.codigo+(l.vencimiento?' · '+l.vencimiento:''));
 }
 function filters(){
  const producto=root.querySelector('#k-product').value,sede=String(site?.id||'');
  const lote=root.querySelector('#k-lot').value,desde=root.querySelector('#k-from').value,hasta=root.querySelector('#k-to').value;
  if(!producto||!sede)throw new Error('Selecciona un producto para consultar su Kardex.');
  if(desde&&hasta&&desde>hasta)throw new Error('La fecha inicial no puede ser posterior a la final.');
  return {producto,sede,lote,desde,hasta};
 }
 function description(f){
  const p=products.find(p=>String(p.id)===f.producto),lot=lots.find(l=>String(l.id)===f.lote);
  return {product:(p?.codigo||'')+' · '+(p?.nombre||''),unit:p?.unidad_medida||'',lot:lot?.codigo||'Todos',site:operationalSiteLabel(site),range:(f.desde||'Inicio')+' a '+(f.hasta||'Hoy')};
 }
 function render(data){
  current=data;
  const unit=description(filters()).unit;
  root.querySelector('#k-summary').innerHTML=[['Saldo al inicio',data.apertura],['Entradas',data.entradas],['Salidas',data.salidas],['Saldo al final',data.cierre]].map(([label,value])=>
   '<div class="kpi-card"><div class="kpi-info"><span class="kpi-label">'+e(label)+'</span><strong class="kpi-value">'+e(quantity(value))+'</strong><small>'+e(unit)+'</small></div></div>').join('');
  root.querySelector('#k-results').innerHTML=table(headers,data.filas.map(r=>[e(localDate(r.fecha)),e(labels[r.tipo]||r.tipo),e(r.lote),e(r.documento||'—'),e(r.responsable||'—'),e(Number(r.entrada)?quantity(r.entrada):'—'),e(Number(r.salida)?quantity(r.salida):'—'),'<strong>'+e(quantity(r.saldo))+'</strong>',e(r.motivo||'—')]),'Sin movimientos en el período. El saldo inicial y final siguen mostrando las existencias.');
  pager(root.querySelector('#k-pager'),Number(data.total),page,50,value=>{page=value;refresh();});
 }
 async function refresh(){
  const token=++request;
  if(!root.querySelector('#k-product').value){root.querySelector('#k-results').textContent='Selecciona un producto para ver su Kardex.';root.querySelector('#k-summary').innerHTML='';return;}
  try{
   const result=await kardexPage(filters(),page);
   if(token!==request)return;
   if(page>0&&!result.filas.length){page=0;return refresh();}
   loadError(null);render(result);
  }catch(error){if(token===request)loadError(error);}
 }
 async function download(kind,button){
  if(button.disabled)return;
  button.disabled=true;button.textContent='Preparando reporte…';
  try{
   const f=filters(),data=await fullKardex(f),info=description(f);
   const filterText=`Producto: ${info.product} · Sede: ${info.site} · Lote: ${info.lot} · Fechas: ${info.range}`;
   const name='kardex-'+(products.find(p=>String(p.id)===f.producto)?.codigo||'producto').replace(/[^a-z0-9_-]/gi,'_')+'-'+(f.desde||'historico');
   if(kind==='excel')downloadExcelReport(name+'.xlsx',{
    title:'KARDEX FÍSICO',sheetName:'Kardex',headers,rows:data.filas.map(excelRow),
    widths:[23,18,26,27,26,15,15,15,44],numericColumns:[5,6,7],dateColumns:{0:'datetime'},filters:filterText,
    note:`Saldo inicial: ${quantity(data.apertura)} ${info.unit} · Saldo final: ${quantity(data.cierre)} ${info.unit} · ${data.total} movimientos. Los valores son cantidades, no costos.`,
   });
   else downloadKardexPdf(name+'.pdf',{...info,...data,rows:data.filas.map(r=>({...r,tipo:labels[r.tipo]||r.tipo}))});
   notice('Kardex descargado en '+(kind==='excel'?'Excel':'PDF')+'.');
  }catch(error){notice(error.message||'No se pudo generar el Kardex.',true);}
  finally{button.disabled=false;button.textContent=kind==='excel'?'Exportar Excel':'Descargar PDF';}
 }
 root.querySelector('#k-product').onchange=()=>{page=0;fillLots();refresh();};
 for(const id of ['k-lot','k-from','k-to'])root.querySelector('#'+id).onchange=()=>{page=0;refresh();};
 root.querySelector('#k-refresh').onclick=refresh;
 root.querySelector('#kardex-excel').onclick=e=>download('excel',e.currentTarget);
 root.querySelector('#kardex-pdf').onclick=e=>download('pdf',e.currentTarget);
 await refresh();
 return {refresh,tables:['movimientos','inventario','lotes','productos']};
}
