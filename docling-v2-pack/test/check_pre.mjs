// Compare web/preprocess.js with the processor's pixel values (torchvision and PIL backends) and prompt ids.
//   node test/check_pre.mjs out/prefix
import fs from "node:fs";
import path from "node:path";
import { preprocess, promptIds } from "../web/preprocess.js";

const dir = process.argv[2];
const index = JSON.parse(fs.readFileSync(path.join(dir, "index.json")));
const cfg = { image_processor: JSON.parse(fs.readFileSync("/home/user/hf/processor_config.json")).image_processor, patch_size: 16 };
const vocab = JSON.parse(fs.readFileSync(path.join(dir, "vocab.json")));
let fail = 0;
for (const r of index) {
  const rgb = new Uint8Array(fs.readFileSync(path.join(dir, r.name + ".rgb")));
  const t0 = Date.now();
  const pre = preprocess(rgb, r.width, r.height, cfg);
  const ms = Date.now() - t0;
  const res = { name: r.name, tiles: pre.tiles, want: r.tiles };
  for (const kind of ["tv", "pil"]) {
    const ref = new Float32Array(fs.readFileSync(path.join(dir, `${r.name}.${kind}.f32`)).buffer.slice(0));
    let maxd = 0, n = 0, nd = 0;
    for (let i = 0; i < pre.tiles; i++) {
      const p = pre.patches(i);
      // reference tile i is [3, 512, 512]; patch rows are [1024, (c, ky, kx)]
      for (let py = 0; py < 32; py++) for (let px = 0; px < 32; px++) for (let c = 0; c < 3; c++) for (let ky = 0; ky < 16; ky++) for (let kx = 0; kx < 16; kx++) {
        const a = p[(py * 32 + px) * 768 + c * 256 + ky * 16 + kx];
        const b = ref[i * 3 * 512 * 512 + c * 512 * 512 + (py * 16 + ky) * 512 + px * 16 + kx];
        const d = Math.abs(a - b); n++;
        if (d > 1e-6) nd++;
        if (d > maxd) maxd = d;
      }
    }
    res[kind] = { maxdiff: +maxd.toFixed(6), differing: nd, of: n };
  }
  for (const fine of [false, true]) {
    const { ids } = promptIds(vocab, pre, "<doclang>", fine);
    const want = fine ? r.ids_fine : r.ids;
    const same = ids.length === want.length && ids.every((x, i) => x === want[i]);
    res[fine ? "ids_fine" : "ids"] = same ? "same" : `DIFF ${ids.length} vs ${want.length}`;
    if (!same) fail++;
  }
  if (pre.tiles !== r.tiles || res.pil.maxdiff > 1e-5) fail++;
  res.ms = ms;
  console.log(JSON.stringify(res));
}
process.exit(fail ? 1 : 0);
