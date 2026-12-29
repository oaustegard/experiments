// Saved fits, in this browser's IndexedDB. A fit is { id, label, date, kind, crank, side?, front? }; side and front are what
// analyse.js returns: the result r, the size of the picture, and a flipbook of JPEGs with the joints of each.
const open = () => new Promise((ok, no) => { const q = indexedDB.open("bike-fit", 1); q.onupgradeneeded = () => q.result.createObjectStore("fits", { keyPath: "id" }); q.onsuccess = () => ok(q.result); q.onerror = () => no(q.error); });
let db = null;
const run = async (mode, f) => { db ||= open(); const d = await db; return new Promise((ok, no) => { const t = d.transaction("fits", mode), q = f(t.objectStore("fits")); t.oncomplete = () => ok(q?.result); t.onerror = t.onabort = () => no(t.error); }); };

// two drawn riders that show what a result looks like; their files are fetched when opened
export const EXAMPLES = [{ id: "example-before", label: "Before" }, { id: "example-after", label: "After" }];
const examples = new Map();
async function example(id) {
  if (!examples.has(id)) examples.set(id, (async () => { const base = new URL(`../example/${id}`, import.meta.url).href, [j, b] = await Promise.all([fetch(base + ".json").then((r) => r.json()), fetch(base + ".bin").then((r) => r.arrayBuffer())]); for (const v of ["side", "front"]) if (j[v]) j[v].flip.pictures = j[v].flip.at.map(([a, n]) => new Blob([b.slice(a, a + n)], { type: "image/jpeg" })); return { ...j, id, example: true }; })());
  return examples.get(id);
}
export const all = async () => (await run("readonly", (s) => s.getAll())).sort((a, b) => a.date - b.date);
export const get = (id) => (id.startsWith("example-") ? example(id) : run("readonly", (s) => s.get(id)));
export const put = async (fit) => { await run("readwrite", (s) => s.put(fit)); navigator.storage?.persist?.().catch(() => {}); return fit; };
export const remove = (id) => run("readwrite", (s) => s.delete(id));
