import test from 'node:test';
import assert from 'node:assert/strict';
import { tabAuthOptions } from '../js/services/tab-auth-storage.js';

function storage() {
 const values = new Map();
 return { getItem: key => values.get(key) ?? null, setItem: (key, value) => values.set(key, value), removeItem: key => values.delete(key) };
}

test('separate browser tabs keep independent Auth keys and their own account', () => {
 const first = storage();
 const second = storage();
 const a = tabAuthOptions(first, () => 'first-tab');
 const b = tabAuthOptions(second, () => 'second-tab');
 a.storage.setItem(a.storageKey, 'operator-session');
 b.storage.setItem(b.storageKey, 'admin-session');
 assert.notEqual(a.storageKey, b.storageKey);
 assert.equal(a.storage.getItem(a.storageKey), 'operator-session');
 assert.equal(b.storage.getItem(b.storageKey), 'admin-session');
 const reloaded = tabAuthOptions(first, () => 'new-page');
 assert.notEqual(reloaded.storageKey, a.storageKey);
 assert.equal(reloaded.storage.getItem(reloaded.storageKey), 'operator-session');
 reloaded.storage.removeItem(reloaded.storageKey);
 assert.equal(a.storage.getItem(a.storageKey), null);
});
