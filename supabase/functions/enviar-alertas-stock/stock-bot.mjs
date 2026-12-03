const MAX_QUERY_LENGTH=100;

export function stockCommand(value='') {
 const input=String(value).trim();
 const match=input.match(/^\/(stock|bajo|ayuda|start)(?:@[A-Za-z0-9_]+)?(?:\s+([\s\S]*))?$/i);
 if(!match)return {kind:'help'};
 const kind=match[1].toLowerCase();
 if(kind==='ayuda'||kind==='start')return {kind:'help'};
 const query=(match[2]||'').trim();
 if(query.length>MAX_QUERY_LENGTH)return {kind:'too_long'};
 return {kind,query};
}

function amount(value) {
 const number=Number(value);
 return Number.isFinite(number)?new Intl.NumberFormat('es-PE',{maximumFractionDigits:3}).format(number):'0';
}

export function stockReply(command,result) {
 if(command.kind==='help')return 'Comandos del inventario:\n/stock — resumen y primeros productos\n/stock harina — busca por nombre o código\n/bajo — productos con stock bajo o agotado';
 if(command.kind==='too_long')return 'La búsqueda es demasiado larga. Usa hasta 100 caracteres.';
 if(!result?.sede)return 'No se encontró la sede operativa. Revisa la configuración de Sedes en el inventario.';
 const rows=Array.isArray(result.productos)?result.productos:[];
 const count=Number(result.coincidencias)||0;
 const title=command.kind==='bajo'?'Productos por reponer':command.query?`Stock: ${command.query}`:'Stock general';
 const lines=[`${title} — ${result.sede}`];
 if(!command.query&&command.kind==='stock')lines.push(`Productos: ${result.total} · Bajo mínimo: ${result.bajo} · Agotados: ${result.agotado}`);
 if(!count)lines.push('No se encontraron productos.');
 for(const row of rows){
  const current=Number(row.cantidad)||0,minimum=Number(row.minimo)||0;
  const state=current<=0?' 🔴':minimum>0&&current<minimum?' 🟠':'';
  lines.push(`${row.nombre} (${row.codigo}): ${amount(current)} ${row.unidad_medida||'unidades'}${state}`);
 }
 if(count>rows.length)lines.push(`Y ${count-rows.length} más. Busca con /stock nombre o código.`);
 return lines.join('\n');
}
