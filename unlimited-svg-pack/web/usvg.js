// Unlimited-SVG in a tab: the pack loader, the vision encoder, the decoder and the detokenizer behind one call.
//
//   import { USVG } from "./usvg.js";
//   const model = await USVG.load(device, packUrl, { onProgress(fraction, label) {}, size: 2048, maxCtx: 16384 });
//   const out = await model.svg(pixels, { temperature: 0, topK: 50, seed, maxTokens, size, signal,
//                                         onText(textSoFar, tokens) {}, onStage(stage, fraction) {} });
//   // out = { text, ids, tokens, tokPerS, stopped: "eos" | "max" | "abort" | "loop", prefillMs, decodeMs, visionMs, seed }
//
// pixels: Float32Array [3 * S * S] from preprocess.js's toPixels(image, S). The prompt is the model's fixed
// "<image> SVG:": the begin-of-sentence token, one position per image row (q (q + 1) + 1 of them, q = S / 64) and
// the two tokens of " SVG:". The device needs no special limits for the 4-bit pack (the largest buffer is 83 MB).
//
// The vision encoder is built for one image size at a time; svg() with a different opts.size rebuilds it from the
// cached pack.

import { Pack } from "./pack.js";
import { Vision } from "./vision.js";
import { Decoder } from "./decoder.js";
import { Tokenizer } from "./tokenizer.js";

// The tokens of "<image> SVG:" around the image, when the pack's manifest does not carry the prompt
// (tokenizer.json: <image> = 128815, " SVG" = 125430, ":" = 28; infer() prepends bos = 0).
const SUFFIX = [125430, 28];

// { ids, imageStart, imageLen } for an S x S image.
export function promptFor(manifest, S) {
  const q = S / 64, n = q * (q + 1) + 1;
  const pr = manifest.prompt && manifest.prompt.sizes && manifest.prompt.sizes[String(S)];
  if (pr && pr.image_len === n) return { ids: Int32Array.from(pr.ids), imageStart: pr.image_start, imageLen: n };
  const cfg = manifest.config, img = (manifest.prompt && manifest.prompt.image_token_id) ?? cfg.image_token_id ?? 128815;
  let suffix = SUFFIX;
  const any = manifest.prompt && manifest.prompt.sizes && Object.values(manifest.prompt.sizes)[0];
  if (any) suffix = any.ids.slice(any.image_start + any.image_len);
  const ids = new Int32Array(1 + n + suffix.length);
  ids[0] = manifest.bos ?? cfg.bos ?? 0;
  ids.fill(img, 1, 1 + n);
  ids.set(suffix, 1 + n);
  return { ids, imageStart: 1, imageLen: n };
}

export class USVG {
  // opts: onProgress(fraction, label) for the download, size (the image size the vision encoder is first built
  // for, default 2048), maxCtx (default 16,384 tokens), vocab (URL of vocab.json; default: the pack's, then the
  // page's), signal, pack (Pack.open options).
  static async load(device, packUrl, opts = {}) {
    const m = new USVG(device, opts);
    const stop = () => { if (opts.signal && opts.signal.aborted) throw new DOMException("load aborted", "AbortError"); };
    m.pack = await Pack.open(packUrl, { ...(opts.pack || {}), onProgress: opts.onProgress, signal: opts.signal });   // signal: Stop ends the download
    stop();
    m.tok = await m._tokenizer(packUrl, opts.vocab);
    stop();
    m.dec = await Decoder.create(device, m.pack, { maxCtx: opts.maxCtx });
    stop();
    await m._vision(opts.size ?? 2048);
    m.pack.release();
    m.pack.opts.signal = undefined;   // it was for this load only
    return m;
  }

  constructor(device, opts) { this.dev = device; this.opts = opts; this.vis = null; this.busy = false; }

  async _tokenizer(packUrl, vocab) {
    const base = String(packUrl).replace(/\/?$/, "/");
    const tries = vocab ? [vocab] : [new URL("vocab.json", new URL(base, location.href)).href, new URL("vocab.json", import.meta.url).href];
    let err;
    for (const url of tries) { try { return await Tokenizer.load(url); } catch (e) { err = e; } }
    throw new Error("vocab.json did not load: " + (err && err.message || err));
  }

  async _vision(S) {
    if (this.vis && this.vis.size === S) return this.vis;
    if (this.vis) { this.vis.destroy(); this.vis = null; }
    this.vis = await Vision.create(this.dev, this.pack, { size: S });
    return this.vis;
  }

  // Image -> SVG text. opts: temperature, topK, seed, maxTokens, size, signal, onText(textSoFar, tokens),
  // onTokens(newIds, allIds), onStage("vision" | "prefill" | "decode", fraction), stopOnLoop, noRepeatNgram (20).
  async svg(pixels, opts = {}) {
    if (this.busy) throw new Error("USVG.svg is already running");
    this.busy = true;
    try {
      const S = opts.size ?? Math.round(Math.sqrt(pixels.length / 3));
      const stage = opts.onStage || (() => {});
      const t0 = performance.now();
      const vis = await this._vision(S);
      this.pack.release();
      const rows = await vis.encode(pixels, { signal: opts.signal, onProgress: (f) => stage("vision", f) });
      const visionMs = performance.now() - t0;
      const pr = promptFor(this.pack.manifest, S);
      if (pr.imageLen !== vis.rows) throw new Error(`USVG: the prompt has ${pr.imageLen} image positions, the vision encoder made ${vis.rows} rows`);
      const d = this.tok.decoder();
      let text = "", n = 0;
      const out = await this.dec.generate(pr.ids, pr.imageStart, rows, {
        imageRows: vis.rows, temperature: opts.temperature, topK: opts.topK, seed: opts.seed, maxTokens: opts.maxTokens,
        signal: opts.signal, stopOnLoop: opts.stopOnLoop, batch: opts.batch, noRepeatNgram: opts.noRepeatNgram, capture: opts.capture, ablate: opts.ablate,
        onPrefill: (done, total) => stage("prefill", done / total),
        onTokens: (fresh, all) => {
          for (const id of fresh) text += d.push(id);
          n += fresh.length;
          if (opts.onTokens) opts.onTokens(fresh, all);
          if (opts.onText) opts.onText(text, n);
        },
      });
      text += d.flush();
      if (opts.onText) opts.onText(text, out.ids.length);
      return { text, ids: out.ids, tokens: out.ids.length, tokPerS: out.tokPerS, stopped: out.stopped, prefillMs: out.prefillMs,
        decodeMs: out.decodeMs, visionMs, promptTokens: out.promptTokens, seed: out.seed, capture: out.capture };
    } finally { this.busy = false; }
  }

  destroy() {
    if (this.vis) this.vis.destroy();
    if (this.dec) this.dec.destroy();
    this.vis = this.dec = null;
  }
}

export default USVG;
