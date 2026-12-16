// L1: liblzma 5.4.5 in WebAssembly encodes byte-identically to CPython's lzma. The wasm is built from third-party source, so this
// file runs only inside scripts/jail.sh (as `nobody`), with web/, test/codec and test/golden-arch copied under /tmp/jail/xz:
//   sh scripts/jail.sh -C /tmp/jail/xz -- node --test /tmp/jail/xz/test/codec/lzmaenc.test.mjs
// Elsewhere it skips itself. Inputs come from the generator of gen_lzma_enc.py (xorshift32, integers only), repeated below.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "../..");
const inJail = os.userInfo().username === "nobody";
const skip = inJail ? false : "runs only inside scripts/jail.sh (the wasm is built from third-party source)";
const { loadLzma, EXTREME } = skip ? {} : await import("../../web/codec/lzmaenc.js");
const lz = skip ? null : await loadLzma(fs.readFileSync(path.join(root, "web/codec/lzma.wasm")));
const E9 = skip ? 0 : (9 | EXTREME) >>> 0;

// ---- the input generator of gen_lzma_enc.py
class Rng {
  constructor(seed) {
    let x = (Number((BigInt(seed) * 2654435761n + 12345n) & 0xffffffffn)) >>> 0;
    this.x = x || 1;
    for (let i = 0; i < 4; i++) this.next();
  }
  next() {
    let x = this.x;
    x ^= x << 13; x >>>= 0;
    x ^= x >>> 17;
    x ^= x << 5; x >>>= 0;
    this.x = x;
    return x;
  }
  below(n) { return this.next() % n; }
}
const pad2 = (v) => String(v).padStart(2, "0");
function genLog(seed, n) {
  const r = new Rng(seed);
  const words = [];
  for (let i = 0; i < 300; i++) {
    let w = "";
    for (let k = 2 + r.below(9); k > 0; k--) w += String.fromCharCode(97 + r.below(26));
    words.push(w);
  }
  const lv = ["INFO", "WARN", "DEBUG", "ERROR"];
  const out = [];
  let tot = 0;
  while (tot < n) {
    const day = 1 + r.below(28), hh = r.below(24), mm = r.below(60), ss = r.below(60);
    const lvl = lv[r.below(4)], pid = r.below(100000), nw = 3 + r.below(8);
    const ws = [];
    for (let k = 0; k < nw; k++) { const a = r.below(300), b = r.below(300); ws.push(words[Math.min(a, b)]); }
    const line = `2026-12-${pad2(day)}T${pad2(hh)}:${pad2(mm)}:${pad2(ss)}Z [${lvl}] pid=${pid} ${ws.join(" ")}\n`;
    out.push(line);
    tot += line.length;
  }
  return Uint8Array.from(Buffer.from(out.join(""), "latin1").subarray(0, n));
}
function genRandom(seed, n) {
  const r = new Rng(seed), out = new Uint8Array(n + 4);
  for (let i = 0; i < n; i += 4) {
    const v = r.next();
    out[i] = v & 255; out[i + 1] = (v >>> 8) & 255; out[i + 2] = (v >>> 16) & 255; out[i + 3] = v >>> 24;
  }
  return out.slice(0, n);
}
function genRep(seed, n) {
  const r = new Rng(seed), blen = 1 + r.below(400), blk = new Uint8Array(blen);
  for (let i = 0; i < blen; i++) blk[i] = 32 + r.below(95);
  const out = new Uint8Array(n + blen);
  for (let len = 0; len < n;) {
    out.set(blk, len); len += blen;
    if (r.below(50) === 0) { const v = 32 + r.below(95); blk[r.below(blen)] = v; } // Python evaluates the right side first
  }
  return out.slice(0, n);
}
function genZeros(seed, n) {
  const r = new Rng(seed), out = new Uint8Array(n);
  if (n) for (let i = 0, k = Math.floor(n / 500) + 1; i < k; i++) { const v = r.below(256); out[r.below(n)] = v; }
  return out;
}
const KINDS = { log: genLog, random: genRandom, rep: genRep, zeros: genZeros };
KINDS.mixed = (seed, n) => {
  const r = new Rng(seed), names = ["log", "random", "rep", "zeros"], parts = [];
  let tot = 0;
  while (tot < n) {
    const k = names[r.below(4)], ln = 1 + r.below(Math.max(1, Math.floor(n / 3)));
    const p = KINDS[k](r.next(), ln);
    parts.push(p); tot += p.length;
  }
  const out = new Uint8Array(tot);
  let o = 0;
  for (const p of parts) { out.set(p, o); o += p.length; }
  return out.slice(0, n);
};
const gen = (kind, seed, n) => KINDS[kind](seed, n);
const sha = (b) => crypto.createHash("sha256").update(b).digest("hex");
const sd = (n) => (n ? Math.max(4096, 2 ** Math.ceil(Math.log2(n))) : 4096);
const sdExact = (n) => { let d = 4096; while (d < n) d *= 2; return d; };

const vec = skip ? { items: [] } : JSON.parse(fs.readFileSync(path.join(here, "lzma-enc-vectors/vectors.json"), "utf8"));

function encode(cfg, data) {
  const n = data.length;
  switch (cfg) {
    case "raw9e": return lz.raw(data, { preset: E9 });
    case "raw9e_sd": return lz.raw(data, { preset: E9, dict: sdExact(n) });
    case "xz9e": return lz.xz(data, E9);
    case "xz6": return lz.xz(data, 6);
    default: {
      const [, lc, lp, pb] = cfg.split("_").map(Number);
      return lz.raw(data, { preset: E9, dict: Math.min(1 << 26, sdExact(n)), lc, lp, pb });
    }
  }
}

test("vectors: 200 inputs x every config, byte-identical", { skip }, () => {
  assert.equal(vec.items.length, 200);
  assert.ok(vec.meta.liblzma_so.some((s) => s.endsWith("liblzma.so.5.4.5")), "oracle must be liblzma 5.4.5");
  const bad = [];
  let count = 0;
  const perCfg = {};
  for (const it of vec.items) {
    const data = gen(it.kind, it.seed, it.size);
    assert.equal(data.length, it.size);
    for (const [cfg, [len, h]] of Object.entries(it.out)) {
      const got = encode(cfg, data);
      count++;
      perCfg[cfg] = (perCfg[cfg] || 0) + 1;
      if (got.length !== len || sha(got) !== h) bad.push(`${it.kind} seed ${it.seed} size ${it.size} ${cfg}: got ${got.length} want ${len}`);
    }
  }
  console.log("vectors checked:", count, JSON.stringify(perCfg), "mismatches:", bad.length, "wasm memory MB:", (lz.peakBytes() / 1048576) | 0);
  assert.deepEqual(bad, []);
});

test("every config appears 200 times", { skip }, () => {
  for (const cfg of ["raw9e", "raw9e_sd", "lzp_1_0_0", "lzp_0_0_0", "lzp_1_0_2", "xz9e", "xz6"]) {
    assert.equal(vec.items.filter((it) => cfg in it.out).length, 200, cfg);
  }
});

test("small dictionary (DESIGN-3 1.3): raw 9e with max(4096, 2^ceil(log2 n)) equals the 64 MiB run, ten inputs", { skip }, () => {
  const picks = [0, 17, 33, 51, 78, 99, 120, 150, 171, 199].map((i) => vec.items[i]);
  const big = vec.items.filter((it) => it.size > 100000).slice(0, 2);
  const set = [...picks.slice(0, 8), ...big];
  assert.equal(set.length, 10);
  for (const it of set) {
    const data = gen(it.kind, it.seed, it.size);
    const a = lz.raw(data, { preset: E9 });                          // 64 MiB
    const b = lz.raw(data, { preset: E9, smallDict: true });         // the helper's rule
    const c = lz.raw(data, { preset: E9, dict: sdExact(data.length) });
    assert.equal(sha(b), sha(a), `${it.kind} ${it.size}`);
    assert.equal(sha(c), sha(a));
    assert.equal(sha(a), it.out.raw9e[1]);
    // xz keeps the preset's dictionary in its block header: the patched small-dictionary stream is the same bytes too
    const x = lz.xz(data, E9), y = lz.xz(data, E9, { smallDict: true });
    assert.equal(sha(y), sha(x), `xz ${it.kind} ${it.size}`);
    assert.equal(sha(x), it.out.xz9e[1]);
  }
});

test("sizes at the edges of the dictionary rule and small-dictionary vs 64 MiB, whole sweep", { skip }, () => {
  let same = 0;
  for (const it of vec.items) if (it.out.raw9e[1] === it.out.raw9e_sd[1]) same++;
  assert.equal(same, 200);
});

// ---- the goldens: every LZMA2 / xz block the archive reader decodes, re-encoded
function lzma2Props(z) {
  // first chunk with a props byte (control >= 0xc0): props = (pb * 5 + lp) * 9 + lc
  let p = 0;
  while (p < z.length) {
    const c = z[p];
    if (c === 0) return null;
    if (c === 1 || c === 2) { p += 3 + ((z[p + 1] << 8) | z[p + 2]) + 1; continue; }
    const hl = c >= 0xc0 ? 6 : 5;
    if (c >= 0xc0) { const b = z[p + 5]; return { lc: b % 9, lp: Math.floor(b / 9) % 5, pb: Math.floor(b / 45) }; }
    p += hl + ((z[p + 3] << 8) | z[p + 4]) + 1;
  }
  return null;
}

async function spyModules() {
  // a copy of web/codec whose lzma2.js records every block it decodes
  const src = path.join(root, "web/codec"), dst = path.join(root, "web/codec_spy");
  fs.rmSync(dst, { recursive: true, force: true });
  fs.mkdirSync(dst);
  for (const f of fs.readdirSync(src)) if (f.endsWith(".js")) fs.copyFileSync(path.join(src, f), path.join(dst, f));
  fs.renameSync(path.join(dst, "lzma2.js"), path.join(dst, "lzma2_real.js"));
  fs.writeFileSync(path.join(dst, "lzma2.js"), `import * as R from "./lzma2_real.js";
export const log = [];
export function lzma2Decode(b, o) { const out = R.lzma2Decode(b, o); log.push({ kind: "raw", z: b.slice(), out: out.slice() }); return out; }
export function xzDecode(b) { const out = R.xzDecode(b); log.push({ kind: "xz", z: b.slice(), out: out.slice() }); return out; }
`);
  const stamp = "";
  const l = await import(path.join(dst, "lzma2.js") + stamp);
  const c = await import(path.join(dst, "container.js") + stamp);
  const f = await import(path.join(dst, "fields.js") + stamp);
  return { log: l.log, parseGB: c.parseGB, parseSide: f.parseSide, cleanup: () => fs.rmSync(dst, { recursive: true, force: true }) };
}

const goldens = skip ? [] : fs.readdirSync(path.join(root, "test/golden-arch")).filter((d) => /^G\d+$/.test(d)).sort();
test("goldens: every LZMA2 block of archive.gb re-encodes to the same bytes", { skip }, async () => {
  assert.ok(goldens.length >= 6, "goldens present");
  const spy = await spyModules();
  const report = [];
  try {
    for (const g of goldens) {
      const gb = new Uint8Array(fs.readFileSync(path.join(root, "test/golden-arch", g, "archive.gb")));
      spy.log.length = 0;
      const R = spy.parseGB(gb);
      const rec = R.compact || R.v2;
      if (rec.fside && rec.fside.length) spy.parseSide(rec.fside);
      const blocks = spy.log.slice();
      let nraw = 0, nxz = 0, viaSmall = 0, viaDefault = 0;
      for (const b of blocks) {
        const n = b.out.length;
        if (b.kind === "xz") {
          nxz++;
          assert.ok(Buffer.from(lz.xz(b.out, E9)).equals(Buffer.from(b.z)), `${g}: xz payload of ${n} bytes`);
          continue;
        }
        nraw++;
        const pr = lzma2Props(b.z);
        const cands = pr ? [pr] : [{ lc: 1, lp: 0, pb: 0 }, { lc: 0, lp: 0, pb: 0 }, { lc: 1, lp: 0, pb: 2 }, { lc: 3, lp: 0, pb: 2 }];
        let ok = false;
        for (const p of cands) {
          // compact._lzp: dictionary min(2^26, max(4096, 2^ceil(log2 n))); dedup._lz and api._L2: lc 3 lp 0 pb 2, the same dictionary or 64 MiB
          const a = lz.raw(b.out, { preset: E9, dict: Math.min(1 << 26, sdExact(n)), ...p });
          if (Buffer.from(a).equals(Buffer.from(b.z))) { ok = true; viaSmall++; break; }
          const d = lz.raw(b.out, { preset: E9, ...p });
          if (Buffer.from(d).equals(Buffer.from(b.z))) { ok = true; viaDefault++; break; }
        }
        assert.ok(ok, `${g}: raw LZMA2 block of ${n} bytes (props ${JSON.stringify(pr)})`);
      }
      report.push(`${g}: ${nraw} raw + ${nxz} xz blocks identical (${viaSmall} small dict, ${viaDefault} default dict)`);
      assert.ok(nraw + nxz > 0, g + " has no LZMA blocks");
    }
  } finally { spy.cleanup(); }
  console.log(report.join("\n"));
});
