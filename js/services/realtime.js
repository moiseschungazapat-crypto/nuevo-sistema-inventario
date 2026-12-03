// A single channel per page; events are coalesced so a reception with many rows
// causes one refresh, while polling repairs missed events after a disconnect.
export function createTableWatcher({client, document, window, crypto}) {
 return function watchTables(tables, refresh) {
  const badge = document.getElementById('sync-state');
  let timer, running = false, again = false, disposed = false, live = false;
  let lastRefresh = Date.now();
  function status(connected) {
   live = connected;
   if (badge) {
    badge.textContent = connected ? 'En vivo' : 'Reconectando · consulta periódica';
    badge.classList.toggle('connected', connected);
   }
  }
  async function run() {
   if (disposed || document.visibilityState === 'hidden') return;
   if (running) { again = true; return; }
   running = true;
   try { await refresh(); lastRefresh = Date.now(); }
   catch { status(false); }
   finally {
    running = false;
    if (again) { again = false; schedule(); }
   }
  }
  function schedule() {
   if (disposed) return;
   window.clearTimeout(timer);
   timer = window.setTimeout(run, 200);
  }
  const channel = client.channel('inventory-' + crypto.randomUUID());
  for (const table of new Set(tables)) {
   channel.on('postgres_changes', {event:'*',schema:'public',table}, schedule);
  }
  channel.subscribe(state => {
   if (disposed) return;
   if (state === 'SUBSCRIBED') {
    const reconnect = !live;
    status(true);
    if (reconnect && Date.now() - lastRefresh > 1000) schedule();
   } else if (['CHANNEL_ERROR','TIMED_OUT','CLOSED'].includes(state)) status(false);
  });
  const poll = window.setInterval(() => {
   if (document.visibilityState !== 'hidden' && (!live || Date.now() - lastRefresh > 120000)) schedule();
  }, 15000);
  const visible = () => { if (document.visibilityState !== 'hidden') schedule(); };
  window.addEventListener('online', visible);
  document.addEventListener('visibilitychange', visible);
  const dispose = () => {
   disposed = true;
   window.clearInterval(poll);
   window.clearTimeout(timer);
   client.removeChannel(channel);
   window.removeEventListener('online', visible);
   document.removeEventListener('visibilitychange', visible);
  };
  window.addEventListener('pagehide', dispose, {once:true});
  return dispose;
 };
}
