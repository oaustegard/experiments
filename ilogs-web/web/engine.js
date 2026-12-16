// ilogs-int-v3 forward step on WebGPU (DESIGN.md 4.3 and 4.4): the reference's step_rows(tok, rslot, rpos, cache)
// with the same integers, and the head the codec queries (DESIGN-2.md 5.3). x stays on the GPU. Sized for ilogs-lm
// (hidden 1024, 16 q heads, 8 KV heads, head dim 128, MLP 3072, 128-wide down blocks), checked against the manifest.
//
//   const eng = await Engine.create(gpu, { wgsl: URL of web/wgsl/, source (web/source.js) or pack: URL of the pack, maxRows });
//   const cache = eng.newRCache(slots, S, E);   eng.resetSlots(cache, [slot, ...]);   eng.freeRCache(cache);
//   eng.setVocab(present);                      const h = eng.newHeadState(rows);
//   const [r1, r0] = await eng.step(cache, { tok, slot, pos }, { h, keep, q: [{ mode: 1, key, sel, dl }, { mode: 0, key, sel }] });
//   const [r] = await eng.query(h, [{ mode: 0, key, sel }]);
//   const taps = await eng.stepRows(tok, rslot, rpos, cache, { taps: [[layer, "x_out"], ...] });   (tests)
// Tap names: x_mid, x_out (i32 [R, 1024]), K8, V8 (i8 [R, 8, 128]), cslot (i32 [R]); layer -1 with "x" is the final x.

import { packVocab } from "./codec/vocab.js";

const D = 1024, H = 16, HK = 8, HD = 128, MLP = 3072, NB = MLP / 128;
const STO = GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC | GPUBufferUsage.COPY_DST;
const UNI = GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST;

export class Engine {
  // source: a tensor source from web/source.js (or pack: a pack URL, read with packSource)
  static async create(gpu, { wgsl, source, pack, maxRows = 64, log = () => {} }) {
    const e = new Engine();
    e.gpu = gpu; e.dev = gpu.device; e.maxRows = maxRows; e.log = log;
    const get = async (u) => { const r = await fetch(u); if (!r.ok) throw new Error(`fetch ${u}: ${r.status}`); return r; };
    const src = async (f) => (await get(new URL(f, wgsl))).text();
    source ??= await (await import("./source.js")).packSource(pack);
    const md = source.model;
    e.model = md;
    if (md.hidden !== D || md.q_heads !== H || md.head_dim !== HD || md.mlp !== MLP || md.d_block !== 128 || md.kv_heads.some((k) => k !== HK))
      throw new Error("engine is sized for ilogs-lm; the source's model differs");
    e.L = md.layers;

    // pipelines
    const lib = await src("i64.wgsl"), gemm = await src("gemm.wgsl"), epi = lib + (await src("epi.wgsl"));
    const P = async (code, entry) => gpu.pipeline(code, { entry, label: entry });
    e.pl = {
      embed: await P(await src("embed.wgsl"), "embed"),
      norm8: await P(lib + (await src("norm.wgsl")), "norm8"),
      gemm: await P(gemm, "gemm"),
      blk_sum: await P(lib + gemm + (await src("gemm_sum.wgsl")), "gemm_blk_sum"),
      col_rq: await P(epi, "col_rq"), res_rq: await P(epi, "res_rq"), res_rq64: await P(epi, "res_rq64"),
      qk: await P(lib + (await src("qk.wgsl")), "qk_head"),
      v8: await P(await src("v8.wgsl"), "v8_pack"),
      kv: await P(await src("kv.wgsl"), "kv_write"),
      attn_p: await P(await src("attn_p.wgsl"), "attn_p"),
      attn_pv: await P(await src("attn_pv.wgsl"), "attn_pv"),
      silu: await P(lib + (await src("mlp.wgsl")), "silu_block"),
      hnorm: await P(lib + (await src("head_norm.wgsl")), "head_norm"),
      hgemm: await P(lib + (await src("head_gemm.wgsl")), "head_gemm"),
      hcdf: await P(lib + (await src("head_cdf.wgsl")), "head_cdf"),
    };

    // weights: one buffer per tensor
    const T = (name, Ctor = Int32Array) => source.tensor(name, Ctor);
    const B = (ta, usage = STO, label) => {
      const b = e.dev.createBuffer({ size: Math.max(16, (ta.byteLength + 3) & ~3), usage, label });
      e.dev.queue.writeBuffer(b, 0, ta.buffer, ta.byteOffset, ta.byteLength);
      return b;
    };
    e.B = B;
    const S = (bytes, label) => e.dev.createBuffer({ size: Math.max(16, bytes), usage: STO, label });
    e.rope = B(await T("rope", Uint32Array), STO, "rope");
    e.sig = B(await T("tab.sig"), STO, "sig");
    e.emb = [];
    for (const h of source.headShards) { e.emb.push({ key: h.name, row0: h.row0, rows: h.rows, w: B(await T(h.name, Uint32Array), STO, h.name), m: "head" }); source.drop(); }
    e.emb.push({ key: "pair.in.w", row0: md.pairs.base, rows: md.pairs.n, w: B(await T("pair.in.w", Uint32Array), STO, "pair.in.w"), m: "pair" });
    e.embM = { head: B(await T("head.m")), pair: B(await T("pair.in.m")) };
    // head (cpu.py set_vpack): the columns are a sorted set of ids (setVocab), whose weights come from id-indexed segments:
    // head.w rows for ids < V, zero rows with m = 1 for V .. pbase - 1, pair.out.w for the pairs (iv3.py:105-119 hid_w8)
    {
      const V = md.vocab, pbase = md.pairs.base, Vid = pbase + md.pairs.n;
      const mvId = new Int32Array(Vid).fill(1);
      mvId.set((await T("head.m")).subarray(0, V)); mvId.set(await T("pair.out.m"), pbase);
      const [mh, shh] = await T("head.q");
      // HR logits rows per gemm + cdf round; a multiple of 64 so that rounds bind the query scratch at 256-byte offsets
      const HR = maxRows <= 64 ? 64 : 128, MQ = 1024;
      e.head = {
        V, Vid, pbase, HR, MQ, mvId,
        Gf: B(await T("Gf")), tab: B(await T("tab.exp_cdf")), mv: S(Vid * 4, "head.mv"), cols: S(Vid * 4, "head.cols"),
        hp: B(new Int32Array([mh, shh, 0, 0]), UNI),
        segs: [...e.emb.filter((g) => g.m === "head" && g.row0 < V).map((g) => ({ w: g.w, id0: g.row0, n: Math.min(g.rows, V - g.row0) })),
          { w: S((pbase - V) * D, "head.zero"), id0: V, n: pbase - V },
          { w: B(await T("pair.out.w", Uint32Array)), id0: pbase, n: md.pairs.n }],
        lg: S(HR * Vid * 4, "logits"), ksel: S(maxRows * 4, "head.keep"), gsel: S(MQ * 4, "head.gsel"),
        key: S(MQ * 4), dl: S(MQ * 8), out: S(MQ * 16), epoch: 0, bgc: new Map(), ring: [],
        // head_cdf uniforms per (mode, mixture): [P, mode, 0, mix], rewritten by setVocab
        cp: [0, 1, 2, 3].map(() => B(new Uint32Array(4), UNI)),
      };
      e.setVocab(null);
      source.drop();
    }
    source.drop();

    const uMax = (a) => new Uint32Array(a);
    e.prm = {
      dqkv: B(uMax([maxRows, 4096, 256, 0])), do: B(uMax([maxRows, D, 512, 0])), dgu: B(uMax([maxRows, 2 * MLP, 256, 0])),
      ddown: B(uMax([maxRows, D, MLP / 4, NB])),
      eqkv: B(uMax([maxRows, 4096, 3072, 0])), eo: B(uMax([maxRows, D, D, 0])), egu: B(uMax([maxRows, 2 * MLP, 2 * MLP, 0])),
      edown: B(uMax([maxRows, D, D, 0])), v8: B(uMax([maxRows, 0, 0, 0, 0, HK, 3072, 0])),
    };
    e.layers = [];
    for (let l = 0; l < e.L; l++) {
      const lp = source.layers[l], w = (k, C) => T(`L${l}.${k}`, C);
      if (lp.static[0] !== 1 || lp.static[1] !== 1 || lp.static[2] !== 1) throw new Error(`layer ${l}: dynamic norm or a site not supported`);
      const Gqk = new Int32Array(256); Gqk.set(await w("Gq")); Gqk.set(await w("Gk"), 128);
      const hw = new Map(md.head_windows.filter(([hl]) => hl === l).map(([, j, W]) => [j, W]));
      e.layers.push({
        W: md.windows[l], wj: Array.from({ length: HK }, (_, j) => hw.get(j) ?? md.windows[l] ?? 0), sa: lp.sa,
        qkv: B(await w("qkv.w", Uint32Array)), qkvm: B(await w("qkv.m", Uint32Array)), qkvsh: B(await w("qkv.sh")),
        o: B(await w("o.w", Uint32Array)), om: B(await w("o.m", Uint32Array)), osh: B(await w("o.sh")),
        gu: B(await w("gu.w", Uint32Array)), gum: B(await w("gu.m", Uint32Array)), gush: B(await w("gu.sh")),
        down: B(await w("down.w", Uint32Array)), downm: B(await w("down.m", Uint32Array)), downsh: B(await w("down.sh")),
        G1: B(await w("G1")), G2: B(await w("G2")), Gqk: B(Gqk), ev: B(await w("ev")),
        n1: B(uMax([maxRows, lp.n1[0], lp.n1[1], 0])), n2: B(uMax([maxRows, lp.n2[0], lp.n2[1], 0])),
        qkp: B(new Int32Array([maxRows, H, HK, lp.mq, lp.shq, lp.mk, lp.shk, lp.SH]), UNI),
      });
      source.drop();
      log(`layer ${l} uploaded`);
    }

    // per-step scratch, sized for maxRows
    const R = maxRows;
    e.s = {
      x: S(R * D * 4, "x"), X8: S(R * D, "X8"), ndbg: S(R * 16), acc: S(R * 2 * MLP * 4, "acc"), yq: S(R * 4096 * 4, "yq"),
      Q15: S(R * H * HD * 4), Q8: S(R * H * HD), K8: S(R * HK * HD), V8: S(R * HK * HD), qexp: S(R * H * 8),
      ML: S(R * H * 8), pvacc: S(R * H * HD * 4), o: S(R * H * HD * 4), A8: S(R * H * HD),
      gu: S(R * 2 * MLP * 4, "gu"), D8: S(R * MLP), De: S(R * NB * 4), mh: S(R * MLP * 8), p: S(R * D * 8, "p"),
      rslot: S(R * 4), rpos: S(R * 4), rows: S(R * 8), cslot: S(R * 4),
      sel: e.emb.map(() => S(R * 16)),
    };
    return e;
  }

  // cache for `slots` sequences of up to S positions, E rows per slot and step (DESIGN.md 4.3)
  newRCache(slots, S, E = 1) {
    const sinks = this.model.sinks;
    const c = { slots, S, E, layers: [] };
    let nmax = 0;
    for (let l = 0; l < this.L; l++) {
      const W = this.layers[l].W;
      const ring = W != null && sinks + W + E - 1 < S, Wr = W != null ? W + E - 1 : 0, n = ring ? sinks + Wr : S;
      nmax = Math.max(nmax, n);
      const kv = this.dev.createBuffer({ size: slots * HK * n * HD, usage: STO });
      const vv = this.dev.createBuffer({ size: slots * HK * n * HD, usage: STO });
      const kpos = this.B(new Int32Array(slots * n).fill(-1));
      c.layers.push({ n, ring, Wr, K: kv, V: vv, kpos,
        kvp: this.B(new Uint32Array([this.maxRows, n, ring ? 1 : 0, sinks, Wr, HK, 0, 0]), UNI),
        ap: this.B(new Int32Array([n, sinks, W != null ? 1 : 0, 0, ...this.layers[l].wj]), UNI),
        pvp: this.B(new Int32Array([n, this.layers[l].sa, 0, 0]), UNI) });
    }
    c.S8 = this.dev.createBuffer({ size: this.maxRows * H * nmax * 4, usage: STO });
    c.P = this.dev.createBuffer({ size: this.maxRows * H * nmax * 4, usage: STO });
    c.plan = this.#plan(c);
    return c;
  }

  // Free a cache's GPU memory (a decode's cache is hundreds of MB). The cache must not be used after this.
  freeRCache(c) {
    for (const L of c.layers) for (const b of [L.K, L.V, L.kpos, L.kvp, L.ap, L.pvp]) b.destroy();
    c.S8.destroy(); c.P.destroy();
    c.layers = [];
  }

  // The archive's vocabulary (cpu.py:109-125 set_vpack): present Uint8Array [Vid] (ids < pbase + npairs), or null for every
  // real token and every pair (set_full_pack). The head then codes over P = #present packed columns in id order, with
  // Bq = 2^30 - 2P. Returns { P, cols, inv, ok }: cols[j] = id of column j; inv[id] = j and ok[id] = 1 for present ids
  // (index Vid is a sentinel with ok = 0).
  setVocab(present) {
    const h = this.head, q = this.dev.queue;
    const { P, cols: c32, inv, ok } = packVocab(present, h);
    q.writeBuffer(h.cols, 0, c32);
    q.writeBuffer(h.mv, 0, Int32Array.from(c32, (id) => h.mvId[id]));
    const lb = (x) => { let a = 0, b = P; while (a < b) { const m = (a + b) >> 1; if (c32[m] < x) a = m + 1; else b = m; } return a; };
    for (const g of h.gpass ?? []) g.gp.destroy();
    h.gpass = h.segs.map((sg) => { const j0 = lb(sg.id0), j1 = lb(sg.id0 + sg.n); return { sg, j0, nj: j1 - j0 }; }).filter((g) => g.nj > 0);
    for (const g of h.gpass) g.gp = this.gpu.buffer(new Uint32Array([g.j0, g.nj, P, g.sg.id0]), { usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    for (let m = 0; m < 4; m++) q.writeBuffer(h.cp[m], 0, new Uint32Array([P, m & 1, 0, m >> 1]));
    Object.assign(h, { P, colsCpu: c32, inv, ok });
    h.epoch++;
    return { P, cols: c32, inv, ok };
  }

  // Head input of up to `rows` rows (X8 i8 [rows, 1024], row scales i32 [rows, 4]): what one slot group keeps between
  // the submit of a step and its query (DESIGN-2.md 5.2). rows <= maxRows.
  newHeadState(rows) {
    if (rows < 1 || rows > this.maxRows) throw new Error(`head state rows ${rows} outside 1 .. ${this.maxRows}`);
    const S = (b, label) => this.dev.createBuffer({ size: Math.max(16, b), usage: STO, label });
    return { rows, X8: S(rows * D, "h.X8"), hrow: S(rows * 16, "h.hrow"), n: 0, bgn: null, bgg: [], epoch: -1 };
  }

  freeHeadState(h) { h.X8.destroy(); h.hrow.destroy(); }

  // One forward step of the rows { tok, slot, pos } (Int32Array-like, R <= maxRows) in cache c, then the head norm of the
  // rows listed in keep (into h rows 0 .. keep.length - 1), then the queries q. One command buffer, submitted before
  // this returns. Returns null without q, else a promise of one Int32Array [n, 3] per part of q (see query).
  step(c, { tok, slot, pos }, { h, keep = [], q = null } = {}) {
    const R = tok.length;
    if (R > this.maxRows) throw new Error(`R = ${R} > maxRows ${this.maxRows}`);
    if (keep.length > h.rows) throw new Error(`keep ${keep.length} > head state rows ${h.rows}`);
    return this.#sync("step", () => {
      const enc = this.dev.createCommandEncoder();
      this.#encodeRows(enc, tok, slot, pos, c);
      if (keep.length) this.#encodeNorm(enc, h, keep, R);
      const fin = q?.length ? this.#encodeHead(enc, h, q) : null;
      this.dev.queue.submit([enc.finish()]);
      return fin && fin();
    });
  }

  // Head queries on the rows of h (cpu.py head_cdf_np). Each part { mode, key, sel, dl }:
  //   key Int32Array [n]: token ids (mode 1) or b* (mode 0); sel [n]: row of h per query (default 0 .. n - 1);
  //   dl [n, 2]: n-gram draft (packed column or -1, weight L), or absent for the plain CDF.
  // Resolves to one Int32Array [n, 3] per part: (symbol id, cdf(s), cdf(s + 1)); a mode-1 key outside the archive's
  // vocabulary gets cdf(s + 1) = cdf(s) (cpu.py:333).
  query(h, q) {
    return this.#sync("query", () => {
      const enc = this.dev.createCommandEncoder();
      const fin = this.#encodeHead(enc, h, q);
      this.dev.queue.submit([enc.finish()]);
      return fin();
    });
  }

  // The old interface, for the unit tests and the self-test: fresh = true runs the head norm of rows 0 .. R - 1 of the
  // current x (R <= head.HR); then one query part over those rows (rows: the row of each query, default 0 .. n - 1).
  async headCdf(key, mode, { fresh = false, R = 0, rows = null, dl = null } = {}) {
    const H = this.head;
    H.h0 ??= this.newHeadState(Math.min(H.HR, this.maxRows));
    if (fresh && (R < 1 || R > H.h0.rows)) throw new Error(`head rows ${R} outside 1 .. ${H.h0.rows}`);
    if (!fresh && !H.h0.n) throw new Error("headCdf: no head rows yet (call with fresh: true)");
    const [r] = await this.#sync("headCdf", () => {
      const enc = this.dev.createCommandEncoder();
      if (fresh) this.#encodeNorm(enc, H.h0, Array.from({ length: R }, (_, i) => i), R);
      const fin = this.#encodeHead(enc, H.h0, [{ mode, key, sel: rows, dl }]);
      this.dev.queue.submit([enc.finish()]);
      return fin();
    });
    return r;
  }

  // Encode and submit without awaiting in between, inside error scopes, so that steps of different slot groups can
  // interleave: errors land in gpu.errors when the scopes resolve.
  #sync(label, fn) {
    const d = this.dev;
    for (const f of ["validation", "out-of-memory", "internal"]) d.pushErrorScope(f);
    let r, thrown = null;
    try { r = fn(); } catch (e) { thrown = e; }
    for (let i = 0; i < 3; i++) d.popErrorScope().then((e) => { if (e) this.gpu.fail(label, e.message); });
    if (thrown) throw thrown;
    return r;
  }

  #bg(p, bufs) {
    return this.dev.createBindGroup({ layout: p.getBindGroupLayout(0),
      entries: bufs.map((b, i) => ({ binding: i, resource: b.buffer ? b : { buffer: b } })) });
  }

  // head_norm of rows keep of x (the last R rows written) into h
  #encodeNorm(enc, h, keep, R) {
    const H = this.head;
    if (keep.some((r) => r < 0 || r >= R)) throw new Error(`keep rows must lie in 0 .. ${R - 1}`);
    this.dev.queue.writeBuffer(H.ksel, 0, Uint32Array.from(keep));
    h.bgn ??= this.#bg(this.pl.hnorm, [this.s.x, H.Gf, h.X8, h.hrow, H.hp, H.ksel]);
    const pass = enc.beginComputePass();
    pass.setPipeline(this.pl.hnorm); pass.setBindGroup(0, h.bgn); pass.dispatchWorkgroups(keep.length);
    pass.end();
    h.n = keep.length;
  }

  // Query parts as rounds of head_gemm + head_cdf over at most HR logits rows each, every part starting at a round
  // boundary of the query scratch; then a copy of the results to a staging buffer. Returns the function that maps it.
  #encodeHead(enc, h, parts) {
    const H = this.head, q = this.dev.queue, RQ = H.HR, pl = this.pl;
    const { P, colsCpu, inv, ok } = H;
    const col = (id) => { const i = Math.min(Math.max(id, 0), H.Vid); return ok[i] ? inv[i] : -1; };
    if (h.epoch !== H.epoch) { h.bgg = []; h.epoch = H.epoch; }
    const segs = [];
    let base = 0, total = 0;
    for (const p of parts) {
      const n = p.key.length;
      if (base + n > H.MQ) throw new Error(`head queries exceed ${H.MQ}`);
      const sel = p.sel ? Uint32Array.from(p.sel) : Uint32Array.from({ length: n }, (_, i) => i);
      if (sel.length !== n || sel.some((r) => r >= h.n)) throw new Error(`query rows must lie in 0 .. ${h.n - 1}`);
      if (n) {
        q.writeBuffer(H.key, base * 4, Int32Array.from(p.key, (k) => (p.mode === 1 ? Math.max(col(k), 0) : k)));
        q.writeBuffer(H.gsel, base * 4, sel);
        if (p.dl) q.writeBuffer(H.dl, base * 8, Int32Array.from(p.dl));
      }
      segs.push({ p, n, base, at: total });
      base += Math.ceil(n / RQ) * RQ; total += n;
    }
    const pass = enc.beginComputePass();
    for (const sg of segs) {
      const m = (sg.p.mode === 1 ? 1 : 0) | (sg.p.dl ? 2 : 0);
      for (let a = 0; a < sg.n; a += RQ) {
        const k = (sg.base + a) / RQ, rr = Math.min(RQ, sg.n - a);
        h.bgg[k] ??= H.gpass.map((g) => this.#bg(pl.hgemm, [h.X8, g.sg.w, H.mv, h.hrow, H.lg, g.gp, H.cols,
          { buffer: H.gsel, offset: k * RQ * 4, size: RQ * 4 }]));
        pass.setPipeline(pl.hgemm);
        H.gpass.forEach((g, i) => { pass.setBindGroup(0, h.bgg[k][i]); pass.dispatchWorkgroups(Math.ceil(g.nj / 64), rr); });
        const kc = `${k}/${m}`;
        if (!H.bgc.has(kc)) H.bgc.set(kc, this.#bg(pl.hcdf, [H.lg, H.tab, { buffer: H.key, offset: k * RQ * 4, size: RQ * 4 }, H.gsel,
          { buffer: H.dl, offset: k * RQ * 8, size: RQ * 8 }, { buffer: H.out, offset: k * RQ * 16, size: RQ * 16 }, H.cp[m]]));
        pass.setPipeline(pl.hcdf); pass.setBindGroup(0, H.bgc.get(kc)); pass.dispatchWorkgroups(rr);
      }
    }
    pass.end();
    const st = H.ring.pop() ?? this.dev.createBuffer({ size: H.MQ * 16, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST, label: "head.stage" });
    for (const sg of segs) if (sg.n) enc.copyBufferToBuffer(H.out, sg.base * 16, st, sg.at * 16, sg.n * 16);
    return async () => {
      let o;
      try {
        await st.mapAsync(GPUMapMode.READ, 0, Math.max(16, total * 16));
        o = new Int32Array(st.getMappedRange(0, Math.max(16, total * 16)).slice(0));
        st.unmap();
        H.ring.push(st);
      } catch (e) { st.destroy(); throw e; }
      return segs.map((sg) => {
        const r = new Int32Array(sg.n * 3);
        for (let i = 0; i < sg.n; i++) {
          const w = (sg.at + i) * 4, k = sg.p.key[i];
          r[i * 3] = sg.p.mode === 1 ? k : colsCpu[Math.min(o[w], P - 1)];
          r[i * 3 + 1] = o[w + 1];
          r[i * 3 + 2] = sg.p.mode === 1 && col(k) < 0 ? o[w + 1] : o[w + 2];
        }
        return r;
      });
    };
  }

  resetSlots(c, slots) {
    for (const L of c.layers) for (const s of slots) this.dev.queue.writeBuffer(L.kpos, s * L.n * 4, new Int32Array(L.n).fill(-1));
  }

  // bind groups of every pass, per layer; dispatch sizes are functions of R
  #plan(c) {
    const s = this.s, pl = this.pl, prm = this.prm;
    const bg = (p, bufs) => this.dev.createBindGroup({ layout: p.getBindGroupLayout(0), entries: bufs.map((b, i) => ({ binding: i, resource: { buffer: b } })) });
    const x64 = (N) => (R) => [Math.ceil(N / 64), R];
    return this.layers.map((w, l) => {
      const C = c.layers[l];
      return [
        ["norm1", pl.norm8, bg(pl.norm8, [s.x, w.G1, s.X8, s.ndbg, w.n1]), (R) => [R]],
        ["qkv", pl.gemm, bg(pl.gemm, [s.X8, w.qkv, s.acc, prm.dqkv]), x64(4096)],
        ["qkv_rq", pl.col_rq, bg(pl.col_rq, [s.acc, w.qkvm, w.qkvsh, s.yq, prm.eqkv]), x64(4096)],
        ["qk", pl.qk, bg(pl.qk, [s.yq, w.Gqk, this.rope, s.rpos, s.Q15, s.Q8, s.K8, s.qexp, w.qkp]), (R) => [R, H + HK]],
        ["v8", pl.v8, bg(pl.v8, [s.yq, s.V8, prm.v8]), (R) => [R]],
        ["kv", pl.kv, bg(pl.kv, [s.K8, s.V8, s.rslot, s.rpos, C.K, C.V, C.kpos, s.cslot, C.kvp]), (R) => [R]],
        ["attn_p", pl.attn_p, bg(pl.attn_p, [s.Q8, C.K, C.kpos, s.rows, s.qexp, c.S8, c.P, s.ML, C.ap]), (R) => [R, H]],
        ["attn_pv", pl.attn_pv, bg(pl.attn_pv, [c.P, C.V, s.rows, s.ML, w.ev, s.pvacc, s.o, s.A8, C.pvp]), (R) => [R, H]],
        ["o", pl.gemm, bg(pl.gemm, [s.A8, w.o, s.acc, prm.do]), x64(D)],
        ["o_res", pl.res_rq, bg(pl.res_rq, [s.acc, w.om, w.osh, s.x, prm.eo]), x64(D)],
        ["x_mid"],
        ["norm2", pl.norm8, bg(pl.norm8, [s.x, w.G2, s.X8, s.ndbg, w.n2]), (R) => [R]],
        ["gu", pl.gemm, bg(pl.gemm, [s.X8, w.gu, s.acc, prm.dgu]), x64(2 * MLP)],
        ["gu_rq", pl.col_rq, bg(pl.col_rq, [s.acc, w.gum, w.gush, s.gu, prm.egu]), x64(2 * MLP)],
        ["silu", pl.silu, bg(pl.silu, [s.gu, this.sig, s.D8, s.De, s.mh]), (R) => [R, NB]],
        ["down", pl.blk_sum, bg(pl.blk_sum, [s.D8, w.down, s.p, prm.ddown, s.De]), x64(D)],
        ["down_res", pl.res_rq64, bg(pl.res_rq64, [s.p, w.downm, w.downsh, s.x, prm.edown]), x64(D)],
      ];
    });
  }

  // The embedding and the 13 layers of rows (tok, rslot, rpos) into x; tap(l, name) is called where a tap may be copied
  // out, with the pass ended (it returns true when it encoded something, and a new pass begins).
  #encodeRows(enc, tok, rslot, rpos, c, tap = null) {
    const R = tok.length, s = this.s, q = this.dev.queue;
    q.writeBuffer(s.rslot, 0, Int32Array.from(rslot));
    q.writeBuffer(s.rpos, 0, Int32Array.from(rpos));
    q.writeBuffer(s.rows, 0, Int32Array.from({ length: 2 * R }, (_, i) => (i & 1 ? rpos[i >> 1] : rslot[i >> 1])));
    const groups = this.emb.map(() => []);
    for (let r = 0; r < R; r++) {
      const t = tok[r], gi = this.emb.findIndex((g) => t >= g.row0 && t < g.row0 + g.rows);
      if (gi < 0) throw new Error(`token ${t} has no embedding row`);
      const g = this.emb[gi];
      groups[gi].push(t - g.row0, g.m === "pair" ? t - g.row0 : t, r, 0);
    }
    let pass = enc.beginComputePass();
    const cut = (l, ...names) => {
      if (!tap || !names.some((n) => tap.want(l, n))) return;
      pass.end(); for (const n of names) tap.copy(l, n); pass = enc.beginComputePass();
    };
    groups.forEach((sel, gi) => {
      if (!sel.length) return;
      const g = this.emb[gi];
      q.writeBuffer(s.sel[gi], 0, new Uint32Array(sel));
      pass.setPipeline(this.pl.embed);
      pass.setBindGroup(0, (g.bg ??= this.#bg(this.pl.embed, [g.w, this.embM[g.m], s.sel[gi], s.x])));
      pass.dispatchWorkgroups(sel.length / 4);
    });
    for (let l = 0; l < this.L; l++) {
      for (const [name, p, b, dims] of c.plan[l]) {
        if (name === "x_mid") { cut(l, "x_mid"); continue; }
        pass.setPipeline(p); pass.setBindGroup(0, b); pass.dispatchWorkgroups(...dims(R));
        if (name === "kv") cut(l, "K8", "V8", "cslot");
      }
      cut(l, "x_out");
    }
    pass.end();
  }

  // tok, rslot, rpos: Int32Array [R]. Returns { tapName: TypedArray } for the requested taps; without taps it resolves
  // at submit (later queue work is ordered after it).
  async stepRows(tok, rslot, rpos, c, { taps = [] } = {}) {
    const R = tok.length, s = this.s;
    if (R > this.maxRows) throw new Error(`R = ${R} > maxRows ${this.maxRows}`);
    const want = new Set(taps.map(([l, name]) => `${l}/${name}`));
    const tapSrc = { x_mid: [s.x, R * D * 4, Int32Array], x_out: [s.x, R * D * 4, Int32Array], x: [s.x, R * D * 4, Int32Array],
      K8: [s.K8, R * HK * HD, Int8Array], V8: [s.V8, R * HK * HD, Int8Array], cslot: [s.cslot, R * 4, Int32Array] };
    const outs = [];
    const enc = this.dev.createCommandEncoder();
    const tap = {
      want: (l, name) => want.has(`${l}/${name}`),
      copy: (l, name) => {
        if (!want.has(`${l}/${name}`)) return;
        const [buf, bytes, Ctor] = tapSrc[name];
        const st = this.dev.createBuffer({ size: bytes, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST });
        enc.copyBufferToBuffer(buf, 0, st, 0, bytes);
        outs.push([`${l}/${name}`, st, Ctor]);
      },
    };
    this.#sync("stepRows", () => {
      this.#encodeRows(enc, tok, rslot, rpos, c, tap);
      tap.copy(-1, "x");
      this.dev.queue.submit([enc.finish()]);
    });
    const res = {};
    await Promise.all(outs.map(async ([k, st, Ctor]) => {
      await st.mapAsync(GPUMapMode.READ);
      res[k] = new Ctor(st.getMappedRange().slice(0));
      st.unmap(); st.destroy();
    }));
    return res;
  }
}
