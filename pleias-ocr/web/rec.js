// Reading the lines (rec.py, TextRecognizer): crops in chunks of similar width, greedy CTC, then the second
// readings: handwriting, empty or unsure lines, and pages in two scripts. PLAN.md 4.6.
// pytext.js needs setExceptions() of uprops.js to have been called.
import { cropLine, stripCrop, hwPrep, packImgs } from "./crops.js";
import { chars, strip as trim, isAlpha } from "./pytext.js";
import { argmax, boxKey, mean } from "./det.js";

export const GROUPS = ["base", "cjk", "rtl", "world"];
export const SCRIPT_ALIASES = {
  auto: "auto", base: "base", latin: "base", cyrillic: "base", greek: "base", cjk: "cjk", rtl: "rtl", arabic: "rtl", hebrew: "rtl",
  world: "world", thai: "world", indic: "world",
};
const HW_NET = { base: "hw_latin" };                                       // handwriting nets of the core bundle, by script

const LTR_RUN = /[0-9A-Za-z\u00C0-\u024F.,:;%/+()\-]+(?: [0-9A-Za-z\u00C0-\u024F.,:;%/+()\-]+)*/g;
const NATIVE = {
  cjk: [[0x3040, 0x30ff], [0x3400, 0x9fff], [0xac00, 0xd7af], [0xf900, 0xfaff]],
  rtl: [[0x0590, 0x06ff], [0x0750, 0x077f], [0x08a0, 0x08ff], [0xfb50, 0xfdff], [0xfe70, 0xfeff]],
  world: [[0x0900, 0x109f], [0x1780, 0x17ff], [0x1200, 0x137f], [0x0530, 0x058f], [0x10a0, 0x10ff]],
};
export const countScriptChars = (s, group) =>
  chars(s).filter((c) => (NATIVE[group] ?? []).some(([a, b]) => c.codePointAt(0) >= a && c.codePointAt(0) <= b)).length;

// 0 is blank; 1 is an empty token, which still separates; i is vocab[i - 2]. A LaTeX command is kept apart from a letter
export function ctcDecode(ids, len, vocab) {
  let out = "", last = "", prev = 0;
  for (let t = 0; t < len; t++) {
    const i = ids[t];
    if (i !== prev && i > 1) {
      const tok = vocab[i - 2];
      if (last.length > 1 && last[0] === "\\" && isAlpha(last.slice(1)) && isAlpha(chars(tok).slice(0, 1).join(""))) out += " ";
      out += tok;
      last = tok;
    } else if (i !== prev && i === 1) last = "";
    prev = i;
  }
  return out;
}

const reverse = (s) => chars(s).reverse().join("");
// right-to-left text from the order it is seen in, left to right, to the order it is read in
export const visualRtl = (s) => reverse(s).replace(LTR_RUN, reverse);

// the rows sel of a batch, at the same width
function rows({ x, W, widths }, sel) {
  const n = 64 * W, out = new Float32Array(sel.length * n);
  sel.forEach((j, b) => out.set(x.subarray(j * n, (j + 1) * n), b * n));
  return { x: out, B: sel.length, W, widths: Int32Array.from(sel, (j) => widths[j]) };
}

async function readBatch(nets, vocabs, group, { x, B, W, widths }) {
  const o = await nets.rec(group, x, B, W, widths);
  return Array.from({ length: B }, (_, j) => {
    const len = o.len[j], at = j * o.T;
    const text = len > 0 ? trim(ctcDecode(o.ids.subarray(at, at + len), len, vocabs[group])) : "";
    return {
      text: group === "rtl" ? visualRtl(text) : text, hw: +(o.ink[2 * j + 1] > o.ink[2 * j]),
      conf: len > 0 ? mean(o.peak.subarray(at, at + len)) : 0, emb: o.emb ? o.emb.slice(j * 192, (j + 1) * 192) : null,
    };
  });
}

// _hw_read_group: crops of 64 px height, 32 at a time, sorted by width; results in the order given
async function readHand(nets, vocabs, group, crops) {
  const out = [], order = crops.map((_, i) => i).sort((a, b) => crops[a].w - crops[b].w);
  for (let k = 0; k < order.length; k += 32) {
    const idx = order.slice(k, k + 32), r = await readBatch(nets, vocabs, HW_NET[group], packImgs(idx.map((i) => crops[i]), 4));
    idx.forEach((i, j) => { out[i] = r[j]; });
  }
  return out;
}

// out: box index -> {text, hw, conf}, in the order the chunks were read, which the later passes follow.
//   embs: the base reading's embedding, also where another reading replaced the text. crops: the 64 px crop per box.
// route: {script, hand} of route(), rows matching boxes. f64: the boxes are detectPage's, not a strip's or LineNet's.
// hwPage, hwPoly: LineNet's lines are in use, and its crops. strip: the image is one line. script: "auto" or a key of
// SCRIPT_ALIASES. handwriting: "auto", true or false. trace(name, value): sees each stage, for run/check_read.mjs
export async function readPage(nets, vocabs, gray, boxes, qmap, route, {
  f64 = true, hwPage = false, hwPoly = null, strip = false, script = "auto", handwriting = "auto", cfg = {}, trace = null } = {}) {
  const forced = GROUPS.indexOf(SCRIPT_ALIASES[String(script).toLowerCase()] ?? "auto"), P = route.script, hand = route.hand;
  const groupOf = (i) => (forced >= 0 ? forced : i * 4 < P.length ? argmax(P, i * 4, i * 4 + 4) : 0);
  const out = new Map(), embs = new Map(), snap = (name) => trace?.(name, [...out].map(([i, r]) => [i, r.text, r.hw, r.conf]));
  const set = (i, r, hw = r.hw) => out.set(i, { text: r.text, hw, conf: r.conf });

  // one crop per box; a vertical line is tried turned both ways
  const vertical = cfg.vertical ?? 3, made = [];
  boxes.forEach((b, i) => {
    const [x0, y0, x1, y1] = b, q = qmap.get(boxKey(b)), add = (rec) => made.push({ i, job: made.length, c: cropLine(gray, rec, { f64 }) });
    if (vertical && y1 - y0 > vertical * (x1 - x0)) {
      add({ quad: [[x0, y1], [x0, y0], [x1, y0], [x1, y1]] });
      add({ quad: [[x1, y0], [x1, y1], [x0, y1], [x0, y0]] });
    } else add(q && Math.abs(q[1][1] - q[0][1]) > 0.5 ? { quad: q } : { box: b });
  });
  const jobs = made.filter((j) => j.c).sort((a, b) => a.c.w - b.c.w);
  const crops = new Map(jobs.map((j) => [j.i, j.c]));                       // of a vertical line, the wider or second crop stays

  const chunks = [];
  let cur = null;
  for (const j of jobs) {
    if (!cur || (cur.length + 1) * j.c.w > (cfg.rec_pix ?? 8192) || cur.length >= 64) chunks.push(cur = []);
    cur.push(j);
  }
  for (const ch of chunks) {
    const batch = packImgs(ch.map((j) => j.c), 4), g = ch.map((j) => groupOf(j.i)), res = [];
    trace?.("chunk", { jobs: ch.map((j) => j.job), W: batch.W, groups: g });
    for (let gi = 0; gi < GROUPS.length; gi++) {
      const sel = ch.flatMap((_, j) => (g[j] === gi ? [j] : []));
      if (!sel.length) continue;
      const r = await readBatch(nets, vocabs, GROUPS[gi], sel.length === ch.length ? batch : rows(batch, sel));
      sel.forEach((j, k) => { res[j] = r[k]; });
    }
    ch.forEach(({ i }, j) => {
      if (out.has(i) && !(res[j].conf > out.get(i).conf)) return;
      set(i, res[j]);
      embs.set(i, res[j].emb);
    });
  }
  snap("out_main");

  // handwriting
  const allowHw = handwriting !== false, forceHw = handwriting === true;
  const stripLine = () => hwPrep(boxes.length ? stripCrop(gray, boxes[0]) : gray);
  if (allowHw && strip) {
    const g = GROUPS[groupOf(0)];
    if ((forceHw || (hand[0] ?? 0) >= 0.5) && HW_NET[g]) {
      const [r] = await readHand(nets, vocabs, g, [stripLine()]);
      if (r.text) set(0, r, 1);
    }
  } else if (allowHw) {
    const by = new Map();
    for (const i of [...out.keys()].sort((a, b) => a - b)) {
      const g = GROUPS[groupOf(i)];
      if (!(forceHw || (i < hand.length && (hwPage || hand[i] >= 0.5))) || !HW_NET[g]) continue;
      if (!by.has(g)) by.set(g, []);
      by.get(g).push(i);
    }
    for (const [g, all] of by) {
      const poly = g === "base" && hwPage && hwPoly?.size > 0;
      const sel = poly ? all.filter((i) => hwPoly.has(i)) : all.sort((a, b) => boxes[a][1] - boxes[b][1] || boxes[a][0] - boxes[b][0]);
      const r = await readHand(nets, vocabs, g, sel.map((i) => (poly ? hwPoly.get(i) : hwPrep(crops.get(i)))));
      sel.forEach((i, j) => { if (r[j].text) set(i, r[j], 1); });
    }
  }
  snap("out_hw");

  // fallback 1: a line routed to another script that came back empty or unsure is read again as Latin
  const better = (i, r) => r.text && (!out.get(i).text || r.conf > out.get(i).conf);
  const again = { hw: [], printed: [] };
  if (forced < 0 && (cfg.rec_empty_fallback ?? true)) {
    for (const [i, { text, conf }] of out) {
      if (groupOf(i) === 0 || (text && conf >= 0.45)) continue;
      if (allowHw && (forceHw || (hand[i] ?? 0) >= (text ? 0.5 : 0.2))) again.hw.push(i);
      else if ((!text || (P[i * 4] ?? 0) >= 0.05) && crops.has(i)) again.printed.push(i);
    }
    const whole = (i) => strip && i === 0, ids = again.hw.filter((i) => whole(i) || crops.has(i));
    if (ids.length) {
      const r = await readHand(nets, vocabs, "base", ids.map((i) => (whole(i) ? stripLine() : hwPrep(crops.get(i)))));
      ids.forEach((i, j) => { if (better(i, r[j])) set(i, r[j], 1); });
    }
    if (again.printed.length) {                                             // one batch, whatever its size
      const r = await readBatch(nets, vocabs, "base", packImgs(again.printed.map((i) => crops.get(i)), 4));
      again.printed.forEach((i, j) => { if (better(i, r[j])) { set(i, r[j]); embs.set(i, r[j].emb); } });
    }
  }
  trace?.("fallback1", again);
  snap("out_fb1");

  // fallback 2: on a page with two sure lines or more in another script, Latin lines that may be in it are read again
  const active = [];
  if (forced < 0 && !strip && (cfg.bilingual_recheck ?? true)) {
    for (let gi = 1; gi < GROUPS.length; gi++) {
      const counts = [...out].filter(([i, r]) => groupOf(i) === gi && r.conf >= 0.75).map(([, r]) => countScriptChars(r.text, GROUPS[gi])).filter((n) => n >= 2);
      if (counts.length >= 2 && counts.reduce((a, b) => a + b, 0) >= 5) active.push(gi);
    }
    for (const gi of active) {
      const g = GROUPS[gi], cands = [...out].filter(([i, r]) => groupOf(i) === 0 && !r.hw && crops.has(i) && P[i * 4 + gi] >= 0.05)
        .map(([i]) => i).sort((a, b) => crops.get(a).w - crops.get(b).w);
      for (let k = 0; k < cands.length; k += 32) {
        const sl = cands.slice(k, k + 32), r = await readBatch(nets, vocabs, g, packImgs(sl.map((i) => crops.get(i)), 4));
        sl.forEach((i, j) => { if (countScriptChars(r[j].text, g) >= 3 && r[j].conf > out.get(i).conf + 0.02) set(i, r[j]); });
      }
    }
  }
  trace?.("fallback2", active.map((gi) => GROUPS[gi]));
  snap("out_fb2");
  return { out, embs, crops, dropped: made.length - jobs.length };
}
