// web/preprocess.js against PIL: toPixels(image, S) must give ImageOps.pad(flatten_alpha(exif_transpose(img)), (S, S),
// BICUBIC, color=(127, 127, 127)) through ToTensor and Normalize(0.5, 0.5), as the model's own code makes it.
//   node test/check_pre.mjs [--dir out/pre] [--python /home/user/venvs/usvg/bin/python] [--reuse] [--out results/pre_parity.json]
// Makes the fixture with test/make_pre_fixture.py (PIL 13, torchvision) unless --reuse, then compares float for float:
// max |diff| (target <= 1/127), the fraction of values that differ, and the same for the bfloat16 option.
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { toPixels } from "../web/preprocess.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const arg = (k, d) => { const i = process.argv.indexOf("--" + k); return i > 0 ? process.argv[i + 1] : d; };
const dir = path.resolve(arg("dir", path.join(here, "..", "out", "pre")));
const py = arg("python", process.env.USVG_PYTHON || "/home/user/venvs/usvg/bin/python");
const sizes = arg("sizes", "512,2048").split(",").map(Number);
const TARGET = 1 / 127;

if (!process.argv.includes("--reuse")) {
  console.log(`making the PIL fixture in ${dir} with ${py}`);
  execFileSync(py, [path.join(here, "make_pre_fixture.py"), dir, "--sizes", ...sizes.map(String)], { stdio: ["ignore", "ignore", "inherit"] });
}
const bytes = (f) => new Uint8Array(fs.readFileSync(path.join(dir, f)));
const f32 = (f) => { const b = fs.readFileSync(path.join(dir, f)); return new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)); };
const lut = { fp32: f32("lut_f32.bin"), bf16: f32("lut_bf16.bin") };
const index = JSON.parse(fs.readFileSync(path.join(dir, "index.json"), "utf8"));

function compare(got, padded, S, l) {   // got: Float32Array [3, S, S]; padded: uint8 [S, S, 3]
  const n = S * S;
  let max = 0, differ = 0, off = 0;   // off: values whose uint8 source differs, found by inverting the LUT
  for (let i = 0; i < n; i++) for (let c = 0; c < 3; c++) {
    const want = l[padded[i * 3 + c]], d = Math.abs(got[c * n + i] - want);
    if (d > 0) { differ++; if (d > max) max = d; }
  }
  return { max, differ, of: 3 * n };
}

const rows = [];
let worst = 0, totalDiffer = 0, total = 0, exact = 0, fail = 0;
for (const r of index) {
  const rgba = bytes(`${r.name}.rgba`);
  if (rgba.length !== r.width * r.height * 4) throw new Error(`${r.name}: fixture size mismatch`);
  const transparent = (() => { let n = 0; for (let i = 3; i < rgba.length; i += 4) if (rgba[i] < 255) n++; return n; })();
  for (const S of r.sizes) {
    const padded = bytes(`${r.name}.S${S}.rgb`);
    const t0 = performance.now();
    const got = toPixels({ data: rgba, width: r.width, height: r.height }, S);
    const ms = Math.round(performance.now() - t0);
    const a = compare(got, padded, S, lut.fp32);
    const b = compare(toPixels({ data: rgba, width: r.width, height: r.height }, S, { bf16: true }), padded, S, lut.bf16);
    const row = { name: r.name, mode: r.mode, size: [r.width, r.height], S, partly_transparent_px: transparent, ms,
      max_abs_diff: a.max, differing: a.differ, of: a.of, fraction_differing: a.differ / a.of, bf16_max_abs_diff: b.max, bf16_differing: b.differ };
    rows.push(row);
    worst = Math.max(worst, a.max, b.max); totalDiffer += a.differ + b.differ; total += a.of + b.of;
    if (a.differ === 0 && b.differ === 0) exact++;
    if (a.max > TARGET || b.max > TARGET) fail++;
    console.log(`${r.name.padEnd(20)} ${r.mode.padEnd(4)} ${`${r.width}x${r.height}`.padEnd(10)} S=${String(S).padEnd(5)} max|diff| ${a.max.toExponential(2)}  differ ${a.differ}/${a.of} (${(100 * a.differ / a.of).toFixed(4)}%)  bf16 max|diff| ${b.max.toExponential(2)}  ${ms} ms`);
  }
}
const summary = { cases: rows.length, images: index.length, sizes, fuzz_images: index.filter((r) => r.name.startsWith("fuzz_")).length, bit_exact_cases: exact, max_abs_diff: worst, target: TARGET,
  fraction_differing: totalDiffer / total, failures: fail };
console.log(`\n${rows.length} cases (${index.length} images; ${index.filter((r) => r.name.startsWith("fuzz_")).length} of them random sizes at S = 256, the rest at S in {${sizes.join(", ")}}), fp32 and bf16 each: ${exact} identical to PIL float for float`);
console.log(`max |diff| ${worst} (target <= 1/127 = ${TARGET.toFixed(5)}); fraction of values that differ ${summary.fraction_differing}`);
console.log(fail ? `FAIL: ${fail} cases over target` : "PASS");
if (arg("out")) fs.writeFileSync(arg("out"), JSON.stringify({ summary, cases: rows }, null, 1));
process.exit(fail ? 1 : 0);
