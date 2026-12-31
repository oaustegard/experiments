`tinyasr.wasm` and `tinyasr-relaxed.wasm` are the prebuilt files from `web/` of
[dkaraush/tinyasr](https://github.com/dkaraush/tinyasr) at commit
`c2e03f26442ab2e4b9e14c3919a85eede2f86d84` (2026-12-29), unchanged. Apache-2.0, see `LICENSE-tinyasr`.
The relaxed build uses WebAssembly's relaxed SIMD instructions and is faster; `worker.js` takes it where the browser
accepts it and the plain one elsewhere. Both need one function from the caller, `env.now`, which returns the time in
seconds. They read the model packs that `run/host.py` copies, so take the packs and these files from the same commit.
