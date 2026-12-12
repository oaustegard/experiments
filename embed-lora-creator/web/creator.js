// Embedding adapter creator core: the model package, chunking, training pairs, the training loop,
// evaluation and exports. No DOM here; index.html drives it and run/check.mjs tests it in headless Chromium.
//
// A corpus is chunks [{ id, text, meta }] from kb-packer's chunker. Training pairs come from two places:
//   cloze    one sentence of a chunk is the query and the chunk without that sentence is the passage
//            (inverse cloze). Needs nothing but the files. A batch is one random chunk and its nearest
//            neighbours in the base model's vectors, so the in-batch negatives are look-alikes.
//   queries  imported { query, id } pairs: a question someone would type and the chunk that answers it.
// The adapter is a rank-r LoRA (web/trainer.js); the model's 256 -> 768 head stays frozen.

import { collectChunks, zipStore } from "../../kb-packer-web/vendor/lexkb-web.mjs";
import { EmbedLoraTrainer, initAdapter } from "./trainer.js";
import { packAdapter, sha256Hex } from "./adapter.js";

export const MODEL_BASE = "https://austegard.com/bsky/embedders/models/ettin/";
export const MODEL_NAME = "e17c-t4-w8L63";
export const TOKENIZERS = "https://cdn.jsdelivr.net/npm/@huggingface/tokenizers@0.2.0/dist/tokenizers.mjs";
export const MAX_TOKENS = 128;
export const DEFAULT_EXTS = ["txt", "md", "html", "htm", "rst", "org", "csv"];

export function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const shuffle = (a, rand) => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };

// The model package: manifest, weights, tokenizer. base is a directory URL holding manifest.json,
// meta.json, tokenizer.json and model.onnx. onProgress(loadedBytes, totalBytes) follows the weights.
export async function loadModel(base = MODEL_BASE, { tokenizers = TOKENIZERS, onProgress = null } = {}) {
  base = new URL(base.endsWith("/") ? base : base + "/", location.href);
  const get = async (f) => { const r = await fetch(new URL(f, base)); if (!r.ok) throw new Error(`${f}: HTTP ${r.status}`); return r; };
  const weightsP = (async () => {
    const r = await get("model.onnx"), total = Number(r.headers.get("content-length")) || 0;
    if (!r.body || !onProgress) return new Uint8Array(await r.arrayBuffer());
    const parts = [];
    let n = 0;
    for (const rd = r.body.getReader(); ;) {
      const { done, value } = await rd.read();
      if (done) break;
      parts.push(value); n += value.length;
      onProgress(n, total);
    }
    const out = new Uint8Array(n);
    let o = 0;
    for (const p of parts) { out.set(p, o); o += p.length; }
    return out;
  })();
  const [manifestText, metaText, tokenizerText, weights, { Tokenizer }] = await Promise.all([
    get("manifest.json").then((r) => r.text()), get("meta.json").then((r) => r.text()), get("tokenizer.json").then((r) => r.text()),
    weightsP, import(tokenizers)]);
  const manifest = JSON.parse(manifestText), meta = JSON.parse(metaText);
  const tok = new Tokenizer(JSON.parse(tokenizerText), {});
  const queryPrompt = meta.prompts?.query ?? "";
  // Same truncation as the Python side: the first 127 ids and the closing special token.
  const encode = (text, prompt = "") => {
    const ids = tok.encode(prompt + text).ids;
    return ids.length > MAX_TOKENS ? ids.slice(0, MAX_TOKENS - 1).concat(ids[ids.length - 1]) : ids;
  };
  return { name: MODEL_NAME, manifest, meta, weights, queryPrompt, encode, sha256: await sha256Hex(weights),
    files: { "manifest.json": manifestText, "meta.json": metaText, "tokenizer.json": tokenizerText } };
}

// ---- corpus -------------------------------------------------------------------------------------

const SENT = /(?<=[.!?])\s+/;
export const sentences = (text) => text.split(SENT).map((s) => s.trim()).filter(Boolean);

// kb-packer's chunker packs paragraphs up to targetChars; a paragraph longer than that stays whole. The
// embedder reads 128 tokens, so those are cut again at sentence ends.
function splitLong(text, target) {
  if (text.length <= target * 1.3) return [text];
  const out = [];
  let buf = "";
  for (const s of sentences(text.replace(/\s*\n\s*/g, " "))) {
    if (buf && buf.length + 1 + s.length > target) { out.push(buf); buf = s; } else buf = buf ? buf + " " + s : s;
  }
  if (buf) out.push(buf);
  return out;
}

// files: [{ name, text }]. Returns chunks [{ id, text, meta }], ids unique.
export function makeChunks(files, { exts = DEFAULT_EXTS, targetChars = 480, minChars = 40 } = {}) {
  const out = [];
  for (const c of collectChunks(files, new Set(exts), targetChars, minChars)) {
    const parts = splitLong(c.text, targetChars).filter((p) => p.length >= minChars);
    parts.forEach((text, j) => out.push({ id: parts.length > 1 ? `${c.id}.${j}` : c.id, text, meta: c.meta }));
  }
  return out;
}

// (sentence, the text without it), or null when the text has no usable sentence.
export function clozePair(text, rand) {
  const sents = sentences(text);
  const cand = [];
  sents.forEach((s, i) => { const w = s.split(/\s+/).length; if (w >= 6 && w <= 60) cand.push(i); });
  if (sents.length < 3 || !cand.length) return null;
  const i = cand[Math.floor(rand() * cand.length)];
  return [sents[i], sents.filter((_, j) => j !== i).join(" ")];
}

// Imported queries: JSON lines or a JSON array of { query, id } (or { query, text } matching a chunk's
// text exactly). Returns { pairs: [{ query, doc (chunk index) }], skipped }.
export function parseQueries(text, chunks) {
  const t = text.trim();
  const rows = t.startsWith("[") ? JSON.parse(t) : t.split("\n").filter((l) => l.trim()).map((l) => JSON.parse(l));
  const byId = new Map(chunks.map((c, i) => [c.id, i])), byText = new Map(chunks.map((c, i) => [c.text, i]));
  const pairs = [];
  let skipped = 0;
  for (const r of rows) {
    const doc = byId.get(r.id) ?? byText.get(r.text);
    if (typeof r.query !== "string" || !r.query.trim() || doc === undefined) { skipped++; continue; }
    pairs.push({ query: r.query.trim(), doc });
  }
  return { pairs, skipped };
}

// ---- ranking ------------------------------------------------------------------------------------

// For each query row of Q [nq, dim], the rank (0-based) of its gold document among D [nd, dim], where
// override.get(qi) (optional) replaces the gold document's vector for that query alone.
export function ranks(Q, D, gold, dim, override = null) {
  const nq = gold.length, nd = D.length / dim, out = new Int32Array(nq);
  for (let i = 0; i < nq; i++) {
    const q = Q.subarray(i * dim, (i + 1) * dim), g = gold[i];
    const gv = override?.get(i) ?? D.subarray(g * dim, (g + 1) * dim);
    let gs = 0;
    for (let k = 0; k < dim; k++) gs += q[k] * gv[k];
    let better = 0;
    for (let d = 0; d < nd; d++) {
      if (d === g) continue;
      let s = 0;
      const o = d * dim;
      for (let k = 0; k < dim; k++) s += q[k] * D[o + k];
      if (s > gs) better++;
    }
    out[i] = better;
  }
  return out;
}

export function metrics(rk) {
  const n = rk.length || 1;
  let h1 = 0, h10 = 0, mrr = 0;
  for (const r of rk) { if (r === 0) h1++; if (r < 10) { h10++; mrr += 1 / (r + 1); } }
  return { n: rk.length, "hit@1": h1 / n, "hit@10": h10 / n, "mrr@10": mrr / n };
}

// Top-k document indexes for one query vector.
export function topK(q, D, dim, k) {
  const nd = D.length / dim, sc = new Float32Array(nd);
  for (let d = 0; d < nd; d++) { let s = 0; const o = d * dim; for (let j = 0; j < dim; j++) s += q[j] * D[o + j]; sc[d] = s; }
  return Array.from(sc.keys()).sort((a, b) => sc[b] - sc[a]).slice(0, k).map((i) => ({ doc: i, score: sc[i] }));
}

// ---- the creator --------------------------------------------------------------------------------

export class Creator {
  // opts: { rank, maxPairs (largest P), log }
  static async create(device, model, { rank = 2, maxPairs = 32, log = () => {} } = {}) {
    const c = new Creator();
    c.model = model; c.rank = rank; c.log = log; c.dim = model.manifest.dim;
    const t0 = performance.now();
    c.trainer = await EmbedLoraTrainer.create(device, { manifest: model.manifest, weights: model.weights, maxSeqs: 2 * maxPairs, maxLen: MAX_TOKENS, rank });
    c.initMs = performance.now() - t0;
    c.zero = new Float32Array(c.trainer.nParams);
    c.flat = null;   // the trained adapter, once there is one
    return c;
  }

  setCorpus(chunks) {
    this.chunks = chunks;
    this.docSeqs = chunks.map((c) => this.model.encode(c.text));
    this.truncated = this.docSeqs.filter((s) => s.length >= MAX_TOKENS).length;
    this.baseVecs = null; this.vecs = null; this.flat = null; this.probes = null; this.qpairs = []; this.qtest = [];
  }

  // Split imported pairs: every fifth query (after a seeded shuffle) is held out, once there are 20.
  setQueries(pairs, seed = 0) {
    const sh = shuffle(pairs.slice(), mulberry32(seed + 17));
    const nTest = sh.length >= 20 ? Math.max(4, Math.round(sh.length / 5)) : 0;
    this.qtest = sh.slice(0, nTest);
    this.qpairs = sh.slice(nTest);
  }

  // Vectors of the whole corpus with the given adapter (null: the base model).
  async embedCorpus(flat = null, onProgress = null) {
    this.trainer.setParams(flat ?? this.zero);
    return this.trainer.embed(this.docSeqs, onProgress);
  }

  // Cloze probes: up to n chunks held out of training, each with one sentence as the query and the chunk
  // without it as the passage to find among every chunk.
  planProbes(n = 200, seed = 0) {
    const rand = mulberry32(seed + 101), order = shuffle(this.chunks.map((_, i) => i), rand);
    const probes = [], limit = Math.min(n, Math.floor(this.chunks.length / 5));
    for (const i of order) {
      if (probes.length >= limit) break;
      const pr = clozePair(this.chunks[i].text, rand);
      if (pr) probes.push({ doc: i, query: pr[0], passage: pr[1] });
    }
    this.probes = probes;
    this.held = new Set(probes.map((p) => p.doc));
    return probes.length;
  }

  // Scores with the adapter currently set on the trainer and its corpus vectors D.
  async evaluate(D) {
    const tr = this.trainer, enc = this.model.encode, qp = this.model.queryPrompt, dim = this.dim, out = {};
    if (this.probes?.length) {
      const Q = await tr.embed(this.probes.map((p) => enc(p.query, qp)));
      const P = await tr.embed(this.probes.map((p) => enc(p.passage)));
      const ov = new Map(this.probes.map((_, i) => [i, P.subarray(i * dim, (i + 1) * dim)]));
      out.cloze = metrics(ranks(Q, D, this.probes.map((p) => p.doc), dim, ov));
    }
    if (this.qtest?.length) {
      const Q = await tr.embed(this.qtest.map((p) => enc(p.query, qp)));
      out.queries = metrics(ranks(Q, D, this.qtest.map((p) => p.doc), dim));
    }
    return out;
  }

  // One batch of P pairs as { ids, B, S, lens }, or null when the corpus cannot fill two pairs.
  #batch(P, mode, hard, rand) {
    const enc = this.model.encode, qp = this.model.queryPrompt, qs = [], ps = [], used = new Set();
    if (mode === "queries") {
      for (const pr of shuffle(this.qpairs.slice(), rand)) {
        if (qs.length >= P) break;
        if (used.has(pr.doc)) continue;   // the same passage twice would be its own false negative
        used.add(pr.doc);
        qs.push(enc(pr.query, qp)); ps.push(this.docSeqs[pr.doc]);
      }
    } else {
      const N = this.chunks.length, dim = this.dim, B = this.baseVecs;
      let cand;
      const seed = this.pool[Math.floor(rand() * this.pool.length)];
      if (hard && B) {
        const sv = B.subarray(seed * dim, (seed + 1) * dim), sc = new Float32Array(N);
        for (let d = 0; d < N; d++) { let s = 0; const o = d * dim; for (let k = 0; k < dim; k++) s += sv[k] * B[o + k]; sc[d] = s; }
        const near = this.pool.filter((d) => d !== seed).sort((a, b) => sc[b] - sc[a]).slice(0, 2 * P);
        cand = [seed, ...shuffle(near, rand)];
      } else cand = shuffle(this.pool.slice(), rand);
      for (const d of cand) {
        if (qs.length >= P) break;
        const pr = clozePair(this.chunks[d].text, rand);
        if (!pr) continue;
        qs.push(enc(pr[0], qp)); ps.push(enc(pr[1]));
      }
    }
    if (qs.length < 2) return null;
    const seqs = qs.concat(ps), S = Math.max(...seqs.map((s) => s.length));
    const ids = new Uint32Array(seqs.length * S), lens = new Uint32Array(seqs.length);
    seqs.forEach((s, b) => { ids.set(s, b * S); lens[b] = s.length; });
    return { ids, B: seqs.length, S, lens };
  }

  // Train a fresh adapter. mode: "cloze" | "queries" | "both" (alternating batches). Returns
  // { flat, losses, steps, ms, stopped }. onStep({ step, steps, loss, msPerStep }) every `every` steps;
  // signal.aborted ends the run early with what has been learned so far.
  async train({ steps = 300, P = 32, lr = 5e-4, scale = 20, mode = "cloze", hard = true, seed = 0, every = 5, onStep = null, signal = null } = {}) {
    const tr = this.trainer, rand = mulberry32(seed);
    if (2 * P > tr.max.B) throw new Error(`P ${P} exceeds the trainer's ${tr.max.B / 2} pairs`);
    if (mode !== "cloze" && !this.qpairs.length) throw new Error("no imported queries to train on");
    this.pool = this.chunks.map((_, i) => i).filter((i) => !this.held?.has(i));
    if (mode !== "queries" && hard && !this.baseVecs) throw new Error("embed the corpus with the base model first");
    tr.setParams(initAdapter(this.model.manifest, this.rank, rand));
    const warm = Math.max(1, Math.floor(0.06 * steps));
    const sched = (s) => lr * Math.min(1, (s + 1) / warm) * Math.max(0, (steps - s) / Math.max(1, steps - warm));
    const losses = [], t0 = performance.now();
    let pend = 0, done = 0, stopped = false;
    for (let s = 0; s < steps; s++) {
      if (signal?.aborted) { stopped = true; break; }
      const m = mode === "both" ? (s % 2 ? "queries" : "cloze") : mode;
      const bt = this.#batch(P, m, hard, rand);
      if (!bt) throw new Error(m === "queries" ? "fewer than two usable query pairs" : "too few chunks with three or more sentences to build cloze pairs");
      tr.loadBatch(bt);
      tr.forwardBackward({ slot: pend, scale });
      tr.adamStep({ lr: sched(s), step: s + 1 });
      pend++; done = s + 1;
      if (pend === every || s === steps - 1) {
        const l = await tr.read(tr.LOSS, pend);
        losses.push(...l);
        pend = 0;
        onStep?.({ step: s + 1, steps, loss: l.reduce((a, b) => a + b, 0) / l.length, msPerStep: (performance.now() - t0) / (s + 1) });
      } else await tr.flush(false);
    }
    if (pend) losses.push(...await tr.read(tr.LOSS, pend));
    const flat = await tr.read(tr.PRM);
    if (!flat.every(Number.isFinite)) throw new Error("training produced non-finite weights; lower the learning rate");
    this.flat = flat;
    return { flat, losses, steps: done, ms: performance.now() - t0, stopped };
  }

  // The adapter file's bytes (web/adapter.js).
  adapterFile(trained = {}) {
    const tr = this.trainer, m = this.model;
    return packAdapter({ flat: this.flat, layout: tr.layout, rank: this.rank, scale: tr.C.s, targets: tr.targets,
      base: { name: m.name, sha256: m.sha256, dim: m.manifest.dim, hidden: m.manifest.hidden },
      prompts: m.meta.prompts ?? { query: m.queryPrompt, document: "" }, maxTokens: MAX_TOKENS, trained });
  }
}

// ---- exports ------------------------------------------------------------------------------------

// The model package as a zip: the four files an engine needs.
export function modelZip(model) {
  return zipStore([{ name: `${model.name}/model.onnx`, data: model.weights },
    ...Object.entries(model.files).map(([name, data]) => ({ name: `${model.name}/${name}`, data }))]);
}

// The corpus index as a zip: chunks.jsonl, vectors.f32 (unit rows, [n, dim] little-endian float32, made
// with the adapter) and index.json describing them.
export function indexZip(name, chunks, vecs, dim, info) {
  const meta = { format: "embed-index", version: 1, n: chunks.length, dim, dtype: "f32", normalized: true, ...info };
  return zipStore([{ name: `${name}/index.json`, data: JSON.stringify(meta, null, 1) },
    { name: `${name}/chunks.jsonl`, data: chunks.map((c) => JSON.stringify(c)).join("\n") + "\n" },
    { name: `${name}/vectors.f32`, data: new Uint8Array(vecs.buffer, vecs.byteOffset, vecs.byteLength) }]);
}

// The prompt the page offers for writing training queries with an AI agent.
export function agentPrompt(nChunks) {
  return `You are helping me write training queries for a small text embedding model. I am attaching chunks.jsonl: ${nChunks} passages from my documents, one JSON object per line, {"id", "text", "meta"}. I will train a search adapter in a browser page that imports your output.

For as many passages as you can (aim for at least 200, spread across the whole file, and skip passages that are boilerplate, navigation or too short to ask about), write the query a person would type into a search box when the passage is what they are looking for.

Rules:
1. Write what someone who does not have the passage in front of them would type: a question or a short phrase, 3 to 15 words.
2. Vary the form: questions, keyword phrases, descriptions of a problem. Do not start every query the same way.
3. Reuse the passage's wording only where a searcher would know the term (a product name, an error code). Otherwise paraphrase: the adapter learns nothing from queries that copy the passage.
4. A query must be answered by its passage and not equally well by many others. Skip a passage if you cannot write such a query.
5. One query per passage. Two are fine for a long passage that covers two things; give them as two lines.

Output JSON lines and nothing else, one object per line:
{"query": "how do I rotate the api key", "id": "docs/auth.md#chunk-3"}
The "id" must be copied exactly from chunks.jsonl.`;
}
