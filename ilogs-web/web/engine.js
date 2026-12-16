// ilogs-int-v3 forward step on WebGPU (DESIGN.md 4.3 and 4.4): the reference's step_rows(tok, rslot, rpos, cache)
// with the same integers. One command encoder and one submit per step; x stays on the GPU. Sized for ilogs-lm
// (hidden 1024, 16 q heads, 8 KV heads, head dim 128, MLP 3072, 128-wide down blocks), checked against the manifest.
//
//   const eng = await Engine.create(gpu, { wgsl: URL of web/wgsl/, pack: URL of the pack dir, maxRows });
//   const cache = eng.newRCache(slots, S, E);   eng.resetSlots(cache, [slot, ...]);
//   const taps = await eng.stepRows(tok, rslot, rpos, cache, { taps: [[layer, "x_out"], ...] });
// Tap names: x_mid, x_out (i32 [R, 1024]), K8, V8 (i8 [R, 8, 128]), cslot (i32 [R]); layer -1 with "x" is the final x.

const D = 1024, H = 16, HK = 8, HD = 128, MLP = 3072, NB = MLP / 128;
const STO = GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC | GPUBufferUsage.COPY_DST;
const UNI = GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST;

export class Engine {
  static async create(gpu, { wgsl, pack, maxRows = 64, log = () => {} }) {
    const e = new Engine();
    e.gpu = gpu; e.dev = gpu.device; e.maxRows = maxRows; e.log = log;
    const get = async (u) => { const r = await fetch(u); if (!r.ok) throw new Error(`fetch ${u}: ${r.status}`); return r; };
    const src = async (f) => (await get(new URL(f, wgsl))).text();
    const man = e.man = await (await get(new URL("manifest.json", pack))).json();
    const md = man.model;
    if (md.hidden !== D || md.q_heads !== H || md.head_dim !== HD || md.mlp !== MLP || md.d_block !== 128 || md.kv_heads.some((k) => k !== HK))
      throw new Error("engine is sized for ilogs-lm; manifest model differs");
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
    };

    // weights: one buffer per tensor, shard by shard
    const shardBytes = {};
    const shard = async (s) => (shardBytes[s] ??= new Uint8Array(await (await get(new URL(s, pack))).arrayBuffer()));
    const T = async (name, Ctor = Int32Array) => {
      const t = man.tensors[name];
      if (!t) throw new Error(`tensor ${name} not in manifest`);
      return new Ctor((await shard(t.src)).slice(t.offset, t.offset + t.bytes).buffer);
    };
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
    for (const k of Object.keys(man.tensors)) {
      const m = /^head\.w\.(\d+)$/.exec(k);
      if (m) e.emb.push({ key: k, row0: man.tensors[k].row0, rows: man.tensors[k].shape[0], w: B(await T(k, Uint32Array), STO, k), m: "head" });
      delete shardBytes[man.tensors[k].src];
    }
    e.emb.push({ key: "pair.in.w", row0: md.pairs.base, rows: md.pairs.n, w: B(await T("pair.in.w", Uint32Array), STO, "pair.in.w"), m: "pair" });
    e.embM = { head: B(await T("head.m")), pair: B(await T("pair.in.m")) };
    for (const k in shardBytes) delete shardBytes[k];

    const uMax = (a) => new Uint32Array(a);
    e.prm = {
      dqkv: B(uMax([maxRows, 4096, 256, 0])), do: B(uMax([maxRows, D, 512, 0])), dgu: B(uMax([maxRows, 2 * MLP, 256, 0])),
      ddown: B(uMax([maxRows, D, MLP / 4, NB])),
      eqkv: B(uMax([maxRows, 4096, 3072, 0])), eo: B(uMax([maxRows, D, D, 0])), egu: B(uMax([maxRows, 2 * MLP, 2 * MLP, 0])),
      edown: B(uMax([maxRows, D, D, 0])), v8: B(uMax([maxRows, 0, 0, 0, 0, HK, 3072, 0])),
    };
    e.layers = [];
    for (let l = 0; l < e.L; l++) {
      const lp = man.layers[l], w = (k, C) => T(`L${l}.${k}`, C);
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
      for (const k in shardBytes) delete shardBytes[k];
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
    const sinks = this.man.model.sinks;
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

  // tok, rslot, rpos: Int32Array [R]. Returns { tapName: TypedArray } for the requested taps.
  async stepRows(tok, rslot, rpos, c, { taps = [] } = {}) {
    const R = tok.length, s = this.s, q = this.dev.queue;
    if (R > this.maxRows) throw new Error(`R = ${R} > maxRows ${this.maxRows}`);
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
    const want = new Map();
    for (const [l, name] of taps) want.set(`${l}/${name}`, [l, name]);
    const tapSrc = { x_mid: [s.x, R * D * 4, Int32Array], x_out: [s.x, R * D * 4, Int32Array], x: [s.x, R * D * 4, Int32Array],
      K8: [s.K8, R * HK * HD, Int8Array], V8: [s.V8, R * HK * HD, Int8Array], cslot: [s.cslot, R * 4, Int32Array] };
    const outs = [];
    const enc = this.dev.createCommandEncoder();
    const tap = (l, name) => {
      if (!want.has(`${l}/${name}`)) return;
      const [buf, bytes, Ctor] = tapSrc[name];
      const st = this.dev.createBuffer({ size: bytes, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST });
      enc.copyBufferToBuffer(buf, 0, st, 0, bytes);
      outs.push([`${l}/${name}`, st, Ctor]);
    };
    return this.gpu.scoped("stepRows", async () => {
      let pass = enc.beginComputePass();
      groups.forEach((sel, gi) => {
        if (!sel.length) return;
        const g = this.emb[gi];
        q.writeBuffer(s.sel[gi], 0, new Uint32Array(sel));
        pass.setPipeline(this.pl.embed);
        pass.setBindGroup(0, (g.bg ??= this.dev.createBindGroup({ layout: this.pl.embed.getBindGroupLayout(0),
          entries: [g.w, this.embM[g.m], s.sel[gi], s.x].map((b, i) => ({ binding: i, resource: { buffer: b } })) })));
        pass.dispatchWorkgroups(sel.length / 4);
      });
      for (let l = 0; l < this.L; l++) {
        for (const [name, p, b, dims] of c.plan[l]) {
          if (name === "x_mid") {
            if (want.has(`${l}/x_mid`)) { pass.end(); tap(l, "x_mid"); pass = enc.beginComputePass(); }
            continue;
          }
          pass.setPipeline(p); pass.setBindGroup(0, b); pass.dispatchWorkgroups(...dims(R));
          if (name === "kv" && (want.has(`${l}/K8`) || want.has(`${l}/V8`) || want.has(`${l}/cslot`))) {
            pass.end(); tap(l, "K8"); tap(l, "V8"); tap(l, "cslot"); pass = enc.beginComputePass();
          }
        }
        if (want.has(`${l}/x_out`)) { pass.end(); tap(l, "x_out"); pass = enc.beginComputePass(); }
      }
      pass.end();
      tap(-1, "x");
      q.submit([enc.finish()]);
      const res = {};
      await Promise.all(outs.map(async ([k, st, Ctor]) => {
        await st.mapAsync(GPUMapMode.READ);
        res[k] = new Ctor(st.getMappedRange().slice(0));
        st.unmap(); st.destroy();
      }));
      if (!outs.length) await q.onSubmittedWorkDone();
      return res;
    });
  }
}
