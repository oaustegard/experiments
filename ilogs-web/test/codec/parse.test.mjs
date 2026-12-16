// D1: the dedup parse against the goldens' copies and a BigInt transcription of dedup_py.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { fileURLToPath } from "node:url";
import { parseNpy } from "../../web/codec/npy.js";
import { parseGB } from "../../web/codec/container.js";
import { checkCopies } from "../../web/codec/tokens.js";
import { dedupParse } from "../../web/codec/parse.js";

const GOLD = fileURLToPath(new URL("../golden-arch/", import.meta.url));

for (const g of fs.readdirSync(GOLD).sort()) {
  const dir = GOLD + g + "/";
  if (!fs.existsSync(dir + "dec_tokens.npy")) continue;
  test(`parse equals the archive's copies: ${g}`, () => {
    const gb = new Uint8Array(fs.readFileSync(dir + "archive.gb"));
    const P = parseGB(gb);
    const npy = parseNpy(new Uint8Array(fs.readFileSync(dir + "dec_tokens.npy")));
    const G = Int32Array.from(Array.from(npy.data, Number));
    const total = P.compact ? P.compact.counts.reduce((a, b) => a + b, 0) : G.length;
    assert.equal(G.length, total);
    const got = dedupParse(G, { segment: P.segment ?? 16384, mFar: 48, mNear: 128 });
    checkCopies(got, G.length);
    assert.deepEqual(got, P.compact ? P.compact.copies : P.v2.copies);
  });
}

function dedupPy(ids, S, M, mNear) { // dedup.py dedup_py, BigInt
  const n = ids.length, MASK = (1n << 64n) - 1n, Bb = 1000003n;
  const P = [0n];
  for (let i = 0; i < n; i++) P.push((P[i] * Bb + BigInt(ids[i]) + 1n) & MASK);
  const BM = Bb ** BigInt(M) & MASK;
  const h = (i) => (P[i + M] - P[i] * BM) & MASK;
  const last = new Map(), copies = [], ridx = new Array(n).fill(-1);
  let res = 0, i = 0;
  while (i < n) {
    let took = false;
    if (i + M <= n) {
      const k = h(i), j = last.get(k);
      if (j !== undefined && ids.slice(j, j + M).join() === ids.slice(i, i + M).join()) {
        let L = M;
        while (i + L < n && ids[j + L] === ids[i + L]) L++;
        const seg0 = Math.floor(res / S) * S;
        let near = true;
        for (let q = j; q < j + M; q++) if (!(ridx[q] >= seg0)) near = false;
        if (L >= (near ? mNear : M)) {
          copies.push([i, j, L]);
          for (let p = i; p < Math.min(i + L, n - M + 1); p++) last.set(h(p), p);
          i += L; took = true;
        }
      }
      if (!took) last.set(k, i);
    }
    if (!took) { ridx[i] = res++; i++; }
  }
  return copies;
}

test("parse agrees with the BigInt dedup_py on 200 random periodic streams", () => {
  let seed = 12345;
  const rnd = (m) => { seed = (Math.imul(seed, 1103515245) + 12345) >>> 0; return (seed >>> 8) % m; };
  let withCopies = 0;
  for (let t = 0; t < 200; t++) {
    const M = [4, 6, 8][rnd(3)], mNear = M + rnd(3) * 4, S = [16, 40, 64, 200][rnd(4)];
    const per = 1 + rnd(3) * M + rnd(M), n = 20 + rnd(500);
    const base = Array.from({ length: per }, () => rnd(7) * 1000003 + rnd(50) + (rnd(4) === 0 ? 2 ** 31 - 1 - rnd(3) : 0));
    const G = Int32Array.from({ length: n }, (_, i) => (rnd(60) === 0 ? rnd(1000) : base[i % per]));
    const want = dedupPy(Array.from(G), S, M, mNear);
    const got = dedupParse(G, { segment: S, mFar: M, mNear });
    assert.deepEqual(got, want, `case ${t}`);
    if (want.length) withCopies++;
    checkCopies(got, n);
  }
  assert.ok(withCopies > 100);
});
