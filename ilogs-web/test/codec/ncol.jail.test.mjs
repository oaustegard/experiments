// ncol payload with the real liblzma wasm equals the reference's, byte for byte. The wasm is third-party source: runs only inside
// scripts/jail.sh (as `nobody`) with web/, test/codec copied under /tmp/jail/xz, like lzmaenc.test.mjs:
//   sh scripts/jail.sh -C /tmp/jail/xz -- node --test /tmp/jail/xz/test/codec/ncol.jail.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "../..");
const skip = os.userInfo().username === "nobody" ? false : "runs only inside scripts/jail.sh (the wasm is built from third-party source)";
const { loadLzma } = skip ? {} : await import("../../web/codec/lzmaenc.js");
const { ncolHook } = skip ? {} : await import("../../web/codec/ncol.js");
const lz = skip ? null : await loadLzma(fs.readFileSync(path.join(root, "web/codec/lzma.wasm")));
const v = JSON.parse(fs.readFileSync(path.join(here, "vectors/ncol.json"), "utf8"));

for (const c of v.cases) {
  test(`ncol/${c.name}: payload equals the reference`, { skip }, () => {
    const r = ncolHook(c.texts.slice(), lz);
    if (c.pay === null) return assert.equal(r, null);
    assert.deepEqual(r.texts, c.coded);
    assert.equal(Buffer.from(r.pay).toString("hex"), c.pay);
  });
}
