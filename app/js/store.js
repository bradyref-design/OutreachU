/* Saves everything as plain JSON. This is the only file that knows where data lives:
   to move to a real server, rewrite load() and write() and leave the rest alone.
   Items are spread over a fixed set of documents so thousands of coaches import quickly. */
const Store = (() => {
  const BUCKETS = { profile: 1, cadence: 8, coach: 64, enrollment: 32 };
  const data = { profile: {}, cadence: {}, coach: {}, enrollment: {} };
  const dirty = new Set();
  let rev = 0;
  let mode = 'loading', col = null, notify = () => {}, busy = false, journal = null;
  const hash = s => { let h = 7; for (const c of s) h = (h * 31 + c.charCodeAt(0)) >>> 0; return h; };
  const bucket = (kind, id) => `${kind}-${hash(id) % BUCKETS[kind]}`;
  const contents = name => { const kind = name.split('-')[0], items = {}; for (const id in data[kind]) if (bucket(kind, id) === name) items[id] = data[kind][id]; return items; };
  function absorb(name, items) {
    const kind = name.split('-')[0]; if (!data[kind]) return false;
    if (JSON.stringify(contents(name)) === JSON.stringify(items)) return false;
    rev++; for (const id in contents(name)) delete data[kind][id];
    Object.assign(data[kind], structuredClone(items)); return true;
  }
  function set(kind, id, obj) {
    if (mode === 'loading') return;
    if (journal) { const k = kind + '/' + id; if (!(k in journal)) journal[k] = [kind, id, data[kind][id] && structuredClone(data[kind][id])]; }
    rev++; if (obj) data[kind][id] = obj; else delete data[kind][id];
    dirty.add(bucket(kind, id)); queueMicrotask(flush);
  }
  async function write(name) {
    if (mode === 'cloud') return col.doc(name).set({ items: contents(name) });
    if (mode === 'browser') localStorage.setItem('outreachu:' + name, JSON.stringify(contents(name)));
  }
  async function flush() {
    if (busy || !dirty.size) return;
    busy = true; notify('saving');
    let fails = 0;
    while (dirty.size) {
      const name = dirty.values().next().value; dirty.delete(name);
      try { await write(name); fails = 0; }
      catch (e) {
        dirty.add(name);
        if (++fails > 4 || !/unavailable|resource_exhausted/.test(e && e.code)) { busy = false; notify('failed', e); return; }
        await new Promise(r => setTimeout(r, 800 * 2 ** fails + Math.random() * 400));
      }
    }
    busy = false; notify('saved');
  }
  function useBrowser() {
    mode = 'memory';
    try {
      localStorage.setItem('outreachu:test', '1'); localStorage.removeItem('outreachu:test'); mode = 'browser';
      for (const key of Object.keys(localStorage)) if (key.startsWith('outreachu:')) absorb(key.slice(10), JSON.parse(localStorage.getItem(key)));
    } catch (e) { /* storage is blocked: keep going in memory */ }
    notify('ready');
  }
  async function load(cb) {
    notify = cb;
    if (!window.claude?.use) return useBrowser();
    const slow = setTimeout(() => notify('slow'), 10000);
    let id = null;
    try {
      const [db, user] = await Promise.all([claude.use('db'), claude.use('user')]);
      id = db && user && await user.id();
      if (id) col = db.collection('data/users/' + id);
    } catch (e) { id = null; }
    if (!id) { clearTimeout(slow); return useBrowser(); }
    col.onSnapshot(snap => {
      if (snap.metadata.fromCache && mode === 'loading') return; // wait for the confirmed copy before allowing edits
      clearTimeout(slow);
      let changed = false; const here = new Set();
      snap.docs.forEach(d => { here.add(d.id); if (!dirty.has(d.id) && !d.metadata.hasPendingWrites) changed = absorb(d.id, d.data().items || {}) || changed; });
      if (mode === 'loading') { mode = 'cloud'; notify('ready'); } else if (changed && !busy) notify('remote');
    }, e => { clearTimeout(slow); if (mode === 'loading') notify('blocked', e); else notify('failed', e); });
  }
  return {
    data, load, retry: flush,
    get mode() { return mode; },
    get rev() { return rev; }, // goes up on every change
    all: kind => Object.values(data[kind]),
    get: (kind, id) => data[kind][id],
    put: (kind, obj) => set(kind, obj.id, obj),
    remove: (kind, id) => set(kind, id, null),
    // Runs fn and returns a function that undoes every change it made.
    change(fn) {
      journal = {}; fn(); const j = Object.values(journal); journal = null;
      return () => j.forEach(([kind, id, old]) => set(kind, id, old));
    }
  };
})();
