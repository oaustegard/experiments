// Tensor sources for web/engine.js. Both give the same names, dtypes and values:
//   packSource(url)                 the pack written by tools/make_pack.py (manifest.json + shards)
//   safetensorsSource(bytes, cfg)   the Hugging Face file itself (imodels/ilogs-lm model.safetensors and config.json),
//                                   re-laid out in memory the way make_pack.py lays it out on disk
// Interface: { model, layers, headShards: [{ name, row0, rows }], tensor(name, Ctor) -> Promise<TypedArray>, drop() }.
// tensor() returns a fresh, aligned copy; Ctor is Int32Array for parameters and tables, Uint32Array for packed int8
// matrices (four int8 per word, little-endian) and for the m tables.

export const HF = {
  repo: "imodels/ilogs-lm",
  rev: "99b2285d538279cedc980d7236bd9801c9afc66b",
  sha256: "034f5cc8c83be1b2c9042ca94592b327ad9120c16722a1d963bcc3b032070d3d",
  url: (f) => `https://huggingface.co/${HF.repo}/resolve/${HF.rev}/${f}`,
};

const HEAD_SHARD_ROWS = 65536;   // 64 MiB of 1024-wide int8 rows: under the default 128 MiB storage binding

export async function packSource(packUrl) {
  const get = async (u) => { const r = await fetch(u); if (!r.ok) throw new Error(`fetch ${u}: ${r.status}`); return r; };
  const man = await (await get(new URL("manifest.json", packUrl))).json();
  let shards = {};
  const headShards = Object.keys(man.tensors).filter((k) => /^head\.w\.\d+$/.test(k))
    .map((k) => ({ name: k, row0: man.tensors[k].row0, rows: man.tensors[k].shape[0] }));
  return {
    model: man.model, layers: man.layers, headShards,
    async tensor(name, Ctor = Int32Array) {
      const t = man.tensors[name];
      if (!t) throw new Error(`tensor ${name} not in the pack`);
      shards[t.src] ??= new Uint8Array(await (await get(new URL(t.src, packUrl))).arrayBuffer());
      return new Ctor(shards[t.src].slice(t.offset, t.offset + t.bytes).buffer);
    },
    drop() { shards = {}; },
  };
}

export function safetensorsSource(bytes, cfg) {
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const hlen = Number(dv.getBigUint64(0, true));
  const header = JSON.parse(new TextDecoder().decode(bytes.subarray(8, 8 + hlen)));
  const meta = JSON.parse(header.__metadata__?.ilogs ?? "{}");
  delete header.__metadata__;
  const base = 8 + hlen;
  const raw = (name) => {
    const h = header[name];
    if (!h) throw new Error(`tensor ${name} not in the safetensors file`);
    const [a, b] = h.data_offsets;
    return { dtype: h.dtype, shape: h.shape, bytes: bytes.slice(base + a, base + b) };   // aligned copy
  };
  // any integer dtype -> Int32Array, checking the range
  const ints = (name) => {
    const { dtype, bytes: b } = raw(name);
    let src;
    if (dtype === "I8") src = new Int8Array(b.buffer);
    else if (dtype === "I16") src = new Int16Array(b.buffer);
    else if (dtype === "I32") return new Int32Array(b.buffer);
    else if (dtype === "I64") {
      const s = new BigInt64Array(b.buffer), out = new Int32Array(s.length);
      for (let i = 0; i < s.length; i++) {
        if (s[i] < -2147483648n || s[i] > 2147483647n) throw new Error(`${name}: value outside i32`);
        out[i] = Number(s[i]);
      }
      return out;
    } else throw new Error(`${name}: dtype ${dtype}`);
    return Int32Array.from(src);
  };
  const L = meta.layers;
  if (cfg.num_hidden_layers !== L) throw new Error("layer count differs between config.json and the file's metadata");
  const layers = [];
  for (let l = 0; l < L; l++) {
    const [mq, shq, mk, shk, SH] = ints(`l${l}.qk`);
    layers.push({ mq, shq, mk, shk, SH, n1: [...ints(`l${l}.n1`)], n2: [...ints(`l${l}.n2`)], sa: ints(`l${l}.sa`)[0],
      sd: ints(`l${l}.sd`)[0], static: [...ints(`l${l}.static`)] });
  }
  const hw = header["head.w"].shape;
  const headShards = [];
  for (let r = 0, i = 0; r < hw[0]; r += HEAD_SHARD_ROWS, i++) headShards.push({ name: `head.w.${i}`, row0: r, rows: Math.min(HEAD_SHARD_ROWS, hw[0] - r) });
  const model = {
    name: "ilogs-lm", weights_sha256: HF.sha256, layers: L, hidden: cfg.hidden_size, q_heads: cfg.num_attention_heads,
    kv_heads: Array(L).fill(cfg.num_key_value_heads), head_dim: cfg.head_dim, mlp: cfg.intermediate_size, vocab: meta.vocab,
    emb_log2step: meta.emb_log2step, windows: meta.windows, sinks: meta.window_sinks, head_windows: meta.head_windows,
    d_block: meta.d_block, d_ecap: meta.d_ecap, pairs: { base: meta.pairs.base, n: meta.pairs.n },
    rope_rows: header["rope.cos"].shape[0],
  };
  return {
    model, layers, headShards,
    async tensor(name, Ctor = Int32Array) {
      let m;
      if (name === "rope") {
        const c = new Uint16Array(raw("rope.cos").bytes.buffer), s = new Uint16Array(raw("rope.sin").bytes.buffer);
        const w = new Uint32Array(c.length);
        for (let i = 0; i < c.length; i++) w[i] = (c[i] | (s[i] << 16)) >>> 0;
        return w;
      }
      if ((m = /^head\.w\.(\d+)$/.exec(name))) {
        const sh = headShards[Number(m[1])], h = header["head.w"], row = h.shape[1];
        const a = base + h.data_offsets[0] + sh.row0 * row;
        return new Ctor(bytes.slice(a, a + sh.rows * row).buffer);
      }
      const key = (m = /^L(\d+)\.(.+)$/.exec(name)) ? `l${m[1]}.${m[2]}` : name;
      const r = raw(key);
      if (Ctor === Uint32Array && r.dtype === "I8") return new Uint32Array(r.bytes.buffer);   // packed int8 matrix
      const v = ints(key);
      return Ctor === Int32Array ? v : new Ctor(v.buffer);
    },
    drop() {},
  };
}
