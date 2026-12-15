#!/usr/bin/env bash
# Bundle src/main.js + @babylonjs/core 9.40.0 (deep imports) into web/app.js, then record download sizes.
set -euo pipefail
cd "$(dirname "$0")"
[ -d node_modules/@babylonjs/core ] || npm ci
node build.mjs
mkdir -p results
node - <<'JS'
const fs = require("fs"), zlib = require("zlib");
const files = ["web/index.html", "web/app.js"];   // Babylon 9 WebGPU uses WGSL natively: no glslang/twgsl wasm is fetched
const rows = {}; let raw = 0, gz = 0;
for (const f of files) {
  const b = fs.readFileSync(f), g = zlib.gzipSync(b, { level: 9 }).length;
  rows[f] = { raw: b.length, gzip9: g }; raw += b.length; gz += g;
}
const out = { engine: "@babylonjs/core 9.40.0 (WebGPUEngine)", files: rows, total_raw: raw, total_gzip9: gz,
  excluded: ["relay.js", "gpu-diag.js"], runtime_fetches: "none (no wasm, no shader files, no CDN)" };
fs.writeFileSync("results/build.json", JSON.stringify(out, null, 2) + "\n");
console.log(`app.js ${rows["web/app.js"].raw} B raw, ${rows["web/app.js"].gzip9} B gzip -9; total ${raw} / ${gz}`);
JS
