#!/usr/bin/env bash
# Bundle src/main.js (+ Three.js r187) into web/app.js with esbuild (ESM, minified),
# then record raw and gzip -9 bytes of what the page downloads in results/build.json.
set -euo pipefail
cd "$(dirname "$0")"
[ -d node_modules/three ] || npm ci
npx esbuild src/main.js --bundle --format=esm --minify --legal-comments=none --target=es2022 --outfile=web/app.js
mkdir -p results
python3 - <<'PY'
import gzip, json
files = ["web/index.html", "web/app.js"]   # relay.js and gpu-diag.js excluded
out = {"three": json.load(open("node_modules/three/package.json"))["version"], "files": {}}
for f in files:
    b = open(f, "rb").read()
    out["files"][f] = {"raw": len(b), "gzip9": len(gzip.compress(b, 9))}
out["total_raw"] = sum(v["raw"] for v in out["files"].values())
out["total_gzip9"] = sum(v["gzip9"] for v in out["files"].values())
json.dump(out, open("results/build.json", "w"), indent=2); open("results/build.json", "a").write("\n")
print(out)
PY
