// node dump.js outdir '{"name":["recipe",{opts}],...}'  -> outdir/name.f32 (interleaved stereo) + name.json (facts)
const fs = require('fs'), S = require('./synth.js'), [, , out, spec] = process.argv; fs.mkdirSync(out, { recursive: true });
for (const [name, [fn, opt]] of Object.entries(JSON.parse(spec))) {
  const r = S[fn](opt || {}), y = new Float32Array(r.L.length * 2); for (let i = 0; i < r.L.length; i++) { y[2 * i] = r.L[i]; y[2 * i + 1] = r.R[i]; }
  fs.writeFileSync(`${out}/${name}.f32`, Buffer.from(y.buffer)); const { L, R, ...facts } = r; fs.writeFileSync(`${out}/${name}.json`, JSON.stringify(facts));
}
