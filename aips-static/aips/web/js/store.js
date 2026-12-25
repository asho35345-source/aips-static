// Persistent storage for incidents, alerts and IPS actions.
// IndexedDB when available (survives restarts, works offline); in-memory fallback otherwise.
export const STORES = ["detections", "alerts", "alert_events", "prevention_actions", "quarantined_ips"];
let backend = null, persistent = true;
export const isPersistent = () => persistent;

const req = (r) => new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });

function idb(db) {
  const tx = (s, mode = "readonly") => db.transaction(s, mode).objectStore(s);
  return {
    add: (s, o) => { const c = { ...o }; delete c.id; return req(tx(s, "readwrite").add(c)); },
    put: (s, o) => req(tx(s, "readwrite").put(o)),
    get: (s, id) => req(tx(s).get(id)),
    all: (s) => req(tx(s).getAll()),
    del: (s, id) => req(tx(s, "readwrite").delete(id)),
    clear: (s) => req(tx(s, "readwrite").clear()),
    bulk: (s, ids, op) => new Promise((res, rej) => {
      const t = db.transaction(s, "readwrite"), st = t.objectStore(s);
      ids.forEach((i) => (op === "del" ? st.delete(i) : st.add(i)));
      t.oncomplete = () => res(); t.onerror = () => rej(t.error);
    }),
  };
}

function mem() {
  const data = Object.fromEntries(STORES.map((s) => [s, new Map()])), seq = Object.fromEntries(STORES.map((s) => [s, 0]));
  return {
    add: async (s, o) => { const id = ++seq[s]; data[s].set(id, { ...o, id }); return id; },
    put: async (s, o) => { data[s].set(o.id, { ...o }); seq[s] = Math.max(seq[s], o.id); return o.id; },
    get: async (s, id) => data[s].get(id),
    all: async (s) => [...data[s].values()],
    del: async (s, id) => { data[s].delete(id); },
    clear: async (s) => { data[s].clear(); },
    bulk: async (s, items, op) => items.forEach((i) => (op === "del" ? data[s].delete(i) : data[s].set(i.id ?? ++seq[s], { ...i }))),
  };
}

async function open() {
  if (backend) return backend;
  try {
    if (!globalThis.indexedDB) throw new Error("no indexedDB");
    const db = await new Promise((res, rej) => {
      const r = indexedDB.open("aips", 1);
      r.onupgradeneeded = () => STORES.forEach((s) => r.result.createObjectStore(s, { keyPath: "id", autoIncrement: true }));
      r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); r.onblocked = () => rej(new Error("blocked"));
    });
    backend = idb(db);
  } catch { backend = mem(); persistent = false; }
  return backend;
}

export const add = async (s, o) => (await open()).add(s, o);
export const put = async (s, o) => (await open()).put(s, o);
export const get = async (s, id) => (await open()).get(s, id);
export const all = async (s) => (await open()).all(s);
export const del = async (s, id) => (await open()).del(s, id);
export const clear = async (s) => (await open()).clear(s);
export const delMany = async (s, ids) => (await open()).bulk(s, ids, "del");

export async function dump() { const out = {}; for (const s of STORES) out[s] = await all(s); return out; }
export async function restore(obj) {
  for (const s of STORES) { await clear(s); for (const r of obj[s] || []) await put(s, r); }
}
export async function wipe() { for (const s of STORES) await clear(s); }
