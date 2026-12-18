import { rpc } from './data.js';
import { collectKardex } from '../utils/kardex-export.js';

export const kardexPage = (filters, page=0, size=50) => rpc('app_kardex', {
 p_producto: filters.producto, p_sede: filters.sede, p_lote: filters.lote||null,
 p_desde: filters.desde||null, p_hasta: filters.hasta||null,
 p_limit: size, p_offset: page*size,
});

export const fullKardex = filters => collectKardex(filters,kardexPage);
