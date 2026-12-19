#!/bin/sh
# Builds vm/ to web/vm.wasm. Needs the wasm32-unknown-unknown target (rustup target add wasm32-unknown-unknown).
# No wasm-bindgen: the module exports a plain C ABI that web/vm.js wraps.
set -e
cd "$(dirname "$0")/vm"
cargo build --release --target wasm32-unknown-unknown
cp target/wasm32-unknown-unknown/release/seats_vm.wasm ../web/vm.wasm
ls -l ../web/vm.wasm
