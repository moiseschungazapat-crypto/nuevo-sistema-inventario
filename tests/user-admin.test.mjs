import assert from 'node:assert/strict';
import test from 'node:test';
import { createHandler } from '../supabase/functions/administrar-usuarios/users.mjs';

const actor = '11111111-1111-4111-8111-111111111111';
const target = '22222222-2222-4222-8222-222222222222';
function harness({ role = 'administrador', active = true, profileError = null } = {}) {
 const calls = [];
 const admin = {
  auth: {
   getUser: async () => ({ data: { user: { id: actor } } }),
   admin: {
    createUser: async value => { calls.push(['create', value]); return { data: { user: { id: target } } }; },
    deleteUser: async id => { calls.push(['delete', id]); return {}; },
   },
  },
  from: table => ({ select: () => ({ eq: (_column, id) => ({ maybeSingle: async () => ({
   data: table === 'auth_perfiles' && id === actor ? { rol: role, activo: active } : { user_id: id },
  }) }) }) }),
 };
 const caller = { rpc: async name => name === 'app_sesion_activa' ? { data: true } : { error: profileError } };
 const handler = createHandler({ createClient: (_url, key) => key === 'service' ? admin : caller,
  env: name => ({ SUPABASE_URL: 'https://example.test', SUPABASE_ANON_KEY: 'public', SUPABASE_SERVICE_ROLE_KEY: 'service' })[name] });
 const send = (body, bearer = 'Bearer valid-session') => handler(new Request('https://example.test', {
  method: 'POST', headers: { Authorization: bearer, 'Content-Type': 'application/json' }, body: JSON.stringify(body),
 }));
 return { send, calls };
}

test('rejects missing session and non-admin before writing Auth users', async () => {
 const a = harness();
 assert.equal((await a.send({ action: 'create' }, '')).status, 401);
 const b = harness({ role: 'operador' });
 assert.equal((await b.send({ action: 'create', password: 'long-password-1234' })).status, 403);
 assert.equal(a.calls.length + b.calls.length, 0);
});

test('creates Auth user and rolls it back when profile assignment fails', async () => {
 const a = harness({ profileError: { message: 'Perfil rechazado' } });
 const response = await a.send({ action: 'create', email: 'new@example.com', nombre: 'Nueva', rol: 'consulta', activo: true, password: 'long-password-1234' });
 assert.equal(response.status, 409);
 assert.deepEqual(a.calls.map(call => call[0]), ['create', 'delete']);
 assert.equal(a.calls[1][1], target);
});

test('rejects password changes through the administrator endpoint', async () => {
 const a = harness();
 const own = await a.send({ action: 'set_password', user_id: actor, password: 'long-password-1234' });
 assert.equal(own.status, 400);
 const other = await a.send({ action: 'set_password', user_id: target, password: 'long-password-1234' });
 assert.equal(other.status, 400);
 assert.equal(a.calls.length, 0);
});
