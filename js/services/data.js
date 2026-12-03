import { supabase } from '../supabase.js';
import { createTableWatcher } from './realtime.js';
export function message(error) {
 const code = error?.code;
 if (code === '23505') return 'Ya existe un registro con ese código o nombre.';
 if (code === '23503') return 'El registro está relacionado con otros datos. Desactívalo en lugar de eliminarlo.';
 if (code === '42501') return 'Tu cuenta no tiene permisos para esta operación.';
 if (['42P01','42703','PGRST202','PGRST204','PGRST205'].includes(code)) return 'Falta actualizar la base de datos. Contacta al administrador para aplicar la migración de módulos.';
 if (code === 'P0001' || !code) return error?.message || 'No se pudo completar la operación. Revisa tu conexión.';
 return 'No se pudo guardar o consultar la información. Revisa los datos y vuelve a intentarlo.';
}
export async function rpc(name, args = {}) {
 const { data, error } = await supabase.rpc(name, args);
 if (error) throw error;
 return data;
}
export async function allRows(table, columns = '*') {
 const result = [];
 for (let start = 0; ; ) {
  const { data, error } = await supabase.from(table).select(columns).order('id').range(start, start + 499);
  if (error) throw error;
  if (!data?.length) return result;
  result.push(...data);
  start += data.length;
 }
}
export async function saveRecord(table, values, original) {
 const query = original
  ? supabase.from(table).update(values).eq('id', original.id).eq('version', original.version)
  : supabase.from(table).insert(values);
 const { data, error } = await query.select('id').maybeSingle();
 if (error) throw error;
 if (!data) throw new Error('Otra persona modificó este registro o ya no tienes acceso. Actualiza y vuelve a abrirlo.');
 return data;
}
export function watchTables(tables, refresh) {
 return createTableWatcher({client:supabase,document,window,crypto})(tables,refresh);
}
