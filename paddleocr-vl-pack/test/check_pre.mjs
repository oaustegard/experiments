// Compare web/preprocess.js and prompt() in web/paddle.js with the processor (PIL backend): pixel values and prompt ids.
//   python3 test/make_pre_fixture.py out/pre && node test/check_pre.mjs out/pre [--out results/pre_parity.json]
import fs from "node:fs";
import path from "node:path";
import { preprocess, KPAD } from "../web/preprocess.js";
import { prompt } from "../web/paddle.js";

const dir = process.argv[2];
const outArg = process.argv.indexOf("--out");
const index = JSON.parse(fs.readFileSync(path.join(dir, "index.json")));
let fail = 0;
const rows = [];
for (const r of index) {
  const rgb = new Uint8Array(fs.readFileSync(path.join(dir, r.name + ".rgb")));
  const t0 = Date.now();
  const pre = preprocess(rgb, r.width, r.height, { task: r.task, minPixels: r.min_pixels, maxPixels: r.max_pixels });
  const ms = Date.now() - t0;
  const rb = fs.readFileSync(path.join(dir, r.name + ".f32"));
  const ref = new Float32Array(rb.buffer.slice(rb.byteOffset, rb.byteOffset + rb.byteLength));
  const T = pre.gh * pre.gw, K = 588;
  let maxd = 0, nd = 0;
  const sameGrid = pre.gh === r.grid[1] && pre.gw === r.grid[2] && ref.length === T * K;
  if (sameGrid) for (let t = 0; t < T; t++) for (let k = 0; k < K; k++) {
    const d = Math.abs(pre.pixels[t * KPAD + k] - ref[t * K + k]);
    if (d > 0) nd++;
    if (d > maxd) maxd = d;
  }
  const ids = prompt(pre.gh, pre.gw, r.task).ids;
  const sameIds = ids.length === r.ids.length && ids.every((x, i) => x === r.ids[i]);
  const res = { name: r.name, size: [r.width, r.height], grid: [pre.gh, pre.gw], want: r.grid.slice(1), same_grid: sameGrid,
                maxdiff: maxd, differing: nd, of: T * K, same_ids: sameIds, ms };
  if (!sameGrid || !sameIds || maxd > 1e-6) fail++;
  rows.push(res);
  console.log(JSON.stringify(res));
}
if (outArg > 0) fs.writeFileSync(process.argv[outArg + 1], JSON.stringify({ cases: rows, failures: fail }, null, 1));
process.exit(fail ? 1 : 0);
