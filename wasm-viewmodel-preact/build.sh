#!/bin/sh
# Builds vm/ twice: web/vm.wasm (baseline WebAssembly) and web/vm-simd.wasm (with 128-bit SIMD, which memchr's
# substring search uses when the target feature is on). The page loads the SIMD build where the browser has it.
# Needs the wasm32-unknown-unknown target (rustup target add wasm32-unknown-unknown). No wasm-bindgen: the module
# exports a plain C ABI that web/vm.js wraps.
set -e
cd "$(dirname "$0")/vm"
cargo build --release --target wasm32-unknown-unknown
cp target/wasm32-unknown-unknown/release/crm_vm.wasm ../web/vm.wasm
RUSTFLAGS="-C target-feature=+simd128" cargo build --release --target wasm32-unknown-unknown --target-dir target/simd
cp target/simd/wasm32-unknown-unknown/release/crm_vm.wasm ../web/vm-simd.wasm
ls -l ../web/vm.wasm ../web/vm-simd.wasm
