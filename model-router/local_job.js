// GPU Bridge job: letter readout of a Qwen3.5 ONNX build on WebGPU. One forward pass per turn, nothing generated.
// inputs: ids (u32, tails joined), off (u32), meta {variants: {name: {prefix, letters}}}, model, dtype, version, limit, only, feat
// returns lp_<variant> (f32, n x 4 log-probabilities of the letters in rating order) and ms_<variant>. With feat (token ids),
// also h_<variant> (f32, n x feat.length): the logits of those tokens, a fixed linear view of the last hidden state.
const { ids, off, meta, model: repo, dtype = "q4f16", version = "4.3.2", limit, only, device = "webgpu", crossCheck = 3, feat } = ctx.inputs;
const tf = ctx.tf ?? await ctx.importModule(`https://cdn.jsdelivr.net/npm/@huggingface/transformers@${version}`);
const { Qwen3_5ForCausalLM, Tensor } = tf;
const key = `lm:${repo}:${dtype}`;
let t0 = performance.now(), M = ctx.cache.get(key);
if (!M) {
  M = await Qwen3_5ForCausalLM.from_pretrained(repo, { device, dtype,
    progress_callback: (p) => { if (p.status === "progress" && p.total > 1e6) ctx.progress(0.3 * p.loaded / p.total, "download " + p.file); } });
  ctx.cache.set(key, M);
}
const loadMs = performance.now() - t0, n = Math.min(limit ?? Infinity, off.length - 1);
const big = (a) => new Tensor("int64", BigInt64Array.from(a, BigInt), [1, a.length]);
const ones = (k) => new Tensor("int64", new BigInt64Array(k).fill(1n), [1, k]);
const pos = (from, k) => new Tensor("int64", BigInt64Array.from({ length: 3 * k }, (_, i) => BigInt(from + (i % k))), [3, 1, k]);
const pastOf = (out) => Object.fromEntries(Object.entries(out).filter(([k]) => k.startsWith("present"))
  .map(([k, v]) => [k.replace("present_conv", "past_conv").replace("present_recurrent", "past_recurrent").replace("present.", "past_key_values."), v]));
const run = async (toks, past, seen) => {
  const o = await M.forward({ input_ids: big(toks), attention_mask: ones(seen + toks.length), position_ids: pos(seen, toks.length),
    num_logits_to_keep: new Tensor("int64", [1n], []), past_key_values: past });
  const d = o.logits, z = d.data ?? await d.getData();
  return { o, z: z.slice(z.length - d.dims.at(-1)) };
};
const free = (o, keep) => { for (const v of Object.values(o)) if (v?.dispose && v !== keep) v.dispose(); };
const lse = (z) => { let m = -Infinity; for (const x of z) if (x > m) m = x; let s = 0; for (const x of z) s += Math.exp(x - m); return m + Math.log(s); };
const names = only ?? Object.keys(meta.variants), ret = { repo, dtype, version, n, loadMs, check: {}, prefixMs: {} };
let done = 0;
for (const v of names) {
  const { prefix, letters } = meta.variants[v], lp = new Float32Array(n * 4), ms = new Float32Array(n), h = feat && new Float32Array(n * feat.length);
  t0 = performance.now();
  const P = await run(prefix, null, 0);
  ret.prefixMs[v] = performance.now() - t0;
  const past = pastOf(P.o);
  for (let i = 0; i < n; i++) {
    const tail = ids.slice(off[i], off[i + 1]);
    t0 = performance.now();
    const { o, z } = await run(tail, past, prefix.length);
    ms[i] = performance.now() - t0;
    const s = lse(z);
    letters.forEach((l, j) => { lp[i * 4 + j] = z[l] - s; });
    feat?.forEach((t, j) => { h[i * feat.length + j] = z[t]; });
    free(o);
    if (i < crossCheck) {   // the reused prefix must read the same as the whole prompt at once
      const w = await run([...prefix, ...tail], null, 0), sw = lse(w.z);
      (ret.check[v] ??= []).push(Math.max(...letters.map((l, j) => Math.abs(w.z[l] - sw - lp[i * 4 + j]))));
      free(w.o);
    }
    if (++done % 20 === 0) ctx.progress(0.3 + 0.7 * done / (names.length * n), v);
  }
  free(P.o);
  if (h) ret["h_" + v] = h;
  ret["lp_" + v] = lp; ret["ms_" + v] = ms;
}
return ret;
