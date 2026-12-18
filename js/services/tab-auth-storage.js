// Session storage is isolated by tab. A fresh SDK key on every page load
// prevents cross-tab Auth broadcasts; the adapter keeps the physical keys
// stable so navigation and reload retain the account in that tab.
export function tabAuthOptions(tabStorage, randomUUID) {
 const storageKey = `liguria-auth-${randomUUID()}`;
 const physicalKey = key => key.startsWith(storageKey) ? 'liguria-auth-session' + key.slice(storageKey.length) : key;
 return {
  storageKey,
  persistSession: true,
  storage: {
   getItem: key => tabStorage.getItem(physicalKey(key)),
   setItem: (key, value) => tabStorage.setItem(physicalKey(key), value),
   removeItem: key => tabStorage.removeItem(physicalKey(key)),
  },
 };
}
