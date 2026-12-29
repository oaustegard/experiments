// CpuFilter over several workers, each with an equal run of the rows. Same interface as webgpu-kit's CrossFilter.
export class CpuPool {
  static async create({ rows, slots = 16, bins = 64, threads = Math.min(8, navigator.hardwareConcurrency || 2) }) {
    const p = new CpuPool(), per = Math.max(8, Math.ceil(rows / threads / 8) * 8);   // a multiple of 8 keeps validity bytes whole
    Object.assign(p, { rows, slots: Math.ceil(slots / 4) * 4, bins, chunks: [], workers: [], waits: new Map(), next: 0, columns: Array(Math.ceil(slots / 4) * 4).fill(null) });
    for (let start = 0; start < rows; start += per) p.chunks.push({ start, n: Math.min(per, rows - start) });
    p.threads = p.chunks.length;
    p.workers = p.chunks.map(() => {
      const w = new Worker(new URL("./cpu-worker.js", import.meta.url), { type: "module" });
      w.onmessage = ({ data }) => { const { ok, no } = p.waits.get(data.id); p.waits.delete(data.id); if (data.error) no(new Error(data.error)); else ok(data.r); };
      w.onerror = (e) => { for (const { no } of p.waits.values()) no(new Error("a counting worker failed: " + (e.message || "it could not start"))); p.waits.clear(); };
      return w;
    });
    await Promise.all(p.chunks.map(({ n }, i) => p._ask(i, "new", [{ rows: n, slots: p.slots, bins }])));
    return p;
  }
  _ask(i, op, args, move = []) { const id = this.next++; return new Promise((ok, no) => { this.waits.set(id, { ok, no }); this.workers[i].postMessage({ id, op, args }, move); }); }
  _all(op, args) { const all = this.workers.map((_, i) => this._ask(i, op, args)); for (const a of all) a.catch((e) => { this.failed ??= e; }); return all; }
  async define(slot, spec) { this.columns[slot] = { type: spec.type }; await Promise.all(this._all("define", [slot, spec])); }
  load(slot, chunk, values, valid = null) {
    const v = new Uint8Array(values.buffer, values.byteOffset, values.byteLength).slice(), m = valid && new Uint8Array(valid.buffer, valid.byteOffset, valid.byteLength).slice();
    this._ask(chunk, "load", [slot, 0, v, m], m ? [v.buffer, m.buffer] : [v.buffer]).catch((e) => { this.failed ??= e; });
  }
  setRange(...a) { this._all("setRange", a); } setBins(...a) { this._all("setBins", a); } clear(...a) { this._all("clear", a); }
  remove(slot) { if (this.columns[slot]) { this.columns[slot] = null; this._all("remove", [slot]); } }
  async count() {
    const parts = await Promise.all(this._all("count", []));
    if (this.failed) throw this.failed;
    const out = parts[0];
    for (const p of parts.slice(1)) { out.selected += p.selected; for (let i = 0; i < out.counts.length; i++) out.counts[i] += p.counts[i]; }
    return out;
  }
  destroy() { for (const w of this.workers) w.terminate(); this.workers = []; }
}
