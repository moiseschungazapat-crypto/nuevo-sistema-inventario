export async function collectKardex(filters, load) {
 const first=await load(filters,0,100);
 const total=Number(first.total);
 if(!Number.isSafeInteger(total)||total<0)throw new Error('El total del Kardex no es válido.');
 if(total>50000)throw new Error('El reporte supera 50 000 movimientos. Reduce el rango de fechas o filtra por lote. El historial completo sigue disponible por páginas.');
 const rows=[...first.filas];
 for(let page=1;rows.length<total;page++) {
  const part=await load(filters,page,100);
  if(Number(part.total)!==total || Number(part.cierre)!==Number(first.cierre))
   throw new Error('El inventario cambió durante la descarga. Repite la exportación para obtener saldos consistentes.');
  if(!part.filas.length)throw new Error('No se pudo completar el reporte. Inténtalo nuevamente.');
  rows.push(...part.filas);
 }
 if(rows.length!==total || new Set(rows.map(row=>row.id)).size!==total)
  throw new Error('El inventario cambió durante la descarga. Repite la exportación.');
 return {...first,filas:rows};
}
