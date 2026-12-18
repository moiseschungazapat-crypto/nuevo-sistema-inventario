import { supabase } from '../supabase.js';

export async function manageUser(body) {
 const { data, error } = await supabase.functions.invoke('administrar-usuarios', { body });
 if (error) {
  let detail;
  try { detail = (await error.context?.json())?.error; } catch { /* Retain the generic error. */ }
  throw new Error(detail || error.message || 'No se pudo gestionar el usuario.');
 }
 if (!data?.ok) throw new Error(data?.error || 'No se pudo gestionar el usuario.');
 return data;
}
