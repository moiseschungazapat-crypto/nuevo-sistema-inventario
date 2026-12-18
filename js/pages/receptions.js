import { allRows, rpc } from '../services/data.js';
import { heading, e, table, field, options, openEditor, notice, loadError } from '../components/ui.js';
import { operationalSite, operationalSiteError, operationalSiteLabel } from '../utils/single-site.js';
import { confirmAction } from '../components/confirmation.js';
import {entryCostTotal} from '../utils/entry-cost.js';
import {knownKgPerUnit,compareCostPerKg,unitCostFromTotal} from '../utils/cost-comparison.js';
import {chooseEntryCorrection} from '../components/entry-corrections.js';

const productLabel = product => `${product.codigo || 'Sin código'} · ${product.nombre}`;
const soles = value => new Intl.NumberFormat('es-PE',{style:'currency',currency:'PEN',minimumFractionDigits:2,maximumFractionDigits:4}).format(Number(value)||0);
const limaToday = () => new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Lima',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
const limaDateTime = value => value ? new Intl.DateTimeFormat('es-PE',{timeZone:'America/Lima',dateStyle:'short',timeStyle:'medium'}).format(new Date(value)) : '—';

export async function receptionsPage(root, access) {
 let rows = [], providers = [], categories = [], products = [], sites = [], costs = [], mainSite = null;
 const canWrite = access.rol !== 'consulta';
 root.innerHTML = heading(
  'Recepciones',
  'Registra lo recibido, su costo y el proveedor. El stock se actualiza al guardar.',
  canWrite ? '<button id="costs-lookup" class="button">Costos por producto</button><button id="new-reception" class="button primary">+ Registrar ingreso</button>' : ''
 ) + '<section class="panel"><div class="toolbar"><button id="refresh" class="button">Actualizar</button></div><div id="results"></div></section>'+
 '<dialog id="cost-history"><header class="dialog-header"><h2>Historial de costos</h2><button type="button" class="button icon-only" data-close-cost aria-label="Cerrar">×</button></header><div id="cost-history-content"></div><footer class="dialog-footer"><button type="button" class="button" data-close-cost>Cerrar</button></footer></dialog>';
 const historyDialog=root.querySelector('#cost-history');
 let historyRequest=0;
 root.querySelectorAll('[data-close-cost]').forEach(button=>button.onclick=()=>{historyRequest++;historyDialog.close();});
 const costPicker=selected=>`<label class="field">Producto<select id="cost-product">${options(products.filter(p=>p.estado),selected,'Seleccionar producto…',productLabel)}</select></label>`;
 function bindCostPicker(){root.querySelector('#cost-product')?.addEventListener('change',event=>showCostHistory(products.find(p=>String(p.id)===event.target.value)));}
 async function showCostHistory(product) {
  const request=++historyRequest;
  const content=root.querySelector('#cost-history-content');
  content.innerHTML=costPicker(product?.id)+`<p class="muted">${product?'Cargando ingresos registrados…':'Selecciona un producto para consultar su costo unitario y promedio.'}</p>`;
  bindCostPicker();
  if(!historyDialog.open)historyDialog.showModal();
  if(!product)return;
  try {
   const records=await rpc('app_historial_costos_producto',{p_producto:String(product.id)});
   if(request!==historyRequest||!historyDialog.open)return;
   const cost=costs.find(row=>String(row.producto_id)===String(product.id));
   content.innerHTML=costPicker(product.id)+`<p><strong>${e(product.codigo)} · ${e(product.nombre)}</strong></p>`+
    `<p class="muted">Último costo: <strong>${cost?soles(cost.ultimo_costo):'Sin registro'}</strong> / ${e(product.unidad_medida)} · Promedio por ${e(product.unidad_medida)}: <strong>${cost?soles(cost.costo_promedio):'Sin registro'}</strong>${cost?.costo_promedio_kg!=null?` · Promedio comparable: <strong>${soles(cost.costo_promedio_kg)} / kg</strong> (${e(cost.kg_comparables)} kg)`:''}.</p>`+
    `<div class="table-scroll">${table(['Fecha','Origen','Cantidad','Kg/unidad','Costo unitario','Costo/kg','Total','Proveedor'],records.map(row=>[e(row.fecha),e(row.origen==='recepcion'?'Recepción':'Ingreso manual'),`${e(row.cantidad)} ${e(row.unidad)}`,row.kg_por_unidad==null?'—':e(row.kg_por_unidad),soles(row.costo_unitario),row.costo_kg==null?'Sin peso':soles(row.costo_kg),soles(row.total),e(row.proveedor||'—')]),'Aún no hay ingresos con costo registrado para este producto.')}</div>`+
    '<p class="muted">El promedio por kg usa solo ingresos con peso conocido. Incluye correcciones de compras; no valora el stock antiguo sin costo o peso registrado.</p>';
   bindCostPicker();
  } catch(error) { if(request!==historyRequest||!historyDialog.open)return;content.innerHTML=costPicker(product.id)+`<p class="muted">${e(error.message||'No se pudo cargar el historial.')}</p>`;bindCostPicker(); }
 }

 function render() {
  root.querySelector('#results').innerHTML = table(
   ['Fecha de recepción','Registrado (Lima)','Proveedor','Sede de recepción','Productos recibidos','Responsable',...(access.rol==='administrador'?['Correcciones']:[])],
   rows.map(row => [
    e(row.fecha_recepcion || row.fecha_emision), e(limaDateTime(row.created_at)), e(row.proveedor),
    e(row.sede), e(row.productos), e(row.responsable || '—'),...(access.rol==='administrador'?[`<button type="button" class="button small" data-reception-correct="${e(row.id)}">Corregir entrada</button>`]:[])
   ]),
   'Todavía no hay ingresos de proveedores registrados.'
  );
  root.querySelectorAll('[data-reception-correct]').forEach(button=>button.onclick=()=>chooseEntryCorrection({receptionId:button.dataset.receptionCorrect,onSaved:refresh}));
 }

 async function refresh() {
  try {
   [providers,categories,products,sites,rows,costs] = await Promise.all([
    allRows('proveedores'), allRows('categorias'), allRows('productos'), allRows('sedes'), rpc('app_listar_recepciones'), canWrite?rpc('app_costos_productos'):Promise.resolve([])
   ]);
   mainSite = operationalSite(sites);
   const siteError = operationalSiteError(sites);
   if (siteError) throw new Error(siteError);
   render(); loadError(null);
  } catch (error) { loadError(error); }
 }

 function line(index, required = false) {
  return `<div class="reception-line" data-reception-line data-index="${index}">
   ${field('categoria_'+index,'Categoría',{required,choices:options(categories.filter(category=>category.estado),'','Seleccionar categoría…'),help:'Primero elige el grupo del producto.'})}
   ${field('producto_'+index,'Producto',{required,choices:'<option value="">Primero elige una categoría…</option>',help:'Solo se mostrarán productos de la categoría elegida.'})}
   ${field('recibida_'+index,'Cantidad recibida',{type:'number',required,min:0.001,step:'0.001',help:'Cantidad física que estás ingresando.'})}
   <div class="reception-pricing">
    <h3>Costo de compra</h3>
    ${field('precio_modo_'+index,'Forma de ingreso',{choices:'<option value="unitario">Por unidad</option><option value="total">Por total de la compra</option>'})}
    <div data-unit-price>${field('costo_'+index,'Costo por unidad (S/)',{type:'number',required,min:0.0001,step:'0.0001'})}</div>
    <div data-total-price hidden>${field('total_'+index,'Costo total (S/)',{type:'number',min:0.01,step:'0.01'})}</div>
    <div class="reception-price-result"><span>Subtotal</span><strong data-line-total>S/ 0.00</strong><small data-derived-cost></small></div>
   </div>
   <div class="reception-cost-summary" data-line-cost></div>
   <div class="reception-details">
    <h3>Detalles del producto</h3>
    ${field('unidad_'+index,'Unidad',{value:'unidad',required:true,maxLength:30,help:'Se guarda por producto; no cambia si ya tiene historial.'})}
    <div class="reception-expiry">
     ${field('caducidad_'+index,'Vencimiento',{choices:'<option value="ninguno">Sin vencimiento</option><option value="fecha">Tiene vencimiento</option>'})}
     ${field('vencimiento_'+index,'Fecha de vencimiento',{type:'date'})}
    </div>
    <details class="reception-weight" data-line-weight hidden><summary>Comparar por kg</summary>${field('kgpor_'+index,'Kg por unidad',{type:'number',min:0.000001,step:'0.000001',help:'Peso neto real. Ej.: 50 para un saco de 50 kg.'})}</details>
   </div>
   <p class="muted reception-comparison" data-line-comparison></p>
   <button type="button" class="button line-remove" data-remove-line ${required?'hidden':''}>Quitar</button>
  </div>`;
 }

 function syncLine(lineNode) {
  const categoryControl = lineNode.querySelector('[name^="categoria_"]');
  const productControl = lineNode.querySelector('[name^="producto_"]');
  const quantityControl = lineNode.querySelector('[name^="recibida_"]');
  const priceModeControl = lineNode.querySelector('[name^="precio_modo_"]');
  const costControl = lineNode.querySelector('[name^="costo_"]');
  const totalControl = lineNode.querySelector('[name^="total_"]');
  const unitControl = lineNode.querySelector('[name^="unidad_"]');
  const weightControl = lineNode.querySelector('[name^="kgpor_"]');
  const modeControl = lineNode.querySelector('[name^="caducidad_"]');
  const expirationControl = lineNode.querySelector('[name^="vencimiento_"]');
  const selectedProduct = productControl.value;
  const categoryChanged = lineNode.dataset.category !== categoryControl.value;
  const filteredProducts = products.filter(product=>product.estado && String(product.categoria_id)===categoryControl.value);
  productControl.innerHTML = options(filteredProducts,categoryChanged?'':selectedProduct,categoryControl.value?'Seleccionar producto…':'Primero elige una categoría…',productLabel);
  productControl.disabled = !categoryControl.value;
  lineNode.dataset.category = categoryControl.value;
  const product = products.find(row=>String(row.id)===productControl.value);
  const changed = lineNode.dataset.product !== productControl.value;
  if (changed) {
   lineNode.dataset.product = productControl.value;
   costControl.value='';
   totalControl.value='';
   expirationControl.value = '';
   modeControl.value = product?.es_perecible ? 'fecha' : 'ninguno';
  }
  const totalMode=priceModeControl.value==='total';
  if(lineNode.dataset.priceMode&&lineNode.dataset.priceMode!==priceModeControl.value){
   if(totalMode)totalControl.value=quantityControl.value&&costControl.value?entryCostTotal(quantityControl.value,costControl.value).toFixed(2):'';
   else costControl.value=totalControl.value?String(unitCostFromTotal(quantityControl.value,totalControl.value)??''):'';
  }
  lineNode.dataset.priceMode=priceModeControl.value;
  lineNode.querySelector('[data-unit-price]').hidden=totalMode;
  lineNode.querySelector('[data-total-price]').hidden=!totalMode;
  costControl.disabled=totalMode;
  totalControl.disabled=!totalMode;
  costControl.required=Boolean(product)&&!totalMode;
  totalControl.required=Boolean(product)&&totalMode;
  const unitCost=totalMode?unitCostFromTotal(quantityControl.value,totalControl.value):Number(costControl.value);
  lineNode.querySelector('[data-line-total]').textContent=soles(totalMode?totalControl.value:entryCostTotal(quantityControl.value,costControl.value));
  lineNode.querySelector('[data-derived-cost]').textContent=totalMode&&unitCost?`${soles(unitCost)} por ${unitControl.value||product?.unidad_medida||'unidad'}`:'';
  const cost=costs.find(row=>String(row.producto_id)===String(product?.id));
  const summary=lineNode.querySelector('[data-line-cost]');
  summary.innerHTML=product&&cost?`<span>Promedio: <strong>${soles(cost.costo_promedio)}</strong> / ${e(product.unidad_medida)}${cost.costo_promedio_kg!=null?` · <strong>${soles(cost.costo_promedio_kg)} / kg</strong>`:''}</span> <button type="button" class="button small" data-show-cost>Historial</button>`:'';
  summary.querySelector('[data-show-cost]')?.addEventListener('click',()=>showCostHistory(product));
  if(changed)unitControl.value = product?.unidad_medida || 'unidad';
  if(changed)weightControl.value='';
  const automaticWeight=knownKgPerUnit(unitControl.value);
  const weightSection=lineNode.querySelector('[data-line-weight]');
  const packageWeight=/^(saco|sacos|bolsa|bolsas)$/i.test(unitControl.value.trim());
  const showWeight=!automaticWeight&&Boolean(product)&&/^(saco|sacos|bolsa|bolsas|caja|cajas|paquete|paquetes|onza|onzas|oz)$/i.test(unitControl.value.trim());
  weightSection.hidden=!showWeight;
  if(packageWeight)weightSection.open=true;
  weightControl.disabled=!showWeight;
  weightControl.required=packageWeight;
  const weight=automaticWeight??Number(weightControl.value);
  const comparison=compareCostPerKg(quantityControl.value,unitCost,weight,cost);
  const comparisonNode=lineNode.querySelector('[data-line-comparison]');
  comparisonNode.textContent=comparison?`${Number(comparison.kilograms.toFixed(3))} kg · ${soles(comparison.costPerKg)} / kg · Promedio con este ingreso: ${soles(comparison.averageWithPurchase)} / kg`:'';
  modeControl.disabled = Boolean(product?.es_perecible) || product?.controla_inventario === false;
  if (product?.es_perecible) modeControl.value = 'fecha';
  if (product?.controla_inventario === false) modeControl.value = 'ninguno';
  const needsExpiration = product?.controla_inventario !== false && modeControl.value === 'fecha';
  expirationControl.disabled = !needsExpiration;
  expirationControl.required = needsExpiration && Number(quantityControl.value) > 0;
  expirationControl.closest('label').hidden = !needsExpiration;
 }

 function openReception() {
  if (!mainSite) {
   notice(operationalSiteError(sites) || 'Configura la sede de operación antes de registrar un ingreso.',true);
   return;
  }
  const operationId = crypto.randomUUID();
  openEditor({
   title:'Registrar ingreso al inventario',
   fields:
    field('proveedor_id','Proveedor',{required:true,choices:options(providers.filter(provider=>provider.estado)),help:'Empresa o persona que entregó los productos.'})+
    field('fecha_recepcion','Fecha de recepción',{type:'date',required:true,value:limaToday(),help:'Día en que los productos llegaron al almacén.'})+
    field('responsable','Responsable de recepción',{required:true,maxLength:150,value:access.nombre||'',help:'Persona que verificó el ingreso.'})+
    field('observaciones','Observaciones del ingreso (opcional)',{type:'textarea',maxLength:1000,help:'Anota daños, diferencias u otra observación física.'})+
    `<p class="muted full-width">Sede: ${e(operationalSiteLabel(mainSite))}</p>`+
    '<div id="reception-lines" class="full-width">'+line(0,true)+'</div>'+
    '<button type="button" id="add-reception-line" class="button full-width">+ Agregar otro producto</button>',
   setup:form=>{
    let next = 1;
    const list = form.querySelector('#reception-lines');
    syncLine(list.querySelector('[data-reception-line]'));
    const syncEventLine = event => { const node=event.target.closest('[data-reception-line]'); if (node) syncLine(node); };
    form.oninput = syncEventLine; form.onchange = syncEventLine;
    form.__addReceptionLine = () => {
     if (next >= 50) { notice('Se alcanzó el máximo de 50 productos por ingreso.',true); return; }
     list.insertAdjacentHTML('beforeend',line(next)); syncLine(list.lastElementChild); next++;
    };
    form.querySelector('#add-reception-line').onclick = form.__addReceptionLine;
    list.onclick = async event => {
     const button = event.target.closest('[data-remove-line]');
     if (button && await confirmAction({title:'Quitar producto',message:'¿Estás seguro de que quieres quitar este producto del ingreso?',danger:true})) button.closest('[data-reception-line]').remove();
    };
   },
   save:async values=>{
    const detalles = [];
    for (let index=0; index<50; index++) {
     const productId = values['producto_'+index]; if (!productId) continue;
     const product = products.find(row=>String(row.id)===String(productId));
     const received = Number(values['recibida_'+index]);
     const quotedTotal=String(values['total_'+index]||'').trim();
     const cost=quotedTotal?unitCostFromTotal(received,quotedTotal):Number(values['costo_'+index]);
     const unit=String(values['unidad_'+index]||'').trim();
     const automaticWeight=knownKgPerUnit(unit);
     const rawWeight=String(values['kgpor_'+index]||'').trim();
     const kgPerUnit=automaticWeight??(rawWeight?Number(rawWeight):null);
     if(quotedTotal&&(!/^\d+(\.\d{1,2})?$/.test(quotedTotal)||Number(quotedTotal)<=0))throw new Error('Indica el costo total en soles con hasta dos decimales.');
     if(!Number.isFinite(cost)||cost<=0)throw new Error('Indica el costo unitario o el costo total de '+product?.nombre+'.');
     if (!product || !Number.isFinite(received) || received<=0) throw new Error('Revisa el producto y la cantidad recibida.');
     if(!unit||unit.length>30)throw new Error('Escribe una unidad de hasta 30 caracteres para '+product.nombre+'.');
     if(/^(saco|sacos|bolsa|bolsas)$/i.test(unit)&&kgPerUnit==null)throw new Error('Indica cuántos kg contiene cada '+unit+' de '+product.nombre+'.');
     if(kgPerUnit!=null&&(!Number.isFinite(kgPerUnit)||kgPerUnit<=0||kgPerUnit>999999||Math.abs(kgPerUnit-Math.round(kgPerUnit*1e6)/1e6)>1e-9))throw new Error('Indica un contenido neto en kg válido para '+product.nombre+' (hasta seis decimales).');
     const hasExpiration = product.es_perecible || values['caducidad_'+index] === 'fecha';
     const expiration = hasExpiration ? values['vencimiento_'+index] || null : null;
     if (product.controla_inventario !== false && hasExpiration && !expiration) throw new Error('Indica el vencimiento de '+product.nombre+'.');
     detalles.push({producto_id:productId,lote_id:null,codigo_lote:null,vencimiento:expiration,cantidad_facturada:received,cantidad_recibida:received,unidad:unit,precio_unitario:cost,kg_por_unidad:kgPerUnit});
    }
    if (!detalles.length) throw new Error('Agrega al menos un producto recibido.');
    const internalNumber = operationId.replaceAll('-','').slice(0,24).toUpperCase();
    await rpc('app_registrar_recepcion_con_costo',{p_recepcion:{
     operacion_id:operationId, proveedor_id:values.proveedor_id, tipo_comprobante:'Ingreso de inventario',
     serie:'INT', numero:internalNumber, fecha_emision:values.fecha_recepcion, fecha_recepcion:values.fecha_recepcion,
     sede_id:String(mainSite.id), responsable:values.responsable.trim(), observaciones:values.observaciones?.trim() || '', detalles
    }});
    notice('Ingreso guardado. Inventario y gasto por producto actualizados.'); await refresh();
   }
  });
 }

 root.querySelector('#new-reception')?.addEventListener('click',openReception);
 root.querySelector('#costs-lookup')?.addEventListener('click',()=>showCostHistory(null));
 root.querySelector('#refresh').onclick = refresh;
 await refresh();
 return {refresh,tables:['recepciones','recepcion_detalles','inventario','movimientos','productos','proveedores','sedes','lotes']};
}
