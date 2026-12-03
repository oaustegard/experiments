// web/layout.js against transformers 5.25.0: pixelTensor vs the processor's pixel values, and postprocess() on the
// ONNX graph's outputs vs post_process_object_detection on transformers' own model (labels, order, boxes).
//   python3 test/make_layout_fixture.py out/layout_fx IMG... && node test/check_layout.mjs out/layout_fx [--out f]
import fs from "node:fs";
import path from "node:path";
import { pixelTensor, postprocess } from "../web/layout.js";
const dir = process.argv[2];
const index = JSON.parse(fs.readFileSync(path.join(dir, "index.json")));
const rd = (f, T = Float32Array) => { const b = fs.readFileSync(path.join(dir, f)); return new T(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)); };
const rows = [];
let fail = 0;
for (const r of index) {
  const rgb = new Uint8Array(fs.readFileSync(path.join(dir, r.name + ".rgb")));
  const t0 = Date.now();
  const x = pixelTensor(rgb, r.width, r.height), ms = Date.now() - t0;
  const ref = rd(r.name + ".pix.f32");
  let nd = 0, maxd = 0;
  for (let i = 0; i < x.length; i++) { const d = Math.abs(x[i] - ref[i]); if (d > 0) nd++; if (d > maxd) maxd = d; }
  const got = postprocess(rd(r.name + ".det.f32"), rd(r.name + ".query.i32", Int32Array), rd(r.name + ".rel.f32"), rd(r.name + ".succ.f32"), r.Q);
  const want = r.regions;
  const sameLabels = got.length === want.length && got.every((g, i) => g.label === want[i].label);
  let maxBox = 0;
  if (sameLabels) got.forEach((g, i) => g.box.forEach((v, k) => { maxBox = Math.max(maxBox, Math.abs(v - want[i].box[k])); }));
  const res = { name: r.name, path: r.path, pixels_differing: nd, of: x.length, pixel_maxdiff: maxd, regions: got.length,
                regions_ref: want.length, same_labels_in_order: sameLabels, max_box_px: +maxBox.toFixed(2), pre_ms: ms };
  if (!sameLabels) fail++;
  rows.push(res);
  console.log(JSON.stringify(res));
}
const o = process.argv.indexOf("--out");
if (o > 0) fs.writeFileSync(process.argv[o + 1], JSON.stringify({ pages: rows, failures: fail }, null, 1));
process.exit(fail ? 1 : 0);
