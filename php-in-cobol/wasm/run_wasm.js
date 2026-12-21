#!/usr/bin/env node
// Run a PHP file on the wasm build, the way the page does.
// usage: node run_wasm.js <dir with phpcob.js, phpcob.wasm, phprun.js> <file.php>
"use strict";
const fs = require("fs");
const path = require("path");

const [dir, file] = process.argv.slice(2);
const createPhpcob = require(path.resolve(dir, "phpcob.js"));
const { runPhp } = require(path.resolve(dir, "phprun.js"));
const wasm = new WebAssembly.Module(fs.readFileSync(path.resolve(dir, "phpcob.wasm")));

runPhp(createPhpcob, wasm, fs.readFileSync(file)).then((r) => {
  process.stdout.write(Buffer.from(r.stdout));
  process.stderr.write(Buffer.from(r.stderr));
  process.exitCode = r.exitCode;
});
