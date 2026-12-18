const headers = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, apikey, x-client-info, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Content-Type': 'application/json; charset=utf-8',
  'Cache-Control': 'no-store',
};
const reply = (body, status = 200) => new Response(JSON.stringify(body), { status, headers });
const validPassword = value => typeof value === 'string' && value.length >= 12 && value.length <= 128;
const validEmail = value => typeof value === 'string' && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim()) && value.length <= 254;

export function createHandler({ createClient, env }) {
  return async request => {
    if (request.method === 'OPTIONS') return new Response('ok', { headers });
    if (request.method !== 'POST') return reply({ error: 'Método no permitido.' }, 405);
    const bearer = request.headers.get('Authorization') || '';
    if (!/^Bearer \S+$/.test(bearer)) return reply({ error: 'Inicia sesión nuevamente.' }, 401);
    const url = env('SUPABASE_URL');
    const publicKey = env('SUPABASE_ANON_KEY');
    const serviceKey = env('SUPABASE_SERVICE_ROLE_KEY');
    if (!url || !publicKey || !serviceKey) return reply({ error: 'Falta configurar el servicio de usuarios.' }, 503);
    try {
      const admin = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
      const token = bearer.slice(7);
      const { data: { user } = {}, error: identityError } = await admin.auth.getUser(token);
      if (identityError || !user) return reply({ error: 'Tu sesión venció. Inicia sesión nuevamente.' }, 401);
      const { data: access, error: accessError } = await admin.from('auth_perfiles')
        .select('rol, activo').eq('user_id', user.id).maybeSingle();
      if (accessError || !access || !access.activo || access.rol !== 'administrador')
        return reply({ error: 'Solo un administrador habilitado puede crear usuarios.' }, 403);
      const caller = createClient(url, publicKey, {
        global: { headers: { Authorization: bearer } },
        auth: { persistSession: false, autoRefreshToken: false },
      });
      const { data: activeSession, error: sessionError } = await caller.rpc('app_sesion_activa');
      if (sessionError || activeSession !== true)
        return reply({ error: 'Esta cuenta inició sesión en otro dispositivo. Vuelve a iniciar sesión.' }, 403);

      let body;
      try { body = await request.json(); } catch { return reply({ error: 'Solicitud no válida.' }, 400); }
      if (body?.action === 'create') {
        if (!validPassword(body.password)) return reply({ error: 'Usa una contraseña de 12 a 128 caracteres.' }, 400);
        if (!validEmail(body.email) || typeof body.nombre !== 'string' || !body.nombre.trim() || body.nombre.trim().length > 150 ||
          !['administrador', 'operador', 'consulta'].includes(body.rol) || typeof body.activo !== 'boolean')
          return reply({ error: 'Revisa el correo, nombre, rol y acceso.' }, 400);
        const email = body.email.trim().toLowerCase();
        const { data: created, error: createError } = await admin.auth.admin.createUser({
          email, password: body.password, email_confirm: true,
        });
        if (createError || !created?.user) return reply({ error: createError?.message || 'No se pudo crear la cuenta.' }, 400);
        const { error: profileError } = await caller.rpc('app_guardar_usuario', {
          p_email: email, p_nombre: body.nombre.trim(), p_rol: body.rol, p_activo: body.activo,
        });
        if (profileError) {
          const { error: rollbackError } = await admin.auth.admin.deleteUser(created.user.id);
          return reply({ error: rollbackError
            ? 'La cuenta se creó, pero no se pudo asignar el acceso. Revisa Authentication antes de intentarlo otra vez.'
            : 'No se pudo asignar el acceso: ' + profileError.message }, 409);
        }
        return reply({ ok: true, user_id: created.user.id }, 201);
      }
      return reply({ error: 'Acción no válida.' }, 400);
    } catch {
      return reply({ error: 'No se pudo completar la operación. Inténtalo nuevamente.' }, 500);
    }
  };
}
