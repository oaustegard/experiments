// The line-math reader of pleias_ocr/math1d.py (PLAN.md 4.8): which lines go to it (pregate), the greedy decoder
// loop, the detokenizer, which readings replace the recognizer's text (accept), and the splice that restores
// accented prose from the recognizer's draft. Strings are counted by code point. The BPE vocabulary, its config
// and the two gates are the parsed JSON files of the bundle; uprops.js needs its exceptions first.
import { mathCrop, packImgs } from "./crops.js";
import { chars, strip, foldAscii, isAlpha, isDigit, isUpper, isSpaceChar, levenshtein, SequenceMatcher } from "./pytext.js";

const BOS = 1, EOS = 2, UNK = 3;
const CLOSE = new Set(["}1", ")1", "]1", "\\right)1", "\\right]1", "\\right}1", "\\right|1"]);
const WS = "\\t-\\r\\x1c-\\x20\\x85\\xa0\\u1680\\u2000-\\u200a\\u2028\\u2029\\u202f\\u205f\\u3000";      // Python's \s
const PLAIN = new RegExp(`\\\\[a-zA-Z]+|[{}$^_\\\\${WS}]`, "gu");
const ACCENT = new RegExp(`^[${WS}]*\\\\(?:dot|ddot|hat|bar|tilde|vec|acute|grave|check|breve)[${WS}]*\\{[^}]{1,16}\\}[${WS}]*$`, "u");
const COMMAND = /^\\[A-Za-z]+$/, LETTER = /^[A-Za-z]/;

// sum() of floats as CPython 3.12 and later do it: Neumaier's compensated sum
export function pySum(a) {
  let s = 0, c = 0;
  for (const x of a) {
    const t = s + x;
    c += Math.abs(s) >= Math.abs(x) ? (s - t) + x : (x - t) + s;
    s = t;
  }
  return s + c;
}

function detokMath(toks) {
  const s = [];
  let inText = false;
  for (const t of toks) {
    if (t === "\\text{") { s.push(t); inText = true; continue; }
    if (inText && t === "}") { s.push(t); inText = false; continue; }
    if (t === "␣") { s.push(" "); continue; }
    if (!inText && s.length && COMMAND.test(s.at(-1)) && LETTER.test(t)) s.push(" ");
    s.push(t);
  }
  return s.join("");
}

// detok(toks, line=True): text, with math only between $ or $$ tokens; an unclosed span is kept, unclosed
export function detok(tokens) {
  const out = [];
  let seg = [], inMath = false;
  for (const t of [...tokens.map((t) => (CLOSE.has(t) ? t.slice(0, -1) : t)), "$"]) {
    if (t === "$" || t === "$$") {
      if (inMath) out.push(detokMath(seg));
      seg = [];
      out.push(t);
      inMath = !inMath;
    } else if (inMath) seg.push(t);
    else {
      if (out.length && COMMAND.test(out.at(-1)) && LETTER.test(t)) out.push(" ");
      out.push(t === "␣" ? " " : t);
    }
  }
  return out.slice(0, -1).join("");
}

const count = (a, pred) => a.reduce((n, c) => n + (pred(c) ? 1 : 0), 0);
const SYMBOLS = new Set("=+-*/<>^_()[]{}|");
const beyondAscii = (c) => c.codePointAt(0) > 127;

// page: [lines with pm >= .5, the highest pm, their share]
export function acceptFeats(draft, reading, flConf, recConf, pm, hw, page, hRel) {
  const d = chars(draft || ""), r = chars(reading || ""), n = Math.max(1, d.length), nr = Math.max(1, r.length);
  const rp = chars((reading || "").replace(PLAIN, "")), dp = chars((draft || "").replace(PLAIN, ""));
  const ned = !rp.length && !dp.length ? 0
    : levenshtein(dp.slice(0, 300), rp.slice(0, 300)) / Math.max(Math.min(300, dp.length), Math.min(300, rp.length));
  return [
    flConf, recConf, pm, Number(hw), Math.log1p(d.length), Math.log1p(rp.length),
    (rp.length + 1) / (dp.length + 1), ned,
    count(d, isDigit) / n, count(d, isAlpha) / n, count(d, isUpper) / n,
    count(d, (c) => SYMBOLS.has(c)) / n, count(d, (c) => c === " ") / n, d.includes("=") ? 1 : 0,
    count(d, beyondAscii) / n, count(r, (c) => c === "\\") / nr, count(r, (c) => c === "$") / nr,
    Math.log1p(page[0]), page[1], page[2], hRel,
  ];
}

const hasAccented = (a) => a.some((c) => beyondAscii(c) && isAlpha(c));

// The accented prose outside $...$ is taken from the recognizer's draft, where the two texts align
export function spliceProse(reading, draft) {
  const d = chars(draft);
  if (!d.length || !reading.includes("$") || !hasAccented(d)) return reading;
  const parts = reading.split("$");
  if (parts.length % 2 === 0) return reading;
  const segs = [];                                     // [prose?, text]; a lone accented letter in math counts as prose
  parts.forEach((p, k) => {
    if (k % 2 && !ACCENT.test(p)) { segs.push([false, p]); return; }
    const txt = k % 2 ? `$${p}$` : p;
    if (segs.length && segs.at(-1)[0]) segs.at(-1)[1] += txt;
    else segs.push([true, txt]);
  });
  if (!segs.some(([prose, s]) => prose && strip(s))) return reading;
  const sm = new SequenceMatcher(chars(segs.map(([prose, s]) => (prose ? foldAscii(s) : " ")).join("")), chars(foldAscii(draft)));
  if (sm.ratio() < 0.45) return reading;
  const r2d = new Map(), toDraft = [];
  for (const [tag, i1, i2, j1] of sm.opcodes()) if (tag === "equal") for (let o = 0; o < i2 - i1; o++) r2d.set(i1 + o, j1 + o);
  d.forEach((ch, i) => { for (const _ of foldAscii(ch)) toDraft.push(i); });
  const at = (j) => toDraft[Math.min(j, toDraft.length - 1)];
  let pos = 0;
  return segs.map(([prose, s]) => {
    if (!prose) { pos++; return `$${s}$`; }
    const n = chars(foldAscii(s)).length, mapped = [];
    for (let k = pos; k < pos + n; k++) if (r2d.has(k)) mapped.push(r2d.get(k));
    pos += n;
    if (mapped.length < Math.max(2, Math.trunc(0.6 * n))) return s;
    const cand = d.slice(at(mapped[0]), at(mapped.at(-1)) + 1), c = chars(s);
    if (!hasAccented(cand) || hasAccented(c)) return s;
    let a = 0, b = c.length;
    while (a < c.length && isSpaceChar(c[a])) a++;
    while (b > 0 && isSpaceChar(c[b - 1])) b--;
    return c.slice(0, a).join("") + strip(cand.join("")) + c.slice(b).join("");
  }).join("");
}

const logistic = (z) => 1 / (1 + Math.exp(-Math.max(-30, Math.min(30, z))));
const linear = (m, x) => pySum(m.w.map((w, k) => w * (x[k] - m.mu[k]) / m.sd[k])) + m.b;

export class MathReader {
  // vocabJson, mcfg, pregate, accept: math1d_v2_vocab, math1d_v2_config, pregate_v0 and accept_v2 .json (the gates may
  // be null); cfg: the manifest's defaults. trace, when set to an object, receives what the gates saw.
  constructor(nets, vocabJson, mcfg, pregate, accept, cfg) {
    Object.assign(this, { nets, mcfg, pregate, accept, cfg, trace: null });
    this.expand = vocabJson.base_itos.map((t) => [t]);
    for (const [a, b] of vocabJson.merges) this.expand.push([...this.expand[a], ...this.expand[b]]);
    this.cont = vocabJson.itos.lastIndexOf("\\cont");
  }

  decode(ids) {
    return detok(ids.filter((i) => i > UNK && i < this.expand.length).flatMap((i) => this.expand[i]).filter((t) => t !== "\\cont"));
  }

  // Greedy reading of one batch. force: every row starts as the continuation of an open formula
  async _batch(crops, force) {
    const { nets, cont } = this, { x, B, W, widths } = packImgs(crops, 8);
    const ids = crops.map(() => []), probs = crops.map(() => []), ended = new Uint8Array(B);
    const state = await nets.mathEnc(x, B, W, widths);
    try {
      let tok = new Int32Array(B).fill(BOS), alive = B;
      for (let step = 0; step < (this.mcfg.max_len ?? 320) && alive; step++) {
        const first = step === 0 && cont >= 0;
        const r = await nets.mathStep(state, tok, step, first && !force ? cont : -1);
        tok = new Int32Array(B);                       // ended rows stay in the batch and are fed 0
        for (let b = 0; b < B; b++) {
          if (ended[b]) continue;
          const id = first && force ? cont : r.ids[b];
          if (id === EOS) { ended[b] = 1; alive--; continue; }
          ids[b].push(id);
          probs[b].push(first && force ? 1 : r.prob[b]);
          tok[b] = id;
        }
      }
    } finally { nets.mathFree(state); }
    return ids.map((s, b) => [this.decode(s), s.length ? pySum(probs[b]) / s.length : 0]);
  }

  // -> [text, conf] per crop
  async readCrops(crops, force = false) {
    const out = [], buckets = [];
    let cur = null;
    for (const i of crops.map((_, i) => i).sort((a, b) => crops[a].w - crops[b].w)) {
      if (!cur || cur.length >= 64 || crops[i].w > crops[cur[0]].w * 2.5) buckets.push(cur = []);
      cur.push(i);
    }
    for (const b of buckets) (await this._batch(b.map((i) => crops[i]), force)).forEach((r, k) => { out[b[k]] = r; });
    return out;
  }

  // Rereads the lines routed as math; edits text and src in place and returns how many changed
  async apply(gray, lines) {
    const { pregate, accept, cfg } = this, trace = this.trace ?? {};
    const sel = lines.map((_, i) => i).filter((i) => lines[i].r5 === 4 && !lines[i].hw);
    Object.assign(trace, { sel, kept: [], pre: [], accept: [] });
    if (!sel.length) return 0;
    const height = (l) => l.bbox[3] - l.bbox[1];
    const hs = lines.filter((l) => !l.hw).map(height).sort((a, b) => a - b), lh = Math.max(1, hs[hs.length >> 1] || 1);
    const pms = lines.map((l) => l.pm ?? 0), nMath = count(pms, (p) => p >= 0.5);
    const page = [nMath, pms.reduce((a, b) => Math.max(a, b)), nMath / Math.max(1, pms.length)];
    const feats = (l, text, conf) => acceptFeats(l.text, text, conf, l.rconf ?? 0, l.pm ?? 0, l.hw, page, height(l) / lh);

    const kept = trace.kept = !pregate ? sel : sel.filter((i) => {
      const f = feats(lines[i], "", 0), z = linear(pregate, pregate.idx.map((j) => f[j]));
      trace.pre.push({ i, f, z });
      return logistic(z) >= (cfg.pregate_thr ?? 0.15);
    });
    if (!kept.length) return 0;

    const read = trace.read = await this.readCrops(kept.map((i) => mathCrop(gray, lines[i].quad)));
    let n = 0;
    kept.forEach((i, k) => {
      const l = lines[i], [text, conf] = read[k];
      if (!strip(text)) return;
      if (accept) {
        const f = feats(l, text, conf), z = linear(accept, f), accepted = logistic(z) >= (cfg.accept_thr ?? 0.5);
        trace.accept.push({ i, text, conf, f, z, accepted });
        if (!accepted) return;
      }
      l.text = (cfg.prose_splice ?? true) && text.includes("$") && l.text ? spliceProse(text, l.text) : text;
      l.src = "fl";
      n++;
    });
    return n;
  }
}
