// The deskew stage (preview, skew search, rotation, 768 px orientation input) and whole pages, with that
// stage on the GPU against in JS, on the reference pages. Runs in run/deskew_ab.mjs (headless Chromium),
// run/colab/ (a Colab T4) and run/bridge/deskew_job.js (Oskar's devices).
//   pages: { name: { w, h, data } }; returns per page the angles, times and whether the markdown matches.
import { estimateSkew, preview, rotatePage } from "./tiny.js";

const median = (a) => a.slice().sort((x, y) => x - y)[a.length >> 1];

const same = (a, b) => ["markdown", "lines", "skew", "rotation"].every((k) => JSON.stringify(a[k]) === JSON.stringify(b[k]));
// how far two readings of a page are apart: lines whose text differs, the largest box and confidence gaps
function lineDiff(a, b) {
  if (a.length !== b.length) return { lines_js: a.length, lines_gpu: b.length };
  let text = 0, box = 0, conf = 0;
  a.forEach((l, i) => {
    if (l.text !== b[i].text) text++;
    l.box.forEach((v, k) => { box = Math.max(box, Math.abs(v - b[i].box[k])); });
    conf = Math.max(conf, Math.abs(l.conf - b[i].conf));
  });
  return { lines_text_differ: text, box_max_diff: +box.toFixed(3), conf_max_diff: +conf.toPrecision(3) };
}

export async function benchDeskew(ocr, pages, { reps = 5, whole = true, log = () => {} } = {}) {
  const gpuOps = ocr.ops, out = {};
  for (const [name, gray] of Object.entries(pages)) {
    const arms = {};
    for (const [arm, ops] of [["js", null], ["gpu", gpuOps]]) {
      const t = { preview: [], skew: [], rotate: [], page: [], orient: [] };
      let angle, turned, page;
      for (let r = 0; r <= reps; r++) {   // run 0 compiles and is dropped
        const t0 = performance.now(), small = await preview(gray, 1600, ops);
        const t1 = performance.now();
        angle = await estimateSkew(small, 800, ops);
        const t2 = performance.now();
        turned = await rotatePage(gray, angle || 3, ops);   // 3 degrees on a straight page, so every page times a rotation
        const t3 = performance.now();
        if (r) { t.preview.push(t1 - t0); t.skew.push(t2 - t1); t.rotate.push(t3 - t2); }
      }
      if (whole) {
        ocr.ops = ops;
        for (let r = 0; r <= Math.min(reps, 2); r++) {
          const t0 = performance.now();
          page = await ocr.read(gray);
          if (r) { t.page.push(performance.now() - t0); t.orient.push(page.timings.orient_ms); }
        }
        ocr.ops = gpuOps;
      }
      arms[arm] = { angle, turned, page, ms: Object.fromEntries(Object.entries(t).filter(([, v]) => v.length).map(([k, v]) => [k, +median(v).toFixed(2)])) };
    }
    const { js, gpu } = arms;
    let off = 0, worst = 0;
    for (let i = 0; i < js.turned.data.length; i++) { const d = Math.abs(js.turned.data[i] - gpu.turned.data[i]); if (d) off++; worst = Math.max(worst, d); }
    out[name] = {
      angle_js: js.angle, angle_gpu: gpu.angle, same_angle: js.angle === gpu.angle, rotated_pixels_off: off, rotated_worst: worst,
      ...(whole ? { same_page: same(js.page, gpu.page), same_markdown: js.page.markdown === gpu.page.markdown, ...lineDiff(js.page.lines, gpu.page.lines), markdown: gpu.page.markdown } : {}),
      js_ms: js.ms, gpu_ms: gpu.ms,
    };
    const o = out[name];
    log(`${name}: angle ${o.angle_js} / ${o.angle_gpu}, pixels off ${off} (max ${worst})${whole ? `, page ${o.same_page ? "same" : `differs (markdown ${o.same_markdown ? "same" : "DIFFERS"}, ${o.lines_text_differ} line texts, box ${o.box_max_diff} px, conf ${o.conf_max_diff})`}` : ""}; js ${JSON.stringify(o.js_ms)} gpu ${JSON.stringify(o.gpu_ms)}`);
  }
  return out;
}
