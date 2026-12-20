// Skimmer: scores the lines of a tool output against what an agent is doing, on WebGPU.
//
//   const sk = await loadSkimmer("https://.../web/");
//   const { scores } = await sk.score(query, lines);   // one number per line; higher = more needed
//
// The layout mirrors run/train.py (`windows`): [CLS] query [SEP] line\n line\n ... [SEP], the query cut to its
// last 128 tokens, each line to 48 tokens plus its newline, whole lines packed into windows of at most 512 tokens
// (the query repeated in each). A line's score is the mean of its tokens' logits. Change them together.

import { SkimmerEngine } from "./engine.js";

const TOKENIZERS = "https://cdn.jsdelivr.net/npm/@huggingface/tokenizers@0.2.0/dist/tokenizers.mjs";
export const Q_MAX = 128, LINE_MAX = 48, WINDOW = 512;

export async function loadSkimmer(base, opts = {}) {
  base = new URL(base.endsWith("/") ? base : base + "/", location.href);
  const t0 = performance.now();
  const [manifest, tj, data] = await Promise.all([
    fetch(new URL("manifest.json", base)).then((r) => r.json()),
    fetch(new URL("tokenizer.json", base)).then((r) => r.json()),
    fetch(new URL("weights.bin", base)).then((r) => r.arrayBuffer())]);
  const fetchMs = performance.now() - t0;
  return skimmerFrom({ manifest, tj, data }, { ...opts, fetchMs });
}

export async function skimmerFrom({ manifest, tj, data }, opts = {}) {
  const t0 = performance.now();
  const { Tokenizer } = opts.tokenizers ?? await import(TOKENIZERS);
  const tok = new Tokenizer(tj, {});
  const enc = (t) => tok.encode(t, { add_special_tokens: false }).ids;
  const [CLS, SEP] = ["[CLS]", "[SEP]"].map((t) => enc(t)[0]);
  const NL = enc("\n");
  const adapter = opts.device ? null : await navigator.gpu?.requestAdapter({ powerPreference: "high-performance" });
  if (!opts.device && !adapter) throw new Error("WebGPU is not available in this browser");
  const device = opts.device ?? await adapter.requestDevice({
    requiredLimits: { maxStorageBufferBindingSize: adapter.limits.maxStorageBufferBindingSize, maxBufferSize: adapter.limits.maxBufferSize } });
  const t1 = performance.now();
  const engine = await SkimmerEngine.create(device, manifest, data, { maxTokens: 2048, maxSeqs: 4 });
  const initMs = performance.now() - t1;

  // Windows of whole lines: { ids, spans: [[start, end)] per line in the window, idx: line numbers }.
  function windows(query, lines, maxLen = WINDOW) {
    const head = [CLS, ...enc(query).slice(-Q_MAX), SEP];
    const budget = maxLen - head.length - 1;
    const out = [];
    let cur = [], spans = [], idx = [];
    lines.forEach((line, i) => {
      const ids = [...enc(line).slice(0, LINE_MAX), ...NL];
      if (cur.length && cur.length + ids.length > budget) { out.push({ ids: [...head, ...cur, SEP], spans, idx }); cur = []; spans = []; idx = []; }
      const st = head.length + cur.length;
      cur.push(...ids); spans.push([st, st + ids.length]); idx.push(i);
    });
    if (cur.length) out.push({ ids: [...head, ...cur, SEP], spans, idx });
    return out;
  }

  async function score(query, lines) {
    const t = performance.now();
    const wins = windows(query, lines);
    const scores = new Float64Array(lines.length);
    let i = 0;
    while (i < wins.length) {
      const g = [];
      let tokens = 0;
      while (i < wins.length && g.length < engine.maxSeqs && tokens + wins[i].ids.length <= engine.maxTokens) { g.push(wins[i]); tokens += wins[i].ids.length; i++; }
      const z = await engine.score(g);
      g.forEach((w, k) => w.spans.forEach(([st, en], j) => {
        let s = 0;
        for (let p = st; p < en; p++) s += z[k][p];
        scores[w.idx[j]] = s / (en - st);
      }));
    }
    return { scores, windows: wins.length, ms: performance.now() - t };
  }

  const countTokens = (lines) => lines.reduce((n, l) => n + enc(l).length + NL.length, 0);
  return { score, windows, countTokens, engine, manifest, info: { fetchMs: opts.fetchMs ?? 0, tokMs: t1 - t0, initMs, weightBytes: data.byteLength } };
}
