const MAX_QUERY_LENGTH = 100;

export function stockCommand(value = '') {
  const input = String(value).trim();
  const match = input.match(/^\/(stock|bajo|agotados|reponer|disponibles|minimos|resumen|buscar|producto|ayuda|start)(?:@[A-Za-z0-9_]+)?(?:\s+([\s\S]*))?$/i);
  if (!match) return {kind: 'help'};
  const kind = match[1].toLowerCase();
  if (kind === 'ayuda' || kind === 'start') return {kind: 'help'};
  const query = (match[2] || '').trim();
  if (query.length > MAX_QUERY_LENGTH) return {kind: 'too_long'};
  if ((kind === 'buscar' || kind === 'producto') && !query) return {kind: 'need_query'};
  return {kind, query};
}

export function stockRequest(command) {
  return {
    p_busqueda: command.query || null,
    p_filtro: {bajo: 'bajo', agotados: 'agotado', reponer: 'reponer', disponibles: 'disponibles', minimos: 'sin_minimo'}[command.kind] || 'todos',
    p_limite: command.kind === 'producto' ? 5 : command.kind === 'resumen' ? 1 : 12,
  };
}

function amount(value) {
  const number = Number(value);
  return Number.isFinite(number) ? new Intl.NumberFormat('es-PE', {maximumFractionDigits: 3}).format(number) : '0';
}

function state(row) {
  const current = Number(row.cantidad) || 0;
  const minimum = Number(row.minimo) || 0;
  if (current <= 0) return 'Agotado';
  if (minimum > 0 && current < minimum) return 'Bajo mínimo';
  return minimum > 0 ? 'Disponible' : 'Sin mínimo configurado';
}

export function stockReply(command, result) {
  if (command.kind === 'help') return [
    'Comandos del inventario:',
    '/resumen — totales de productos, bajos y agotados',
    '/stock — resumen y primeros productos',
    '/stock harina — busca por nombre o código',
    '/buscar harina — busca productos',
    '/producto harina — cantidad, mínimo y estado',
    '/bajo — productos con stock bajo',
    '/agotados — productos sin existencias',
    '/reponer — reposición más urgente primero',
    '/disponibles — productos que sí tienen stock',
    '/minimos — productos sin mínimo configurado',
    '/ayuda — muestra todos los comandos',
  ].join('\n');
  if (command.kind === 'too_long') return 'La búsqueda es demasiado larga. Usa hasta 100 caracteres.';
  if (command.kind === 'need_query') return 'Escribe un nombre o código. Ejemplo: /producto harina';
  if (!result?.sede) return 'No se encontró la sede operativa. Revisa la configuración de Sedes en el inventario.';

  const rows = Array.isArray(result.productos) ? result.productos : [];
  const count = Number(result.coincidencias) || 0;
  const totals = `Productos: ${result.total} · Bajo mínimo: ${result.bajo} · Agotados: ${result.agotado}`;
  if (command.kind === 'resumen') return `Resumen de stock — ${result.sede}\n${totals}`;

  const titles = {bajo: 'Stock bajo', agotados: 'Sin existencias', reponer: 'Por reponer', disponibles: 'Productos con stock', minimos: 'Sin mínimo configurado', producto: 'Detalle de producto'};
  const title = titles[command.kind] || (command.query ? `Búsqueda: ${command.query}` : 'Stock general');
  const lines = [`${title} — ${result.sede}`];
  if (!command.query && command.kind === 'stock') lines.push(totals);
  if (!count) lines.push('No se encontraron productos.');
  for (const row of rows) {
    const current = Number(row.cantidad) || 0;
    const minimum = Number(row.minimo) || 0;
    if (command.kind === 'producto') {
      lines.push(`${row.nombre} (${row.codigo})\nDisponible: ${amount(current)} ${row.unidad_medida || 'unidades'}\nMínimo: ${amount(minimum)} ${row.unidad_medida || 'unidades'}\nEstado: ${state(row)}`);
    } else {
      const marker = current <= 0 ? ' ⛔' : minimum > 0 && current < minimum ? ' ⚠️' : '';
      lines.push(`${row.nombre} (${row.codigo}): ${amount(current)} ${row.unidad_medida || 'unidades'} · mín. ${amount(minimum)}${marker}`);
    }
  }
  if (count > rows.length) lines.push(`Y ${count - rows.length} más. Busca con /producto nombre o código.`);
  return lines.join('\n');
}
