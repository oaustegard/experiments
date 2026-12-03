// Regions from saved ONNX outputs with web/layout.js postprocess(): node test/layout_regions.mjs DIR
// DIR/index.json: [{key, Q}]; DIR/<key>.{det,rel,succ}.f32 and <key>.query.i32. Writes DIR/regions.json {key: regions}.
import fs from "node:fs";
import path from "node:path";
import { postprocess } from "../web/layout.js";
const dir = process.argv[2];
const rd = (f, T = Float32Array) => { const b = fs.readFileSync(path.join(dir, f)); return new T(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)); };
const out = {};
for (const e of JSON.parse(fs.readFileSync(path.join(dir, "index.json")))) {
  out[e.key] = postprocess(rd(e.key + ".det.f32"), rd(e.key + ".query.i32", Int32Array), rd(e.key + ".rel.f32"), rd(e.key + ".succ.f32"), e.Q)
    .map((r) => ({ label: r.label, score: +r.score.toFixed(4), box: r.box.map((v) => +v.toFixed(1)), order: r.order }));
}
fs.writeFileSync(path.join(dir, "regions.json"), JSON.stringify(out));
console.log(Object.keys(out).length, "outputs");
