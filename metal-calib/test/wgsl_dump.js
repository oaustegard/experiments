// Writes every WGSL kernel of job.js to <dir>/<name>.wgsl, so a validator that knows f16 (naga)
// can check the shaders SwiftShader cannot run. node wgsl_dump.js <dir>
const fs = require("fs"), path = require("path");
const src = fs.readFileSync(path.join(__dirname, "..", "job.js"), "utf8");
const a = src.indexOf("const HEAD ="), b = src.indexOf("// ---------------------------------------------------------------- helpers");
if (a < 0 || b < a) throw new Error("kernel block not found in job.js");
const K = new Function(src.slice(a, b) + "; return K;")();
const out = { tiny: K.tiny(), copy_f32: K.copy_f32(), triad_f32: K.triad_f32(), alu_u32: K.alu_u32() };
for (const ft of ["f32", "f16"]) {
  out["fill_" + ft] = K.fill(ft); out["alu_" + ft] = K.alu(ft);
  for (let T = 1; T <= 8; T++) out[`matvec_${ft}_${T}`] = K.matvec(ft, T);
}
fs.mkdirSync(process.argv[2], { recursive: true });
for (const [name, code] of Object.entries(out)) fs.writeFileSync(path.join(process.argv[2], name + ".wgsl"), code);
console.log(Object.keys(out).length + " kernels");
