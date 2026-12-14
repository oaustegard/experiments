#!/usr/bin/env bash
# Build Glow Garden for the browser: Rust -> wasm32 -> wasm-bindgen ES module in web/pkg/.
# Needs: rustup target wasm32-unknown-unknown, and wasm-bindgen-cli at the same version as
# the wasm-bindgen crate in Cargo.lock (cargo install wasm-bindgen-cli --version X --locked).
set -euo pipefail
cd "$(dirname "$0")"
want=$(awk '/^name = "wasm-bindgen"$/{getline; gsub(/"/,"",$3); print $3; exit}' Cargo.lock)
have=$(wasm-bindgen --version | awk '{print $2}')
[ "$want" = "$have" ] || { echo "wasm-bindgen-cli is $have, Cargo.lock wants $want" >&2; exit 1; }
cargo build --release --target wasm32-unknown-unknown
rm -rf web/pkg
wasm-bindgen --target web --no-typescript --out-dir web/pkg --out-name glow_garden \
  target/wasm32-unknown-unknown/release/bevy_webgpu.wasm
# wasm-opt shrinks the module by about half. Binaryen v108 (Ubuntu's apt package) corrupted
# wasm-bindgen's externref table, so the page failed at init; v132 (npm i binaryen) works.
# The 116 floor is a guess between those two.
WASM_OPT=${WASM_OPT:-wasm-opt}
v=$("$WASM_OPT" --version 2>/dev/null | grep -o 'version [0-9]*' | awk '{print $2}' || true)
if [ -z "$v" ] || [ "$v" -lt 116 ]; then
  echo "skipping wasm-opt (found version '${v:-none}', need 116+; set WASM_OPT)" >&2
else
  "$WASM_OPT" -Os --enable-bulk-memory --enable-nontrapping-float-to-int --enable-sign-ext \
    --enable-mutable-globals --enable-reference-types --enable-multivalue \
    web/pkg/glow_garden_bg.wasm -o web/pkg/glow_garden_bg.wasm
fi
ls -l web/pkg
gzip -9 -c web/pkg/glow_garden_bg.wasm | wc -c | awk '{printf "wasm gzipped: %.2f MB\n", $1/1048576}'
