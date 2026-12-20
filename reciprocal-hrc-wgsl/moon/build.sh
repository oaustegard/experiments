#!/usr/bin/env bash
# Bundle src/main.js (+ three.js r187 and ../web/hrc.js, raster.js, scenes.js) into web/bundle.js with esbuild.
set -euo pipefail
cd "$(dirname "$0")"
[ -d node_modules/three ] || npm install
npx esbuild src/main.js --bundle --format=esm --minify --legal-comments=none --target=es2022 --outfile=web/bundle.js
ls -l web/bundle.js
