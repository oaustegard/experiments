// Runs one PHP script on the COBOL interpreter. Used by the page's worker and by
// the node test runner. Each run gets a fresh wasm instance (and so a fresh
// COBOL working storage) from one compiled module.
(function (root) {
  "use strict";

  function runPhp(createPhpcob, wasmModule, source, opts) {
    const out = [];
    const err = [];
    const limit = (opts && opts.maxOutput) || 2 * 1024 * 1024;
    let truncated = false;
    const sink = (buf) => (c) => {
      if (c === null) return;
      if (buf.length < limit) buf.push(c & 0xff);
      else truncated = true;
    };
    let exitCode = 0;
    let failed;
    const failure = new Promise((_, reject) => (failed = reject));
    const Module = {
      // exit() must unwind to us: emscripten's node default would end the process
      quit: (status, toThrow) => {
        throw toThrow;
      },
      instantiateWasm(imports, done) {
        WebAssembly.instantiate(wasmModule, imports).then((instance) => done(instance, wasmModule), failed);
        return {};
      },
      preRun: [() => Module.FS.init(null, sink(out), sink(err))],
    };
    const t0 = Date.now();
    return Promise.race([createPhpcob(Module), failure]).then((m) => {
      m.FS.writeFile("/main.php", source);
      try {
        exitCode = m._run_php();
      } catch (e) {
        if (e && e.name === "ExitStatus") {
          exitCode = e.status;
        } else if (e instanceof RangeError || /call stack|recursion/i.test(String(e && e.message))) {
          exitCode = 255;
          err.push(...new TextEncoder().encode("The script recursed too deeply for the browser's call stack."));
        } else {
          exitCode = 255;
          err.push(...new TextEncoder().encode("The interpreter crashed: " + String((e && e.message) || e)));
        }
      }
      return {
        stdout: Uint8Array.from(out),
        stderr: Uint8Array.from(err),
        exitCode,
        truncated,
        ms: Date.now() - t0,
      };
    });
  }

  if (typeof module !== "undefined" && module.exports) module.exports = { runPhp };
  else root.runPhp = runPhp;
})(typeof self !== "undefined" ? self : this);
