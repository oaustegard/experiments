// The prompt picker's logic, with no DOM: load the bitset index, count photos for a set of tags, list the tags
// that may be added next. A prompt built only from offered tags always matches at least MIN training photos.
// Index files come from run/picker_index.py: tags.bin (one bitset per tag) and vocab.json.

export const MIN = 10;                         // fewest photos a combination may match to be offered
export const MULTI = { colors: 3 };            // slots that take several tags; every other slot takes one

export function loadIndex(buf, vocab) {
  const bits = new Uint32Array(buf);           // little-endian hosts only; every browser that has WebGPU is
  const T = vocab.names.length, W = vocab.words;
  if (bits.length !== T * W) throw new Error(`index has ${bits.length} words, vocab expects ${T * W}`);
  // vocab.offer, when present, limits what the picker offers to the tags the trained model actually follows; the
  // model still has a row for every tag
  const offer = vocab.offer ? new Set(vocab.offer.map((n) => vocab.names.indexOf(n))) : null;
  return { names: vocab.names, slots: vocab.slots, slotOrder: vocab.slot_order, photos: vocab.photos, T, W, bits, offer,
    row: new Map(vocab.names.map((n, i) => [n, i])) };
}

function popcount(v) {
  v -= (v >>> 1) & 0x55555555;
  v = (v & 0x33333333) + ((v >>> 2) & 0x33333333);
  return (((v + (v >>> 4)) & 0x0f0f0f0f) * 0x01010101) >>> 24;
}

// Photos having every tag in rows (row numbers); no rows: all photos.
export function count(ix, rows) {
  if (!rows.length) return ix.photos;
  let n = 0;
  for (let w = 0; w < ix.W; w++) {
    let v = ix.bits[rows[0] * ix.W + w];
    for (let k = 1; k < rows.length && v; k++) v &= ix.bits[rows[k] * ix.W + w];
    n += popcount(v);
  }
  return n;
}

const cap = (slot) => MULTI[slot] || 1;
export const slotFull = (ix, rows, slot) => rows.filter((r) => ix.slots[r] === slot).length >= cap(slot);

// May tag row r join rows? Not already there, its slot has room, and the combination reaches MIN photos.
export function canAdd(ix, rows, r) {
  return !rows.includes(r) && (!ix.offer || ix.offer.has(r)) && !slotFull(ix, rows, ix.slots[r]) && count(ix, [...rows, r]) >= MIN;
}

// The tags to offer after rows, filtered by what was typed: [{row, name, slot, count}], in slot order then by count
// (most photos first). Prefix matches of the name or of any word in it rank ahead of other substring matches
// only within their slot and count order, so the list order never jumps around while typing.
export function offered(ix, rows, query = "") {
  const q = query.trim().toLowerCase();
  const out = [];
  for (let r = 0; r < ix.T; r++) {
    if (rows.includes(r) || slotFull(ix, rows, ix.slots[r])) continue;
    if (ix.offer && !ix.offer.has(r)) continue;
    const name = ix.names[r];
    if (q && !name.includes(q)) continue;
    const c = count(ix, [...rows, r]);
    if (c >= MIN) out.push({ row: r, name, slot: ix.slots[r], count: c });
  }
  const pre = (o) => (!q || o.name.startsWith(q) || o.name.split(" ").some((w) => w.startsWith(q)) ? 0 : 1);
  return out.sort((a, b) => ix.slotOrder.indexOf(a.slot) - ix.slotOrder.indexOf(b.slot) || pre(a) - pre(b) || b.count - a.count || a.row - b.row);
}

// Typed text may hold several words, "cat ginger tongue out" or "cat, ginger": while the whole text matches no
// offered tag, take the longest addable tag name it starts with (followed by a space or comma) as a chip and
// continue with the rest. "golden" followed by "r" stays, since "golden retriever" still matches. Returns the
// rows taken (in order) and the text left over.
export function consume(ix, rows, text) {
  const taken = [], cur = rows.slice();
  let rest = text.replace(/^[\s,]+/, "");
  for (;;) {
    const q = rest.toLowerCase();
    if (!q.trim()) break;
    // a complete tag followed by a space or comma is taken unless a longer tag continues it ("golden " -> wait)
    const m = /^(.*?)[\s,]+$/.exec(q);
    if (m) {
      const r = ix.names.indexOf(m[1]);
      if (r >= 0 && canAdd(ix, cur, r) && !offered(ix, cur, m[1]).some((o) => o.name.startsWith(m[1] + " "))) {
        cur.push(r); taken.push(r); rest = ""; break;
      }
    }
    if (offered(ix, cur, q).length) break;
    let best = -1;
    for (let r = 0; r < ix.T; r++) {
      const n = ix.names[r];
      if (q.length > n.length && q.startsWith(n) && /[\s,]/.test(q[n.length]) && canAdd(ix, cur, r) &&
          (best < 0 || n.length > ix.names[best].length)) best = r;
    }
    if (best < 0) break;
    cur.push(best); taken.push(best);
    rest = rest.slice(ix.names[best].length).replace(/^[\s,]+/, "");
  }
  return { taken, rest };
}

// Class weights as the sampler takes them: length T + 1, 1 at each chosen row; no tags: the null row (T).
export function weights(ix, rows) {
  const w = new Array(ix.T + 1).fill(0);
  if (!rows.length) w[ix.T] = 1;
  for (const r of rows) w[r] = 1;
  return w;
}

// ?tagsdemo=1 with the 3-class model: species only. cat 0, dog 1, any other species 2; no species: null (3).
export function demoClass(ix, rows) {
  const sp = rows.find((r) => ix.slots[r] === "species");
  if (sp === undefined) return 3;
  const n = ix.names[sp];
  return n === "cat" ? 0 : n === "dog" ? 1 : 2;
}

// ?tags=a,b,c -> rows, adding in order and dropping any tag that is unknown or not allowed after the ones before it
export function parseTags(ix, s) {
  const rows = [];
  for (const n of (s || "").split(",")) {
    const r = ix.row.get(n.trim().toLowerCase());
    if (r !== undefined && canAdd(ix, rows, r)) rows.push(r);
  }
  return rows;
}
export const formatTags = (ix, rows) => rows.map((r) => ix.names[r]).join(",");
