// The page router (route.py): script, handwriting and math per line, from 32 px crops and their place on the page.
import { percentileF32 } from "./imgproc.js";
import { routeCrop, packInk } from "./crops.js";
import { sigmoid, softmax, argmax, mean } from "./det.js";

const EMB = 128, BATCH = 384;

// script: N x 4 (base, cjk, rtl, world). hwPage: how likely the page is handwritten. docMath: at least two math lines.
// A single-line image passes its box through tightenStrip first. Boxes under 1 px keep script [1, 0, 0, 0] and zeros
export async function route(nets, gray, boxes) {
  const N = boxes.length, script = new Float32Array(N * 4), math = new Float32Array(N), hand = new Float32Array(N), nonText = new Uint8Array(N);
  for (let i = 0; i < N; i++) script[i * 4] = 1;
  const none = { script, math, hand, hwPage: 0, docMath: 0, nonText };
  const hs = boxes.map((b) => Math.max(1, b[3] - b[1])).sort((a, b) => a - b), mh = hs[hs.length >> 1];
  const keep = [], crops = [], geo = [];
  boxes.forEach((b, i) => {
    if (b[2] <= b[0] + 1 || b[3] <= b[1] + 1) return;
    const c = routeCrop(gray, b);
    keep.push(i);
    crops.push(c);
    geo.push(b[0] / gray.w, b[1] / gray.h, b[2] / gray.w, b[3] / gray.h, Math.min(4, (b[3] - b[1]) / mh), (b[2] - b[0]) / gray.w,
      mean(c.x), Math.fround(percentileF32(c.x, 95) - percentileF32(c.x, 5)));
  });
  if (!keep.length) return none;
  const order = crops.map((_, i) => i).sort((a, b) => crops[a].w - crops[b].w), emb = new Float32Array(keep.length * EMB);
  for (let k = 0; k < order.length; k += BATCH) {
    const idx = order.slice(k, k + BATCH), { x, B, W, widths } = packInk(idx.map((i) => crops[i]));
    const e = await nets.routeEnc(x, B, W, widths);
    idx.forEach((i, j) => emb.set(e.subarray(j * EMB, (j + 1) * EMB), i * EMB));
  }
  const o = await nets.routePage(emb, Float32Array.from(geo), keep.length);
  keep.forEach((i, j) => {
    const p = softmax(o.script.subarray(j * 5, j * 5 + 5));                 // the fifth class is "not text"
    script.set(p.subarray(0, 4), i * 4);
    nonText[i] = +(argmax(p) === 4);
    hand[i] = sigmoid(o.ink[j]);
    math[i] = sigmoid(o.math[j]);
  });
  const nMath = math.reduce((n, p, i) => n + (!nonText[i] && p >= 0.5), 0);
  return { script, math, hand, hwPage: sigmoid(o.hwPage), docMath: +(nMath >= 2), nonText };
}
